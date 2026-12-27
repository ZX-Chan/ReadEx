const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { cleanString } = require('./utils.cjs');
const { createCodexServer, abortError, usageCounts } = require('./codexAppServer.cjs');
const {
  extractCodexModelReasoningMeta,
  resolveCliReasoningEffort,
} = require('./reasoningAdapter.cjs');

const DEFAULT_CLI_TIMEOUT_MS = 180_000;
const AGY_INLINE_PROMPT_LIMIT = 28_000;
const SUPPORTED_CLI_KINDS = ['agy', 'claude', 'codex', 'pi', 'opencode', 'hermes'];

function isLocalCliOptions(options) {
  return cleanString(options?.apiMode) === 'local_cli';
}

function normalizeCliKind(kind) {
  const value = cleanString(kind).toLowerCase();
  if (SUPPORTED_CLI_KINDS.includes(value)) return value;
  return 'agy';
}

function candidateBinaryPaths(kind) {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');

  if (process.platform === 'win32') {
    if (kind === 'agy') {
      return [
        path.join(localAppData, 'agy', 'bin', 'agy.exe'),
        path.join(home, '.local', 'bin', 'agy.exe'),
      ];
    }
    if (kind === 'claude') {
      return [
        path.join(home, '.local', 'bin', 'claude.exe'),
        path.join(appData, 'npm', 'claude.cmd'),
        path.join(localAppData, 'Programs', 'claude', 'claude.exe'),
      ];
    }
    if (kind === 'codex') {
      return [
        path.join(appData, 'npm', 'codex.cmd'),
        path.join(localAppData, 'Programs', 'codex', 'codex.exe'),
        path.join(home, '.local', 'bin', 'codex.exe'),
      ];
    }
    if (kind === 'pi') {
      return [
        path.join(localAppData, 'Programs', 'nodejs', 'pi.cmd'),
        path.join(appData, 'npm', 'pi.cmd'),
        path.join(home, '.local', 'bin', 'pi.exe'),
      ];
    }
    if (kind === 'opencode') {
      return [
        path.join(home, '.local', 'bin', 'opencode.exe'),
        path.join(appData, 'npm', 'opencode.cmd'),
        path.join(localAppData, 'Programs', 'opencode', 'opencode.exe'),
      ];
    }
    if (kind === 'hermes') {
      return [
        path.join(localAppData, 'Microsoft', 'WindowsApps', 'hermes.exe'),
        path.join(home, '.local', 'bin', 'hermes.exe'),
      ];
    }
  }

  return [
    path.join(home, '.local', 'bin', kind),
    path.join('/usr/local/bin', kind),
    path.join('/opt/homebrew/bin', kind),
  ];
}

function findExecutableOnPath(binaryName) {
  const pathEnv = process.env.PATH || process.env.Path || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32'
    ? ['.EXE', '.CMD', '.BAT', '.COM']
    : [''];

  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, binaryName.toUpperCase().endsWith(ext) ? binaryName : `${binaryName}${ext}`);
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {
        // Ignore unreadable PATH entries.
      }
    }
  }

  return '';
}

function resolveCliExecutable(kind, customPath = '') {
  const normalizedKind = normalizeCliKind(kind);
  const explicit = cleanString(customPath);
  if (explicit && fs.existsSync(explicit)) {
    return explicit;
  }

  const onPath = findExecutableOnPath(normalizedKind);
  if (onPath) return onPath;

  for (const candidate of candidateBinaryPaths(normalizedKind)) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore.
    }
  }

  return '';
}

function detectLocalCliTools() {
  return SUPPORTED_CLI_KINDS.map((kind) => {
    const resolved = resolveCliExecutable(kind);
    return {
      kind,
      available: Boolean(resolved),
      path: resolved,
    };
  });
}

function mapEffortForCli(effort) {
  const value = cleanString(effort).toLowerCase();
  if (value === 'low' || value === 'medium' || value === 'high' || value === 'xhigh' || value === 'max') {
    return value;
  }
  return '';
}

function messagesToCliPrompt(messages) {
  const parts = [];
  for (const message of Array.isArray(messages) ? messages : []) {
    const role = cleanString(message?.role).toUpperCase() || 'USER';
    let text = '';
    if (typeof message?.content === 'string') {
      text = message.content.trim();
    } else if (Array.isArray(message?.content)) {
      text = message.content
        .map((item) => (typeof item === 'string' ? item : cleanString(item?.text)))
        .filter(Boolean)
        .join('\n')
        .trim();
    }
    const attachmentTexts = Array.isArray(message?.attachments)
      ? message.attachments
          .map((att) => {
            const label = cleanString(att?.name || att?.title || att?.kind || 'Attachment');
            const body = cleanString(att?.textContent || att?.summary);
            if (att?.kind === 'image' || att?.kind === 'screenshot') {
              const page = att.pdfLocation?.pageNumber;
              const source = Number.isSafeInteger(page) && page > 0 ? ' · # Page ' + page : '';
              return '[Image: ' + label + source + ']' + (body ? '\n' + body : '');
            }
            return body ? `[Attachment: ${label}]\n${body}` : '';
          })
          .filter(Boolean)
      : [];
    const combined = [text, ...attachmentTexts].filter(Boolean).join('\n\n');
    if (combined) {
      parts.push(`### ${role}\n${combined}`);
    }
  }
  return parts.join('\n\n').trim();
}

