function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

const VALID_EFFORT_LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
const VALID_EFFORT_SET = new Set(VALID_EFFORT_LEVELS);
const VALID_REASONING_MODES = new Set(['auto', 'none', 'toggle', 'levels']);

function modelHasBuiltInEffort(model) {
  const value = cleanString(model).toLowerCase();
  if (!value) return false;
  if (/(?:^|[-_(\s])(minimal|low|medium|high|xhigh)(?:$|[)\s])/.test(value)) {
    return true;
  }
  if (/(?:低|中|高|极高|最高)(?:$|[)\s])/.test(value)) {
    return true;
  }
  // Treat trailing "-max" as a built-in effort only when it isn't a model tier name like qwen4-max / qwen-max
  const baseName = extractModelBaseName(value);
  if (
    /(?:^|[-_(\s])max(?:$|[)\s])/.test(value) &&
    !/^(?:qwen|ernie|step|doubao|yi|spark|hunyuan|abab|baichuan|glm)/.test(baseName)
  ) {
    return true;
  }
  return false;
}

function normalizeEffortLevel(value) {
  const raw = cleanString(typeof value === 'object' && value !== null ? value.effort || value.level || value.id : value).toLowerCase();
  return VALID_EFFORT_SET.has(raw) ? raw : '';
}

function normalizeEffortLevelsList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const levels = [];
  for (const item of rawList) {
    const level = normalizeEffortLevel(item);
    if (!level || seen.has(level)) continue;
    seen.add(level);
    levels.push(level);
  }
  return VALID_EFFORT_LEVELS.filter((level) => seen.has(level));
}

function extractOpenAiModelReasoningMeta(rawItem) {
  if (!rawItem || typeof rawItem !== 'object') return undefined;

  const explicitLevels = normalizeEffortLevelsList(
    rawItem.supported_reasoning_levels ||
      rawItem.reasoning_efforts ||
      rawItem.supported_efforts ||
      rawItem.reasoning?.supported_efforts,
  );
  if (explicitLevels.length > 0) {
    return {
      supportsReasoning: true,
      supportedEfforts: explicitLevels,
      protocol: 'openai_effort',
    };
  }

  if (Array.isArray(rawItem.supported_parameters) && rawItem.supported_parameters.length > 0) {
    const params = new Set(
      rawItem.supported_parameters
        .map((p) => cleanString(p).toLowerCase())
        .filter(Boolean),
    );
    const hasReasoningParam =
      params.has('reasoning') ||
      params.has('include_reasoning') ||
      params.has('reasoning_effort');
    if (hasReasoningParam) {
      return { supportsReasoning: true };
    }
    return { supportsReasoning: false };
  }

  if (typeof rawItem.supports_reasoning === 'boolean') {
    return { supportsReasoning: rawItem.supports_reasoning };
  }
  if (typeof rawItem.supports_thinking === 'boolean') {
    return {
      supportsReasoning: rawItem.supports_thinking,
      ...(rawItem.supports_thinking ? { protocol: 'thinking_toggle' } : {}),
    };
  }

  return undefined;
}

function extractCodexModelReasoningMeta(rawEntry) {
  if (!rawEntry || typeof rawEntry !== 'object') return undefined;
  const levels = normalizeEffortLevelsList(rawEntry.supported_reasoning_levels);
  if (levels.length > 0) {
    return {
      supportsReasoning: true,
      supportedEfforts: levels,
      protocol: 'openai_effort',
    };
  }
  const defaultLevel = normalizeEffortLevel(rawEntry.default_reasoning_level);
  if (defaultLevel) {
    return {
      supportsReasoning: true,
      supportedEfforts: ['low', 'medium', 'high', ...(defaultLevel === 'xhigh' ? ['xhigh'] : [])],
      protocol: 'openai_effort',
    };
  }
  return undefined;
}

function extractModelBaseName(model) {
  const lower = cleanString(model).toLowerCase();
  if (!lower) return '';
  const slashIdx = lower.lastIndexOf('/');
  const afterSlash = slashIdx >= 0 ? lower.slice(slashIdx + 1) : lower;
  const colonIdx = afterSlash.indexOf(':');
  return colonIdx >= 0 ? afterSlash.slice(0, colonIdx) : afterSlash;
}

