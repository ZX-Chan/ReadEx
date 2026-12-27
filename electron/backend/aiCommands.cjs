const {
  AGENT_STREAM_EVENT,
  QA_STREAM_EVENT,
  cleanString,
  completionEndpoint,
  embedTexts,
  listOpenAiModels,
  mergeOpenAiStreamChunks,
  openAiChat,
  parseJsonObject,
  pickChatThinking,
  pickChatText,
  pickStreamThinkingDelta,
  pickToolCalls,
  pickStreamTextDelta,
  readOpenAiStreamResponse,
} = require('./utils.cjs');
const {
  translateBlocksMicrosoftFree,
  translateTextMicrosoftFree,
} = require('./microsoftTranslate.cjs');
const {
  detectLocalCliTools,
  isLocalCliOptions,
  listLocalCliModels,
  prewarmLocalCli,
  runLocalCliChat,
} = require('./localCliRunner.cjs');

function wrapCliResultAsChatCompletion(result) {
  return {
    id: result.id,
    model: result.kind,
    choices: [{ message: { role: 'assistant', content: result.text } }],
  };
}

const TEST_MODEL_TIMEOUT_MS = 20_000;

const REQUEST_PAPER_CONTEXT_TOOL_NAME = 'request_paper_context';
const PAPER_SKILL_DECISION_TOOL_NAME = 'paper_skill_decision';

const REQUEST_PAPER_CONTEXT_TOOL = {
  type: 'function',
  function: {
    name: REQUEST_PAPER_CONTEXT_TOOL_NAME,
    description: 'Request summary or full-document context for specific papers already present in the ReadEx payload. In pdf-text mode, ReadEx loads PDF text extraction.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        summary: {
          type: 'string',
          description: 'Short user-facing summary of why paper context is needed.',
        },
        mode: {
          type: 'string',
          enum: ['summary', 'pdf-text'],
          description: 'Use summary for lightweight context, pdf-text when the answer requires detailed content.',
        },
        reason: {
          type: 'string',
          description: 'Concrete reason why paper context is needed for this turn.',
        },
        paperIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Paper IDs selected from the provided papers array.',
        },
      },
      required: ['summary', 'mode', 'reason', 'paperIds'],
    },
  },
};

const PAPER_SKILL_DECISION_TOOL = {
  type: 'function',
  function: {
    name: PAPER_SKILL_DECISION_TOOL_NAME,
    description: 'Decide how ReadEx should handle paper context before the main Agent answer.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['load-context', 'continue-without-context', 'ask-user-to-select-papers'],
          description: 'Use load-context when full paper content is needed before answering.',
        },
        summary: {
          type: 'string',
          description: 'Short user-facing summary of the paper-context decision. Do not mention internal tool names.',
        },
        reason: {
          type: 'string',
          description: 'Concrete reason for this decision.',
        },
        mode: {
          type: 'string',
          enum: ['summary', 'pdf-text'],
          description: 'Use pdf-text for full paper content, summary for lightweight context.',
        },
        paperIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Paper IDs selected from the provided papers array.',
        },
      },
      required: ['action', 'summary', 'reason', 'mode', 'paperIds'],
    },
  },
};

function uniqueKnownPaperIds(ids, knownPaperIds) {
  const result = [];
  const seen = new Set();

  for (const rawId of Array.isArray(ids) ? ids : []) {
    const id = typeof rawId === 'string' ? rawId.trim() : '';

    if (!id || seen.has(id) || !knownPaperIds.has(id)) {
      continue;
    }

    seen.add(id);
    result.push(id);
  }

  return result;
}

function contextRequestFromToolCall(toolCall, options) {
  if (!toolCall || toolCall.name !== REQUEST_PAPER_CONTEXT_TOOL_NAME) {
    return null;
  }

  const args = toolCall.arguments && typeof toolCall.arguments === 'object' ? toolCall.arguments : {};
  const knownPaperIds = new Set((Array.isArray(options.papers) ? options.papers : [])
    .map((paper) => (typeof paper?.id === 'string' ? paper.id.trim() : ''))
    .filter(Boolean));
  const requestedPaperIds = uniqueKnownPaperIds(args.paperIds, knownPaperIds);
  const currentPaperIds = uniqueKnownPaperIds(options.currentPaperScopeIds, knownPaperIds);
  const paperIds = requestedPaperIds.length > 0 ? requestedPaperIds : currentPaperIds;

  return {
    kind: 'context-request',
    contextRequest: {
      summary: typeof args.summary === 'string' && args.summary.trim()
        ? args.summary.trim()
        : 'Load paper context for the selected papers.',
      mode: args.mode === 'pdf-text' ? 'pdf-text' : 'summary',
      reason: typeof args.reason === 'string' && args.reason.trim()
        ? args.reason.trim()
        : 'The model requested paper context before answering.',
      paperIds,
    },
  };
}

function contextRequestFromCurrentScope(options) {
  if (options.allowContextRequest === false) {
    return null;
  }

  const knownPaperIds = new Set((Array.isArray(options.papers) ? options.papers : [])
    .map((paper) => (typeof paper?.id === 'string' ? paper.id.trim() : ''))
    .filter(Boolean));
  const paperIds = uniqueKnownPaperIds(options.currentPaperScopeIds, knownPaperIds);

  if (paperIds.length === 0) {
    return null;
  }

  return {
    kind: 'context-request',
    contextRequest: {
      summary: 'Load context for the papers selected in this turn.',
      mode: 'summary',
      reason: 'The model returned an empty message while papers were already selected, so ReadEx will load the selected paper context and retry the answer.',
      paperIds,
    },
  };
}

function paperSkillDecisionFromToolCall(toolCall, options) {
  if (!toolCall || toolCall.name !== PAPER_SKILL_DECISION_TOOL_NAME) {
    return null;
  }

  const args = toolCall.arguments && typeof toolCall.arguments === 'object' ? toolCall.arguments : {};
  const knownPaperIds = new Set((Array.isArray(options.papers) ? options.papers : [])
    .map((paper) => (typeof paper?.id === 'string' ? paper.id.trim() : ''))
    .filter(Boolean));
  const paperIds = uniqueKnownPaperIds(args.paperIds, knownPaperIds);
  const action = args.action === 'load-context' ||
    args.action === 'ask-user-to-select-papers' ||
    args.action === 'continue-without-context'
    ? args.action
    : 'continue-without-context';

  return {
    kind: 'paper-skill-decision',
    action,
    summary: typeof args.summary === 'string' && args.summary.trim()
      ? args.summary.trim()
      : 'Paper context decision completed.',
    reason: typeof args.reason === 'string' && args.reason.trim()
      ? args.reason.trim()
      : 'The model selected the next paper-context step.',
    mode: args.mode === 'pdf-text' ? 'pdf-text' : 'summary',
    paperIds,
  };
}