function isWindowsCmdShim(executable, platform = process.platform) {
  return platform === 'win32' && /\.(cmd|bat)$/i.test(String(executable || ''));
}

function shouldUseAgyPromptFile(prompt, executable, platform = process.platform) {
  const text = String(prompt || '');
  return (
    text.length > AGY_INLINE_PROMPT_LIMIT ||
    isWindowsCmdShim(executable, platform) ||
    /[\r\n]/.test(text)
  );
}

function escapeWindowsCmdArg(raw) {
  let s = String(raw ?? '');
  if (/[\0\r\n"]/.test(s)) {
    throw new Error('CLI argument contains disallowed characters for Windows batch shim.');
  }
  s = s.replace(/(\\+)$/, '$1$1');
  s = `"${s}"`;
  s = s.replace(/([()!%^&"<>\n|])/g, '^$1');
  return s;
}

function buildWindowsCmdCommandLine(executable, args = []) {
  const exec = String(executable ?? '').trim();
  if (!exec || /[\0\r\n"%!&|<>^]/.test(exec)) {
    throw new Error('CLI executable path contains disallowed characters for Windows batch shim.');
  }
  const quotedExec = `"${exec}"`;
  const escapedArgs = (Array.isArray(args) ? args : []).map((arg) => escapeWindowsCmdArg(arg));
  return `"${[quotedExec, ...escapedArgs].join(' ')}"`;
}

function spawnCli(executable, args, options = {}) {
  if (isWindowsCmdShim(executable)) {
    const commandLine = buildWindowsCmdCommandLine(executable, args);
    return spawn(process.env.COMSPEC || 'cmd.exe', ['/d', '/s', '/c', commandLine], {
      ...options,
      windowsHide: true,
      windowsVerbatimArguments: true,
    });
  }
  return spawn(executable, args, {
    ...options,
    windowsHide: true,
  });
}

function parseAgyStreamLine(line, state) {
  const trimmed = line.trim();
  if (!trimmed || trimmed[0] !== '{') return '';
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return '';
  }

  if (parsed?.event === 'step_update') {
    const step = parsed.step_update;
    if (step?.step_type === 'agent_response') {
      if (typeof step.text_delta === 'string' && step.text_delta) {
        state.streamed += step.text_delta;
        return step.text_delta;
      }
      if (typeof step.text === 'string' && step.text && !state.streamed) {
        state.assistantFallback = step.text;
      }
    }
  } else if (parsed?.event === 'result' && parsed.result) {
    state.usage = usageCounts(parsed.result.usage);
    if (parsed.result.status === 'ERROR') {
      state.error = cleanString(parsed.result.error) || 'agy returned an error status.';
    }
    if (typeof parsed.result.response === 'string' && parsed.result.response) {
      state.finalText = parsed.result.response;
    }
  }
  return '';
}

function parseClaudeStreamLine(line, state) {
  const trimmed = line.trim();
  if (!trimmed || trimmed[0] !== '{') return '';
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return '';
  }

  if (parsed?.type === 'content_block_delta' && parsed.delta?.type === 'text_delta' && typeof parsed.delta.text === 'string') {
    state.streamed += parsed.delta.text;
    return parsed.delta.text;
  }
  if (parsed?.type === 'assistant' && Array.isArray(parsed.message?.content)) {
    const chunk = parsed.message.content
      .filter((item) => item?.type === 'text' && typeof item.text === 'string')
      .map((item) => item.text)
      .join('');
    if (chunk && !state.streamed) {
      state.assistantFallback = chunk;
    }
  }
  if (parsed?.type === 'result') {
    if (parsed.is_error) {
      state.error = cleanString(parsed.result || parsed.error) || 'claude returned an error.';
    } else if (typeof parsed.result === 'string' && parsed.result) {
      state.finalText = parsed.result;
    }
  }
  return '';
}

function parsePiStreamLine(line, state) {
  const trimmed = line.trim();
  if (!trimmed || trimmed[0] !== '{') return '';
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return '';
  }

  if (parsed?.type === 'message_update') {
    const evt = parsed.assistantMessageEvent;
    if (evt?.type === 'text_delta' && typeof evt.delta === 'string') {
      state.streamed += evt.delta;
      return evt.delta;
    }
  }
  if (parsed?.type === 'message_end' && parsed.message?.role === 'assistant') {
    if (parsed.message.stopReason === 'error' && parsed.message.errorMessage) {
      state.error = cleanString(parsed.message.errorMessage);
    } else if (Array.isArray(parsed.message.content)) {
      const full = parsed.message.content
        .filter((item) => item?.type === 'text' && typeof item.text === 'string')
        .map((item) => item.text)
        .join('');
      if (full) state.finalText = full;
    }
  }
  if (parsed?.type === 'error' || parsed?.error) {
    const errText = cleanString(parsed?.message || parsed?.error?.message || parsed?.error);
    if (errText) state.error = errText;
  }
  return '';
}

function parseHermesStreamLine(line, state) {
  const trimmed = line.trim();
  if (!trimmed || trimmed[0] !== '{') return '';
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return '';
  }

  if (typeof parsed?.delta === 'string' && parsed.delta && (parsed.type === 'delta' || parsed.type === 'text_delta' || parsed.type === 'content_delta')) {
    state.streamed += parsed.delta;
    return parsed.delta;
  }
  if (typeof parsed?.text === 'string' && parsed.text && parsed.type === 'assistant') {
    if (!state.streamed) state.assistantFallback = parsed.text;
  }
  if (parsed?.type === 'result') {
    if (parsed.exit_code && parsed.exit_code !== 0) {
      state.error = cleanString(parsed.error) || `hermes exited with code ${parsed.exit_code}`;
    } else if (typeof parsed.text === 'string' && parsed.text) {
      state.finalText = parsed.text;
    }
  }
  return '';
}

function modelHasBuiltInEffort(model) {
  const value = cleanString(model).toLowerCase();
  if (!value) return false;
  return (
    /(?:^|[-_(\s])(minimal|low|medium|high|xhigh|max)(?:$|[)\s])/.test(value) ||
    /(?:低|中|高|极高)(?:$|[)\s])/.test(value)
  );
}

