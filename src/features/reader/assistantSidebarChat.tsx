import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FloatingMenuSurface } from '../../components/FloatingMenuSurface';
import {
  ArrowUp,
  ArrowLeft,
  BookOpen,
  Brain,
  Camera,
  Check,
  CircleHelp,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  Highlighter,
  ImagePlus,
  Loader2,
  MessageSquare,
  MessageSquareText,
  Paperclip,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Pin,
  Plus,
  Quote,
  RotateCcw,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { hasDraftContent } from './buddyDrafts';
import { previousPageAnswer, searchBuddyChats } from './buddyHistory';
import { BuddyAttachments } from './BuddyAttachments';
import { BuddyReadingBar, BuddyReferenceLinks, BuddySectionChips, BuddyFragmentPicker, BuddyGuideChip, BuddyAnswerSource, BuddyStarter, BuddyPinAction } from './BuddyReadingBar';
import { BuddyEvidencePanel } from './BuddyEvidencePanel';
import { BuddyClaimReview } from './BuddyClaimReview';
import { inspectBuddyEvidence } from './buddyEvidence';
import type { BuddyIndex } from './buddyIndex';
import { formatBuddyAnswerMarkdown } from './buddyMarkdown';
import { useBuddyActions } from './useBuddyActions';
import { ReaderBuddyToolsBar } from './ReaderBuddyToolsBar';
import { injectPageJumpLinks } from './readerBuddyTools';
import type { LiteraturePaper } from '../../types/library';
import { useThemeStore } from '../../stores/useThemeStore';
import { useWheelScrollDelegate } from '../../hooks/useWheelScrollDelegate';
import { isImeComposing, useImeSafeTextareaValue } from '../../hooks/useImeSafeTextareaValue';
import { useLocaleText } from '../../i18n/uiLanguage';
import { ModelPresetPicker } from '../../components/ModelPresetPicker';
import { ReasoningEffortPicker } from '../../components/ReasoningEffortPicker';
import {
  coerceReasoningEffortForCapability,
  getReasoningOptionsForCapability,
  resolveModelReasoningCapability,
} from './readerShared';
import type {
  DocumentChatAttachment,
  DocumentChatCitation,
  DocumentChatMessage,
  DocumentChatRenderMode,
  DocumentChatSession,
  ModelReasoningEffort,
  QaModelPreset,
  SelectedExcerpt,
} from '../../types/reader';
import { cn } from '../../utils/cn';
import { formatFileSize } from '../../utils/files';
import { RecallButton } from '../desk/RecallButton';
import { cleanQaAssistantOutput } from '../../utils/qaOutput';
import { MarkdownPreview, SectionCard } from './assistantSidebarPrimitives';
import {
  cliImageIssue,
  formatBuddyIssue,
  formatQaContextBadge,
  formatQaContextHint,
  getQaContextBadgeTone,
} from './readerQaContext';
import {
  buildBuddyPageLinkIndex,
  injectQaSourceAnchorLinks,
  parseQaSourceAnchorHref,
  stripQaSourceAnchors,
  type QaInlineSourceAnchor,
  type QaPassageHoverPayload,
} from './qaSourceLinkage';

function formatChatSessionTime(timestamp: number, locale: 'zh-CN' | 'en-US') {
  const date = new Date(timestamp);
  const now = new Date();

  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }

  return date.toLocaleDateString(locale, { month: 'numeric', day: 'numeric' });
}

function buildCitationHref(label: string): string {
  return `#cite-${label}`;
}

function injectCitationLinks(
  content: string,
  citations: DocumentChatCitation[] | undefined,
): string {
  if (!content.trim() || !citations || citations.length === 0) {
    return content;
  }

  const labels = new Set(citations.map((citation) => citation.label));
  const normalizedContent = content
    .replace(/\[(\d+(?:\s*[,?]\s*\d+)+)\]/g, (_match, group: string) =>
      group
        .split(/\s*[,?]\s*/)
        .map((label) => `[${label}]`)
        .join(' '),
    )
    .replace(/\](?=\[\d+\])/g, '] ');

  return normalizedContent.replace(/\[(\d+)\](?!\()/g, (match, label: string) => {
    if (!labels.has(label)) {
      return match;
    }

    return `[${label}](${buildCitationHref(label)})`;
  });
}

function normalizeCitationHref(href: string): string {
  const trimmed = href.trim();

  if (trimmed.startsWith('#cite-')) {
    return trimmed;
  }

  if (trimmed.startsWith('cite:')) {
    return `#cite-${trimmed.slice('cite:'.length)}`;
  }

  if (trimmed.startsWith('%23cite-')) {
    return decodeURIComponent(trimmed);
  }

  if (trimmed.startsWith('cite%3A')) {
    return `#cite-${decodeURIComponent(trimmed).slice('cite:'.length)}`;
  }

  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

function findCitationByHref(
  href: string,
  citations: DocumentChatCitation[] | undefined,
): DocumentChatCitation | null {
  if (!citations || citations.length === 0) {
    return null;
  }

  const normalizedHref = normalizeCitationHref(href);
  const labelMatch = normalizedHref.match(/^#cite-(\d+)$/);

  if (!labelMatch) {
    return null;
  }

  const label = labelMatch[1];

  return (
    citations.find((citation) => citation.label === label) ??
    citations.find((citation) => citation.id === `cite:${label}`) ??
    null
  );
}

function stripHtmlFences(content: string): string {
  const trimmed = content.trim();
  const fenced = trimmed.match(/^```(?:html)?\s*([\s\S]*?)\s*```$/i);

  if (fenced) {
    return fenced[1].trim();
  }

  const firstFence = trimmed.match(/```(?:html)?\s*([\s\S]*?)```/i);

  if (firstFence && trimmed.replace(firstFence[0], '').trim().length === 0) {
    return firstFence[1].trim();
  }

  return trimmed
    .replace(/^```(?:html)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function findRawHtmlFragmentBounds(content: string): { start: number; end: number } | null {
  const startMatch = content.match(
    /<(div|section|article|main|aside|figure|figcaption|details|summary|svg|table|ul|ol|p|h[1-6])(?=[\s>/]|(?:style|id|role|aria-|data-|class|width|height|viewBox)=)[^>]*>/i,
  );

  if (!startMatch || startMatch.index === undefined) {
    return null;
  }

  const tagName = startMatch[1].toLowerCase();
  const tagPattern = new RegExp(
    `</?${tagName}(?=[\\s>/]|(?:style|id|role|aria-|data-|class|width|height|viewBox)=)[^>]*>`,
    'gi',
  );
  tagPattern.lastIndex = startMatch.index;

  let depth = 0;
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(content)) !== null) {
    const tag = match[0];
    const closing = /^<\s*\//.test(tag);
    const selfClosing = /\/\s*>$/.test(tag);

    if (closing) {
      depth -= 1;
    } else if (!selfClosing) {
      depth += 1;
    }

    if (depth <= 0) {
      return {
        start: startMatch.index,
        end: match.index + tag.length,
      };
    }
  }

  return {
    start: startMatch.index,
    end: content.length,
  };
}

type HtmlAnswerSegment =
  | {
      kind: 'markdown';
      content: string;
    }
  | {
      kind: 'html';
      content: string;
    };

async function copyChatText(text: string) {
  if (window.paperquay?.clipboard?.writeText) return window.paperquay.clipboard.writeText(text);
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  throw new Error('Clipboard unavailable');
}

function appendMarkdownSegment(segments: HtmlAnswerSegment[], content: string) {
  const trimmed = content.trim();

  if (trimmed) {
    segments.push({ kind: 'markdown', content: trimmed });
  }
}

function appendHtmlSegment(segments: HtmlAnswerSegment[], content: string) {
  const trimmed = normalizeHtmlFragment(content);

  if (trimmed) {
    segments.push({ kind: 'html', content: trimmed });
  }
}

function normalizeHtmlFragment(content: string): string {
  let html = stripHtmlFences(content)
    .replace(/^(?:html|htm)\s*(?=<)/i, '')
    .trim();

  html = html.replace(
    /<(\/?)(div|section|article|main|aside|figure|figcaption|details|summary|svg|table|thead|tbody|tr|td|th|ul|ol|li|p|h[1-6]|span|strong|em|small)(?=(?:style|id|role|aria-|data-|class|width|height|viewBox)=)/gi,
    '<$1$2 ',
  );

  return html;
}

function parseCodeFence(content: string): {
  fenceStart: number;
  contentStart: number;
  contentEnd: number;
  fenceEnd: number;
  language: string;
} | null {
  const fenceMatch = content.match(/```+/);

  if (!fenceMatch || fenceMatch.index === undefined) {
    return null;
  }

  const fence = fenceMatch[0];
  const fenceStart = fenceMatch.index;
  let cursor = fenceStart + fence.length;

  while (content[cursor] === ' ' || content[cursor] === '\t') {
    cursor += 1;
  }

  const languageMatch = content.slice(cursor).match(/^([a-zA-Z0-9_-]+)/);
  const language = (languageMatch?.[1] ?? '').trim().toLowerCase();

  if (languageMatch) {
    cursor += languageMatch[0].length;
  }

  while (content[cursor] === ' ' || content[cursor] === '\t') {
    cursor += 1;
  }

  let contentStart = cursor;
  const newlineMatch = content.slice(cursor).match(/^\r?\n/);

  if (newlineMatch) {
    contentStart = cursor + newlineMatch[0].length;
  }

  const closingIndex = content.indexOf(fence, contentStart);
  const contentEnd = closingIndex >= 0 ? closingIndex : content.length;
  const fenceEnd = closingIndex >= 0 ? closingIndex + fence.length : content.length;

  return {
    fenceStart,
    contentStart,
    contentEnd,
    fenceEnd,
    language,
  };
}

function isHtmlFence(language: string, content: string): boolean {
  if (language === 'html' || language === 'htm') {
    return true;
  }

  if (language) {
    return false;
  }

  return Boolean(findRawHtmlFragmentBounds(content.trim()));
}

function parseHtmlAnswerSegments(content: string): HtmlAnswerSegment[] {
  const segments: HtmlAnswerSegment[] = [];
  let rest = content.trim();

  while (rest) {
    const fence = parseCodeFence(rest);
    const fenceIndex = fence?.fenceStart ?? -1;
    const rawHtmlBounds = findRawHtmlFragmentBounds(rest);
    const rawHtmlIndex = rawHtmlBounds?.start ?? -1;

    if (fence && fenceIndex >= 0 && (rawHtmlIndex < 0 || fenceIndex <= rawHtmlIndex)) {
      appendMarkdownSegment(segments, rest.slice(0, fenceIndex));

      if (isHtmlFence(fence.language, rest.slice(fence.contentStart, fence.contentEnd))) {
        appendHtmlSegment(segments, rest.slice(fence.contentStart, fence.contentEnd));
      } else {
        appendMarkdownSegment(segments, rest.slice(fence.fenceStart, fence.fenceEnd));
      }

      rest = rest.slice(fence.fenceEnd).trimStart();
      continue;
    }

    if (rawHtmlBounds) {
      appendMarkdownSegment(segments, rest.slice(0, rawHtmlBounds.start));
      appendHtmlSegment(segments, rest.slice(rawHtmlBounds.start, rawHtmlBounds.end));
      rest = rest.slice(rawHtmlBounds.end).trimStart();
      continue;
    }

    appendMarkdownSegment(segments, rest);
    break;
  }

  return segments;
}

function containsRenderableHtml(content: string): boolean {
  return parseHtmlAnswerSegments(content).some((segment) => segment.kind === 'html');
}

function shouldRenderHtmlAnswerPreview(content: string): boolean {
  const trimmed = content.trim();

  if (!trimmed) {
    return false;
  }

  return (
    containsRenderableHtml(trimmed) ||
    /```+[ \t]*(?:html|htm)\b/i.test(trimmed) ||
    /```+[ \t]*<(?:div|section|article|main|aside|figure|details|summary|svg|table|ul|ol|p|h[1-6])(?=[\s>/]|(?:style|id|role|aria-|data-|class|width|height|viewBox)=)/i.test(
      trimmed,
    )
  );
}

// The composer changes on every keypress and PDF scroll. Only the current
// streamed reply needs to be parsed again. History uses immutable messages.
function messagePresenter(index: BuddyIndex | null | undefined) {
  function format(message: DocumentChatMessage, streaming: boolean) {
    const assistant = message.role === 'assistant';
    const rawMessageContent = (assistant ? cleanQaAssistantOutput(message.content) : message.content).trim();
    const htmlAnswer = assistant && message.renderMode === 'html';
    const renderHtmlPreview = htmlAnswer && shouldRenderHtmlAnswerPreview(rawMessageContent);
    const checks = assistant && index !== null && !renderHtmlPreview && !streaming
      ? inspectBuddyEvidence(index, rawMessageContent) : [];
    const renderedMessageContent = assistant && !renderHtmlPreview
      ? injectPageJumpLinks(injectCitationLinks(injectQaSourceAnchorLinks(rawMessageContent), message.citations))
      : rawMessageContent;
    return { rawMessageContent, htmlAnswer, renderHtmlPreview, checks, renderedMessageContent };
  }
  const cache = new WeakMap<DocumentChatMessage, ReturnType<typeof format>>();
  return (message: DocumentChatMessage, streaming: boolean) => {
    if (streaming) return format(message, true);
    const previous = cache.get(message);
    if (previous) return previous;
    const result = format(message, false);
    cache.set(message, result);
    return result;
  };
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedValue(value), delayMs);
    return () => window.clearTimeout(timeout);
  }, [delayMs, value]);

  return debouncedValue;
}