function parsePaperSkillDecisionOutput(data, options) {
  const thinking = pickChatThinking(data);
  const decision = pickToolCalls(data)
    .map((toolCall) => paperSkillDecisionFromToolCall(toolCall, options))
    .find(Boolean);

  if (decision) {
    return thinking ? { ...decision, thinking } : decision;
  }

  return {
    kind: 'paper-skill-decision',
    action: 'continue-without-context',
    summary: 'Paper context decision skipped.',
    reason: 'The model did not return a paper-context decision tool call.',
    mode: 'summary',
    paperIds: [],
    thinking,
  };
}

function buildPaperSkillDecisionRequest(options) {
  const systemPrompt = [
    'You are ReadEx paper context router.',
    'You must call paper_skill_decision exactly once. Do not answer the user directly.',
    'Do not mention legacy feature names, internal router names, or internal tool names in user-facing summary or reason fields.',
    'Use semantic understanding of the current request and conversation, not keyword matching.',
    'Decide whether the main Agent answer needs paper content loaded before it responds.',
    'Choose action "load-context" when the user asks for comparison, detailed analysis, methods, experiments, contributions, limitations, literature review, reading, summarization, or any task that should be grounded in paper body content.',
    'Choose action "continue-without-context" for simple library operations such as renaming titles, updating tags, classification, metadata cleanup, or ordinary chat that does not need paper body content.',
    'Choose action "ask-user-to-select-papers" only when paper content is necessary but neither currentPaperScopeIds nor relevant paperScopes identify target papers.',
    'Use currentPaperScopeIds as the default target group.',
    'Use historical paperScopes only when the conversation meaning requires papers from earlier turns, for example comparing the current group with a previous group.',
    'If action is "load-context", use mode "pdf-text" for full document context and include every paperId that should be read.',
    'paperIds must be exact IDs from papers. Never invent IDs.',
  ].join(' ');
  const messagesForPayload = (Array.isArray(options.messages) ? options.messages : []).map((message) => ({
    role: message?.role,
    content: message?.content,
    paperScopeIds: message?.paperScopeIds,
  }));
  const userPayload = {
    responseLanguage: options.responseLanguage,
    instruction: options.instruction,
    currentPaperScopeIds: options.currentPaperScopeIds,
    paperScopes: options.paperScopes,
    papers: options.papers,
    messages: messagesForPayload,
    paperSkill: {
      currentScopeMeaning: 'currentPaperScopeIds are the papers selected for the current turn',
      historicalScopeMeaning: 'paperScopes with source "history" are paper groups from earlier turns in this Agent chat',
      loadContextAction: 'When full paper content is needed, return action load-context with mode pdf-text and the target paperIds.',
      contentResolution: 'ReadEx resolves paperIds to extracted PDF text.',
    },
  };

  return {
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: JSON.stringify(userPayload) },
    ],
    requestExtras: {
      tools: [PAPER_SKILL_DECISION_TOOL],
      toolChoice: {
        type: 'function',
        function: { name: PAPER_SKILL_DECISION_TOOL_NAME },
      },
      reasoningSummary: 'auto',
    },
  };
}

function isObjectRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function stringFromObject(value, key) {
  return typeof value?.[key] === 'string' ? value[key].trim() : '';
}

function arrayFromObject(value, keys) {
  for (const key of keys) {
    if (Array.isArray(value?.[key])) {
      return value[key];
    }
  }

  return null;
}

function normalizeParsedLibraryAgentJson(parsed) {
  if (!isObjectRecord(parsed)) {
    return parsed;
  }

  if (parsed.kind === 'plan' && isObjectRecord(parsed.plan)) {
    return parsed;
  }

  if (isObjectRecord(parsed.plan)) {
    return {
      ...parsed,
      kind: 'plan',
    };
  }

  const args = isObjectRecord(parsed.arguments)
    ? parsed.arguments
    : isObjectRecord(parsed.parameters)
      ? parsed.parameters
      : parsed;
  const toolName =
    stringFromObject(parsed, 'tool') ||
    stringFromObject(parsed, 'name') ||
    stringFromObject(parsed, 'functionName') ||
    (isObjectRecord(parsed.function) ? stringFromObject(parsed.function, 'name') : '') ||
    stringFromObject(args, 'tool');
  const items = arrayFromObject(args, ['items', 'updates', 'paperUpdates', 'papers']);

  if (!toolName || !items) {
    return parsed;
  }

  return {
    kind: 'plan',
    plan: {
      tool: stringFromObject(args, 'tool') || toolName,
      summary:
        stringFromObject(args, 'summary') ||
        stringFromObject(args, 'description') ||
        stringFromObject(parsed, 'summary') ||
        stringFromObject(parsed, 'description') ||
        `${toolName} plan`,
      items,
    },
  };
}

function isLikelyToolSupportError(error) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const normalized = message.toLowerCase();

  return [
    'tool_choice',
    'tools',
    'function calling',
    'function_call',
    'strict',
    'unknown parameter',
    'unrecognized request argument',
    'unsupported parameter',
    'not support',
    'does not support',
  ].some((signal) => normalized.includes(signal));
}

function isLikelyReasoningSupportError(error) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const normalized = message.toLowerCase();

  return [
    'reasoning',
    'reasoning.summary',
    'reasoning_effort',
    'thinking',
    'unknown parameter',
    'unrecognized request argument',
    'unsupported parameter',
    'not support',
    'does not support',
  ].some((signal) => normalized.includes(signal));
}

async function openAiChatWithAgentFallback(options, messages, requestExtras, allowPaperContextTool) {
  try {
    return await openAiChat(options, messages, requestExtras);
  } catch (error) {
    const shouldRetryWithoutTools = allowPaperContextTool && isLikelyToolSupportError(error);
    const shouldRetryWithoutReasoningSummary =
      Boolean(requestExtras?.reasoningSummary) && isLikelyReasoningSupportError(error);

    if (!shouldRetryWithoutTools && !shouldRetryWithoutReasoningSummary) {
      throw error;
    }

    const nextExtras = {
      ...requestExtras,
      tools: shouldRetryWithoutTools ? undefined : requestExtras?.tools,
      toolChoice: shouldRetryWithoutTools ? undefined : requestExtras?.toolChoice,
      reasoningSummary: shouldRetryWithoutReasoningSummary ? undefined : requestExtras?.reasoningSummary,
    };

    try {
      return await openAiChat(options, messages, nextExtras);
    } catch (retryError) {
      if (nextExtras.reasoningSummary && isLikelyReasoningSupportError(retryError)) {
        return openAiChat(options, messages, {
          ...nextExtras,
          reasoningSummary: undefined,
        });
      }

      throw retryError;
    }
  }
}