// Persistent worker pools for CLIs that support NDJSON stdio (agy / claude):
// 1) standbyWorkers: pre-warmed blank processes ready for Turn 1 of a new paper/task.
// 2) sessionWorkers: long-lived per-paper conversation processes kept alive across
//    turns so follow-up questions reuse the exact same process & KV cache (sending
//    only the incremental new user message instead of respawning or resending the paper).
const STANDBY_IDLE_TTL_MS = 5 * 60 * 1000;
const SESSION_IDLE_TTL_MS = 10 * 60 * 1000;
const MAX_SESSION_WORKERS = 3;
const standbyWorkers = new Map();
const sessionWorkers = new Map();
const activeWorkers = new Set();
const streamJsonUnsupportedKeys = new Set();
let exitCleanupRegistered = false;

function registerExitCleanup() {
  if (exitCleanupRegistered) return;
  exitCleanupRegistered = true;
  process.once('exit', () => {
    disposeStandbyWorkers();
  });
}

function disposeStandbyWorker(worker) {
  if (!worker) return;
  if (worker.idleTimer) {
    clearTimeout(worker.idleTimer);
    worker.idleTimer = null;
  }
  if (!worker.exited && worker.child) {
    try {
      worker.child.kill('SIGTERM');
    } catch {}
  }
}

const codexAppServers = new Map();
const codexAppServerUnsupported = new Set();

function disposeStandbyWorkers() {
  for (const worker of standbyWorkers.values()) {
    disposeStandbyWorker(worker);
  }
  standbyWorkers.clear();
  for (const worker of sessionWorkers.values()) {
    disposeStandbyWorker(worker);
  }
  sessionWorkers.clear();
  for (const worker of activeWorkers) disposeStandbyWorker(worker);
  activeWorkers.clear();
  for (const server of codexAppServers.values()) server.dispose();
  codexAppServers.clear();
}

function buildStreamJsonWorkerConfig(kind, executable, model, effort, timeoutMs) {
  const effectiveEffort = modelHasBuiltInEffort(model) ? '' : effort;
  if (kind === 'agy') {
    const args = [
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--sandbox',
      '--disable-slash-commands',
      '--print-timeout', `${Math.ceil(timeoutMs / 1000)}s`,
    ];
    if (model) args.push('--model', model);
    if (effectiveEffort) args.push('--effort', effectiveEffort);
    return {
      key: `agy::${executable}::${model}::${effectiveEffort}`,
      args,
      parser: parseAgyStreamLine,
      formatUserMessage: (prompt) => JSON.stringify({ event: 'user', message: { content: prompt } }),
      isTurnDone: (line) => {
        try {
          const parsed = JSON.parse(line);
          return parsed?.event === 'result';
        } catch {
          return false;
        }
      },
    };
  }
  if (kind === 'claude') {
    const args = [
      '-p',
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--verbose',
      '--restricted',
      '--permission-mode', 'dontAsk',
      '--permission-prompts', 'none',
    ];
    if (model) args.push('--model', model);
    if (effectiveEffort) args.push('--effort', effectiveEffort);
    return {
      key: `claude::${executable}::${model}::${effectiveEffort}`,
      args,
      parser: parseClaudeStreamLine,
      formatUserMessage: (prompt) =>
        JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } }),
      isTurnDone: (line) => {
        try {
          const parsed = JSON.parse(line);
          return parsed?.type === 'result';
        } catch {
          return false;
        }
      },
    };
  }
  return null;
}