function extractHost(baseUrl) {
  const trimmed = cleanString(baseUrl);
  if (!trimmed) return '';
  try {
    return new URL(trimmed).hostname.toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

function inferVendorModelRule(model, baseUrl, apiMode, cliKind) {
  const name = extractModelBaseName(model);
  const host = extractHost(baseUrl);

  if (!name) {
    if (apiMode === 'local_cli') {
      return {
        mode: 'levels',
        levels: ['low', 'medium', 'high', 'xhigh'],
        protocol: 'openai_effort',
        source: 'rule',
      };
    }
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
      source: 'fallback',
    };
  }

  // Zhipu GLM
  if (/^glm[-_]/.test(name) || host.includes('bigmodel.cn') || host.endsWith('z.ai')) {
    // GLM-5.3 / GLM-5.3-Flash / GLM-5.4+: always-on thinking, supports low / high / max (never disabled)
    if (/^glm-(?:5\.[3-9]|[6-9](?:\b|[-.]))/.test(name)) {
      return {
        mode: 'levels',
        levels: ['low', 'high', 'max'],
        protocol: 'thinking_and_effort',
        source: 'rule',
      };
    }
    // GLM-5.2: supports disabling thinking + high / max reasoning_effort
    if (/^glm-5\.2(?:\b|[-.])/.test(name)) {
      return {
        mode: 'levels',
        levels: ['off', 'high', 'max'],
        protocol: 'thinking_and_effort',
        source: 'rule',
      };
    }
    // GLM-4.5 ~ 4.9, GLM-5 / 5.0 / 5.1 / 5-Turbo / 5V-Turbo, GLM-Z1: thinking toggle only
    if (
      /^glm-(?:4\.[5-9]|5(?:$|[-_](?:turbo|air|flash|plus|v)|\.0|\.1)|z1\b)/.test(name) ||
      /^glm-4\.[5-9]v/.test(name) ||
      /^glm-5v/.test(name)
    ) {
      return {
        mode: 'toggle',
        levels: ['off', 'on'],
        protocol: 'thinking_toggle',
        source: 'rule',
      };
    }
    if (/^glm-(?:3|4(?:$|[-_](?:flash|air|long|plus|0520|alltools|v)))/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
    }
  }

  // DeepSeek
  if (/^deepseek[-_]/.test(name) || host.includes('deepseek.com')) {
    if (/^deepseek-(?:reasoner|r1)/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
    }
    // DeepSeek V4 / Flash / Chat / V3: supports thinking toggle + low/high/max effort
    if (/^deepseek-(?:v4|flash|chat|v3)/.test(name)) {
      return {
        mode: 'levels',
        levels: ['off', 'low', 'high', 'max'],
        protocol: 'thinking_and_effort',
        source: 'rule',
      };
    }
    if (/^deepseek-coder/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
    }
  }

  // Moonshot / Kimi
  if (/^(?:kimi|moonshot)[-_]/.test(name) || host.includes('moonshot.') || host.includes('kimi.')) {
    // Kimi K3 / K3.1 / K3.2+: top-level reasoning_effort (low / high / max), no thinking field
    if (/^kimi-k[3-9](?:\b|[-.])/.test(name)) {
      return {
        mode: 'levels',
        levels: ['low', 'high', 'max'],
        protocol: 'openai_effort',
        source: 'rule',
      };
    }
    // Kimi K2.5 / K2.6: thinking toggle only (rejects combining thinking + reasoning_effort)
    if (/^kimi-k2\.[56]/.test(name)) {
      return {
        mode: 'toggle',
        levels: ['off', 'on'],
        protocol: 'thinking_toggle',
        source: 'rule',
      };
    }
    if (/^kimi-k2-(?:thinking|7-code)|^kimi-k2\.7-code/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
    }
    if (/^(?:moonshot-v1|kimi-k2(?:$|[-_](?:instruct|turbo|preview)))/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
    }
  }

  // ByteDance Doubao / Volcengine Ark
  if (/^doubao[-_]/.test(name) || host.includes('volces.com') || host.includes('volcengine.com')) {
    if (/^doubao-seed/.test(name)) {
      return {
        mode: 'levels',
        levels: ['off', 'minimal', 'low', 'medium', 'high'],
        protocol: 'thinking_and_effort',
        source: 'rule',
      };
    }
    if (/^doubao-1[.-]5-thinking/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
    }
    if (/^doubao-(?:1[.-]5|pro|lite)/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
    }
  }

  // OpenAI / Codex
  if (/^gpt-5(?:\.[2-9]|-codex|\.1-codex)/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gpt-5(?:\b|[-.])/.test(name)) {
    return {
      mode: 'levels',
      levels: ['minimal', 'low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^o[134](?:\b|[-.])/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gpt-(?:4o|4\.1|4-turbo|4$|4-\d|3\.5)/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  // Anthropic Claude
  if (/^claude-(?:(?:opus|sonnet)-4[.-][7-9]|5(?:\b|[-.]))/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'xhigh', 'max'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^claude-(?:opus|sonnet)-4[.-]6/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'max'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (
    /^claude-(?:3-7-sonnet|3\.7-sonnet|sonnet-4|opus-4|haiku-4-5|haiku-4\.5)/.test(name) ||
    (apiMode === 'local_cli' && cliKind === 'claude' && (name === 'sonnet' || name === 'opus'))
  ) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (
    /^claude-(?:3-5|3\.5|3-opus|3-sonnet|3-haiku)/.test(name) ||
    (apiMode === 'local_cli' && cliKind === 'claude' && (name === 'haiku' || name === 'fable'))
  ) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  // Google Gemini
  if (/^gemini-helium/.test(name)) {
    return {
      mode: 'levels',
      levels: ['minimal', 'low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-4-(?:neon|hydrogen)/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-4(?:\b|[-.])/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-3(?:\.[0-9]+)?-flash/.test(name)) {
    return {
      mode: 'levels',
      levels: ['minimal', 'low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-3(?:\b|[-.])/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-2\.5/.test(name)) {
    return {
      mode: 'levels',
      levels: ['off', 'minimal', 'low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-2\.0-flash-thinking/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
  }
  if (/^gemini-(?:1\.5|2\.0)/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  // Alibaba Qwen / DashScope
  if (/^qwq(?:\b|[-.])|^qwen3\.8-2\.4t/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
  }
  if (/^qwen(?:4(?:\b|[-.])|3\.[89](?:\b|[-.]))/.test(name)) {
    return {
      mode: 'levels',
      levels: ['off', 'low', 'medium', 'high'],
      protocol: 'enable_thinking',
      source: 'rule',
    };
  }
  if (/^qwen(?:3(?:\b|[-.])|-plus(?:\b|[-.])|-flash(?:\b|[-.]))/.test(name)) {
    return {
      mode: 'toggle',
      levels: ['off', 'on'],
      protocol: 'enable_thinking',
      source: 'rule',
    };
  }
  if (/^qwen-?(?:2\.5|2|1\.5|turbo|max|long)/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  // xAI Grok
  if (/^grok-3-mini/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^grok-4/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^grok-(?:2|3$)/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  // MiniMax
  if (/^minimax-m[3-9]/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'xhigh', 'max'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^minimax-m[12]/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
  }

  // Tencent Hunyuan / Baidu ERNIE / StepFun / Mistral / Meta Llama
  if (/^(?:magistral|hunyuan-t1|ernie-x1|step-r1)/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
  }
  if (/^hunyuan-(?:turbos|a13b)/.test(name)) {
    return {
      mode: 'toggle',
      levels: ['off', 'on'],
      protocol: 'enable_thinking',
      source: 'rule',
    };
  }
  if (/^(?:mistral|ministral|codestral|pixtral|llama-[34])/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  return {
    mode: 'levels',
    levels: ['low', 'medium', 'high', 'xhigh'],
    protocol: 'openai_effort',
    source: 'fallback',
  };
}

function inferModelReasoningCapability(options = {}) {
  const modeOverride = VALID_REASONING_MODES.has(options?.reasoningMode)
    ? options.reasoningMode
    : 'auto';
  const meta = options?.reasoningMeta && typeof options.reasoningMeta === 'object'
    ? options.reasoningMeta
    : undefined;
  const detectedLevels = normalizeEffortLevelsList(meta?.supportedEfforts);

  if (modeOverride === 'none') {
    return { mode: 'none', levels: [], protocol: 'none', source: 'override' };
  }
  if (modeOverride === 'toggle') {
    return {
      mode: 'toggle',
      levels: ['off', 'on'],
      protocol: 'thinking_toggle',
      source: 'override',
    };
  }
  if (modeOverride === 'levels') {
    return {
      mode: 'levels',
      levels: detectedLevels.length > 0 ? detectedLevels : ['low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
      source: 'override',
    };
  }

  if (modelHasBuiltInEffort(options?.model)) {
    return { mode: 'builtin', levels: [], protocol: 'none', source: 'builtin' };
  }

  if (detectedLevels.length > 0) {
    return {
      mode: 'levels',
      levels: detectedLevels,
      protocol: meta?.protocol === 'thinking_toggle' ? 'thinking_toggle' : 'openai_effort',
      source: 'detected',
    };
  }

  if (meta && meta.supportsReasoning === false) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'detected' };
  }

  if (meta && meta.supportsReasoning === true && meta.protocol === 'thinking_toggle') {
    return {
      mode: 'toggle',
      levels: ['off', 'on'],
      protocol: 'thinking_toggle',
      source: 'detected',
    };
  }

  const rule = inferVendorModelRule(
    options?.model,
    options?.baseUrl,
    options?.apiMode,
    options?.cliKind,
  );

  if (meta && meta.supportsReasoning === true && rule.mode === 'none' && !rule.fixedReasoning) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'detected',
    };
  }

  return rule;
}

function clampEffortToLevels(effort, levels) {
  const effortLevels = Array.isArray(levels)
    ? levels.filter((level) => VALID_EFFORT_SET.has(level))
    : [];
  if (effortLevels.length === 0) return effort;
  if (effortLevels.includes(effort)) return effort;
  if (effort === 'max') {
    if (effortLevels.includes('xhigh')) return 'xhigh';
    if (effortLevels.includes('high')) return 'high';
    return effortLevels[effortLevels.length - 1];
  }
  if (effort === 'xhigh') {
    if (effortLevels.includes('max')) return 'max';
    if (effortLevels.includes('high')) return 'high';
    return effortLevels[effortLevels.length - 1];
  }
  if (effort === 'minimal') {
    if (effortLevels.includes('low')) return 'low';
    return effortLevels[0];
  }
  if (effort === 'medium') {
    if (effortLevels.includes('high')) return 'high';
    if (effortLevels.includes('low')) return 'low';
    return effortLevels[0];
  }
  if (effort === 'low') {
    if (effortLevels.includes('minimal')) return 'minimal';
    return effortLevels[0];
  }
  if (effort === 'high') {
    if (effortLevels.includes('max')) return 'max';
    if (effortLevels.includes('xhigh')) return 'xhigh';
    return effortLevels[effortLevels.length - 1];
  }
  return effortLevels[0];
}

function resolveBackendReasoningPlan(options = {}) {
  const rawEffort = cleanString(options?.reasoningEffort).toLowerCase();
  if (!rawEffort || rawEffort === 'auto') {
    return { kind: 'none' };
  }

  const capability = inferModelReasoningCapability(options);
  if (capability.mode === 'none' || capability.mode === 'builtin') {
    return { kind: 'none' };
  }

  const allowsOff = Array.isArray(capability.levels) && capability.levels.includes('off');

  if (capability.protocol === 'enable_thinking') {
    if (rawEffort === 'off') {
      return { kind: 'enable_thinking', enabled: false };
    }
    if (capability.mode === 'toggle' || rawEffort === 'on') {
      return { kind: 'enable_thinking', enabled: true };
    }
    if (VALID_EFFORT_SET.has(rawEffort)) {
      return {
        kind: 'enable_thinking',
        enabled: true,
        effort: clampEffortToLevels(rawEffort, capability.levels),
      };
    }
    return { kind: 'none' };
  }

  if (capability.protocol === 'thinking_and_effort') {
    if (rawEffort === 'off') {
      return allowsOff ? { kind: 'thinking_toggle', type: 'disabled' } : { kind: 'none' };
    }
    if (rawEffort === 'on') {
      return { kind: 'thinking_toggle', type: 'enabled' };
    }
    if (VALID_EFFORT_SET.has(rawEffort)) {
      return {
        kind: 'thinking_and_effort',
        type: 'enabled',
        effort: clampEffortToLevels(rawEffort, capability.levels),
      };
    }
    return { kind: 'none' };
  }

  if (capability.mode === 'toggle' || capability.protocol === 'thinking_toggle') {
    if (rawEffort === 'off') {
      return { kind: 'thinking_toggle', type: 'disabled' };
    }
    if (rawEffort === 'on' || VALID_EFFORT_SET.has(rawEffort)) {
      return { kind: 'thinking_toggle', type: 'enabled' };
    }
    return { kind: 'none' };
  }

  if (rawEffort === 'off') {
    return allowsOff ? { kind: 'openai_effort', effort: 'none' } : { kind: 'none' };
  }
  if (rawEffort === 'on') {
    return {
      kind: 'openai_effort',
      effort: clampEffortToLevels('medium', capability.levels),
    };
  }
  if (VALID_EFFORT_SET.has(rawEffort)) {
    return {
      kind: 'openai_effort',
      effort: clampEffortToLevels(rawEffort, capability.levels),
    };
  }

  return { kind: 'none' };
}

function applyReasoningToChatBody(body, options = {}) {
  const plan = resolveBackendReasoningPlan(options);
  if (plan.kind === 'openai_effort') {
    body.reasoning_effort = plan.effort;
  } else if (plan.kind === 'thinking_toggle') {
    body.thinking = { type: plan.type };
  } else if (plan.kind === 'thinking_and_effort') {
    body.thinking = { type: plan.type };
    body.reasoning_effort = plan.effort;
  } else if (plan.kind === 'enable_thinking') {
    body.enable_thinking = plan.enabled;
    if (plan.enabled && plan.effort) {
      body.reasoning_effort = plan.effort;
    }
  }
  return body;
}

function applyReasoningToResponsesBody(body, options = {}, extra = {}) {
  const plan = resolveBackendReasoningPlan(options);
  const reasoning = {};

  if (plan.kind === 'openai_effort') {
    reasoning.effort = plan.effort;
  } else if (plan.kind === 'thinking_and_effort') {
    reasoning.effort = plan.effort;
  } else if (plan.kind === 'thinking_toggle') {
    body.thinking = { type: plan.type };
  } else if (plan.kind === 'enable_thinking') {
    body.enable_thinking = plan.enabled;
    if (plan.enabled && plan.effort) {
      reasoning.effort = plan.effort;
    }
  }

  if (['auto', 'concise', 'detailed'].includes(extra?.reasoningSummary)) {
    reasoning.summary = extra.reasoningSummary;
  }

  if (Object.keys(reasoning).length > 0) {
    body.reasoning = reasoning;
  }
  return body;
}

function resolveCliReasoningEffort(options = {}) {
  const plan = resolveBackendReasoningPlan(options);
  if (plan.kind === 'openai_effort' || plan.kind === 'thinking_and_effort') {
    return plan.effort === 'none' ? '' : plan.effort;
  }
  if (plan.kind === 'enable_thinking') {
    return plan.enabled ? (plan.effort || 'high') : '';
  }
  if (plan.kind === 'thinking_toggle') {
    return plan.type === 'enabled' ? 'high' : '';
  }
  return '';
}

module.exports = {
  VALID_EFFORT_LEVELS,
  applyReasoningToChatBody,
  applyReasoningToResponsesBody,
  extractCodexModelReasoningMeta,
  extractOpenAiModelReasoningMeta,
  inferModelReasoningCapability,
  modelHasBuiltInEffort,
  normalizeEffortLevelsList,
  resolveBackendReasoningPlan,
  resolveCliReasoningEffort,
};