function buildLibraryAgentModelRequest(options) {
  const allowPaperContextTool = options.allowContextRequest !== false &&
    Array.isArray(options.papers) &&
    options.papers.length > 0;
  const systemPrompt = [
    'You are ReadEx library agent. You may answer directly in natural language for ordinary questions.',
    'Return JSON only when you need a structured app action with kind "plan", "context-request", or "choice-request", unless you call the request_paper_context tool.',
    'For direct answers, do not wrap the answer in JSON.',
    'For plan, return one valid JSON object only, without Markdown fences, comments, trailing commas, or extra prose.',
    'The exact plan shape is {"kind":"plan","plan":{"tool":"rename|metadata|smart-tags|clean-tags|classify|delete-category","summary":"...","items":[{"paperId":"...","title":"...","description":"...","before":"...","after":"...","update":{...},"targetCategoryName":"...","targetCategoryParentName":"...","action":"delete-category","deleteCategoryId":"...","deleteCategoryName":"..."}]}}.',
    'Never use UI/function names such as rename_papers, update_paper_metadata, update_paper_tags, clean_paper_tags, or classify_papers as plan.tool. Use only rename, metadata, smart-tags, clean-tags, classify, or delete-category.',
    'For rename plans, every item must include paperId, before, after, and update.title. update.title must exactly equal after. Do not put the new paper title only in title, description, or after.',
    'For classify plans, organize papers into a CLEAN, cohesive folder hierarchy (typically 3-7 broad folders, optionally 2-level using targetCategoryParentName + targetCategoryName). DO NOT invent a unique folder name per paper or treat folders like noisy per-paper tags. DO NOT call request_paper_context; use title, abstractText, keywords, and tags already in papers. Reuse existing category names from categories when suitable. To delete obsolete/empty folders during reorganization (or when the user asks to delete folders), include items with {"action":"delete-category","deleteCategoryId":"...","deleteCategoryName":"...","title":"删除分类：..."} (paperId omitted). You may also optionally include concise tags in update.tags while keeping existing tags.',
    'When the user asks you to write notes, summaries, method comparisons, or formula derivations to import into ReadEx Notes, return {"kind":"answer","answer":"..."} formatted in clean Markdown with proper headings and LaTeX math ($...$, $$...$$, \\begin{align}...\\end{align}) — the user can save your reply directly into Notes with one click (marked automatically as LLM-generated).',
    'For simple rename rules such as prefix, suffix, or replace, do not call request_paper_context. Use the titles already provided in papers.',
    'If currentPaperScopeIds is non-empty and the user gives a write action, create exactly one plan item for each valid ID in currentPaperScopeIds unless the user explicitly says otherwise. Do not return an empty items array.',
    'Rename example: if currentPaperScopeIds is ["paper-a","paper-b"], paper-a title is "Alpha", paper-b title is "Beta", and the user says "前面加 已读", return exactly {"kind":"plan","plan":{"tool":"rename","summary":"给 2 篇选中文献标题前加“已读”。","items":[{"paperId":"paper-a","title":"重命名：Alpha","description":"Alpha -> 已读 Alpha","before":"Alpha","after":"已读 Alpha","update":{"title":"已读 Alpha"}},{"paperId":"paper-b","title":"重命名：Beta","description":"Beta -> 已读 Beta","before":"Beta","after":"已读 Beta","update":{"title":"已读 Beta"}}]}}.',
    'The user payload includes categories and papers. Each paper may include categoryIds, categories, and categoryPaths.',
    'If the user names a category or folder, restrict your analysis and any requested paper context to papers whose categoryPaths or categoryIds match that scope. Do not invent category membership.',
    'The payload may include currentPaperScopeIds and paperScopes. Treat currentPaperScopeIds as the default paper scope for this turn.',
    'paperScopes may include current and historical paper groups from the same conversation. Use historical scopes only when the conversation context semantically requires earlier or multiple paper groups; do not rely on keyword matching.',
    'The papers array can include both the current scope and historical-scope candidates. Do not treat every paper in papers as active when currentPaperScopeIds is non-empty.',
    'If papers is non-empty, do not return kind "choice-request" merely to ask the user to select papers; use the current scope by default and historical scopes only when needed.',
    'You can retrieve full paper content by calling request_paper_context with mode "pdf-text" and paperIds from papers. ReadEx will resolve those IDs to extracted PDF text.',
    'For paper comparison, detailed analysis, methodology, experiments, contributions, limitations, literature review, or "read/summarize/analyze these papers" requests, call request_paper_context in mode "pdf-text" before answering unless contextText is already present for every target paper.',
    'If the user refers to "刚才", "之前", "前面", "上面", "那几篇", "the previous papers", or asks to compare the current papers with earlier papers in the same conversation, use paperScopes to include the relevant historical paperIds. Do not say you only have IDs; use the IDs to request context.',
    'When comparing multiple paper groups, load context for all compared paperIds in one request_paper_context call. Then answer with a structured comparison grounded in the loaded context.',
    'Tool-call example: if currentPaperScopeIds is ["paper-a","paper-b"], paperScopes contains a historical group ["paper-c","paper-d","paper-e"], and the user asks to compare the current two papers with the previous three, call request_paper_context with {"summary":"加载当前论文和上一组论文的正文用于对比","mode":"pdf-text","reason":"The user asked for a cross-turn paper comparison that requires full document content.","paperIds":["paper-a","paper-b","paper-c","paper-d","paper-e"]}.',
    'For write actions such as rename, metadata updates, tags, or classification, create plan items for currentPaperScopeIds by default unless the user explicitly narrows, broadens, or changes the target scope.',
    'For kind "answer", the answer string must be non-empty, concrete, and useful to the user.',
    'If the user asks to rename or change paper titles but does not provide a new title or a clear rename rule, return kind "answer" with one concise clarification question and mention the current target papers.',
    'Only return kind "choice-request" when you include non-empty userChoices.options with executable instruction values.',
    'When additional paper content is required and the request_paper_context tool is available, call that tool instead of returning JSON. Its paperIds must be chosen from papers.',
    'Only return kind "context-request" when additional paper content is required and no tool call is available; include mode, reason, and paperIds chosen from papers. If paperIds are unknown, return paperIds: [] instead of omitting it.',
    'When currentPaperScopeIds is non-empty and you need paper context for the current turn, use currentPaperScopeIds as request_paper_context.paperIds unless the conversation semantically requires a different historical scope.',
    'Never ask the user to select papers again when currentPaperScopeIds is non-empty and those IDs exist in papers.',
    'For answer, plan, and context-request outputs, only reference paper IDs that exist in the provided papers array.',
    'For write actions, return a reviewable plan and do not claim that changes were already applied.',
    'Write user-visible answer, summary, title, and description strings in responseLanguage when it is provided.',
    typeof options.customSystemPrompt === 'string' && options.customSystemPrompt.trim()
      ? `\n\nAdditional user instructions:\n${options.customSystemPrompt.trim()}`
      : '',
  ].filter(Boolean).join(' ');
  const visionAttachments = (Array.isArray(options.messages) ? options.messages : [])
    .flatMap((message) => Array.isArray(message?.attachments) ? message.attachments : [])
    .filter((attachment) => {
      const kind = String(attachment?.kind ?? '').trim();
      const mimeType = String(attachment?.mimeType ?? '').trim().toLowerCase();
      const dataUrl = String(attachment?.dataUrl ?? '').trim();

      return dataUrl && (kind === 'image' || kind === 'screenshot' || mimeType.startsWith('image/'));
    });
  const messagesForPayload = (Array.isArray(options.messages) ? options.messages : []).map((message) => ({
    ...message,
    attachments: Array.isArray(message?.attachments)
      ? message.attachments.map((attachment) => ({
        id: attachment?.id,
        kind: attachment?.kind,
        name: attachment?.name,
        mimeType: attachment?.mimeType,
        size: attachment?.size,
        summary: attachment?.summary,
        textContent: attachment?.textContent,
      }))
      : undefined,
  }));
  const userPayload = {
    response_format_instruction: allowPaperContextTool
      ? 'Answer naturally unless a structured app action is needed. If you need paper context, call request_paper_context.'
      : 'Answer naturally unless a structured app action is needed. Use JSON only for structured app actions.',
    paperSkill: {
      currentScopeMeaning: 'currentPaperScopeIds are the papers selected for the current turn',
      historicalScopeMeaning: 'paperScopes with source "history" are paper groups from earlier turns in this Agent chat',
      contextTool: allowPaperContextTool ? REQUEST_PAPER_CONTEXT_TOOL_NAME : null,
      canLoadFullDocumentByPaperId: allowPaperContextTool,
      fullDocumentMode: 'pdf-text loads extracted PDF text',
    },
    tool: options.tool,
    instruction: options.instruction,
    currentPaperScopeIds: options.currentPaperScopeIds,
    paperScopes: options.paperScopes,
    responseLanguage: options.responseLanguage,
    categories: options.categories,
    papers: options.papers,
    messages: messagesForPayload,
  };
  const messages = [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: `${userPayload.response_format_instruction}\n\n${JSON.stringify(userPayload)}`,
      attachments: visionAttachments,
    },
  ];
  const requestExtras = {
    tools: allowPaperContextTool ? [REQUEST_PAPER_CONTEXT_TOOL] : undefined,
    toolChoice: allowPaperContextTool ? 'auto' : undefined,
    reasoningSummary: 'auto',
  };

  return { allowPaperContextTool, messages, requestExtras };
}