function spawnStandbyWorker(kind, executable, workerConfig) {
  registerExitCleanup();
  const child = spawnCli(executable, workerConfig.args, {
    cwd: os.tmpdir(),
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const worker = {
    key: workerConfig.key,
    kind,
    child,
    exited: false,
    stderr: '',
    buffer: '',
    activeTurn: null,
    idleTimer: null,
  };

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    worker.buffer += chunk;
    const lines = worker.buffer.split(/\r?\n/);
    worker.buffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const turn = worker.activeTurn;
      if (!turn) continue;
      const delta = workerConfig.parser(line, turn.state);
      if (delta && turn.onDelta) turn.onDelta(delta);
      if (workerConfig.isTurnDone(line)) {
        turn.complete();
      }
    }
  });

  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    worker.stderr = (worker.stderr + chunk).slice(-2000);
  });

  const handleExit = (err) => {
    worker.exited = true;
    if (standbyWorkers.get(worker.key) === worker) {
      standbyWorkers.delete(worker.key);
    }
    if (worker.sessionKey && sessionWorkers.get(worker.sessionKey) === worker) {
      sessionWorkers.delete(worker.sessionKey);
    }
    if (worker.idleTimer) {
      clearTimeout(worker.idleTimer);
      worker.idleTimer = null;
    }
    if (worker.activeTurn) {
      worker.activeTurn.fail(err || new Error(cleanString(worker.stderr) || `${kind} worker exited unexpectedly`));
    }
  };

  child.stdin.on('error', error => {
    if (worker.activeTurn) worker.activeTurn.fail(error);
    disposeStandbyWorker(worker);
  });
  child.on('error', (error) => handleExit(error));
  child.on('close', () => handleExit(null));

  worker.idleTimer = setTimeout(() => {
    if (standbyWorkers.get(worker.key) === worker) {
      standbyWorkers.delete(worker.key);
    }
    disposeStandbyWorker(worker);
  }, STANDBY_IDLE_TTL_MS);
  if (typeof worker.idleTimer.unref === 'function') {
    worker.idleTimer.unref();
  }

  return worker;
}

function prewarmStandbyWorker(kind, executable, workerConfig) {
  if (!workerConfig) return;
  const existing = standbyWorkers.get(workerConfig.key);
  if (existing && !existing.exited) return;
  // Cap pool size to 2 warm workers total to keep memory light.
  while (standbyWorkers.size >= 2) {
    const oldestKey = standbyWorkers.keys().next().value;
    if (!oldestKey) break;
    const oldest = standbyWorkers.get(oldestKey);
    standbyWorkers.delete(oldestKey);
    disposeStandbyWorker(oldest);
  }
  try {
    const worker = spawnStandbyWorker(kind, executable, workerConfig);
    standbyWorkers.set(workerConfig.key, worker);
  } catch {
    // Pre-warming is best-effort; ignore failures.
  }
}

function sendTurnToWorker(worker, config, prompt, { timeoutMs, onDelta, signal, onUsage }) {
  const state = { streamed: '', finalText: '', assistantFallback: '', error: '' };
  return new Promise((resolve, reject) => {
    const cancel = () => done(abortError());
    const timer = setTimeout(() => {
      done(new Error('本地 CLI「' + worker.kind + '」调用超时（' + Math.round(timeoutMs / 1000) + ' 秒）。'));
    }, timeoutMs);

    function done(error, text) {
      if (!worker.activeTurn) return;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      worker.activeTurn = null;
      if (error) reject(error);
      else resolve(text);
    }

    worker.activeTurn = {
      state, onDelta,
      complete() {
        if (state.error) return done(new Error(worker.kind + ': ' + state.error));
        const text = (state.finalText || state.streamed || state.assistantFallback).trim();
        if (!text) return done(new Error(cleanString(worker.stderr) || worker.kind + ' returned empty response'));
        if (!state.streamed) onDelta?.(text);
        if (state.usage) onUsage?.(state.usage);
        done(null, text);
      },
      fail(error) {
        // Only a known flag incompatibility before the first output can use
        // the one-shot fallback. An interrupted response must never be replayed.
        if (!state.streamed && /(?:unknown|unrecognized|not defined|unexpected|unsupported|invalid flag).*input-format|input-format.*(?:not supported|unknown)/i.test(worker.stderr)) {
          error.code = 'UNSUPPORTED_CLI_PROTOCOL';
        }
        done(error);
      },
    };
    if (signal?.aborted) return cancel();
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      worker.child.stdin.write(config.formatUserMessage(prompt) + '\n', 'utf8');
    } catch (error) { done(error); }
  });
}

function storeSessionWorker(key, worker) {
  const old = sessionWorkers.get(key);
  if (old) {
    sessionWorkers.delete(key);
    disposeStandbyWorker(old);
  }
  if (sessionWorkers.size >= MAX_SESSION_WORKERS) {
    const oldestKey = sessionWorkers.keys().next().value;
    disposeStandbyWorker(sessionWorkers.get(oldestKey));
    sessionWorkers.delete(oldestKey);
  }
  worker.sessionKey = key;
  sessionWorkers.set(key, worker);
  worker.idleTimer = setTimeout(() => {
    if (sessionWorkers.get(key) === worker) sessionWorkers.delete(key);
    disposeStandbyWorker(worker);
  }, SESSION_IDLE_TTL_MS);
  worker.idleTimer.unref?.();
}