const READER_CHAT_ZH_COPY: Record<string, string> = {
  Recent: '最近',
  'Collapse history': '收起历史记录',
  'Untitled Chat': '未命名对话',
  'Delete chat': '删除对话',
  'No chat history yet. Create a new chat to get started.': '还没有问答历史。创建新对话后即可开始。',
  'Resize history sidebar': '调整历史侧栏宽度',
  'New Chat': '新对话',
  'Choose QA model': '选择问答模型',
  'Dock back to sidebar': '停靠回侧边栏',
  'Open as floating window': '弹出为浮动窗口',
  History: '历史记录',
  'Collapse sidebar': '收起侧边栏',
  'Start document chat': '开始文档问答',
  'Ask directly, or attach selected text, images, files, or screenshots first.':
    '可以直接提问，也可以先附加选中文本、图片、文件或截图。',
  Assistant: '助手',
  You: '你',
  'Save as note': '保存为笔记',
  Save: '保存',
  'Generating visual preview...': '正在生成可视化预览...',
  'Thinking...': '正在思考...',
  'Model is replying...': '模型回复中...',
  'Add images': '添加图片',
  'Add files': '添加文件',
  'Capturing...': '截图中...',
  Screenshot: '截图',
  'Quote selection': '引用选中内容',
  'Turn off RAG for this chat': '关闭本次问答 RAG',
  'Turn on RAG for this chat': '开启本次问答 RAG',
  'Turn off HTML preview replies': '关闭 HTML 预览回答',
  'Turn on HTML preview replies': '开启 HTML 预览回答',
  'Reasoning effort': '思考强度',
  'QA reasoning effort': '问答思考强度',
  'More actions': '更多操作',
  'Remove attachment': '移除附件',
  'Ask a question. Press Enter to send and Shift+Enter for a new line.':
    '输入问题。按 Enter 发送，Shift+Enter 换行。',
  'Load document blocks before asking questions for more accurate answers.':
    '请先打开 PDF 后再提问。',
  Replying: '回复中',
  Send: '发送',
  'Responses try local RAG first, then fall back to document content.':
    '回答会优先尝试本地 RAG，然后回退到文档内容。',
  'Responses use the document content directly.': '回答会直接使用文档内容。',
  'Load structured blocks first for better answers.': '请先打开 PDF 以获取基于全文的回答。',
  'Enter to send 路 Shift+Enter for a new line': 'Enter 发送 · Shift+Enter 换行',
};

function translateReaderChatEnglish(english: string): string | null {
  const mapped = READER_CHAT_ZH_COPY[english];

  if (mapped) {
    return mapped;
  }

  const currentModelPrefix = 'Current model: ';
  if (english.startsWith(currentModelPrefix)) {
    return `当前模型：${english.slice(currentModelPrefix.length)}`;
  }

  const pageMatch = english.match(/^Page (\d+)$/);
  if (pageMatch) {
    return `第 ${pageMatch[1]} 页`;
  }

  return null;
}

function useReaderChatLocaleText() {
  const rawLocaleText = useLocaleText();
  const locale = rawLocaleText('zh-CN', 'en-US');

  return useCallback(
    (zh: string, en: string) => {
      if (locale === 'en-US') {
        return en;
      }

      return translateReaderChatEnglish(en) ?? zh;
    },
    [locale],
  );
}

function buildSandboxHtml(fragment: string, isDark: boolean): string {
  const html = normalizeHtmlFragment(fragment);
  const fg = isDark ? '#ebeae4' : '#1c1b18';
  const muted = isDark ? '#a2a098' : '#585650';
  const border = isDark ? 'rgba(255,255,245,0.12)' : 'rgba(24,24,22,0.12)';
  const surface = isDark ? '#242421' : '#f4f4f1';
  const accent = isDark ? '#6ea1ce' : '#275780';
  const codeBg = isDark ? '#141413' : '#1f2024';

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:;" />
    <style>
      :root {
        color-scheme: ${isDark ? 'dark' : 'light'};
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
        line-height: 1.65;
        color: ${fg};
        background: transparent;
      }
      * { box-sizing: border-box; }
      html {
        margin: 0;
        padding: 0;
        min-width: 0;
        overflow: hidden;
        background: transparent;
      }
      body {
        margin: 0;
        padding: 0;
        width: 100%;
        min-width: 0;
        overflow: hidden;
        overflow-wrap: break-word;
        word-break: normal;
        background: transparent;
      }
      body > * {
        width: 100% !important;
        max-width: 100% !important;
      }
      body > *:first-child { margin-top: 0 !important; }
      body > *:last-child { margin-bottom: 0 !important; }
      div, section, article, aside, figure, figcaption, details, summary {
        min-width: 0;
      }
      [style*="display:flex"],
      [style*="display: flex"],
      [style*="display:inline-flex"],
      [style*="display: inline-flex"] {
        max-width: 100%;
        min-width: 0;
        flex-wrap: wrap !important;
      }
      [style*="display:flex"] > *,
      [style*="display: flex"] > *,
      [style*="display:inline-flex"] > *,
      [style*="display: inline-flex"] > * {
        min-width: min(100%, 180px);
        max-width: 100%;
      }
      [style*="display:grid"],
      [style*="display: grid"] {
        max-width: 100%;
        min-width: 0;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)) !important;
      }
      h1, h2, h3, h4 { margin: 1.1em 0 0.55em; line-height: 1.25; color: ${fg}; }
      h1 { font-size: 1.35rem; }
      h2 { font-size: 1.15rem; }
      h3 { font-size: 1rem; }
      p, ul, ol, blockquote, table, pre { margin: 0.75em 0; }
      ul, ol { padding-left: 1.35rem; }
      a { color: ${accent}; }
      table { width: 100%; border-collapse: collapse; overflow: hidden; }
      th, td { border: 1px solid ${border}; padding: 8px 10px; vertical-align: top; }
      th { background: ${surface}; text-align: left; font-weight: 600; }
      code { border-radius: 6px; background: ${surface}; padding: 0.1rem 0.35rem; color: ${accent}; }
      pre {
        max-width: 100%;
        overflow-x: auto;
        border-radius: 8px;
        background: ${codeBg};
        padding: 12px;
        color: #ebeae4;
      }
      pre code { background: transparent; color: inherit; padding: 0; }
      blockquote {
        border-left: 3px solid ${accent};
        background: ${surface};
        padding: 10px 12px;
        color: ${muted};
      }
      img, svg, canvas, video { max-width: 100%; height: auto; }
    </style>
  </head>
  <body>${html}</body>