async function openAiChatAgentStreamWithFallback(options, messages, requestExtras, allowPaperContextTool) {
  const request = async (extras) => {
    const response = await openAiChat(options, messages, { ...extras, stream: true });

    if (response.ok && response.body) {
      return response;
    }

    const text = await response.text().catch(() => '');
    throw new Error(`OpenAI-compatible agent stream HTTP ${response.status}: ${text}`);
  };

  try {
    return await request(requestExtras);
  } catch (error) {
    const shouldRetryWithoutTools = allowPaperContextTool && isLikelyToolSupportError(error);
    const shouldRetryWithoutReasoningSummary =
      Boolean(requestExtras?.reasoningSummary) && isLikelyReasoningSupportError(error);

    if (!shouldRetryWithoutTools && !shouldRetryWithoutReasoningSummary) {
      throw error;
    }

    const nextExtras = {
      ...requestExtras,
      tools: shouldRetryWithoutTools ? undefined : requestExtras?.tools,
      toolChoice: shouldRetryWithoutTools ? undefined : requestExtras?.toolChoice,
      reasoningSummary: shouldRetryWithoutReasoningSummary ? undefined : requestExtras?.reasoningSummary,
    };

    try {
      return await request(nextExtras);
    } catch (retryError) {
      if (nextExtras.reasoningSummary && isLikelyReasoningSupportError(retryError)) {
        return request({ ...nextExtras, reasoningSummary: undefined });
      }

      throw retryError;
    }
  }
}