async function runViaWorker(kind, executable, config, options) {
  const { sessionKey, messageCount, messageId, previousId, fullPrompt, incrementalPrompt } = options;
  const key = sessionKey && config.key + '::' + sessionKey;
  const cached = key && sessionWorkers.get(key);
  // The pool contains idle workers only. A concurrent request cannot kill or
  // accidentally acquire a worker that is already streaming another answer.
  if (cached) sessionWorkers.delete(key);
  const reuse = cached && !cached.exited && incrementalPrompt &&
    messageCount === cached.turnMessageCount + 2 && (!cached.messageId || previousId === cached.messageId);
  if (cached && !reuse) disposeStandbyWorker(cached);
  let worker = reuse ? cached : standbyWorkers.get(config.key);
  if (!reuse) standbyWorkers.delete(config.key);
  if (!worker || worker.exited) worker = spawnStandbyWorker(kind, executable, config);
  clearTimeout(worker.idleTimer);
  worker.idleTimer = null;
  activeWorkers.add(worker);
  try {
    const text = await sendTurnToWorker(worker, config, reuse ? incrementalPrompt : fullPrompt, options);
    if (key && !worker.exited) {
      worker.turnMessageCount = messageCount;
      worker.messageId = messageId;
      storeSessionWorker(key, worker);
    } else disposeStandbyWorker(worker);
    if (!reuse && options.prewarm) prewarmStandbyWorker(kind, executable, config);
    return text;
  } catch (error) {
    disposeStandbyWorker(worker);
    throw error;
  } finally {
    activeWorkers.delete(worker);
  }
}

function buildCodexExecArgs(model, effort, testMode = false) {
  const effectiveEffort = modelHasBuiltInEffort(model) ? '' : (testMode ? 'low' : effort);
  const args = [
    'exec',
    '--skip-git-repo-check',
    '--sandbox', 'read-only',
    '--ephemeral',
    '--web-search', 'disabled',
    '--no-read-memories',
    '--no-subagents',
    '--reasoning-summary', 'none',
    '--color', 'never',
  ];
  if (model) args.push('--model', model);
  if (effectiveEffort) args.push('--effort', effectiveEffort);
  if (testMode) args.push('--verbosity', 'low');
  args.push('-');
  return args;
}