</html>`;
}

function HtmlAnswerFrame({ content }: { content: string }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState(180);
  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const debouncedContent = useDebouncedValue(content, 80);
  const srcDoc = useMemo(() => buildSandboxHtml(debouncedContent, isDark), [debouncedContent, isDark]);

  const resizeFrame = () => {
    const iframe = iframeRef.current;
    const documentElement = iframe?.contentDocument?.documentElement;
    const body = iframe?.contentDocument?.body;

    if (!documentElement || !body) {
      return;
    }

    const nextHeight = Math.ceil(
      Math.max(documentElement.scrollHeight, body.scrollHeight, documentElement.offsetHeight, body.offsetHeight) + 4,
    );

    if (Number.isFinite(nextHeight)) {
      const clampedHeight = Math.max(120, nextHeight);
      setHeight((currentHeight) =>
        Math.abs(currentHeight - clampedHeight) > 2 ? clampedHeight : currentHeight,
      );
    }
  };

  useEffect(() => {
    const firstFrame = window.requestAnimationFrame(resizeFrame);
    const secondFrame = window.setTimeout(resizeFrame, 80);

    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.clearTimeout(secondFrame);
    };
  }, [debouncedContent]);

  return (
    <div className="w-full overflow-x-auto overscroll-x-contain">
      <iframe
        ref={iframeRef}
        title="HTML answer preview"
        sandbox="allow-same-origin"
        scrolling="no"
        srcDoc={srcDoc}
        onLoad={resizeFrame}
        className="block w-full border-0 bg-transparent"
        style={{
          height,
          width: '100%',
          overflow: 'hidden',
        }}
      />
    </div>
  );
}

function HtmlAnswerPreview({ content }: { content: string }) {
  const l = useReaderChatLocaleText();
  const segments = useMemo(() => parseHtmlAnswerSegments(content), [content]);

  if (segments.length === 0) {
    return (
      <div className="rounded-[var(--pq-radius-lg)] border border-[var(--pq-accent-border)] bg-[var(--pq-accent-bg)] px-3 py-2 text-xs leading-5 text-[var(--pq-accent)]">
        {l('正在生成可视化回答...', 'Generating visual preview...')}
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-3">
      {segments.map((segment, index) =>
        segment.kind === 'html' ? (
          <HtmlAnswerFrame key={`html-${index}`} content={segment.content} />
        ) : (
          <MarkdownPreview
            key={`markdown-${index}`}
            content={segment.content}
            className="text-sm leading-7"
          />
        ),
      )}
    </div>
  );
}

const CHAT_COMPOSER_COMPACT_WIDTH = 540;
const CHAT_COMPOSER_ULTRA_COMPACT_WIDTH = 360;
const CHAT_COMPOSER_MAX_TEXTAREA_HEIGHT = 240;
const CHAT_AUTO_SCROLL_BOTTOM_THRESHOLD = 2;

function isNearScrollBottom(element: HTMLElement, threshold = CHAT_AUTO_SCROLL_BOTTOM_THRESHOLD) {
  return element.scrollHeight - element.scrollTop - element.clientHeight <= threshold;
}

export interface ChatWorkspacePanelProps {
  sessions: DocumentChatSession[];
  selectedSessionId: string;
  messages: DocumentChatMessage[];
  input: string;
  loading: boolean;
  error: string;
  hasBlocks: boolean;
  selectedExcerpt: SelectedExcerpt | null;
  attachments: DocumentChatAttachment[];
  qaModelPresets: QaModelPreset[];
  selectedQaPresetId: string;
  qaRagEnabled: boolean;
  qaAnswerRenderMode: DocumentChatRenderMode;
  qaReasoningEffort: ModelReasoningEffort;
  screenshotLoading: boolean;
  runningSessionIds?: string[];
  assistantDetached?: boolean;
  layoutMode?: 'compact' | 'workspace';
  onInputChange: (value: string) => void;
  onSubmit: (inputOverride?: string) => void;
  onStop?: () => void;
  onSaveSessionAsNote?: () => void;
  onEditUserMessage?: (messageId: string, newContent: string) => void;
  onRegenerateAssistantMessage?: (messageId: string) => void;
  onQaPresetChange: (presetId: string) => void;
  onQaRagEnabledChange: (value: boolean) => void;
  onQaAnswerRenderModeChange: (mode: DocumentChatRenderMode) => void;
  onQaReasoningEffortChange: (reasoningEffort: ModelReasoningEffort) => void;
  onSessionCreate: () => void;
  onSessionSelect: (sessionId: string) => void;
  onSessionDelete: (sessionId: string) => void;
  onAppendSelectedExcerpt: () => void;
  onSelectImageAttachments: () => void;
  onSelectFileAttachments: () => void;
  onCaptureScreenshot: () => void;
  onRemoveAttachment: (attachmentId: string) => void;
  onDetachAssistant?: () => void;
  onAttachAssistant?: () => void;
  onCollapseSidebar?: () => void;
  onCitationClick?: (citation: DocumentChatCitation) => void;
  onQaPassageHover?: (payload: QaPassageHoverPayload | null) => void;
  onQaPassageDoubleClick?: (payload: QaPassageHoverPayload) => void;
  onQaPassagePin?: (payload: QaPassageHoverPayload) => void;
  onQuoteAttachmentClick?: (attachment: DocumentChatAttachment, messageId?: string) => void;
  onClearAiPinnedTarget?: () => void;
  currentPdfPage?: number;
  buddyControls?: import('./useBuddyReading').BuddyControls;
  activePinnedAnchorKey?: string | null;
  activePinnedMessageId?: string | null;
  buddyLocateSignal?: { messageId: string; anchorKey?: string; nonce: number } | null;
  onSaveAssistantMessageAsNote?: (message: DocumentChatMessage) => void;
  onPinAssistantMessageToPdf?: (message: DocumentChatMessage, distill?: boolean) => void;
  pinningMessageId?: string | null;
  onJumpToPdfPage?: (pageNumber: number) => void;
  onAddAttachment?: (attachment: DocumentChatAttachment) => void;
  onLoadPdfText?: () => Promise<string>;
  onOpenLibraryPaper?: (paperId: string) => void;
  libraryPapers?: LiteraturePaper[];
  documentTitle?: string;
  documentWorkspaceId?: string;
  readerLens?: string;
  onReaderLensChange?: (lens: string) => void;
  livingNoteMessageIds?: readonly string[];
  notesSaving?: boolean;
}

export function ChatWorkspacePanel({
  sessions,
  selectedSessionId,
  messages,
  input,
  loading,
  error,
  hasBlocks,
  selectedExcerpt,
  attachments,
  qaModelPresets,
  selectedQaPresetId,
  qaRagEnabled,
  qaAnswerRenderMode,
  qaReasoningEffort,
  screenshotLoading,
  runningSessionIds = [],
  assistantDetached = false,
  layoutMode = 'compact',
  onInputChange,
  onSubmit,
  onStop,
  onSaveSessionAsNote,
  onEditUserMessage,
  onRegenerateAssistantMessage,
  onQaPresetChange,
  onQaRagEnabledChange,
  onQaAnswerRenderModeChange,
  onQaReasoningEffortChange,
  onSessionCreate,
  onSessionSelect,
  onSessionDelete,
  onAppendSelectedExcerpt,
  onSelectImageAttachments,
  onSelectFileAttachments,
  onCaptureScreenshot,
  onRemoveAttachment,
  onDetachAssistant,
  onAttachAssistant,
  onCollapseSidebar,
  onCitationClick,
  onQaPassageHover,
  onQaPassageDoubleClick,
  onQaPassagePin,
  onQuoteAttachmentClick,
  onClearAiPinnedTarget: _onClearAiPinnedTarget,
  currentPdfPage,
  buddyControls,
  activePinnedAnchorKey = null,
  activePinnedMessageId = null,
  buddyLocateSignal = null,
  onSaveAssistantMessageAsNote,
  onPinAssistantMessageToPdf,
  pinningMessageId = null,
  onJumpToPdfPage,
  onAddAttachment,
  onLoadPdfText,
  onOpenLibraryPaper,
  libraryPapers = [],
  documentTitle = '',
  documentWorkspaceId = '',
  readerLens = 'default',
  onReaderLensChange,
  livingNoteMessageIds,
  notesSaving = false,
}: ChatWorkspacePanelProps) {
  const l = useReaderChatLocaleText();
  const locale = l('zh-CN', 'en-US') as 'zh-CN' | 'en-US';
  const panelRef = useRef<HTMLDivElement | null>(null);
  const historyRootRef = useRef<HTMLDivElement | null>(null);
  const historyPopoverRef = useRef<HTMLDivElement | null>(null);
  const historyButtonRef = useRef<HTMLButtonElement | null>(null);
  const chatRootRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const pageLayout = useThemeStore(state => state.appearance.readerLayout === 'page');
  const messageEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const compactActionsMenuRef = useRef<HTMLDivElement | null>(null);
  const shouldStickToBottomRef = useRef(true);
  const lastScrollTop = useRef(0);
  const [showLatest, setShowLatest] = useState(false);
  const returnToLatest = useCallback(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      lastScrollTop.current = el.scrollTop;
    }
    shouldStickToBottomRef.current = true;
    setShowLatest(false);
  }, []);
  const lastMessageId = messages[messages.length - 1]?.id;
  const composerInput = useImeSafeTextareaValue(input, onInputChange);
  const lastSuggestion = useRef<{ original: string; result: string }>();
  useEffect(() => { lastSuggestion.current = undefined; }, [selectedSessionId, documentWorkspaceId]);
  const handleHistoryWheelCapture = useWheelScrollDelegate({ rootRef: historyRootRef });
  const handleChatWheelCapture = useWheelScrollDelegate({ rootRef: chatRootRef });
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [draftsOnly, setDraftsOnly] = useState(false);
  const [deletingSession, setDeletingSession] = useState('');
  const [historyTarget, setHistoryTarget] = useState<{ session: string; message: string } | null>(null);
  useEffect(() => {
    if (!historyOpen) {
      setHistoryQuery('');
      setDraftsOnly(false);
      setDeletingSession('');
    }
  }, [historyOpen]);
  const [spotlightTarget, setSpotlightTarget] = useState<{
    messageId: string;
    anchorKey?: string;
  } | null>(null);
  const [pageRefCursor, setPageRefCursor] = useState(0);
  const hoverTimerRef = useRef<number | null>(null);
  const clearHoverTimerRef = useRef<number | null>(null);
  const spotlightTimerRef = useRef<number | null>(null);
  const lastLocateNonceRef = useRef(0);

  const cancelHoverTimers = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (clearHoverTimerRef.current !== null) {
      window.clearTimeout(clearHoverTimerRef.current);
      clearHoverTimerRef.current = null;
    }
  }, []);

  const scheduleQaHover = useCallback(
    (payload: QaPassageHoverPayload, delayMs: number) => {
      if (!onQaPassageHover) return;
      cancelHoverTimers();
      hoverTimerRef.current = window.setTimeout(() => {
        hoverTimerRef.current = null;
        onQaPassageHover(payload);
      }, delayMs);
    },
    [cancelHoverTimers, onQaPassageHover],
  );

  const scheduleClearQaHover = useCallback(
    (delayMs = 120) => {
      if (!onQaPassageHover) return;
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      if (clearHoverTimerRef.current !== null) {
        window.clearTimeout(clearHoverTimerRef.current);
      }
      clearHoverTimerRef.current = window.setTimeout(() => {
        clearHoverTimerRef.current = null;
        onQaPassageHover(null);
      }, delayMs);
    },
    [onQaPassageHover],
  );

  const triggerSpotlight = useCallback((messageId: string, anchorKey?: string, durationMs = 2000) => {
    if (spotlightTimerRef.current !== null) {
      window.clearTimeout(spotlightTimerRef.current);
    }
    shouldStickToBottomRef.current = false;
    setSpotlightTarget({ messageId, anchorKey });
    window.requestAnimationFrame(() => {
      const container = chatScrollRef.current;
      if (!container) return;
      const escapedMsgId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(messageId) : messageId;
      const msgEl = container.querySelector<HTMLElement>(`[data-qa-message-id="${escapedMsgId}"]`);
      if (!msgEl) return;
      let targetEl: HTMLElement = msgEl;
      if (anchorKey) {
        const escapedKey = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(anchorKey) : anchorKey;
        const anchorEl = msgEl.querySelector<HTMLElement>(`[data-src-anchor-key="${escapedKey}"]`);
        if (anchorEl) targetEl = anchorEl;
      }
      const block = targetEl.offsetHeight > container.clientHeight ? 'start' : 'center';
      targetEl.scrollIntoView({ behavior: 'smooth', block, inline: 'nearest' });
    });
    spotlightTimerRef.current = window.setTimeout(() => {
      spotlightTimerRef.current = null;
      setSpotlightTarget(null);
    }, durationMs);
  }, []);

  useEffect(() => () => {
    cancelHoverTimers();
    if (spotlightTimerRef.current !== null) {
      window.clearTimeout(spotlightTimerRef.current);
    }
  }, [cancelHoverTimers]);

  const buddyPageLinkIndex = useMemo(
    () => buildBuddyPageLinkIndex(messages),
    [messages],
  );
  const currentPageRefs = useMemo(
    () => (currentPdfPage ? buddyPageLinkIndex.get(currentPdfPage) ?? [] : []),
    [buddyPageLinkIndex, currentPdfPage],
  );

  useEffect(() => {
    setPageRefCursor(0);
  }, [currentPdfPage, selectedSessionId]);

  useEffect(() => {
    if (!buddyLocateSignal || buddyLocateSignal.nonce === lastLocateNonceRef.current) {
      return;
    }
    lastLocateNonceRef.current = buddyLocateSignal.nonce;
    triggerSpotlight(buddyLocateSignal.messageId, buddyLocateSignal.anchorKey, 2000);
  }, [buddyLocateSignal, triggerSpotlight]);
  const [composerWidth, setComposerWidth] = useState(0);
  const [compactActionsOpen, setCompactActionsOpen] = useState(false);
  const [compactActionsAnchor, setCompactActionsAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const edit = buddyControls?.drafts?.get(selectedSessionId)?.edit;
  const editingMessageId = edit?.id;
  const editingDraft = edit?.text ?? '';
  const setEdit = buddyControls?.setEdit;
  const [expandedThinkingMap, setExpandedThinkingMap] = useState<Record<string, boolean>>({});
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportCopied, setExportCopied] = useState(false);
  const exportButtonRef = useRef<HTMLButtonElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    setExportMenuOpen(false);
  }, [selectedSessionId]);
  useEffect(() => {
    if (!exportMenuOpen) return undefined;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        exportMenuRef.current?.contains(target) ||
        exportButtonRef.current?.contains(target)
      ) {
        return;
      }
      setExportMenuOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [exportMenuOpen]);
  const [claimReview, setClaimReview] = useState<{ messageId: string; selection?: string }>();
  const [selectionQuotePopover, setSelectionQuotePopover] = useState<{
    messageId?: string;
    text: string;
    top: number;
    left: number;
    modelLabel?: string;
  } | null>(null);
  const selectionQuotePopoverRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    setClaimReview(undefined);
    setSelectionQuotePopover(null);
  }, [selectedSessionId, documentWorkspaceId]);
  const reviewedMessage = claimReview && messages.find(m => m.id === claimReview.messageId && m.role === 'assistant');
  const chosenSections = buddyControls?.scope === 'sections' ? buddyControls.sections : null;
  useEffect(() => {
    if (!chosenSections?.length) return;
    const frame = window.requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [chosenSections]);
  const lastAttachment = attachments[attachments.length - 1];
  useEffect(() => {
    if (lastAttachment?.kind !== 'quote' && lastAttachment?.kind !== 'screenshot') return;
    const frame = window.requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [lastAttachment?.id]);
  const runningSessionIdSet = useMemo(() => new Set(runningSessionIds), [runningSessionIds]);
  const workspaceMode = layoutMode === 'workspace';
  const orderedSessions = useMemo(
    () => [...sessions].sort((left, right) => right.updatedAt - left.updatedAt),
    [sessions],
  );
  const questionContext = buddyControls?.preview?.reading;
  const previousAnswer = useMemo(() => {
    if (loading || attachments.length || !questionContext?.page || !input.trim()) return;
    return previousPageAnswer(orderedSessions, questionContext.page, input, questionContext);
  }, [orderedSessions, loading, attachments.length, questionContext, input]);
  const resumeAnswer = (session: string, message: string) => {
    setHistoryTarget({ session, message });
    if (session !== selectedSessionId) onSessionSelect(session);
  };
  const drafts = buddyControls?.drafts;
  const saved = drafts?.get(selectedSessionId)?.saved[0];
  const draftCount = useMemo(() => orderedSessions.reduce((count, session) => {
    const draft = drafts?.get(session.id);
    return count + (draft ? Number(hasDraftContent(draft)) + Number(!!draft.edit) + draft.saved.length : 0);
  }, 0), [drafts, orderedSessions]);
  const chatMatches = useMemo(() => historyOpen
    ? searchBuddyChats(orderedSessions, historyQuery, drafts, draftsOnly && draftCount > 0) : [],
    [historyOpen, orderedSessions, historyQuery, drafts, draftsOnly, draftCount]);
  const focusDraft = () => window.requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
  const activeSession =
    orderedSessions.find((session) => session.id === selectedSessionId) ?? orderedSessions[0] ?? null;
  const origin = activeSession?.forkedFrom;
  const parent = origin && orderedSessions.find(chat => chat.id === origin.sessionId &&
    chat.messages[origin.messageIndex]?.id === origin.questionId);
  const [sourceReview, setSourceReview] = useState<{ messageId: string; index: number }>();
  useEffect(() => setSourceReview(undefined), [selectedSessionId]);
  const savedAnswerIds = useMemo(() => new Set(livingNoteMessageIds), [livingNoteMessageIds]);
  const hasLivingNote = livingNoteMessageIds !== undefined;
  const selectedSessionRunning = Boolean(
    activeSession && runningSessionIdSet.has(activeSession.id),
  );
  const streamingAssistantMessage =
    selectedSessionRunning && messages[messages.length - 1]?.role === 'assistant';
  const evidenceIndex = buddyControls ? buddyControls.index : null;
  const presentMessage = useMemo(() => messagePresenter(evidenceIndex), [evidenceIndex]);
  const handleCreateSessionClick = useCallback(() => {
    onSessionCreate();
    setHistoryOpen(false);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }, [onSessionCreate]);
  const handleCopyMessage = useCallback(async (messageId: string, content: string) => {
    if (!content) {
      return;
    }

    try {
      const cleanText = stripQaSourceAnchors(content);
      await copyChatText(cleanText);
      setCopiedMessageId(messageId);
      window.setTimeout(() => {
        setCopiedMessageId((current) => (current === messageId ? null : current));
      }, 1600);
    } catch {
      // Ignore clipboard errors so a failed copy never interrupts reading.
    }
  }, []);
  const buildSessionMarkdown = useCallback(() => {
    const title = activeSession?.title || documentTitle || l('论文对话记录', 'Paper Chat Session');
    const header = [
      `# ${title}`,
      documentTitle ? `> ${l('论文', 'Paper')}: ${documentTitle}` : '',
      `> ${l('导出时间', 'Exported')}: ${new Date().toLocaleString(locale)}`,
    ]
      .filter(Boolean)
      .join('\n');
    const blocks: string[] = [header];
    let turn = 0;
    for (const msg of messages) {
      const clean = msg.role === 'assistant'
        ? formatBuddyAnswerMarkdown(buddyControls?.index, cleanQaAssistantOutput(msg.content), locale === 'en-US')
        : stripQaSourceAnchors(msg.content).trim();
      if (!clean) continue;
      if (msg.role === 'user') {
        turn += 1;
        blocks.push(`## Q${turn}\n\n${clean}`);
      } else {
        const modelTag = msg.modelLabel ? ` (${msg.modelLabel})` : '';
        blocks.push(`### A${Math.max(turn, 1)}${modelTag}\n\n${clean}`);
      }
    }
    return blocks.join('\n\n---\n\n');
  }, [activeSession?.title, buddyControls?.index, documentTitle, l, locale, messages]);
  const handleDownloadSessionMarkdown = useCallback(() => {
    if (messages.length === 0) return;
    const md = buildSessionMarkdown();
    const baseName = (activeSession?.title || documentTitle || 'readex-chat')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 60)
      .trim() || 'readex-chat';
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
  }, [activeSession?.title, buildSessionMarkdown, documentTitle, messages.length]);
  const handleCopySessionMarkdown = useCallback(async () => {
    if (messages.length === 0) return;
    try {
      const md = buildSessionMarkdown();
      await copyChatText(md);
      setExportCopied(true);
      window.setTimeout(() => setExportCopied(false), 1600);
      setExportMenuOpen(false);
    } catch {
      // Ignore clipboard errors.
    }
  }, [buildSessionMarkdown, messages.length]);
  const handleQuoteAssistantContent = useCallback(
    (content: string, options?: { modelLabel?: string; isSnippet?: boolean }) => {
      if (!onAddAttachment) {
        return;
      }
      const cleanText = stripQaSourceAnchors(content).trim();
      if (!cleanText) {
        return;
      }
      const clipped = cleanText.length > 6000 ? `${cleanText.slice(0, 6000)}…` : cleanText;
      const singleLine = clipped.replace(/\s+/g, ' ');
      const summary = singleLine.length > 72 ? `${singleLine.slice(0, 72)}…` : singleLine;
      const label = options?.isSnippet
        ? l('引用回复片段', 'Quoted snippet')
        : options?.modelLabel && options.modelLabel.trim().length <= 24
          ? l(`引用 · ${options.modelLabel.trim()}`, `Reply · ${options.modelLabel.trim()}`)
          : l('引用 AI 回复', 'Quoted reply');
      const attachment: DocumentChatAttachment = {
        id: `quote-reply-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        kind: 'quote',
        name: label,
        mimeType: 'text/plain',
        size: clipped.length,
        textContent: clipped,
        summary,
      };
      onAddAttachment(attachment);
      setSelectionQuotePopover(null);
      window.getSelection()?.removeAllRanges();
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [l, onAddAttachment],
  );
  const handleChatScrollMouseUp = useCallback(() => {
    if (!onAddAttachment) {
      return;
    }
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      setSelectionQuotePopover(null);
      return;
    }
    const text = selection.toString().trim();
    if (text.length < 2) {
      setSelectionQuotePopover(null);
      return;
    }
    const anchorEl =
      selection.anchorNode instanceof Element
        ? selection.anchorNode
        : selection.anchorNode?.parentElement ?? null;
    const focusEl =
      selection.focusNode instanceof Element
        ? selection.focusNode
        : selection.focusNode?.parentElement ?? null;
    const replyBody =
      anchorEl?.closest('[data-assistant-reply-body="true"]') ??
      focusEl?.closest('[data-assistant-reply-body="true"]') ??
      null;
    if (!replyBody || !chatScrollRef.current?.contains(replyBody)) {
      setSelectionQuotePopover(null);
      return;
    }
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      setSelectionQuotePopover(null);
      return;
    }
    const top = Math.max(12, rect.top - 36);
    const left = Math.max(110, Math.min(window.innerWidth - 110, rect.left + rect.width / 2));
    const modelLabel = replyBody.getAttribute('data-assistant-model-label') || undefined;
    const messageId = replyBody.contains(anchorEl) && replyBody.contains(focusEl)
      ? replyBody.closest<HTMLElement>('[data-qa-message-id]')?.dataset.qaMessageId : undefined;
    setSelectionQuotePopover({ text, top, left, modelLabel, messageId });
  }, [onAddAttachment]);
  useEffect(() => {
    if (!selectionQuotePopover) {
      return undefined;
    }
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && selectionQuotePopoverRef.current?.contains(target)) {
        return;
      }
      setSelectionQuotePopover(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectionQuotePopover(null);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectionQuotePopover]);
  const localActions = useBuddyActions({
    input: composerInput.value, workspaceId: documentWorkspaceId, title: documentTitle,
    page: currentPdfPage ?? buddyControls?.currentPage ?? 0, pageCount: buddyControls?.viewport?.pageCount,
    onJump: onJumpToPdfPage, onInput: onInputChange, onSubmit,
  });
  const promptReady = composerInput.value.trim().length > 0 && !selectedSessionRunning && !buddyControls?.loadingAttachments && !screenshotLoading;
  const issue = promptReady && hasBlocks ? buddyControls?.preview?.issue : undefined;
  // If indexing failed, allow an explicit retry. Always recheck the exact
  // characters submitted, even if the deferred preview is a keystroke behind.
  const activeQaPreset =
    qaModelPresets.find((preset) => preset.id === selectedQaPresetId) ?? qaModelPresets[0] ?? null;
  const imageIssue = cliImageIssue(activeQaPreset, attachments, l);
  const canSubmit = promptReady && (localActions.local || (!imageIssue && issue !== 'too-many-pages'));
  const issueText = localActions.local ? '' : imageIssue || (issue ? formatBuddyIssue(issue, l) : '');
  const composerActions = [
    {
      key: 'image',
      icon: ImagePlus,
      label: l('添加图片', 'Add images'),
      onClick: onSelectImageAttachments,
      disabled: Boolean(buddyControls?.loadingAttachments),
    },
    {
      key: 'file',
      icon: Paperclip,
      label: l('添加文件', 'Add files'),
      onClick: onSelectFileAttachments,
      disabled: Boolean(buddyControls?.loadingAttachments),
    },
    {
      key: 'screenshot',
      icon: Camera,
      label: screenshotLoading ? l('截图中...', 'Capturing...') : l('截图', 'Screenshot'),
      onClick: onCaptureScreenshot,
      disabled: screenshotLoading,
    },
    ...(buddyControls?.pickHighlights ? [{
      key: 'highlights',
      icon: Highlighter,
      label: l('挑选高亮', 'Pick highlights'),
      onClick: buddyControls.pickHighlights,
      disabled: false,
    }] : []),
    {
      key: 'quote',
      icon: Quote,
      label: l('引用选中内容', 'Quote selection'),
      onClick: onAppendSelectedExcerpt,
      disabled: !selectedExcerpt,
    },
  ] as const;
  const compactComposer = composerWidth > 0 && composerWidth <= CHAT_COMPOSER_COMPACT_WIDTH;
  const ultraCompactComposer =
    composerWidth > 0 && composerWidth <= CHAT_COMPOSER_ULTRA_COMPACT_WIDTH;
  const qaReasoningCapability = useMemo(
    () => resolveModelReasoningCapability(activeQaPreset),
    [activeQaPreset],
  );
  const qaReasoningOptions = useMemo(
    () => getReasoningOptionsForCapability(qaReasoningCapability),
    [qaReasoningCapability],
  );
  const effectiveQaReasoningEffort = coerceReasoningEffortForCapability(
    qaReasoningEffort,
    qaReasoningCapability,
  );
  const primaryComposerActions = ultraCompactComposer
    ? []
    : compactComposer
    ? composerActions.filter((action) => action.key === 'image' || action.key === 'file')
    : composerActions;
  const secondaryComposerActions = ultraCompactComposer
    ? composerActions
    : compactComposer
    ? composerActions.filter((action) => action.key !== 'image' && action.key !== 'file')
    : [];

  useEffect(() => {
    shouldStickToBottomRef.current = true;
    lastScrollTop.current = 0;
    setShowLatest(false);
    const el = chatScrollRef.current;
    if (!el) return;
    if (!lastMessageId) {
      el.scrollTop = 0;
      return;
    }
    // Follow actual height changes, including late Markdown layout. A rapid
    // stream of tokens should neither cancel every frame nor simulate a scroll.
    const follow = () => {
      if (!shouldStickToBottomRef.current) return;
      el.scrollTop = el.scrollHeight;
      lastScrollTop.current = el.scrollTop;
    };
    const frame = window.requestAnimationFrame(follow);
    const body = messageEndRef.current?.parentElement;
    const observer = new ResizeObserver(follow);
    if (body) observer.observe(body);
    observer.observe(el);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [lastMessageId, selectedSessionId]);

  useEffect(() => {
    if (!historyTarget || historyTarget.session !== selectedSessionId) return;
    triggerSpotlight(historyTarget.message);
    setHistoryTarget(null);
  }, [selectedSessionId, historyTarget, triggerSpotlight]);

  // A failed revision can restore an edit far above the last response.
  useEffect(() => {
    if (!editingMessageId) return;
    shouldStickToBottomRef.current = false;
    const frame = window.requestAnimationFrame(() => {
      const field = chatScrollRef.current?.querySelector<HTMLTextAreaElement>('[data-edit-input]');
      if (!field) return;
      field.scrollIntoView({ block: 'nearest' });
      field.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [editingMessageId, selectedSessionId]);

  useEffect(() => {
    const composerElement = composerRef.current;

    if (!composerElement) {
      return undefined;
    }

    setComposerWidth(Math.round(composerElement.getBoundingClientRect().width));

    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const observer = new ResizeObserver((entries) => {
      const nextWidth = Math.round(entries[0]?.contentRect.width ?? 0);
      setComposerWidth((current) => {
        const bucket = (width: number) =>
          width <= 0
            ? 0
            : width <= CHAT_COMPOSER_ULTRA_COMPACT_WIDTH
              ? 1
              : width <= CHAT_COMPOSER_COMPACT_WIDTH
                ? 2
                : 3;
        return bucket(current) === bucket(nextWidth) ? current : nextWidth;
      });
    });

    observer.observe(composerElement);

    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!compactComposer) {
      setCompactActionsOpen(false);
    }
  }, [compactComposer]);

  useEffect(() => {
    if (!compactActionsOpen) {
      return undefined;
    }
    return undefined;
  }, [compactActionsOpen]);

  useEffect(() => {
    const textareaElement = textareaRef.current;

    if (!textareaElement) {
      return;
    }

    textareaElement.style.height = '0px';
    textareaElement.style.height = `${Math.min(
      textareaElement.scrollHeight,
      CHAT_COMPOSER_MAX_TEXTAREA_HEIGHT,
    )}px`;
  }, [composerWidth, composerInput.value]);

  useEffect(() => {
    if (!historyOpen) {
      return undefined;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;

      if (
        target &&
        (historyPopoverRef.current?.contains(target) ||
          historyButtonRef.current?.contains(target))
      ) {
        return;
      }

      setHistoryOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setHistoryOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [historyOpen]);

  return (
    <div
      ref={panelRef}
      className={cn(
        'pq-chat-workspace paperquay-assistant relative flex h-full min-h-0 overflow-hidden bg-transparent',
        workspaceMode && 'min-h-[520px]',
      )}
    >
      <div
        ref={chatRootRef}
        onWheelCapture={handleChatWheelCapture}
        className="pq-reader-sidebar-chat-area flex min-h-0 min-w-0 flex-1 flex-col"
      >
        <div className="pq-toolbar pq-reader-sidebar-chat-toolbar-container shrink-0 px-3 py-2">
          <div
            className="pq-reader-sidebar-chat-toolbar grid min-h-7 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5"
          >
            <div className="min-w-0 pr-1">
              <div className="truncate text-pq-base font-semibold text-[var(--pq-text)]" title={activeSession?.title}>
                {origin && parent ? (
                  <button type="button" data-return-to-chat
                    title={l('回到原对话', 'Back to original chat') + ' · ' + parent.title}
                    aria-label={l('回到原对话', 'Back to original chat')}
                    className="flex h-7 max-w-full items-center gap-1.5 rounded px-1 text-[var(--pq-accent)] hover:bg-[var(--pq-hover)]"
                    onClick={() => resumeAnswer(parent.id, origin.questionId)}>
                    <ArrowLeft size={15} className="shrink-0" />
                    <span className="truncate">{l('回到原对话', 'Back to original chat')}</span>
                  </button>
                ) : pageLayout ? (
                  <span className="rx-folio-title">
                    <i>Buddy</i>
                    {messages.length > 0 && currentPdfPage ? <span>{l('第 ' + currentPdfPage + ' 页', 'Page ' + currentPdfPage)}</span> : null}
                  </span>
                ) : messages.length ? activeSession?.title || 'Buddy' : l('Buddy 伴读', 'Buddy')}
              </div>
            </div>

            <div className="pq-reader-sidebar-chat-toolbar-actions flex min-w-0 shrink-0 items-center justify-end gap-1">
              {assistantDetached && onAttachAssistant ? (
                <button
                  type="button"
                  onClick={onAttachAssistant}
                  title={l('停靠回侧边栏', 'Dock back to sidebar')}
                  aria-label={l('停靠回侧边栏', 'Dock back to sidebar')}
                  className="pq-icon-button h-7 w-7"
                >
                  <PanelRightOpen className="h-3.5 w-3.5" strokeWidth={1.9} />
                </button>
              ) : null}
              {!assistantDetached && onDetachAssistant ? (
                <button
                  type="button"
                  onClick={onDetachAssistant}
                  title={l('弹出为浮动窗口', 'Open as floating window')}
                  aria-label={l('弹出为浮动窗口', 'Open as floating window')}
                  className="pq-icon-button h-7 w-7"
                >
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.9} />
                </button>
              ) : null}
              {messages.length > 0 ? (
                <div className="relative">
                  <button
                    ref={exportButtonRef}
                    type="button"
                    onClick={() => setExportMenuOpen((open) => !open)}
                    title={l('导出对话', 'Export chat')}
                    aria-label={l('导出对话', 'Export chat')}
                    aria-expanded={exportMenuOpen}
                    className={cn(
                      'pq-icon-button h-7 w-7',
                      exportMenuOpen && 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]',
                    )}
                  >
                    {exportCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" strokeWidth={2} />
                    ) : (
                      <Download className="h-3.5 w-3.5" strokeWidth={1.9} />
                    )}
                  </button>
                  {exportMenuOpen ? (
                    <div
                      ref={exportMenuRef}
                      className="pq-card pq-model-menu absolute right-0 top-8 z-40 w-[190px] p-1 shadow-[0_14px_36px_rgba(15,23,42,0.18)]"
                    >
                      <button
                        type="button"
                        onClick={handleDownloadSessionMarkdown}
                        className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-sm text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
                      >
                        <Download className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                        <span>{l('导出为 Markdown (.md)', 'Export as Markdown (.md)')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopySessionMarkdown()}
                        className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-sm text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
                      >
                        <Copy className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                        <span>{l('复制整段 Markdown', 'Copy full Markdown')}</span>
                      </button>
                      {onSaveSessionAsNote ? (
                        <button
                          type="button"
                          disabled={selectedSessionRunning || notesSaving}
                          onClick={() => {
                            onSaveSessionAsNote();
                            setExportMenuOpen(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-sm text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
                        >
                          <FilePlus2 className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                          <span>{hasLivingNote ? l('整段追加到精读笔记', 'Append session to note') : l('整段存为精读笔记', 'Save session as note')}</span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
              <button
                ref={historyButtonRef}
                type="button"
                onClick={() => setHistoryOpen((open) => !open)}
                title={draftCount ? l(`历史记录 · ${draftCount} 条未发送草稿`, `History · ${draftCount} unsent drafts`) : l('历史记录', 'History')}
                data-has-drafts={draftCount > Number(Boolean(input.trim() || attachments.length)) || undefined}
                aria-label={l('历史记录', 'History')}
                aria-expanded={historyOpen}
                className={cn(
                  'pq-icon-button h-7 w-7',
                  historyOpen && 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]',
                )}
              >
                <MessageSquareText className="h-3.5 w-3.5" strokeWidth={1.9} />
              </button>
              <button
                type="button"
                onClick={handleCreateSessionClick}
                title={l('新对话', 'New Chat')}
                aria-label={l('新对话', 'New Chat')}
                className="pq-icon-button h-7 w-7 shrink-0"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.9} />
              </button>
              {onCollapseSidebar ? (
                <button
                  type="button"
                  onClick={onCollapseSidebar}
                  title={l('收起侧边栏', 'Collapse sidebar')}
                  aria-label={l('收起侧边栏', 'Collapse sidebar')}
                  className="pq-icon-button h-8 w-8"
                >
                  <PanelRightClose className="h-3.5 w-3.5" strokeWidth={1.9} />
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {currentPageRefs.length > 0 && currentPdfPage ? (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)] px-3 py-1 text-pq-xs text-[var(--pq-text-muted)]">
            <button
              type="button"
              onClick={() => {
                const idx = pageRefCursor % currentPageRefs.length;
                const ref = currentPageRefs[idx];
                if (ref) {
                  triggerSpotlight(ref.messageId, ref.anchorKey, 1800);
                  setPageRefCursor((idx + 1) % currentPageRefs.length);
                }
              }}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left transition-colors hover:text-[var(--pq-accent)]"
              title={currentPageRefs[pageRefCursor % currentPageRefs.length]?.snippet}
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pq-accent)]" />
              <span className="truncate font-medium tabular-nums">
                {l(
                  `第 ${currentPdfPage} 页 · ${currentPageRefs.length} 处 Buddy 解读`,
                  `p.${currentPdfPage} · ${currentPageRefs.length} Buddy ref${currentPageRefs.length > 1 ? 's' : ''}`,
                )}
              </span>
            </button>
            {currentPageRefs.length > 1 ? (
              <div className="flex shrink-0 items-center gap-0.5">
                <span className="mr-0.5 tabular-nums text-[var(--pq-text-faint)]">
                  {(pageRefCursor % currentPageRefs.length) + 1}/{currentPageRefs.length}
                </span>
                <button
                  type="button"
                  aria-label={l('上一处解读', 'Previous reference')}
                  onClick={() => {
                    const nextIdx = (pageRefCursor - 1 + currentPageRefs.length) % currentPageRefs.length;
                    setPageRefCursor(nextIdx);
                    const ref = currentPageRefs[nextIdx];
                    if (ref) triggerSpotlight(ref.messageId, ref.anchorKey, 1800);
                  }}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                >
                  <ChevronUp className="h-3 w-3" strokeWidth={1.9} />
                </button>
                <button
                  type="button"
                  aria-label={l('下一处解读', 'Next reference')}
                  onClick={() => {
                    const nextIdx = (pageRefCursor + 1) % currentPageRefs.length;
                    setPageRefCursor(nextIdx);
                    const ref = currentPageRefs[nextIdx];
                    if (ref) triggerSpotlight(ref.messageId, ref.anchorKey, 1800);
                  }}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                >
                  <ChevronDown className="h-3 w-3" strokeWidth={1.9} />
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        <div
          ref={chatScrollRef}
          data-wheel-scroll-target
          onMouseUp={handleChatScrollMouseUp}
          onScroll={(event) => {
            const el = event.currentTarget;
            if (isNearScrollBottom(el)) shouldStickToBottomRef.current = true;
            else if (el.scrollTop < lastScrollTop.current) shouldStickToBottomRef.current = false;
            lastScrollTop.current = el.scrollTop;
            setShowLatest(!shouldStickToBottomRef.current);
            if (selectionQuotePopover) {
              setSelectionQuotePopover(null);
            }
          }}
          className="pq-reader-sidebar-chat-scroll min-h-0 flex-1 overflow-y-auto overscroll-y-contain bg-transparent px-4 py-4"
        >
          {messages.length === 0 ? (
            buddyControls ? (
              <BuddyStarter controls={buddyControls} sessions={orderedSessions} onResume={resumeAnswer}
                onFill={question => {
                  // Switching suggestions replaces just our addition. Keep any
                  // original or subsequently edited question in the draft.
                  const last = lastSuggestion.current;
                  const original = last?.result === composerInput.value ? last.original : composerInput.value;
                  const result = original.trim() && !original.endsWith(question)
                    ? original.trimEnd() + '\n' + question : original.endsWith(question) ? original : question;
                  lastSuggestion.current = { original, result };
                  onInputChange(result);
                  window.requestAnimationFrame(() => textareaRef.current?.focus());
                }}
              />
            ) : <div className="text-center text-pq-base text-[var(--pq-text-muted)]">ReadEx Buddy</div>
          ) : (
            <div
              className="rx-chat-entries mx-auto max-w-3xl space-y-2.5"
              onMouseLeave={() => scheduleClearQaHover(120)}
            >
              {messages.map((message, messageIndex) => {
                const assistantMessage = message.role === 'assistant';
                const hasLaterTurns = messageIndex + (assistantMessage ? 1 : 2) < messages.length;
                const retryLabel = hasLaterTurns ? l('另开对话重答', 'Retry in a new chat') : l('重试', 'Retry');
                const isInNote = savedAnswerIds.has(message.id);
                const { rawMessageContent, htmlAnswer, renderHtmlPreview, checks, renderedMessageContent } =
                  presentMessage(message, streamingAssistantMessage && messages[messages.length - 1]?.id === message.id);
                const qaContextBadge = assistantMessage ? formatQaContextBadge(message.qaContext, l) : null;
                const qaContextHint = assistantMessage ? formatQaContextHint(message.qaContext, l) : null;
                const qaContextBadgeTone = assistantMessage
                  ? getQaContextBadgeTone(message.qaContext)
                  : 'neutral';
                const buildBlockHoverPayload = (element: HTMLElement): QaPassageHoverPayload | null => {
                  if (element.querySelector('[data-src-unverified]')) return null;
                  const text = element.textContent?.trim() ?? '';
                  if (!text) return null;
                  const citationLabels = Array.from(
                    element.querySelectorAll<HTMLElement>('[data-cite-label]'),
                  )
                    .map((node) => node.dataset.citeLabel ?? '')
                    .filter(Boolean);
                  const sourceAnchors: QaInlineSourceAnchor[] = Array.from(
                    element.querySelectorAll<HTMLElement>('[data-src-quote]'),
                  )
                    .map((node) => {
                      const quote = node.dataset.srcQuote?.trim() ?? '';
                      const pageNum = Number(node.dataset.srcPage ?? 0);
                      const anchorKey = node.dataset.srcAnchorKey?.trim() || undefined;
                      return {
                        pageNumber: Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : undefined,
                        quote,
                        anchorKey,
                      };
                    })
                    .filter((item) => item.quote.length > 0);
                  return {
                    text,
                    messageId: message.id,
                    anchorKey: sourceAnchors[0]?.anchorKey,
                    citationLabels,
                    citations: message.citations,
                    sourceAnchors: sourceAnchors.length > 0 ? sourceAnchors : undefined,
                  };
                };
                const emitBlockHover = (element: HTMLElement) => {
                  if (!onQaPassageHover) return;
                  const payload = buildBlockHoverPayload(element);
                  if (payload) scheduleQaHover(payload, 140);
                };
                const emitBlockDoubleClick = (element: HTMLElement) => {
                  const selText = window.getSelection()?.toString().trim() ?? '';
                  if (selText.length > 0) return;
                  const pinHandler = onQaPassagePin ?? onQaPassageDoubleClick;
                  if (!pinHandler) return;
                  const payload = buildBlockHoverPayload(element);
                  if (payload) {
                    cancelHoverTimers();
                    onQaPassageHover?.(null);
                    pinHandler(payload);
                  }
                };
                const isMessageSpotlighted = spotlightTarget?.messageId === message.id;

                return (
                  <div
                    key={message.id}
                    data-qa-message-id={message.id}
                    data-reader-role={message.role}
                    className={cn(
                      'group flex flex-col transition-colors duration-200',
                      streamingAssistantMessage && messageIndex >= messages.length - 2 && 'pq-msg-in',
                      assistantMessage ? 'items-stretch' : 'items-end',
                      isMessageSpotlighted && !spotlightTarget?.anchorKey && 'pq-qa-spotlight',
                    )}
                  >
                    {assistantMessage ? (
                      <div
                        className="w-full min-w-0"
                        data-assistant-reply-body="true"
                        data-assistant-model-label={message.modelLabel || ''}
                      >
                        {message.reasoningContent?.trim() ? (() => {
                          const isStreamingThis = streamingAssistantMessage && messages[messages.length - 1]?.id === message.id;
                          const hasOverride = Object.prototype.hasOwnProperty.call(expandedThinkingMap, message.id);
                          const isExpanded = hasOverride ? expandedThinkingMap[message.id] : (isStreamingThis && !rawMessageContent);
                          const reasoningText = message.reasoningContent.trim();
                          return (
                            <div className="mb-2.5 rounded-[var(--pq-radius-md)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)]">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedThinkingMap((current) => ({
                                    ...current,
                                    [message.id]: !isExpanded,
                                  }))
                                }
                                className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-pq-sm font-medium text-[var(--pq-text-muted)] transition hover:text-[var(--pq-text)]"
                              >
                                <Brain className={cn('h-3.5 w-3.5 shrink-0 text-[var(--pq-accent)]', isStreamingThis && !rawMessageContent && 'animate-pulse')} strokeWidth={1.8} />
                                <span>
                                  {isStreamingThis && !rawMessageContent
                                    ? l('思考中…', 'Thinking…')
                                    : l('思考过程', 'Thinking process')}
                                </span>
                                <span className="text-pq-xs text-[var(--pq-text-faint)]">
                                  ({reasoningText.length} {l('字', 'chars')})
                                </span>
                                <span className="ml-auto">
                                  {isExpanded ? (
                                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                                  )}
                                </span>
                              </button>
                              {isExpanded ? (
                                <div className="max-h-[260px] overflow-y-auto border-t border-[var(--pq-border-subtle)] px-2.5 py-2 text-pq-sm leading-[1.55] whitespace-pre-wrap text-[var(--pq-text-muted)]">
                                  {reasoningText}
                                </div>
                              ) : null}
                            </div>
                          );
                        })() : null}
                        {renderHtmlPreview ? (
                          rawMessageContent ? (
                            <HtmlAnswerPreview content={rawMessageContent} />
                          ) : loading ? (
                            <div className="inline-flex items-center gap-2 py-0.5 text-pq-base font-medium">
                              <span className="pq-status-dot shrink-0" />
                              <span className="pq-shimmer-text">{l('思考中…', 'Thinking…')}</span>
                            </div>
                          ) : null
                        ) : renderedMessageContent ? (
                          <MarkdownPreview
                            content={renderedMessageContent}
                            components={{
                              p: ({ children, className: pClassName, ...props }) => (
                                <p
                                  {...props}
                                  onMouseEnter={(event) => emitBlockHover(event.currentTarget)}
                                  onMouseLeave={() => scheduleClearQaHover(120)}
                                  onDoubleClick={(event) => emitBlockDoubleClick(event.currentTarget)}
                                  className={cn(
                                    pClassName,
                                    onQaPassageHover &&
                                      'rounded-[var(--pq-radius-sm)] px-1 -mx-1 transition-colors duration-150 hover:bg-[var(--pq-accent-soft)]',
                                  )}
                                >
                                  {children}
                                </p>
                              ),
                              li: ({ children, className: liClassName, ...props }) => (
                                <li
                                  {...props}
                                  onMouseEnter={(event) => {
                                    event.stopPropagation();
                                    emitBlockHover(event.currentTarget);
                                  }}
                                  onMouseLeave={(event) => {
                                    event.stopPropagation();
                                    scheduleClearQaHover(120);
                                  }}
                                  onDoubleClick={(event) => {
                                    event.stopPropagation();
                                    emitBlockDoubleClick(event.currentTarget);
                                  }}
                                  className={cn(
                                    liClassName,
                                    onQaPassageHover &&
                                      'rounded-[var(--pq-radius-sm)] px-1 -mx-1 transition-colors duration-150 hover:bg-[var(--pq-accent-soft)]',
                                  )}
                                >
                                  {children}
                                </li>
                              ),
                              blockquote: ({ children, className: bqClassName, ...props }) => (
                                <blockquote
                                  {...props}
                                  onMouseEnter={(event) => emitBlockHover(event.currentTarget)}
                                  onMouseLeave={() => scheduleClearQaHover(120)}
                                  onDoubleClick={(event) => emitBlockDoubleClick(event.currentTarget)}
                                  className={cn(
                                    bqClassName,
                                    onQaPassageHover &&
                                      'rounded-[var(--pq-radius-sm)] transition-colors duration-150 hover:bg-[var(--pq-accent-soft)]',
                                  )}
                                >
                                  {children}
                                </blockquote>
                              ),
                              a: ({ href, children, ...props }) => {
                                const sourceAnchor = href ? parseQaSourceAnchorHref(href) : null;
                                if (sourceAnchor) {
                                  const checkIndex = checks.findIndex(item => item.anchor.anchorKey === sourceAnchor.anchorKey &&
                                    item.anchor.quote === sourceAnchor.quote);
                                  const check = checks[checkIndex];
                                  if (check && check.status !== 'matched' && check.status !== 'pending') {
                                    const hint = check.status === 'elsewhere' && check.excerpt
                                      ? l('页码不符，查看第 ' + check.excerpt.page + ' 页候选', 'Page mismatch. Check p.' + check.excerpt.page)
                                      : l('引文待核对，查看详情', 'Unverified quote. Check the source');
                                    return (
                                      <button type="button" data-src-unverified={check.status} className="pq-source-warning"
                                        title={hint} aria-label={'p.' + sourceAnchor.pageNumber + ' · ' + hint}
                                        onClick={event => {
                                          event.stopPropagation();
                                          cancelHoverTimers();
                                          onQaPassageHover?.(null);
                                          setSourceReview({ messageId: message.id, index: checkIndex });
                                        }}>
                                        <CircleHelp size={12} />{children}
                                      </button>
                                    );
                                  }
                                  const isPinnedChip =
                                    activePinnedMessageId === message.id &&
                                    Boolean(activePinnedAnchorKey) &&
                                    activePinnedAnchorKey === sourceAnchor.anchorKey;
                                  const isCurrentPdfPageChip =
                                    Boolean(currentPdfPage) &&
                                    sourceAnchor.pageNumber === currentPdfPage;
                                  const isAnchorSpotlighted =
                                    isMessageSpotlighted &&
                                    Boolean(spotlightTarget?.anchorKey) &&
                                    spotlightTarget?.anchorKey === sourceAnchor.anchorKey;
                                  return (
                                    <button
                                      type="button"
                                      data-src-page={sourceAnchor.pageNumber}
                                      data-src-quote={sourceAnchor.quote}
                                      data-src-anchor-key={sourceAnchor.anchorKey}
                                      title={l(
                                        `第 ${sourceAnchor.pageNumber ?? '?'} 页：${sourceAnchor.quote}（点击锁定并跳转）`,
                                        `p.${sourceAnchor.pageNumber ?? '?'}: ${sourceAnchor.quote} (click to pin & jump)`,
                                      )}
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        cancelHoverTimers();
                                        onQaPassageHover?.(null);
                                        (onQaPassagePin ?? onQaPassageDoubleClick)?.({
                                          text: sourceAnchor.quote,
                                          messageId: message.id,
                                          anchorKey: sourceAnchor.anchorKey,
                                          label: sourceAnchor.pageNumber ? `p.${sourceAnchor.pageNumber}` : undefined,
                                          sourceAnchors: [sourceAnchor],
                                          citations: message.citations,
                                        });
                                      }}
                                      onMouseEnter={(event) => {
                                        event.stopPropagation();
                                        scheduleQaHover(
                                          {
                                            text: sourceAnchor.quote,
                                            messageId: message.id,
                                            anchorKey: sourceAnchor.anchorKey,
                                            label: sourceAnchor.pageNumber ? `p.${sourceAnchor.pageNumber}` : undefined,
                                            sourceAnchors: [sourceAnchor],
                                            citations: message.citations,
                                          },
                                          60,
                                        );
                                      }}
                                      onMouseLeave={(event) => {
                                        event.stopPropagation();
                                        scheduleClearQaHover(120);
                                      }}
                                      className={cn(
                                        'ml-1 inline-flex items-center gap-1 rounded-[var(--pq-radius-sm)] border px-1.5 py-0 text-pq-xs font-medium leading-[1.35] transition-colors',
                                        isPinnedChip
                                          ? 'border-[var(--pq-accent)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)]'
                                          : isCurrentPdfPageChip
                                            ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                                            : 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)] hover:border-[var(--pq-accent)]',
                                        isAnchorSpotlighted && 'ring-2 ring-[var(--pq-accent)]',
                                      )}
                                    >
                                      {isCurrentPdfPageChip && !isPinnedChip ? (
                                        <span className="h-1 w-1 rounded-full bg-[var(--pq-accent)]" />
                                      ) : null}
                                      {children}
                                    </button>
                                  );
                                }

                                if (href?.startsWith('#pq-page-') && onJumpToPdfPage) {
                                  const pageNum = Number(href.slice('#pq-page-'.length));
                                  if (Number.isFinite(pageNum) && pageNum >= 1) {
                                    return (
                                      <button
                                        type="button"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          cancelHoverTimers();
                                          onQaPassageHover?.(null);
                                          const parentText = event.currentTarget.parentElement?.textContent?.trim() ?? '';
                                          if (onQaPassagePin && parentText) {
                                            onQaPassagePin({
                                              text: `p.${pageNum} ${parentText}`,
                                              messageId: message.id,
                                              label: `p.${pageNum}`,
                                              citations: message.citations,
                                            });
                                          } else {
                                            onJumpToPdfPage(pageNum);
                                          }
                                        }}
                                        onMouseEnter={(event) => {
                                          const parentText = event.currentTarget.parentElement?.textContent?.trim() ?? '';
                                          scheduleQaHover(
                                            {
                                              text: `p.${pageNum} ${parentText}`.trim(),
                                              messageId: message.id,
                                              citations: message.citations,
                                            },
                                            80,
                                          );
                                        }}
                                        onMouseLeave={() => scheduleClearQaHover(120)}
                                        className={cn(
                                          'mx-0.5 inline-flex items-center rounded-[var(--pq-radius-sm)] border px-1 text-pq-sm font-medium transition-colors hover:underline',
                                          currentPdfPage === pageNum
                                            ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                                            : 'border-transparent bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]',
                                        )}
                                      >
                                        {children}
                                      </button>
                                    );
                                  }
                                }

                                const citation =
                                  href && onCitationClick
                                    ? findCitationByHref(href, message.citations)
                                    : null;

                                if (citation && onCitationClick) {
                                  return (
                                    <button
                                      type="button"
                                      data-cite-label={citation.label}
                                      onClick={() => {
                                        cancelHoverTimers();
                                        onQaPassageHover?.(null);
                                        onCitationClick(citation);
                                      }}
                                      onMouseEnter={(event) => {
                                        event.stopPropagation();
                                        scheduleQaHover(
                                          {
                                            text: citation.previewText ?? '',
                                            messageId: message.id,
                                            citationLabels: [citation.label],
                                            citations: message.citations,
                                            directCitation: citation,
                                          },
                                          60,
                                        );
                                      }}
                                      onMouseLeave={(event) => {
                                        event.stopPropagation();
                                        scheduleClearQaHover(120);
                                      }}
                                      className="font-medium text-[var(--pq-accent)] underline underline-offset-2 transition hover:text-[var(--pq-accent-hover)]"
                                    >
                                      [{children}]
                                    </button>
                                  );
                                }

                                if (href && message.citations && findCitationByHref(href, message.citations)) {
                                  return <span className="text-[var(--pq-text-faint)]">[{children}]</span>;
                                }

                                return (
                                  <a href={href} target="_blank" rel="noreferrer" {...props}>
                                    {children}
                                  </a>
                                );
                              },
                            }}
                            className={cn(
                              'space-y-2 text-pq-base leading-[1.6] [&_p]:my-1 [&_p]:leading-[1.6]',
                              !rawMessageContent && loading && 'text-[var(--pq-text-faint)]',
                            )}
                          />
                        ) : loading ? (
                          <div className="inline-flex items-center gap-2 py-0.5 text-pq-base font-medium">
                            <span className="pq-status-dot shrink-0" />
                            <span className="pq-shimmer-text">{l('思考中…', 'Thinking…')}</span>
                          </div>
                        ) : null}

                        {buddyControls && rawMessageContent && !renderHtmlPreview &&
                          !(streamingAssistantMessage && messages[messages.length - 1]?.id === message.id) && (
                          <BuddyEvidencePanel
                            onReviewClaims={() => setClaimReview({ messageId: message.id })}
                            items={checks}
                            onCopy={() => copyChatText(formatBuddyAnswerMarkdown(
                              buddyControls?.index, rawMessageContent, locale === 'en-US', documentTitle,
                            ))}
                            review={sourceReview?.messageId === message.id ? sourceReview : undefined}
                            messageId={message.id}
                            onJump={onQaPassagePin ?? onQaPassageDoubleClick}
                            onPage={onJumpToPdfPage}
                            onQuote={onAddAttachment}
                          />
                        )}
                        {message.qaContext?.reading && rawMessageContent ? (
                          <BuddyAnswerSource message={message} onJump={onJumpToPdfPage} onReuse={buddyControls?.chooseSections}
                            index={buddyControls?.index} onPassage={onQaPassagePin ?? onQaPassageDoubleClick} />
                        ) : qaContextHint && !message.qaContext?.reading ? (
                          <p className="mt-1.5 text-pq-xs leading-4 text-[var(--pq-text-faint)]">
                            {qaContextHint}
                          </p>
                        ) : null}

                        {/*
                          Only surface citation chips in HTML-preview mode, where inline
                          citation links cannot be injected into the sandboxed iframe.
                          In markdown mode, citations appear as clickable inline [n] links
                          when the model actually references them; if the answer cites
                          nothing, no chips are shown.
                        */}
                        {message.citations &&
                        message.citations.length > 0 &&
                        renderHtmlPreview ? (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {message.citations.map((citation) => (
                              <button
                                key={citation.id}
                                type="button"
                                onClick={() => onCitationClick?.(citation)}
                                onMouseEnter={() =>
                                  onQaPassageHover?.({
                                    text: citation.previewText ?? '',
                                    citationLabels: [citation.label],
                                    citations: message.citations,
                                    directCitation: citation,
                                  })
                                }
                                onMouseLeave={() => onQaPassageHover?.(null)}
                                className="inline-flex items-center gap-2 rounded-full border border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] px-3 py-1 text-pq-xs text-[var(--pq-accent)] transition hover:border-[var(--pq-accent-border-strong)] hover:bg-[var(--pq-accent-bg-hover)]"
                                title={
                                  citation.previewText
                                    ? `${
                                        citation.pageIndex !== null && citation.pageIndex !== undefined
                                          ? l(`Page ${citation.pageIndex + 1}`, `Page ${citation.pageIndex + 1}`)
                                          : citation.sourceType
                                      }\n${citation.previewText}`
                                    : undefined
                                }
                              >
                                <span>[{citation.label}]</span>
                              </button>
                            ))}
                          </div>
                        ) : null}

                        {message.attachments && message.attachments.length > 0 ? (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {message.attachments.map((attachment) => {
                              const AttachmentIcon =
                                attachment.kind === 'image'
                                  ? ImagePlus
                                  : attachment.kind === 'screenshot'
                                    ? Camera
                                    : Paperclip;

                              return (
                                <span
                                  key={attachment.id}
                                  className="inline-flex items-center gap-2 rounded-full border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-3 py-1 text-xs text-[var(--pq-text-muted)]"
                                >
                                  <AttachmentIcon className="h-3.5 w-3.5" strokeWidth={1.8} />
                                  <span className="max-w-[180px] truncate">{attachment.name}</span>
                                  <span className="text-[var(--pq-text-faint)]">
                                    {formatFileSize(attachment.size)}
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        ) : null}

                        <div className="pq-answer-actions flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-pq-xs text-[var(--pq-text-muted)]">
                          <div className="flex min-w-0 items-center gap-1.5">
                            {message.modelLabel ? (
                              <span
                                title={message.modelLabel}
                                className="max-w-[140px] truncate whitespace-nowrap rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-pq-xs font-medium text-[var(--pq-text-muted)]"
                              >
                                {message.modelLabel}
                              </span>
                            ) : null}
                            {htmlAnswer ? (
                              <span className="shrink-0 whitespace-nowrap rounded-[var(--pq-radius-sm)] border border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] px-1.5 py-0.5 text-pq-xs font-semibold text-[var(--pq-accent)]">
                                HTML
                              </span>
                            ) : null}
                            {qaContextBadge && !message.qaContext?.reading ? (
                              <span
                                className={cn(
                                  'shrink-0 whitespace-nowrap rounded-[var(--pq-radius-sm)] border px-1.5 py-0.5 text-pq-xs font-medium',
                                  qaContextBadgeTone === 'success' &&
                                    'border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
                                  qaContextBadgeTone === 'warning' &&
                                    'border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400',
                                  qaContextBadgeTone === 'neutral' &&
                                    'border-[var(--pq-border)] bg-[var(--pq-surface-2)] text-[var(--pq-text-muted)]',
                                )}
                              >
                                {qaContextBadge}
                              </span>
                            ) : null}
                            <span className="shrink-0 whitespace-nowrap text-pq-xs tabular-nums text-[var(--pq-text-faint)]">
                              {formatChatSessionTime(message.createdAt, locale)}
                            </span>
                          </div>
                          {rawMessageContent ? (
                            <div className="flex shrink-0 items-center gap-0.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => void handleCopyMessage(message.id, rawMessageContent)}
                                className={cn(
                                  'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                                  copiedMessageId === message.id && 'text-emerald-500',
                                )}
                                title={copiedMessageId === message.id ? l('已复制', 'Copied') : l('复制原始内容', 'Copy raw content')}
                                aria-label={copiedMessageId === message.id ? l('已复制', 'Copied') : l('复制', 'Copy')}
                              >
                                {copiedMessageId === message.id ? (
                                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" strokeWidth={1.8} />
                                )}
                              </button>
                              {onAddAttachment ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuoteAssistantContent(rawMessageContent, {
                                      modelLabel: message.modelLabel,
                                    })
                                  }
                                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-accent)]"
                                  title={l('引用这条回复继续追问', 'Quote this reply to follow up')}
                                  aria-label={l('引用', 'Quote')}
                                >
                                  <Quote className="h-3.5 w-3.5" strokeWidth={1.8} />
                                </button>
                              ) : null}
                              {documentWorkspaceId && !htmlAnswer && messages[messageIndex - 1]?.role === 'user' &&
                                messages[messageIndex - 1]?.content.trim() && !(streamingAssistantMessage && messageIndex === messages.length - 1) && (
                                  <RecallButton source={{ workspaceId: documentWorkspaceId, sessionId: selectedSessionId, messageId: message.id }} />
                                )}
                              {onRegenerateAssistantMessage ? (
                                <button
                                  type="button"
                                  disabled={selectedSessionRunning}
                                  data-retry-answer={message.id}
                                  onClick={() => onRegenerateAssistantMessage(message.id)}
                                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:cursor-not-allowed disabled:opacity-45"
                                  title={retryLabel}
                                  aria-label={retryLabel}
                                >
                                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                                </button>
                              ) : null}
                              {(onPinAssistantMessageToPdf || onSaveAssistantMessageAsNote) ? (
                                <span className="mx-1 h-3 w-px shrink-0 bg-[var(--pq-border)]" aria-hidden="true" />
                              ) : null}
                              {onPinAssistantMessageToPdf && (
                                <BuddyPinAction
                                  working={pinningMessageId === message.id}
                                  disabled={Boolean(pinningMessageId)}
                                  onPin={distill => onPinAssistantMessageToPdf({ ...message, content: rawMessageContent }, distill)}
                                />
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  onSaveAssistantMessageAsNote?.({
                                    ...message,
                                    content: rawMessageContent,
                                  })
                                }
                                data-reading-note={isInNote ? 'saved' : 'save'}
                                disabled={!onSaveAssistantMessageAsNote || selectedSessionRunning || notesSaving}
                                className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-[var(--pq-radius-sm)] px-1.5 text-pq-xs font-medium text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:cursor-not-allowed disabled:opacity-50"
                                title={
                                  isInNote ? l('已存入精读笔记，点击查看', 'Saved. Open reading note') : hasLivingNote
                                    ? l('追加到本篇精读笔记', 'Append to reading note')
                                    : l('创建本篇精读笔记', 'Create reading note')
                                }
                              >
                                {isInNote ? <BookOpen size={13} /> : <FilePlus2 size={13} />}
                                <span>{isInNote ? l('看笔记', 'Open note') : hasLivingNote ? l('追加笔记', 'Append') : l('笔记', 'Note')}</span>
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ) : (
                      <div className={cn('rx-chat-question flex flex-col items-end', editingMessageId === message.id ? 'w-full' : 'max-w-[85%]')}>
                        {editingMessageId === message.id ? (
                          <div className="rx-question-editor w-full rounded-[var(--pq-radius-lg)] border border-[var(--pq-accent-border)] bg-[var(--pq-surface-1)] p-2 shadow-sm">
                            <textarea
                              autoFocus
                              rows={3}
                              data-edit-input
                              value={editingDraft}
                              onChange={(event) => setEdit?.({ id: message.id, text: event.target.value })}
                              onKeyDown={(event) => {
                                if (isImeComposing(event)) return;
                                if (event.key === 'Escape') {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  setEdit?.(undefined);
                                } else if (event.key === 'Enter' && !event.shiftKey) {
                                  event.preventDefault();
                                  if (!event.repeat && editingDraft.trim() && !selectedSessionRunning) {
                                    onEditUserMessage?.(message.id, editingDraft.trim());
                                  }
                                }
                              }}
                              className="w-full resize-none bg-transparent text-pq-base leading-[1.45] text-[var(--pq-text)] outline-none"
                            />
                            <div className="mt-1.5 flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEdit?.(undefined)}
                                className="rounded-[var(--pq-radius-sm)] px-2 py-1 text-pq-xs font-medium text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                              >
                                {l('取消', 'Cancel')}
                              </button>
                              <button
                                type="button"
                                data-send-edit
                                disabled={!editingDraft.trim() || selectedSessionRunning}
                                onClick={() => onEditUserMessage?.(message.id, editingDraft.trim())}
                                className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-button-bg)] px-2.5 py-1 text-pq-xs font-medium text-[var(--pq-accent-button-text)] transition-colors hover:bg-[var(--pq-accent-button-bg-hover)] disabled:opacity-50"
                              >
                                {hasLaterTurns ? l('另开对话发送', 'Send in a new chat') : l('重新发送', 'Resend')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="pq-chat-bubble-user min-w-0 rounded-[var(--pq-radius-md)] border-0 bg-[var(--pq-surface-2)] px-2.5 py-1 text-pq-base leading-[1.45] text-[var(--pq-text)]">
                            <MarkdownPreview
                              content={renderedMessageContent}
                              className="space-y-1 text-pq-base leading-[1.45] text-[var(--pq-text)] [&_p]:my-0 [&_p]:leading-[1.45] [&_ol]:my-1 [&_ul]:my-1"
                            />
                          </div>
                        )}

                        {message.attachments && message.attachments.length > 0 ? (
                          <div className="mt-1.5 flex flex-wrap justify-end gap-1.5">
                            {message.attachments.map((attachment) => {
                              const AttachmentIcon =
                                attachment.kind === 'quote'
                                  ? Quote
                                  : attachment.kind === 'paper'
                                    ? BookOpen
                                    : attachment.kind === 'image'
                                      ? ImagePlus
                                      : attachment.kind === 'screenshot'
                                        ? Camera
                                        : Paperclip;

                              const quotePageNumber =
                                attachment.kind === 'quote' || attachment.kind === 'screenshot'
                                  ? attachment.pdfLocation?.pageNumber : undefined;
                              if (quotePageNumber && onQuoteAttachmentClick) {
                                return (
                                  <button
                                    key={attachment.id}
                                    type="button"
                                    onClick={() => onQuoteAttachmentClick(attachment, message.id)}
                                    title={l(
                                      `点击跳转到第 ${quotePageNumber} 页原文\n${attachment.textContent || attachment.summary || attachment.name}`,
                                      `Jump to quote on p.${quotePageNumber}\n${attachment.textContent || attachment.summary || attachment.name}`,
                                    )}
                                    className="inline-flex max-w-[260px] cursor-pointer items-center gap-1.5 rounded-[var(--pq-radius-sm)] border border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] px-2 py-0.5 text-pq-xs text-[var(--pq-accent)] transition-colors hover:border-[var(--pq-accent)]"
                                  >
                                    <AttachmentIcon className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                                    <span className="shrink-0 font-medium">{attachment.name}</span>
                                    <span className="shrink-0 tabular-nums opacity-80">p.{quotePageNumber}</span>
                                    {attachment.summary ? (
                                      <span className="truncate opacity-75">{attachment.summary}</span>
                                    ) : null}
                                  </button>
                                );
                              }

                              return (
                                <span
                                  key={attachment.id}
                                  title={attachment.textContent || attachment.summary || attachment.name}
                                  className="inline-flex max-w-[260px] items-center gap-1.5 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 py-0.5 text-pq-xs text-[var(--pq-text-muted)]"
                                >
                                  <AttachmentIcon className="h-3 w-3 shrink-0 text-[var(--pq-accent)]" strokeWidth={1.8} />
                                  <span className="shrink-0 font-medium text-[var(--pq-text)]">{attachment.name}</span>
                                  {(attachment.kind === 'quote' || attachment.kind === 'paper') && attachment.summary ? (
                                    <span className="truncate opacity-75">{attachment.summary}</span>
                                  ) : (
                                    <span className="shrink-0 text-[var(--pq-text-faint)]">
                                      {formatFileSize(attachment.size)}
                                    </span>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        ) : null}

                        {editingMessageId !== message.id ? (
                          <span className="rx-question-actions mt-1 flex items-center gap-1.5 px-1 text-pq-xs text-[var(--pq-text-faint)] opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100">
                            <span>{formatChatSessionTime(message.createdAt, locale)}</span>
                            {onEditUserMessage && setEdit && !editingMessageId ? (
                              <button
                                type="button"
                                disabled={selectedSessionRunning}
                                data-edit-question={message.id}
                                onClick={() => setEdit({ id: message.id, text: rawMessageContent })}
                                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-pq-xs font-medium text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:cursor-not-allowed disabled:opacity-45"
                                title={hasLaterTurns ? l('编辑并另开对话', 'Edit in a new chat') : l('编辑并重发', 'Edit and resend')}
                              >
                                <Pencil className="h-3 w-3" strokeWidth={1.8} />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(message.id, rawMessageContent)}
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-pq-xs font-medium text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                              title={l('复制', 'Copy')}
                            >
                              {copiedMessageId === message.id ? (
                                <Check className="h-3 w-3" strokeWidth={1.8} />
                              ) : (
                                <Copy className="h-3 w-3" strokeWidth={1.8} />
                              )}
                            </button>
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })}

              {loading && !streamingAssistantMessage ? (
                <div className="pq-msg-in inline-flex items-center gap-2 py-0.5 text-pq-base font-medium">
                  <span className="pq-status-dot shrink-0" />
                  <span className="pq-shimmer-text">{l('思考中…', 'Thinking…')}</span>
                </div>
              ) : null}

              <div ref={messageEndRef} />
            </div>
          )}

          {error ? (
            <div className="mt-4 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-error-bg)] px-4 py-3 text-pq-base text-[var(--pq-error)]">
              {error}
            </div>
          ) : null}
        </div>

        {showLatest && messages.length > 0 && (
          <div className="relative z-10 h-0 shrink-0">
            <button type="button" data-chat-latest onClick={returnToLatest}
              title={l('回到底部', 'Jump to latest')} aria-label={l('回到底部', 'Jump to latest')}
              className="absolute bottom-2 right-4 grid h-8 w-8 place-items-center rounded-full border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text)] shadow-sm hover:bg-[var(--pq-hover)]">
              <ArrowUp className="rotate-180" size={16} />
            </button>
          </div>
        )}
        {reviewedMessage && (
          <BuddyClaimReview key={reviewedMessage.id} index={buddyControls?.index} messageId={reviewedMessage.id}
            content={cleanQaAssistantOutput(reviewedMessage.content)} selection={claimReview?.selection}
            onJump={onQaPassagePin ?? onQaPassageDoubleClick} onPage={onJumpToPdfPage} onQuote={onAddAttachment}
            onClose={() => setClaimReview(undefined)} />
        )}
        {selectionQuotePopover ? (
          <div
            ref={selectionQuotePopoverRef}
            style={{
              top: `${selectionQuotePopover.top}px`,
              left: `${selectionQuotePopover.left}px`,
            }}
            className="pq-popover-in rx-reply-selection fixed z-[9999] -translate-x-1/2"
          >
            {buddyControls && selectionQuotePopover.messageId && !streamingAssistantMessage &&
              <button type="button" data-review-selection aria-haspopup="dialog"
                onMouseDown={event => event.preventDefault()}
                onClick={() => {
                  setClaimReview({ messageId: selectionQuotePopover.messageId!, selection: selectionQuotePopover.text });
                  setSelectionQuotePopover(null);
                  window.getSelection()?.removeAllRanges();
                }}>
                <Search size={13} />{l('核对这句', 'Review')}
              </button>}
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() =>
                handleQuoteAssistantContent(selectionQuotePopover.text, {
                  isSnippet: true,
                  modelLabel: selectionQuotePopover.modelLabel,
                })
              }
            >
              <Quote className="h-3 w-3 text-[var(--pq-accent)]" strokeWidth={2} />
              {l('引用追问', 'Quote reply')}
            </button>
          </div>
        ) : null}

        <div className="pq-reader-sidebar-chat-composer-footer shrink-0 bg-transparent px-3 pb-3 pt-1.5">
          <div className="mx-auto w-full max-w-3xl">
          {previousAnswer && (
            <button type="button" className="pq-previous-answer mb-1 flex w-full items-center gap-1.5 rounded-md bg-[var(--pq-accent-soft)] px-2.5 py-1.5 text-left text-pq-sm text-[var(--pq-accent)]"
              onClick={() => resumeAnswer(previousAnswer.session, previousAnswer.message)}>
              <BookOpen size={14} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">{questionContext?.scope === 'passage'
                ? l('这一段问过相同问题', 'Already asked about this passage')
                : questionContext?.scope === 'sections' ? l('相同选节下问过这个问题', 'Already asked about this selection')
                  : l('这一页问过相同问题', 'Already asked on this page')}</span>
              <span className="shrink-0 font-medium">{l('查看上次回答', 'View answer')}</span>
            </button>
          )}
          {localActions.dialog}
          <ReaderBuddyToolsBar
            key={documentWorkspaceId + ':' + selectedSessionId}
            onOrganize={localActions.open}
            questions={buddyControls?.questions}
            documentWorkspaceId={documentWorkspaceId}
            documentTitle={documentTitle}
            libraryPapers={libraryPapers}
            readerLens={readerLens}
            onReaderLensChange={onReaderLensChange}
            onAddAttachment={onAddAttachment}
            clips={buddyControls?.clips}
            currentPage={currentPdfPage ?? buddyControls?.currentPage}
            onComposePrompt={prompt => {
              if (buddyControls?.composePrompt) buddyControls.composePrompt(prompt);
              else {
                prompt.attachments.forEach(item => onAddAttachment?.(item));
                onInputChange([composerInput.value.trimEnd(), prompt.input].filter(Boolean).join('\n'));
              }
              focusDraft();
            }}
            onLoadPdfText={onLoadPdfText}
            onOpenLibraryPaper={onOpenLibraryPaper}
            hasPdf={hasBlocks}
          />
          {buddyControls?.loadingAttachments && (
            <div role="status" className="mb-2 flex items-center gap-2 text-pq-sm text-[var(--pq-text-muted)]">
              <Loader2 size={13} className="animate-spin" />{l('正在本机读取附件…', 'Reading attachments locally…')}
            </div>
          )}
          {saved && buddyControls?.swapSaved && <div className="rx-saved-question" role="status">
            <span className="shrink-0 font-medium">{l('暂存', 'Saved')}</span>
            <span className="min-w-0 flex-1 truncate" title={saved.input}>{saved.input || saved.attachments[0]?.name}</span>
            {!!saved.attachments.length && <span className="flex shrink-0 items-center gap-1"><Paperclip size={12} />{saved.attachments.length}</span>}
            <button type="button" className="pq-button" disabled={buddyControls.loadingAttachments || screenshotLoading}
              data-swap-draft onClick={() => { buddyControls.swapSaved?.(selectedSessionId, 0); focusDraft(); }}>
              {input.trim() || attachments.length ? l('交换草稿', 'Swap drafts') : l('取回', 'Restore')}
            </button>
          </div>}
          {attachments.length > 0 && <BuddyAttachments items={attachments} onRemove={onRemoveAttachment} />}

          <div
            ref={composerRef}
            className="pq-chat-composer pq-assistant-composer px-2.5 pb-2 pt-2"
          >
            {!localActions.local && <>
            {buddyControls && hasBlocks && <BuddyReadingBar controls={buddyControls} hasAttachments={attachments.length > 0} />}
            {buddyControls && !selectedSessionRunning && !attachments.length && !buddyControls.loadingAttachments && onAddAttachment && (
              <BuddyGuideChip controls={buddyControls} onUse={({ page, text }) => {
                onAddAttachment({
                  id: 'guide-' + Date.now(), kind: 'quote', name: l('原句 · 第 ' + page + ' 页', 'Sentence · p. ' + page),
                  mimeType: 'text/plain', textContent: text, size: text.length, summary: text.slice(0, 72),
                  pdfLocation: { pageNumber: page },
                });
                buddyControls.setScope('attachments');
                if (!composerInput.value.trim()) onInputChange(l('请用白话解释这句话，保留原文的限定条件。', 'Explain this sentence in plain terms, keeping its qualifications.'));
                window.requestAnimationFrame(() => textareaRef.current?.focus());
              }} />
            )}
            {buddyControls && <BuddyReferenceLinks controls={buddyControls} />}
            {buddyControls && <BuddySectionChips controls={buddyControls} onJump={onJumpToPdfPage} />}
            {buddyControls && <BuddyFragmentPicker controls={buddyControls} onJump={onQaPassagePin ?? onQaPassageDoubleClick} />}
            </>}
            {localActions.notice}
            {issueText && issueText !== error && (
              <div role="status" className="px-1 pb-1 text-pq-sm leading-relaxed text-[var(--pq-error)]">
                {issueText}
              </div>
            )}
            <textarea
              ref={textareaRef}
              value={composerInput.value}
              onChange={composerInput.onChange}
              onCompositionStart={composerInput.onCompositionStart}
              onCompositionEnd={composerInput.onCompositionEnd}
              onBlur={composerInput.onBlur}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  if (isImeComposing(event) || composerInput.isComposingRef.current) {
                    return;
                  }

                  event.preventDefault();
                  if (!event.repeat && canSubmit) {
                    localActions.submit(event.currentTarget.value);
                  }
                }
              }}
              placeholder={
                hasBlocks
                  ? attachments.some(a => a.kind === 'screenshot')
                    ? l('想了解图里的哪一部分？', 'Ask about the selected region…')
                    : attachments.some(a => a.kind === 'quote')
                      ? l('想问这段原文的什么问题？', 'Ask about the selected passage…')
                      : chosenSections?.length === 2
                        ? l('想对照这两节了解什么？', 'Compare the two selected sections…')
                        : chosenSections?.length
                          ? l('围绕选中的章节提问…', 'Ask about the selected section…')
                          : buddyControls?.scope === 'passage'
                            ? l('问问这一段', 'Ask about this passage')
                            : l('问 Buddy', 'Ask Buddy')
                  : l('打开 PDF 后提问…', 'Open a PDF first…')
              }
              aria-label={l('向 Buddy 提问', 'Ask Buddy')}
              className="min-h-[36px] w-full resize-none overflow-y-auto border-0 bg-transparent px-0.5 py-0 text-pq-base leading-[1.45] text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
            />

            <div className="mt-1 flex flex-nowrap items-center justify-between gap-1.5">
              <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-0.5 overflow-visible">
                {primaryComposerActions.map((action) => {
                  const Icon = action.icon;

                  return (
                    <button
                      key={action.key}
                      type="button"
                      onClick={action.onClick}
                      data-composer-action={action.key}
                      disabled={action.disabled}
                      title={action.label}
                      aria-label={action.label}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {action.key === 'screenshot' && screenshotLoading ? (
                        <Loader2 className="h-[13px] w-[13px] animate-spin" strokeWidth={1.8} />
                      ) : (
                        <Icon className="h-[13px] w-[13px]" strokeWidth={1.8} />
                      )}
                    </button>
                  );
                })}

                {secondaryComposerActions.length > 0 ? (
                  <div ref={compactActionsMenuRef} className="relative shrink-0">
                    <button
                      type="button"
                      onClick={(event) => {
                        const rect = event.currentTarget.getBoundingClientRect();
                        setCompactActionsAnchor({ x: rect.left, y: rect.top - 6 });
                        setCompactActionsOpen((open) => !open);
                      }}
                      title={l('更多操作', 'More actions')}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                      aria-label={l('更多操作', 'More actions')}
                      aria-expanded={compactActionsOpen}
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                    </button>

                    {compactActionsOpen ? (
                      <FloatingMenuSurface
                        x={compactActionsAnchor.x}
                        y={compactActionsAnchor.y}
                        placement="up"
                        onClose={() => setCompactActionsOpen(false)}
                        className="pq-card pq-popover-in min-w-[180px] p-2 shadow-[var(--pq-shadow-dialog)]"
                      >
                        {secondaryComposerActions.map((action) => {
                          const Icon = action.icon;

                          return (
                            <button
                              key={action.key}
                              type="button"
                              onClick={() => {
                                setCompactActionsOpen(false);
                                action.onClick();
                              }}
                              data-composer-action={action.key}
                              disabled={'disabled' in action ? action.disabled : false}
                              className={cn(
                                'flex w-full items-center gap-3 rounded-[var(--pq-radius-md)] px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-50',
                                'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                              )}
                            >
                              {'key' in action && action.key === 'screenshot' && screenshotLoading ? (
                                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.8} />
                              ) : (
                                <Icon className="h-4 w-4" strokeWidth={1.8} />
                              )}
                              <span>{action.label}</span>
                            </button>
                          );
                        })}
                      </FloatingMenuSurface>
                    ) : null}
                  </div>
                ) : null}

              </div>

              <div className="pq-composer-models flex min-w-0 items-center gap-0.5">
                <ModelPresetPicker
                  l={l}
                  presets={qaModelPresets}
                  selectedPresetId={selectedQaPresetId}
                  onChange={onQaPresetChange}
                  title={l('选择模型', 'Choose model')}
                  className="max-w-[140px] min-w-0"
                  ghost
                />
                {qaReasoningOptions.length > 0 ? (
                  <ReasoningEffortPicker
                    l={l}
                    value={effectiveQaReasoningEffort}
                    onChange={onQaReasoningEffortChange}
                    options={qaReasoningOptions}
                    title={qaReasoningCapability.mode === 'toggle' ? l('思考模式', 'Thinking mode') : l('思考强度', 'Reasoning effort')}
                    ghost
                  />
                ) : null}
                {selectedSessionRunning ? (
                  onStop ? (
                    <button
                      type="button"
                      onClick={onStop}
                      data-stop-reply
                      title={l('停止生成', 'Stop generating')}
                      aria-label={l('停止生成', 'Stop generating')}
                      className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-error-bg)] px-2 text-pq-xs font-medium text-[var(--pq-error)] transition-colors hover:opacity-90"
                    >
                      <Square className="h-2.5 w-2.5 fill-current" strokeWidth={2} />
                      <span className="sr-only">{l('停止', 'Stop')}</span>
                    </button>
                  ) : (
                    <span
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-[var(--pq-text-muted)]"
                      title={l('回复中', 'Replying')}
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.8} />
                    </span>
                  )
                ) : (
                  <button type="button" disabled={!canSubmit} className="pq-ask-submit"
                    title={issueText || l('发送 (Enter)，Shift + Enter 换行', 'Send (Enter), Shift + Enter for a new line')}
                    aria-label={l('发送', 'Send')} onClick={() => localActions.submit(composerInput.value)}>
                    <ArrowUp size={16} strokeWidth={2.2} />
                  </button>
                )}
              </div>
            </div>
          </div>
          </div>
        </div>
      </div>

      {historyOpen ? (
        <div
          ref={historyPopoverRef}
          className="pq-card pq-model-menu absolute right-3 top-[58px] z-40 flex max-h-[min(70%,440px)] w-[300px] max-w-[calc(100%-24px)] flex-col overflow-hidden p-0 shadow-[var(--pq-shadow-popover)]"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--pq-border-subtle)] px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--pq-text)]">
              <MessageSquareText className="h-4 w-4 shrink-0 text-[var(--pq-accent)]" strokeWidth={1.9} />
              <span>{l('对话历史', 'Chat History')}</span>
              {draftCount > 0 && <button type="button" className="rx-draft-filter" aria-pressed={draftsOnly}
                title={l('只看未发送的草稿，关闭论文后清除', 'Show unsent drafts. Cleared when you close this paper.')}
                onClick={() => { setDraftsOnly(value => !value); setDeletingSession(''); }}>
                {l(`草稿 ${draftCount}`, `Drafts ${draftCount}`)}
              </button>}
            </div>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              title={l('关闭', 'Close')}
              aria-label={l('关闭', 'Close')}
              className="pq-icon-button h-7 w-7"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.9} />
            </button>
          </div>

          {draftsOnly && draftCount > 0 && <p className="px-3 pt-2 text-pq-xs text-[var(--pq-text-muted)]">
            {l('仅在本文打开期间保留。', 'Kept while this paper is open.')}
          </p>}
          <label className="pq-history-search">
            <Search size={14} />
            <input
              autoFocus
              type="search"
              value={historyQuery}
              onChange={event => { setHistoryQuery(event.target.value); setDeletingSession(''); }}
              placeholder={draftsOnly && draftCount ? l('搜索草稿', 'Search drafts') : l('搜索对话', 'Search chats')}
              aria-label={l('搜索本文对话', 'Search chats in this paper')}
            />
          </label>
          <div
            ref={historyRootRef}
            onWheelCapture={handleHistoryWheelCapture}
            data-wheel-scroll-target
            className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-2"
          >
            {chatMatches.length > 0 ? (
              <div className="space-y-0.5">
                {chatMatches.map(({ session, messageId, editId, page, snippet, draft, savedIndex }) => {
                  const active = session.id === selectedSessionId;
                  const running = runningSessionIdSet.has(session.id);
                  const owner = drafts?.get(session.id);
                  const busy = running || owner?.loadingAttachments || (active && screenshotLoading);
                  const canDelete = !messageId && !historyQuery.trim() && !draftsOnly;
                  if (canDelete && deletingSession === session.id) return (
                    <div className="rx-delete-chat" key={session.id}>
                      <span>{draft ? l('删除对话和未发送的草稿？', 'Delete this chat and unsent drafts?')
                        : l('删除这段对话？', 'Delete this chat?')}</span>
                      <div className="flex justify-end gap-2">
                        <button type="button" className="pq-button" autoFocus onClick={() => setDeletingSession('')}>{l('取消', 'Cancel')}</button>
                        <button type="button" className="pq-button text-[var(--pq-error)]" disabled={busy}
                          onClick={() => { setDeletingSession(''); onSessionDelete(session.id); }}>{l('确认删除', 'Delete')}</button>
                      </div>
                    </div>
                  );

                  return (
                    <div
                      key={session.id + ':' + (editId ? 'edit' : messageId ?? savedIndex ?? 'current')}
                      data-chat-edit={editId}
                      data-chat-session={session.id}
                      data-chat-draft={draft || undefined}
                      className={cn(
                        'group flex items-center gap-1 rounded-[var(--pq-radius-sm)] px-2 py-1.5 transition',
                        active ? 'bg-[var(--pq-accent-soft)]' : 'hover:bg-[var(--pq-hover)]',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const target = editId ?? messageId;
                          if (target) setHistoryTarget({ session: session.id, message: target });
                          if (savedIndex !== undefined) buddyControls?.swapSaved?.(session.id, savedIndex);
                          onSessionSelect(session.id);
                          if (editId) window.requestAnimationFrame(() => chatScrollRef.current?.querySelector<HTMLTextAreaElement>('[data-edit-input]')?.focus({ preventScroll: true }));
                          else if (draft) focusDraft();
                          setHistoryOpen(false);
                        }}
                        disabled={savedIndex !== undefined && (owner?.loadingAttachments || screenshotLoading)}
                        className="min-w-0 flex-1 rounded-[var(--pq-radius-md)] px-1 py-1 text-left"
                      >
                        <div
                          className={cn(
                            'truncate text-sm font-medium',
                            active ? 'text-[var(--pq-accent)]' : 'text-[var(--pq-text)]',
                          )}
                        >
                          {draft && <span className="rx-draft-label">{editId ? l('编辑中', 'Editing') : savedIndex !== undefined ? l('暂存', 'Saved') : l('草稿', 'Draft')}</span>}
                          {!draft && session.forkedFrom && <span aria-hidden="true">↳ </span>}
                          {draft && snippet ? snippet : session.title || l('未命名对话', 'Untitled Chat')}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-pq-xs text-[var(--pq-text-muted)]">
                          {page && <span className="shrink-0 text-[var(--pq-accent)]">p.{page}</span>}
                          <span className="truncate">{draft ? session.title || l('新对话', 'New Chat') : snippet || formatChatSessionTime(session.updatedAt, locale)}</span>
                        </div>
                      </button>
                      {running && !messageId ? (
                        <Loader2
                          className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--pq-accent)]"
                          strokeWidth={1.8}
                        />
                      ) : null}
                      {canDelete && <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (session.messages.length || draft) setDeletingSession(session.id);
                          else onSessionDelete(session.id);
                        }}
                        className="pq-icon-button h-7 w-7 shrink-0 rounded-[var(--pq-radius-sm)] border border-transparent bg-transparent text-[var(--pq-error)] opacity-0 transition-colors hover:bg-[var(--pq-error-bg)] focus:opacity-100 disabled:text-[var(--pq-text-faint)] disabled:opacity-40 group-hover:opacity-100"
                        aria-label={l('删除会话', 'Delete chat')}
                        title={l('删除会话', 'Delete chat')}
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                      </button>}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-[var(--pq-radius-sm)] border border-dashed border-[var(--pq-border)] px-4 py-6 text-center text-sm leading-6 text-[var(--pq-text-muted)]">
                {historyQuery.trim() ? l('这篇论文中没有匹配的对话。', 'No matching chats in this paper.') :
                  l('暂无对话记录。', 'No chat history yet.')}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ChatPanel(props: ChatWorkspacePanelProps) {
  const l = useReaderChatLocaleText();

  return (
    <SectionCard
      title={l('文档问答', 'Document Chat')}
      description={l('围绕当前论文进行多轮问答。', 'Run multi-turn QA grounded in the current paper.',
      )}
      icon={<MessageSquare className="h-4 w-4" strokeWidth={1.8} />}
      contentClassName="p-0"
    >
      <ChatWorkspacePanel {...props} />
    </SectionCard>
  );
}