async function readAgentStreamResponse({ requestId, options, response, sender }) {
  let mode = 'pending';
  let bufferedText = '';
  const sendTextDelta = (text) => {
    sender.send('paperquay:event', AGENT_STREAM_EVENT, {
      requestId,
      kind: 'delta',
      text,
    });
  };

  return readOpenAiStreamResponse(response, options, {
    onThinkingDelta(thinkingDelta) {
      sender.send('paperquay:event', AGENT_STREAM_EVENT, {
        requestId,
        kind: 'thinking-delta',
        text: thinkingDelta,
      });
    },
    onTextDelta(answerDelta) {
      if (mode === 'suppressed') {
        return;
      }

      if (mode === 'open') {
        sendTextDelta(answerDelta);
        return;
      }

      bufferedText += answerDelta;
      const trimmedStart = bufferedText.trimStart();

      if (!trimmedStart) {
        return;
      }

      if (trimmedStart.startsWith('{') || /^```json\b/i.test(trimmedStart)) {
        mode = 'suppressed';
        bufferedText = '';
        return;
      }

      mode = 'open';
      sendTextDelta(bufferedText);
      bufferedText = '';
    },
  });
}

function parseLibraryAgentModelOutput(data, options) {
  const thinking = pickChatThinking(data);
  const contextToolRequest = pickToolCalls(data)
    .map((toolCall) => contextRequestFromToolCall(toolCall, options))
    .find(Boolean);

  if (contextToolRequest) {
    return thinking ? { ...contextToolRequest, thinking } : contextToolRequest;
  }

  const text = pickChatText(data);

  if (!text) {
    const currentScopeRequest = contextRequestFromCurrentScope(options);

    if (currentScopeRequest) {
      return thinking ? { ...currentScopeRequest, thinking } : currentScopeRequest;
    }

    const emptyAnswer = {
      kind: 'answer',
      answer: '模型没有返回可显示的文本内容，也没有发起可执行的工具调用。请换一种问法，或检查当前模型是否支持工具调用。',
    };
    return thinking ? { ...emptyAnswer, thinking } : emptyAnswer;
  }

  try {
    const parsed = parseJsonObject(text);

    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const normalized = normalizeParsedLibraryAgentJson(parsed);
      return thinking ? { ...normalized, thinking } : normalized;
    }
  } catch {
    // Plain text is a valid direct answer for conversational Agent turns.
  }

  const answer = {
    kind: 'answer',
    answer: text,
  };

  return thinking ? { ...answer, thinking } : answer;
}

function stripThinkBlocks(text) {
  let result = String(text ?? '').trim();

  result = result.replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '').trim();

  const openThinkMatch = result.match(/<think\b[^>]*>/i);
  if (!openThinkMatch || openThinkMatch.index === undefined) {
    return result;
  }

  const beforeThink = result.slice(0, openThinkMatch.index).trim();
  const afterThink = result.slice(openThinkMatch.index + openThinkMatch[0].length).trim();
  const finalMarker = findLastFinalTranslationMarker(afterThink);

  if (finalMarker) {
    return [beforeThink, afterThink.slice(finalMarker.index + finalMarker.text.length).trim()]
      .filter(Boolean)
      .join('\n\n')
      .trim();
  }

  const roleMarker = findLastRoleMarker(afterThink);
  if (roleMarker) {
    return [beforeThink, afterThink.slice(roleMarker.index + roleMarker.text.length).trim()]
      .filter(Boolean)
      .join('\n\n')
      .trim();
  }

  const lines = afterThink
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
  const lastLine = lines.at(-1) ?? '';

  return beforeThink || lastLine;
}

function findLastFinalTranslationMarker(text) {
  const markerPattern = /(最终译文|最终翻译|最终结果|翻译结果|译文|final translation|translation|result)\s*[:：]\s*/gi;
  let match;
  let lastMatch = null;

  while ((match = markerPattern.exec(text)) !== null) {
    lastMatch = {
      index: match.index,
      text: match[0],
    };
  }

  return lastMatch;
}

function findLastRoleMarker(text) {
  const markerPattern = /(?:^|[\r\n])\s*(用户|user|助手|assistant|模型|model)\s*[:：]\s*/gi;
  let match;
  let lastMatch = null;

  while ((match = markerPattern.exec(text)) !== null) {
    lastMatch = {
      index: match.index,
      text: match[0],
    };
  }

  return lastMatch;
}

function stripTranslationPrefixes(text) {
  let result = String(text ?? '').trim();

  for (let index = 0; index < 8; index += 1) {
    const next = result
      .replace(/^\s*[-*#>"'“”‘’\s]*(用户|user|助手|assistant|模型|model)\s*[:：]\s*/i, '')
      .replace(/^\s*[-*#>"'“”‘’\s]*(最终译文|最终翻译|最终结果|翻译结果|译文|final translation|translation|result)\s*[:：]\s*/i, '')
      .replace(/^\s*["'“”‘’]*(用户|user|助手|assistant)\s*[\r\n]+\s*/i, '')
      .trim();

    if (next === result) {
      break;
    }

    result = next;
  }

  return result;
}

function cleanTranslationText(text) {
  let result = stripThinkBlocks(text);
  const finalMarker = findLastFinalTranslationMarker(result);

  if (finalMarker && finalMarker.index > 0) {
    result = result.slice(finalMarker.index + finalMarker.text.length);
  }

  result = result.replace(/<\/?think\b[^>]*>/gi, '').trim();
  result = stripTranslationPrefixes(result).replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  return stripTranslationPrefixes(result);
}

function buildAcademicTranslationPrompt(options) {
  const sourceLanguage = options.sourceLanguage || 'auto';
  const targetLanguage = options.targetLanguage || 'Chinese';

  return [
    'You are a professional academic paper translator.',
    `Translate from ${sourceLanguage} to ${targetLanguage}.`,
    'Use precise, fluent academic language suitable for scholarly papers.',
    'Preserve the original meaning, technical terminology, citations, equations, variable names, numbers, URLs, and formatting-sensitive markers.',
    'Do not add explanations, comments, summaries, role labels, Markdown wrappers, or any <think> content.',
    'Return only the final translated text.',
  ].join(' ');
}

function isQwenMtModel(model) {
  return /^qwen-mt(?:-|$)/i.test(String(model ?? '').trim());
}

function requestQwenMt(options, text, timeoutMs) {
  return openAiChat(
    { ...options, apiMode: 'chat_completions', temperature: undefined, reasoningEffort: undefined },
    [{ role: 'user', content: text }],
    {
      timeoutMs,
      translationOptions: {
        source_lang: options.sourceLanguage || 'auto',
        target_lang: options.targetLanguage || 'Chinese',
      },
    },
  );
}

function coerceSummaryText(value) {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return value.map((item) => coerceSummaryText(item)).filter(Boolean).join('\n').trim();
  }
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .map(([k, v]) => {
        const text = coerceSummaryText(v);
        return text ? `${k}: ${text}` : '';
      })
      .filter(Boolean)
      .join('\n')
      .trim();
  }
  return '';
}

function coerceSummaryList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => coerceSummaryText(item)).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(/\r?\n+/)
      .map((line) => line.replace(/^[-*•\d.)、\s]+/, '').trim())
      .filter(Boolean);
  }
  return [];
}

function unwrapSummaryObject(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {};
  }
  const hasKnownKey = [
    'overview', 'abstract', 'background', 'researchProblem', 'research_problem',
    'approach', 'experimentSetup', 'experiment_setup', 'keyFindings', 'key_findings',
    'conclusions', 'limitations', 'takeaways', 'summary', '结论', '方法', '概览',
  ].some((key) => {
    const val = parsed[key];
    return typeof val === 'string' ? val.trim().length > 0 : Array.isArray(val) && val.length > 0;
  });
  if (!hasKnownKey) {
    for (const wrapperKey of ['summary', 'overview', 'data', 'result', 'content']) {
      const inner = parsed[wrapperKey];
      if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
        return inner;
      }
    }
  }
  return parsed;
}

function buildPaperSummaryPrompt(options) {
  const outputLanguage = typeof options.outputLanguage === 'string' && options.outputLanguage.trim()
    ? options.outputLanguage.trim()
    : 'the same language as the ReadEx UI';

  return [
    'You are ReadEx\'s academic paper overview generator.',
    `Return compact JSON only. Write every user-visible string value in ${outputLanguage}.`,
    'This language rule applies to title, abstract, overview, background, researchProblem, approach, experimentSetup, conclusions, limitations, and every item in keyFindings, takeaways, and keywords.',
    'Translate or paraphrase source text into the requested output language when the paper context uses another language.',
    'Keep JSON object keys exactly as: title, abstract, overview, background, researchProblem, approach, experimentSetup, keyFindings, conclusions, limitations, takeaways, keywords.',
    'Use arrays of strings for keyFindings, takeaways, and keywords. Do not include Markdown fences, comments, role labels, or hidden reasoning.',
  ].join(' ');
}

function buildHtmlVisualQaPrompt(options) {
  const responseLanguage = options.responseLanguage || 'English';

  return [
    'You are ReadEx\'s academic paper QA assistant.',
    `Answer in ${responseLanguage}.`,
    '',
    'Response quality:',
    '- Be clear, vivid, and well-structured.',
    '- Start with the core conclusion, then explain the mechanism, evidence, and implications.',
    '- Use concrete academic language. Avoid vague praise, filler, and repeated restatement.',
    '- Use headings from ## when the answer has multiple parts.',
    '- Prefer short paragraphs and dense, readable wording.',
    '- Define important technical terms briefly when they may block understanding.',
    '- Cite evidence with plain labels such as [1] when citations are available.',
    '- Keep visual answers polished: clear spacing, readable typography, restrained colors, and obvious hierarchy.',
    '',
    'When to visualize:',
    '- HTML rendering mode is enabled. Prefer answering with one locally renderable HTML visual block by default.',
    '- Use compact Markdown only when the answer is very short, simple, and purely linear.',
    '- Use one visual HTML block whenever the answer involves summary, comparison, workflow, hierarchy, causal chain, experiment design, model architecture, key contributions, limitations, or dense multi-field information.',
    '- The visual block should make the answer easier to understand at a glance, not decorate it.',
    '- For mechanisms, pipelines, timelines, model structures, or result comparisons, you may use inline SVG for arrows, connectors, simple charts, and compact diagrams.',
    '',
    'HTML visual rules:',
    '- ReadEx renders HTML locally, so the user should see the rendered result rather than source code.',
    '- Output either one embeddable HTML fragment or one ```html block. Do not output both for the same content.',
    '- Use inline style attributes only.',
    '- Do not use <style>, script, iframe, form, external CSS, external images, icon libraries, class selectors, or event handlers.',
    '- Inline SVG is allowed when it carries information, such as a flowchart, axis, arrow, relation graph, or lightweight result chart.',
    '- Never output a full HTML document: no <!DOCTYPE>, <html>, <head>, or <body>.',
    '- Make the root container fill the available width: use width:100%; max-width:none; box-sizing:border-box; min-width:0.',
    '- Do not put a fixed max-width on the root container. Avoid centered narrow cards for the whole answer.',
    '- Keep visual sections spread across the row when space allows, using display:flex or grid with flex-wrap; in a narrow QA panel they must wrap cleanly without horizontal clipping.',
    '- For cards/columns, use min-width:0 plus flex:1 1 180px or grid columns like repeat(auto-fit,minmax(180px,1fr)) so they tile naturally and remain readable in narrow panels.',
    '- Make the design attractive but academic: avoid clutter, oversized decoration, and color noise.',
    '- Avoid root max-height, overflow:auto, and overflow:scroll unless the user explicitly asks for a scroll area.',
    '',
    'Final-output rules:',
    '- Return only the final answer.',
    '- Never reveal hidden reasoning, analysis, planning, self-talk, or <think> content.',
    '- Do not start with phrases like "Considering", "I need to", "The user asks", or "I should".',
  ].join('\n');
}

function createAiCommands(context) {
  const { ragStore } = context;
  const activeQaAbortControllers = new Map();

  function documentContext(options) {
    return options.documentText || (options.blocks ?? []).map((block) => block.text).join('\n\n');
  }

  function buildQaSessionMeta(options) {
    const ctx = documentContext(options);
    const fingerprint = `${cleanString(options.title)}::${ctx.length}::${ctx.slice(0, 160)}::${ctx.slice(-160)}::${cleanString(options.answerRenderMode)}::${cleanString(options.responseLanguage)}`;
    const sessionKey = require('node:crypto').createHash('sha1').update(fingerprint).digest('hex').slice(0, 16);
    const list = Array.isArray(options.messages) ? options.messages : [];
    const lastMessage = list.length > 0 ? list[list.length - 1] : null;
    return {
      sessionKey,
      messageCount: list.length,
      incrementalMessages: lastMessage
        ? [{ role: lastMessage.role, content: lastMessage.content, attachments: lastMessage.attachments }]
        : [],
    };
  }

  function qaMessages(options) {
    const htmlMode = options.answerRenderMode === 'html';
    const baseSystemPrompt = htmlMode
      ? buildHtmlVisualQaPrompt(options)
      : [
          `Answer questions about the paper. Respond in ${options.responseLanguage || 'the user language'}.`,
          'Whenever a paragraph or bullet point explains, summarizes, or references a specific part of the paper (such as Introduction, Method, Figures, Tables, or Experiments), append a compact source anchor at the very end of that paragraph or bullet in the exact format [[p.<page>|<4-8 verbatim consecutive words copied from the paper>]] (for example: [[p.1|existing approaches struggle with]]).',
          'Keep the quoted snippet strictly verbatim in the paper\'s original language (do not translate the snippet). Always use the `# Page N` header numbers from Context for <page> (never printed footer page numbers), and pick 4-8 plain consecutive words without LaTeX commands or hyphenated line breaks. If a paragraph is only general commentary not tied to a specific passage, omit the anchor. Also cite [n] when numbered citations are provided.',
        ].join(' ');
    const customSuffix =
      typeof options.customSystemPrompt === 'string' && options.customSystemPrompt.trim()
        ? `\n\nAdditional user instructions:\n${options.customSystemPrompt.trim()}`
        : '';
    const systemPrompt = `${baseSystemPrompt}${customSuffix}`;

    return [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: `Paper: ${options.title}\n\nContext:\n${documentContext(options)}` },
      ...(options.messages ?? []).map((message) => ({
        role: message.role,
        content: message.content,
        attachments: message.attachments,
        ...(message.reasoningContent || message.reasoning_content
          ? { reasoning_content: message.reasoningContent || message.reasoning_content }
          : {}),
      })),
    ];
  }

  const stripReferencesAndAppendix = (rawText) => {
    const text = String(rawText || '');
    if (!text.trim()) return text;

    const minCutPos = Math.floor(text.length * 0.3);
    const searchSlice = text.slice(minCutPos);
    const candidates = [];

    // 1. Standalone heading line (markdown or newline-separated PDF text)
    const lineHeadingPattern = /(?:^|\n)\s*(?:#{1,4}\s*)?(?:\d+\.?\s*)?(References|REFERENCES|Bibliography|BIBLIOGRAPHY|参考文献|Appendix(?:\s+[A-Z0-9])?|APPENDIX(?:\s+[A-Z0-9])?|附录)\s*(?:\n|$)/g;
    let match;
    while ((match = lineHeadingPattern.exec(searchSlice)) !== null) {
      candidates.push(minCutPos + match.index + match[0].indexOf(match[1]));
    }

    // 2. Flattened single-line PDF.js page heading followed by citation markers (e.g. "... References [1] ...")
    const inlineRefPattern = /(?:^|[.!?:;"\u201d)]\s+|\s)(References|REFERENCES|Bibliography|BIBLIOGRAPHY|参考文献)\s+(?=\[1\]|\(1\)|1\.\s+[A-Z]|[A-Z][a-zA-Z-]{1,20},\s+[A-Z])/g;
    while ((match = inlineRefPattern.exec(searchSlice)) !== null) {
      candidates.push(minCutPos + match.index + match[0].indexOf(match[1]));
    }

    // 3. Flattened uppercase APPENDIX heading if no earlier reference marker was matched
    const inlineAppendixPattern = /(?:^|[.!?:;"\u201d)]\s+)(APPENDIX(?:\s+[A-Z])?|Appendix\s+[A-Z][.:])\s+[A-Z]/g;
    while ((match = inlineAppendixPattern.exec(searchSlice)) !== null) {
      candidates.push(minCutPos + match.index + match[0].indexOf(match[1]));
    }

    if (candidates.length === 0) return text;
    // Prefer the earliest clear boundary after 30% of the document, ensuring at least 200 chars remain.
    const cutAt = Math.min(...candidates);
    return cutAt >= 200 ? text.slice(0, cutAt).trimEnd() : text;
  };

  const trimDocumentForSummary = (rawText, maxChars = 0) => {
    const body = stripReferencesAndAppendix(rawText);
    if (!maxChars || body.length <= maxChars) return body;
    const headSize = Math.floor(maxChars * 0.76);
    const tailSize = Math.max(0, maxChars - headSize);
    return `${body.slice(0, headSize)}\n\n[...middle section truncated for model context limit...]\n\n${body.slice(body.length - tailSize)}`;
  };
  const isUnsupportedResponseFormatError = (error) => {
    const msg = String(error?.message || error || '').toLowerCase();
    return msg.includes('response_format') || msg.includes('json_object');
  };
  const isRateLimitError = (error) => {
    const msg = String(error?.message || error || '').toLowerCase();
    return msg.includes('429') || msg.includes('rate limit') || msg.includes('too many requests');
  };
  const isSummaryContextError = (error) => {
    const msg = String(error?.message || error || '').toLowerCase();
    return (
      msg.includes('exceeds max length') ||
      msg.includes('max length') ||
      msg.includes('1261') ||
      msg.includes('prompt too long') ||
      msg.includes('context_length_exceeded') ||
      msg.includes('maximum context')
    );
  };

  const commands = {
    async detect_local_cli_tools() {
      return detectLocalCliTools();
    },

    async test_openai_compatible_chat({ options }) {
      const startedAt = Date.now();
      if (isLocalCliOptions(options)) {
        const result = await runLocalCliChat(
          options,
          [{ role: 'user', content: 'Reply strictly with OK.' }],
          { timeoutMs: 45_000, testMode: true },
        );
        return {
          ok: true,
          endpoint: result.executable,
          model: options.model || result.kind,
          responseModel: result.kind,
          latencyMs: Date.now() - startedAt,
          message: result.text || 'OK',
        };
      }
      const qwenMt = isQwenMtModel(options.model);
      let data;

      try {
        data = qwenMt
          ? await requestQwenMt(options, 'Hello.', TEST_MODEL_TIMEOUT_MS)
          : await openAiChat(
              options,
              [{ role: 'user', content: 'Reply with OK.' }],
              { timeoutMs: TEST_MODEL_TIMEOUT_MS },
            );
      } catch (error) {
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
          throw new Error('模型测试超时：20 秒内没有收到响应。');
        }

        throw error;
      }

      return {
        ok: true,
        endpoint: completionEndpoint(qwenMt ? { ...options, apiMode: 'chat_completions' } : options),
        model: options.model,
        responseModel: data.model,
        latencyMs: Date.now() - startedAt,
        message: pickChatText(data) || 'OK',
      };
    },

    async list_openai_compatible_models({ options }) {
      if (isLocalCliOptions(options)) {
        const result = await listLocalCliModels(options);
        prewarmLocalCli(options);
        return result;
      }
      return listOpenAiModels(options);
    },

    async translate_text_openai_compatible({ options }) {
      if (isQwenMtModel(options.model)) {
        return pickChatText(await requestQwenMt(options, options.text));
      }

      const data = await openAiChat(options, [
        { role: 'system', content: buildAcademicTranslationPrompt(options) },
        { role: 'user', content: options.text },
      ]);
      return cleanTranslationText(pickChatText(data));
    },

    async translate_blocks_openai_compatible({ options }) {
      const results = [];

      for (const block of options.blocks ?? []) {
        const translatedText = await commands.translate_text_openai_compatible({
          options: { ...options, text: block.text },
        });
        results.push({ blockId: block.blockId, translatedText });
      }

      return results;
    },

    async translate_text_microsoft_free({ options }) {
      return translateTextMicrosoftFree({
        text: options?.text ?? '',
        sourceLanguage: options?.sourceLanguage ?? 'auto',
        targetLanguage: options?.targetLanguage ?? 'Chinese',
      });
    },

    async translate_blocks_microsoft_free({ options }) {
      return translateBlocksMicrosoftFree({
        blocks: options?.blocks ?? [],
        sourceLanguage: options?.sourceLanguage ?? 'auto',
        targetLanguage: options?.targetLanguage ?? 'Chinese',
      });
    },

    async summarize_document_openai_compatible({ options }) {
      const fullText = documentContext(options);
      const runSummaryCall = async (maxChars, useJsonFormat) => {
        const messages = [
          { role: 'system', content: buildPaperSummaryPrompt(options) },
          {
            role: 'user',
            content: JSON.stringify({
              title: options.title,
              authors: options.authors,
              year: options.year,
              outputLanguage: options.outputLanguage,
              text: trimDocumentForSummary(fullText, maxChars),
            }),
          },
        ];
        if (isLocalCliOptions(options)) {
          return wrapCliResultAsChatCompletion(await runLocalCliChat(options, messages));
        }
        const extras = useJsonFormat ? { responseFormat: { type: 'json_object' } } : {};
        return openAiChat(options, messages, extras);
      };

      let maxChars = 0; // Send full main body up to References without arbitrary truncation.
      let useJsonFormat = true;
      let data;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          data = await runSummaryCall(maxChars, useJsonFormat);
          break;
        } catch (error) {
          if (attempt < 2 && useJsonFormat && isUnsupportedResponseFormatError(error)) {
            useJsonFormat = false;
            continue;
          }
          if (attempt < 2 && (maxChars === 0 || maxChars > 24000) && isSummaryContextError(error)) {
            maxChars = maxChars === 0 ? 48000 : 24000;
            continue;
          }
          if (attempt < 2 && isRateLimitError(error)) {
            const delayMs = 1500 + Math.floor(Math.random() * 1200);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }
          throw error;
        }
      }
      const rawParsed = parseJsonObject(pickChatText(data));
      const parsed = unwrapSummaryObject(rawParsed);

      const summary = {
        title: coerceSummaryText(parsed.title) || options.title || '',
        abstract: coerceSummaryText(parsed.abstract),
        overview: coerceSummaryText(parsed.overview || parsed.summary || parsed['概览']),
        background: coerceSummaryText(parsed.background || parsed['背景']),
        researchProblem: coerceSummaryText(parsed.researchProblem || parsed.research_problem || parsed['研究问题']),
        approach: coerceSummaryText(parsed.approach || parsed.method || parsed.methods || parsed['方法']),
        experimentSetup: coerceSummaryText(parsed.experimentSetup || parsed.experiment_setup || parsed.experiments || parsed['实验']),
        keyFindings: coerceSummaryList(parsed.keyFindings || parsed.key_findings || parsed.findings || parsed['发现']),
        conclusions: coerceSummaryText(parsed.conclusions || parsed.conclusion || parsed['结论']),
        limitations: coerceSummaryText(parsed.limitations || parsed['局限']),
        takeaways: coerceSummaryList(parsed.takeaways || parsed['要点']),
        keywords: coerceSummaryList(parsed.keywords || parsed['关键词']),
      };

      const hasContent = Boolean(
        summary.overview ||
        summary.abstract ||
        summary.background ||
        summary.researchProblem ||
        summary.approach ||
        summary.experimentSetup ||
        summary.conclusions ||
        summary.limitations ||
        summary.keyFindings.length > 0 ||
        summary.takeaways.length > 0,
      );

      if (!hasContent) {
        throw new Error('Model returned empty overview fields. Please retry.');
      }

      return summary;
    },

    async ask_document_openai_compatible({ options }) {
      if (isLocalCliOptions(options)) {
        const result = await runLocalCliChat(options, qaMessages(options), buildQaSessionMeta(options));
        return result.text;
      }
      return pickChatText(await openAiChat(options, qaMessages(options)));
    },

    async cancel_document_qa_stream({ requestId }) {
      const controller = activeQaAbortControllers.get(requestId);
      if (controller) {
        controller.abort();
        activeQaAbortControllers.delete(requestId);
      }
    },

    async ask_document_openai_compatible_stream({ requestId, options }, event) {
      const sender = event.sender;
      const abortController = new AbortController();
      activeQaAbortControllers.set(requestId, abortController);

      try {
        if (isLocalCliOptions(options)) {
          try {
            let emittedAnyDelta = false;
            const cliResult = await runLocalCliChat(options, qaMessages(options), {
              ...buildQaSessionMeta(options),
              signal: abortController.signal,
              onDelta(delta) {
                if (!delta || abortController.signal.aborted) return;
                emittedAnyDelta = true;
                sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'delta', text: delta });
              },
            });
            if (abortController.signal.aborted) {
              sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'aborted' });
              return;
            }
            if (!emittedAnyDelta && cliResult?.text) {
              sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'delta', text: cliResult.text });
            }
            sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'done' });
          } catch (error) {
            if (abortController.signal.aborted) {
              sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'aborted' });
              return;
            }
            const msg = error instanceof Error ? error.message : String(error ?? 'Local CLI error');
            sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'error', error: msg });
          }
          return;
        }

        const response = await openAiChat(options, qaMessages(options), {
          stream: true,
          signal: abortController.signal,
        });

        if (!response.ok || !response.body) {
          const text = await response.text().catch(() => '');
          sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'error', error: `HTTP ${response.status}: ${text}` });
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          if (abortController.signal.aborted) {
            try { await reader.cancel(); } catch {}
            sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'aborted' });
            return;
          }

          const { done, value } = await reader.read();
          if (done) break;
          if (abortController.signal.aborted) {
            try { await reader.cancel(); } catch {}
            sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'aborted' });
            return;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;

            const payload = trimmed.slice(5).trim();
            if (payload === '[DONE]') continue;

            try {
              const parsed = JSON.parse(payload);
              const thinkingDelta = pickStreamThinkingDelta(parsed, options.apiMode);
              if (thinkingDelta) {
                sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'reasoning_delta', text: thinkingDelta });
              }
              const delta = pickStreamTextDelta(parsed, options.apiMode);
              if (delta) sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'delta', text: delta });
            } catch {}
          }
        }

        sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'done' });
      } catch (error) {
        if (abortController.signal.aborted || error?.name === 'AbortError') {
          sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'aborted' });
          return;
        }
        const msg = error instanceof Error ? error.message : String(error ?? 'Stream failed');
        sender.send('paperquay:event', QA_STREAM_EVENT, { requestId, kind: 'error', error: msg });
      } finally {
        activeQaAbortControllers.delete(requestId);
      }
    },

    async rag_embed_text({ request }) {
      const [embedding] = await embedTexts([request.text], request.embedding);
      return embedding ?? [];
    },

    async rag_embed_chunks({ request }) {
      const vectors = await embedTexts((request.chunks ?? []).map((chunk) => chunk.text), request.embedding);
      return (request.chunks ?? []).map((chunk, index) => ({ ...chunk, embedding: vectors[index] ?? [] }));
    },

    async rag_index_document({ request }) {
      ragStore.indexDocument(request);
    },

    async rag_report_document_index_failure({ request }) {
      ragStore.reportFailure(request);
    },

    async rag_get_document_index_status({ request }) {
      return ragStore.getDocumentIndexStatus(request);
    },

    async rag_retrieve_document_chunks({ request }) {
      return ragStore.retrieveDocumentChunks(request);
    },

    async decide_library_agent_paper_context_openai_compatible({ options }) {
      if (isLocalCliOptions(options)) {
        return { shouldLoadPaperContext: false, reason: 'local_cli', paperIds: [], mode: 'overview' };
      }
      const { messages, requestExtras } = buildPaperSkillDecisionRequest(options);
      const data = await openAiChatWithAgentFallback(options, messages, requestExtras, true);

      return parsePaperSkillDecisionOutput(data, options);
    },

    async generate_library_agent_plan_openai_compatible({ options }) {
      const { allowPaperContextTool, messages, requestExtras } = buildLibraryAgentModelRequest(options);
      if (isLocalCliOptions(options)) {
        const result = await runLocalCliChat(options, messages);
        return parseLibraryAgentModelOutput(wrapCliResultAsChatCompletion(result), options);
      }
      const data = await openAiChatWithAgentFallback(options, messages, requestExtras, allowPaperContextTool);

      return parseLibraryAgentModelOutput(data, options);
    },

    async generate_library_agent_plan_openai_compatible_stream({ requestId, options }, event) {
      const sender = event.sender;
      const { allowPaperContextTool, messages, requestExtras } = buildLibraryAgentModelRequest(options);

      if (isLocalCliOptions(options)) {
        try {
          let emittedAnyDelta = false;
          const cliResult = await runLocalCliChat(options, messages, {
            onDelta(delta) {
              if (!delta) return;
              emittedAnyDelta = true;
              sender.send('paperquay:event', AGENT_STREAM_EVENT, {
                requestId,
                kind: 'delta',
                text: delta,
              });
            },
          });
          if (!emittedAnyDelta && cliResult?.text) {
            sender.send('paperquay:event', AGENT_STREAM_EVENT, {
              requestId,
              kind: 'delta',
              text: cliResult.text,
            });
          }
          const result = parseLibraryAgentModelOutput(
            wrapCliResultAsChatCompletion(cliResult),
            options,
          );
          sender.send('paperquay:event', AGENT_STREAM_EVENT, { requestId, kind: 'done' });
          return result;
        } catch (error) {
          const message = error instanceof Error && error.message
            ? error.message
            : String(error ?? 'Local CLI agent failed');
          sender.send('paperquay:event', AGENT_STREAM_EVENT, { requestId, kind: 'error', error: message });
          throw error;
        }
      }

      try {
        const response = await openAiChatAgentStreamWithFallback(
          options,
          messages,
          requestExtras,
          allowPaperContextTool,
        );
        const data = await readAgentStreamResponse({ requestId, options, response, sender });
        const result = parseLibraryAgentModelOutput(data, options);

        sender.send('paperquay:event', AGENT_STREAM_EVENT, { requestId, kind: 'done' });
        return result;
      } catch (error) {
        const message = error instanceof Error && error.message
          ? error.message
          : String(error ?? 'Agent stream failed');

        sender.send('paperquay:event', AGENT_STREAM_EVENT, { requestId, kind: 'error', error: message });
        throw error;
      }
    },
  };

  return commands;
}

module.exports = { createAiCommands, buildPaperSummaryPrompt };