function getOrStartCodexAppServer(executable) {
  const existing = codexAppServers.get(executable);
  if (existing) return existing;
  registerExitCleanup();
  const child = spawnCli(executable, ['app-server'], {
    cwd: os.tmpdir(),
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const server = createCodexServer(child, () => {
    if (codexAppServers.get(executable) === server) codexAppServers.delete(executable);
  });
  codexAppServers.set(executable, server);
  return server;
}

function prewarmLocalCli(options) {
  const kind = normalizeCliKind(options?.cliKind);
  const executable = resolveCliExecutable(kind, options?.cliPath);
  if (!executable) return;
  const model = cleanString(options?.model);
  if (kind === 'codex') {
    if (codexAppServerUnsupported.has(executable)) return;
    try { getOrStartCodexAppServer(executable).prewarm(model); } catch {}
    return;
  }
  if (kind !== 'agy' && kind !== 'claude') return;
  if (streamJsonUnsupportedKeys.has(kind + '::' + executable)) return;
  const effort = resolveCliReasoningEffort({ ...options, apiMode: 'local_cli', cliKind: kind, model });
  const config = buildStreamJsonWorkerConfig(kind, executable, model, effort, DEFAULT_CLI_TIMEOUT_MS);
  if (config && ![...activeWorkers].some(worker => worker.key === config.key)) {
    prewarmStandbyWorker(kind, executable, config);
  }
}

async function runLocalCliChat(options, messages, extra = {}) {
  if (extra.signal?.aborted) throw abortError();
  const kind = normalizeCliKind(options?.cliKind);
  const executable = resolveCliExecutable(kind, options?.cliPath);
  if (!executable) {
    throw new Error(`未检测到本地 CLI「${kind}」，请先安装或在设置中填写可执行文件路径。`);
  }

  const prompt = messagesToCliPrompt(messages);
  if (!prompt) {
    throw new Error('Empty prompt sent to local CLI.');
  }

  const testMode = Boolean(extra?.testMode);
  const model = cleanString(options?.model);
  const normalEffort = resolveCliReasoningEffort({ ...options, apiMode: 'local_cli', cliKind: kind, model });
  const effort = testMode ? (modelHasBuiltInEffort(model) ? '' : 'low') : normalEffort;
  const timeoutMs = Number.isFinite(extra?.timeoutMs) && extra.timeoutMs > 0
    ? Math.max(5_000, Math.trunc(extra.timeoutMs))
    : DEFAULT_CLI_TIMEOUT_MS;
  const onDelta = typeof extra?.onDelta === 'function' ? extra.onDelta : null;
  const onThinkingDelta = typeof extra?.onThinkingDelta === 'function' ? extra.onThinkingDelta : null;

  const sessionKey = cleanString(extra?.sessionKey);
  const messageCount = Number.isFinite(extra?.messageCount) ? extra.messageCount : 0;
  const incrementalPrompt = Array.isArray(extra?.incrementalMessages) && extra.incrementalMessages.length > 0
    ? messagesToCliPrompt(extra.incrementalMessages)
    : '';

  const images = (messages.at(-1)?.attachments ?? [])
    .filter(item => item?.kind === 'image' || item?.kind === 'screenshot')
    .map(item => item.dataUrl);
  const binary = images.length > 0;
  if (binary && (kind !== 'codex' || images.some(url =>
    typeof url !== 'string' || !/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(url)))) {
    throw new Error('当前本地 CLI 接口不能传送这张图片。请使用 Codex 或支持图片的 API，或改为引用文字。');
  }

  const turn = {
    model, effort, sessionKey, incrementalPrompt, messageCount, fullPrompt: prompt, images,
    messageId: extra.messageId, previousId: extra.previousId, reading: Boolean(extra.documentQa || testMode),
    timeoutMs, onDelta, signal: extra.signal, onUsage: extra.onUsage,
    // Only a reader that opted into warm-up may reserve another process.
    prewarm: options.prewarmCli === true && !options.cliPath?.trim() &&
      Boolean(extra.documentQa) && kind === 'agy' && !testMode,
  };
  const asResult = text => ({ text, kind, executable, id: crypto.randomUUID() });
  if (kind === 'codex' && !codexAppServerUnsupported.has(executable)) {
    try {
      return asResult(await getOrStartCodexAppServer(executable).run(turn));
    } catch (error) {
      if (error.code !== 'UNSUPPORTED_CLI_PROTOCOL' || extra.signal?.aborted) throw error;
      codexAppServerUnsupported.add(executable);
    }
  }
  if (binary) throw new Error('当前 Codex 版本无法传送图片，请升级 CLI 或改为引用文字。');

  const streamSupportKey = kind + '::' + executable;
  const normalConfig = buildStreamJsonWorkerConfig(kind, executable, model, normalEffort, DEFAULT_CLI_TIMEOUT_MS);
  if (normalConfig && !streamJsonUnsupportedKeys.has(streamSupportKey)) {
    const activeConfig = testMode && !standbyWorkers.has(normalConfig.key)
      ? buildStreamJsonWorkerConfig(kind, executable, model, effort, timeoutMs)
      : normalConfig;
    try {
      const text = await runViaWorker(kind, executable, activeConfig, turn);
      return asResult(text);
    } catch (error) {
      if (error.code !== 'UNSUPPORTED_CLI_PROTOCOL' || extra.signal?.aborted) throw error;
      streamJsonUnsupportedKeys.add(streamSupportKey);
    }
  }

  let tempDir = '';
  let useStdin = false;
  let args = [];
  let parser = null;

  try {
    if (kind === 'agy') {
      args = [
        '--output-format', 'stream-json',
        '--sandbox',
        '--disable-slash-commands',
        '--print-timeout', `${Math.ceil(timeoutMs / 1000)}s`,
      ];
      if (model) args.push('--model', model);
      if (effort) args.push('--effort', effort);

      if (shouldUseAgyPromptFile(prompt, executable)) {
        tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'readex-cli-'));
        const promptFile = path.join(tempDir, 'prompt.txt');
        await fsp.writeFile(promptFile, prompt, 'utf8');
        args.push('--add-dir', tempDir);
        args.push(
          `-p=Read the file ${promptFile} carefully and follow every instruction inside it exactly. Do not edit any files or run shell commands. Output only the requested final response.`,
        );
      } else {
        args.push(`-p=${prompt}`);
      }
      parser = parseAgyStreamLine;
    } else if (kind === 'claude') {
      args = [
        '-p',
        '--output-format', 'stream-json',
        '--verbose',
        '--restricted',
        '--permission-mode', 'dontAsk',
        '--permission-prompts', 'none',
      ];
      if (model) args.push('--model', model);
      if (effort) args.push('--effort', effort);
      useStdin = true;
      parser = parseClaudeStreamLine;
    } else if (kind === 'pi') {
      args = [
        '-p',
        '--no-session',
        '--no-tools',
        '--no-mcp',
        '--no-skills',
        '--no-context-files',
        '--mode', 'json',
      ];
      if (model) args.push('--model', model);
      if (effort) args.push('--thinking', effort);
      useStdin = true;
      parser = parsePiStreamLine;
    } else if (kind === 'hermes') {
      args = [
        'chat',
        '--query-file', '-',
        '--oneshot',
        '-Q',
        '--format', 'stream-json',
      ];
      if (model) args.push('-m', model);
      if (effort) args.push('--reasoning', effort);
      useStdin = true;
      parser = parseHermesStreamLine;
    } else if (kind === 'opencode') {
      args = ['run', '--archived'];
      if (model) args.push('--model', model);
      useStdin = true;
      parser = null;
    } else {
      // codex exec read-only ephemeral mode, prompt read from stdin
      args = buildCodexExecArgs(model, effort, testMode);
      useStdin = true;
      parser = null;
    }

    const workDir = tempDir || os.tmpdir();
    const state = { streamed: '', finalText: '', assistantFallback: '', error: '' };

    if (extra.signal?.aborted) throw abortError();
    const resultText = await new Promise((resolve, reject) => {
      const child = spawnCli(executable, args, {
        cwd: workDir,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let stdoutBuffer = '';
      let rawStdout = '';
      let stderrText = '';
      let settled = false;

      const finish = (err, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        extra.signal?.removeEventListener('abort', cancel);
        if (err) reject(err);
        else resolve(value);
      };

      const timer = setTimeout(() => {
        try {
          child.kill('SIGTERM');
        } catch {
          // Ignore kill failure.
        }
        finish(new Error(`本地 CLI「${kind}」调用超时（${Math.round(timeoutMs / 1000)} 秒）。`));
      }, timeoutMs);

      function cancel() {
        try { child.kill('SIGTERM'); } catch {}
        finish(abortError());
      }
      extra.signal?.addEventListener('abort', cancel, { once: true });
      child.stdin.on('error', error => finish(error));
      child.on('error', (error) => {
        finish(new Error(`无法启动本地 CLI「${kind}」: ${error.message}`));
      });

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        if (settled) return;
        rawStdout += chunk;
        if (!parser) {
          state.streamed += chunk;
          if (onDelta && chunk) onDelta(chunk);
          return;
        }
        stdoutBuffer += chunk;
        const lines = stdoutBuffer.split(/\r?\n/);
        stdoutBuffer = lines.pop() ?? '';
        for (const line of lines) {
          const delta = parser(line, state);
          if (delta && onDelta) onDelta(delta);
        }
      });

      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk) => {
        stderrText += chunk;
      });

      child.on('close', (code) => {
        if (settled) return;
        if (parser && stdoutBuffer.trim()) {
          const delta = parser(stdoutBuffer, state);
          if (delta && onDelta) onDelta(delta);
        }
        if (state.error) {
          finish(new Error(`${kind}: ${state.error}`));
          return;
        }
        const combined = (state.finalText || state.streamed || state.assistantFallback || (parser ? '' : rawStdout)).trim();
        if (code !== 0 && !combined) {
          const hint = cleanString(stderrText).slice(0, 360) || `exit code ${code}`;
          finish(new Error(`本地 CLI「${kind}」执行失败：${hint}`));
          return;
        }
        if (!combined) {
          const hint = cleanString(stderrText).slice(0, 240);
          finish(new Error(hint ? `本地 CLI「${kind}」未返回内容：${hint}` : `本地 CLI「${kind}」未返回内容。`));
          return;
        }
        if (!state.streamed && onDelta) {
          onDelta(combined);
        }
        if (state.usage) extra.onUsage?.(state.usage);
        if (onThinkingDelta) {
          // Reserved for future CLI reasoning channels.
        }
        finish(null, combined);
      });

      if (useStdin) {
        child.stdin.write(prompt, 'utf8');
      }
      child.stdin.end();
    });

    return {
      text: resultText,
      kind,
      executable,
      id: crypto.randomUUID(),
    };
  } finally {
    if (tempDir) {
      await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

function listCodexModelsFromLocalCache() {
  const codexHome = cleanString(process.env.CODEX_HOME) || path.join(os.homedir(), '.codex');
  const models = [];
  const byId = new Map();
  const pushModel = (id, ownedBy, reasoning) => {
    const normalized = cleanString(id);
    if (!normalized) return;
    const existing = byId.get(normalized);
    if (existing) {
      if (reasoning && !existing.reasoning) {
        existing.reasoning = reasoning;
      }
      return;
    }
    const item = {
      id: normalized,
      ...(ownedBy ? { ownedBy } : {}),
      ...(reasoning ? { reasoning } : {}),
    };
    byId.set(normalized, item);
    models.push(item);
  };

  // 1. Read active default model from ~/.codex/config.toml if present.
  try {
    const configPath = path.join(codexHome, 'config.toml');
    if (fs.existsSync(configPath)) {
      const toml = fs.readFileSync(configPath, 'utf8');
      const match = toml.match(/^\s*model\s*=\s*["']([^"']+)["']/m);
      if (match?.[1]) {
        pushModel(match[1], 'Codex default');
      }
    }
  } catch {
    // Ignore unreadable config.toml.
  }

  // 2. Read real cached models from ~/.codex/models_cache.json if present.
  try {
    const cachePath = path.join(codexHome, 'models_cache.json');
    if (fs.existsSync(cachePath)) {
      const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      const rawList = Array.isArray(parsed?.models)
        ? parsed.models
        : Array.isArray(parsed)
          ? parsed
          : [];
      for (const entry of rawList) {
        if (!entry || typeof entry !== 'object') continue;
        if (cleanString(entry.visibility).toLowerCase() === 'hide') continue;
        const id = cleanString(entry.slug || entry.id || entry.model);
        const label = cleanString(entry.display_name || entry.description || '');
        const reasoning = extractCodexModelReasoningMeta(entry);
        if (id) pushModel(id, label || 'Codex', reasoning);
      }
    }
  } catch {
    // Ignore unreadable or malformed models_cache.json.
  }

  // 3. Curated fallback if Codex hasn't written a local cache yet.
  if (models.length === 0) {
    for (const [id, label] of [
      ['gpt-5.4', 'Codex'],
      ['gpt-5.3-codex', 'Codex'],
      ['gpt-5.2-codex', 'Codex'],
      ['gpt-5.1-codex-mini', 'Codex'],
      ['o3', 'Codex'],
      ['o4-mini', 'Codex'],
    ]) {
      pushModel(id, label);
    }
  }

  return models;
}

async function listLocalCliModels(options) {
  const kind = normalizeCliKind(options?.cliKind);
  const executable = resolveCliExecutable(kind, options?.cliPath);
  if (!executable) {
    throw new Error(`未检测到本地 CLI「${kind}」，请先安装或在设置中填写可执行文件路径。`);
  }

  if (kind === 'claude') {
    return {
      endpoint: executable,
      models: [
        { id: 'sonnet', ownedBy: 'Claude Sonnet (alias)' },
        { id: 'opus', ownedBy: 'Claude Opus (alias)' },
        { id: 'fable', ownedBy: 'Claude Fable (alias)' },
      ],
    };
  }

  if (kind === 'codex') {
    const models = listCodexModelsFromLocalCache();
    return {
      endpoint: executable,
      models,
    };
  }

  if (kind === 'hermes') {
    throw new Error('hermes 暂不支持 CLI 拉取模型列表，留空即跟随默认或在输入框手填（如 anthropic/claude-sonnet-4）。');
  }

  const listArgs =
    kind === 'pi' ? ['--list-models'] : kind === 'opencode' ? ['models'] : ['models'];

  const output = await new Promise((resolve, reject) => {
    const child = spawnCli(executable, listArgs, {
      cwd: os.tmpdir(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(val);
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore.
      }
      finish(new Error(`读取 ${kind} 模型列表超时（20 秒）。`));
    }, 20_000);

    child.on('error', (error) => finish(new Error(`无法启动 ${kind}: ${error.message}`)));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (code) => {
      if (code !== 0 && !stdout.trim()) {
        finish(new Error(cleanString(stderr) || `${kind} models exited with code ${code}`));
        return;
      }
      finish(null, stdout);
    });
  });

  const models = [];
  const seen = new Set();
  for (const rawLine of String(output).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^fetching\b/i.test(line) || /^available\b/i.test(line) || /^warning\b/i.test(line)) {
      continue;
    }
    if (kind === 'pi') {
      if (/^provider\s+model\b/i.test(line)) continue;
      const cols = line.split(/\s+/).filter(Boolean);
      if (cols.length < 2) continue;
      const id = `${cols[0]}/${cols[1]}`;
      const key = id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const ctx = cols[2] ? `${cols[2]} ctx` : undefined;
      models.push({ id, ownedBy: ctx });
      continue;
    }
    if (kind === 'opencode') {
      const id = line.split(/\s+/)[0];
      const key = id.toLowerCase();
      if (!id || seen.has(key) || !/^[a-z0-9._-]+(?:\/[a-z0-9._:-]+)+$/i.test(id)) continue;
      seen.add(key);
      models.push({ id });
      continue;
    }
    const tabParts = line.split('\t').map((s) => s.trim()).filter(Boolean);
    const id = tabParts.length >= 1 ? tabParts[0].split(/\s+/)[0] : '';
    const key = id.toLowerCase();
    if (!id || seen.has(key) || !/^[a-z0-9][a-z0-9._:-]*$/i.test(id)) continue;
    seen.add(key);
    const rawLabel = tabParts.length >= 2 ? tabParts.slice(1).join(' ') : '';
    const idNorm = id.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const labelNorm = rawLabel.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const label = rawLabel && labelNorm !== idNorm && !labelNorm.includes(idNorm) && !idNorm.includes(labelNorm)
      ? rawLabel
      : undefined;
    models.push({ id, ...(label ? { ownedBy: label } : {}) });
  }

  return {
    endpoint: executable,
    models,
  };
}

module.exports = {
  buildCodexExecArgs,
  buildWindowsCmdCommandLine,
  detectLocalCliTools,
  disposeStandbyWorkers,
  escapeWindowsCmdArg,
  isLocalCliOptions,
  isWindowsCmdShim,
  listLocalCliModels,
  messagesToCliPrompt,
  modelHasBuiltInEffort,
  normalizeCliKind,
  prewarmLocalCli,
  resolveCliExecutable,
  runLocalCliChat,
  shouldUseAgyPromptFile,
};
