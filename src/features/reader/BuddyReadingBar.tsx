import { useRef, useState } from 'react';
import { useThemeStore } from '../../stores/useThemeStore';
import { SceneArt } from '../appearance/SceneArt';
import {
  ArrowUpRight, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, Compass, FileText, Gauge, ListTree, Pilcrow,
  MessageCircle, Paperclip, Pin, PinOff, ScanLine, Sparkles, TextSearch, Waypoints, X,
} from 'lucide-react';
import { FloatingMenuSurface } from '../../components/FloatingMenuSurface';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { BuddyScope, DocumentChatMessage, DocumentChatSession } from '../../types/reader';
import type { BuddyControls } from './useBuddyReading';
import { referenceLabel } from '../pdf/pdfReferenceIndex';
import { previousPageAnswer } from './buddyHistory';
import { isSectionSelection } from './buddySections';
import { fragmentAt, type ReadingFragment } from './buddyIndex';
import type { QaPassageHoverPayload } from './qaPdfMatchEngine';
import { formatQaContextBadge, formatQaContextHint } from './readerQaContext';

const compact = (n: number) => n < 1000 ? String(n) : (n / 1000).toFixed(1) + 'k';

export function BuddyPinAction({ working, disabled, onPin }: {
  working: boolean;
  disabled: boolean;
  onPin: (distill: boolean) => void;
}) {
  const l = useLocaleText();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <div className="inline-flex items-center">
      <button type="button" disabled={disabled} onClick={() => onPin(false)}
        className="pq-icon-button h-6 gap-1 whitespace-nowrap px-1.5 text-pq-xs disabled:opacity-50"
        title={l('批注到 PDF，使用本地摘录', 'Pin a local excerpt to the PDF')}>
        <Pin size={12} strokeWidth={1.8} />
        {working ? l('提炼中…', 'Distilling…') : l('批注', 'Pin')}
      </button>
      <button type="button" disabled={disabled} aria-expanded={Boolean(menu)} className="pq-icon-button h-6 w-4"
        aria-label={l('更多批注方式', 'More pin options')}
        onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu({ x: rect.right - 240, y: rect.top - 6 });
        }}>
        <ChevronDown size={12} />
      </button>
      {menu && (
        <FloatingMenuSurface x={menu.x} y={menu.y} placement="up" onClose={() => setMenu(null)}
          className="pq-buddy-menu">
          <button type="button" className="pq-buddy-option" autoFocus onClick={() => { setMenu(null); onPin(false); }}>
            <Pin size={15} />
            <span><strong>{l('直接批注', 'Pin excerpt')}</strong>
              <small>{l('摘取问题和回答，保留原对话链接', 'Keep a local excerpt and a link to the chat')}</small></span>
          </button>
          <button type="button" className="pq-buddy-option" onClick={() => { setMenu(null); onPin(true); }}>
            <Sparkles size={15} />
            <span><strong>{l('AI 提炼后批注', 'Distill with AI and pin')}</strong>
              <small>{l('额外调用 1 次模型', 'Uses one additional model request')}</small></span>
          </button>
        </FloatingMenuSurface>
      )}
    </div>
  );
}

export function BuddyReadingBar({ controls, hasAttachments }: {
  controls: BuddyControls;
  hasAttachments: boolean;
}) {
  const l = useLocaleText();
  const [menu, setMenu] = useState<{ x: number; y: number; usage: boolean; showText?: boolean } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { preview, scope, pinned, togglePin, fullTokens, currentPage } = controls;
  const info = preview?.reading;
  const page = controls.pinnedPage ?? currentPage;
  const compare = controls.sections.length === 2;
  const options = [
    ...(controls.sections.length ? [{ id: 'sections', icon: ListTree,
      name: compare ? l('对照两节', 'Compare') : l('选定章节', 'Selected'),
      description: l('本轮只带选节摘录与附件，不含对话历史', 'Excerpts and attachments for this turn. No history.') }] : []),
    { id: 'auto', icon: Compass, name: l('智能', 'Auto'), description: l('结合阅读位置、问题和相关原文', 'Focus and relevant passages') },
    { id: 'passage', icon: Pilcrow, name: l('当前段', 'Passage'),
      description: l('只带眼前一段和本轮附件，不含历史', 'One short excerpt and attachments. No history.'),
      disabled: !controls.index?.pages.has(controls.pinned ? page : currentPage) },
    { id: 'page', icon: FileText, name: l('当前页', 'Page'), description: l('只取阅读页的正文', 'Text of the focused page') },
    { id: 'section', icon: ListTree, name: l('当前章节', 'Section'),
      description: controls.focusHeading || l('未识别到章节标题', 'No section detected'), disabled: !controls.focusHeading },
    { id: 'attachments', icon: Paperclip, name: l('仅附件', 'Attachments'),
      description: hasAttachments ? l('仅提问和本轮附件，忽略历史', 'Question and attachments only') : l('请先引用原文或添加文件', 'Add a quote or file first'), disabled: !hasAttachments },
    { id: 'full', icon: BookOpen, name: l('全文', 'Full text'),
      description: fullTokens ? l('本轮发送全文，约 ', 'This turn only, ~') + compact(fullTokens) + ' tokens' : l('本轮发送完整文本', 'Entire text for one turn') },
  ];
  const active = options.find(o => o.id === (info?.scope ?? scope)) ?? options[0];
  const position = (pinned ? l('固定 ', 'Pinned ') :
    controls.viewport?.guided ? l('尺内 ', 'Guide ') : l('正在读', 'Reading ')) +
    l('第 ' + page + ' 页', 'p.' + page);
  const pinLabel = pinned ? l('取消固定，跟随阅读位置', 'Unpin and follow reading position')
    : l(`固定当前阅读位置 · 第 ${currentPage} 页`, `Pin reading position · p.${currentPage}`);
  const showPage = active.id !== 'attachments' && active.id !== 'sections';
  const textShare = fullTokens && info && info.paperTokens
    ? Math.ceil(100 * info.paperTokens / fullTokens) : 0;
  const openMenu = (button: HTMLButtonElement, usage: boolean) => {
    trigger.current = button;
    const bounds = button.getBoundingClientRect();
    setMenu({ x: usage ? bounds.right - 300 : bounds.left, y: bounds.top - 7, usage });
  };
  const close = () => {
    setMenu(null);
    trigger.current?.focus({ preventScroll: true });
  };
  const rows = info && [
    [l('论文原文', 'Paper'), info.paperTokens],
    [l('对话历史', 'History'), info.historyTokens],
    [l('问题、指令及附件文字', 'Prompt, question & attachments'), info.estimatedInput - info.paperTokens - info.historyTokens],
  ] as const;

  return (
    <div className="pq-reading-bar">
      <button type="button" data-buddy-scope={active.id} className="pq-scope-button"
        title={l('选择提问范围', 'Choose context') + (controls.focusHeading ? ' · ' + controls.focusHeading : '')}
        aria-expanded={Boolean(menu && !menu.usage)} aria-haspopup="menu"
        onClick={e => openMenu(e.currentTarget, false)}>
        <active.icon size={14} strokeWidth={1.8} />
        <span className="font-medium">{active.name}</span>
        {showPage && <span className="pq-scope-page">{position}</span>}
        <ChevronDown size={12} />
      </button>
      {showPage && (
        <button type="button" className="pq-reading-pin" aria-pressed={pinned}
          aria-label={pinLabel} onClick={togglePin} title={pinLabel}>
          {pinned ? <PinOff size={13} /> : <Pin size={13} />}
        </button>
      )}
      <button type="button" className="pq-reading-meter" onClick={e => openMenu(e.currentTarget, true)}
        aria-expanded={Boolean(menu?.usage)} title={l('查看本轮输入估算', 'Review estimated input')}>
        <Gauge size={13} strokeWidth={1.7} />
        {info ? <span>≈ {compact(info.estimatedInput)}{info.imageCount ? ' + ' + info.imageCount + l(' 图', ' img') : ' tokens'}</span> :
          l('读取中', 'Reading…')}
      </button>
      {menu && (
        <FloatingMenuSurface x={menu.x} y={menu.y} placement="up" onClose={close}
          className="pq-buddy-menu pq-popover-in">
          {menu.usage ? (
            <div className="pq-usage-breakdown" role="dialog" aria-label={l('输入用量', 'Input usage')}>
              <strong>{l('预计输入', 'Estimated input')} {info?.estimatedInput.toLocaleString() ?? '…'} tokens</strong>
              {rows?.map(([label, count]) => (
                <div className="flex items-center justify-between gap-2" key={label}>
                  <span>{label}</span><span>{count.toLocaleString()}</span>
                </div>
              ))}
              {info?.pages.length ? <div className="pq-usage-pages">
                {info.scope === 'full' ? l('全文', 'Full text') :
                  l('原文页码 ', 'Source pages ') + info.pages.join(' · ')}
                {info.truncated && info.scope !== 'auto' ? l('（已节选）', ' (excerpted)') : ''}
              </div> : null}
              {preview?.documentText && (
                <>
                  <div className="pq-usage-sample">
                    <button type="button" aria-expanded={!!menu.showText} onClick={() => setMenu({ ...menu, showText: !menu.showText })}>
                      {menu.showText ? l('收起原文', 'Hide excerpts') : l('预览将发送的原文', 'Preview paper text')}
                      <ChevronDown size={12} className={menu.showText ? 'rotate-180' : ''} />
                    </button>
                    {textShare > 0 && textShare < 100 && <span>{l('约占全文 ', 'Of paper ~')}{textShare}%</span>}
                  </div>
                  {menu.showText && (
                    <div className="pq-usage-text" tabIndex={0}>{preview.documentText}</div>
                  )}
                </>
              )}
              <p>{l('本地估算，图片及输出另计。模型返回用量后会显示在回答下方。',
                'Local estimate excluding image and output costs. Reported usage appears below each answer when available.')}</p>
            </div>
          ) : (
            <div role="menu" aria-label={l('提问范围', 'Context')} onKeyDown={event => {
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
              event.preventDefault();
              const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
              const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
              buttons[(index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
            }}>
              <div className="pq-buddy-menu-title">{l('提问范围', 'Context')}</div>
              {options.map(({id, icon: Icon, name, description, disabled}) => (
                <button key={id} type="button" role="menuitemradio" data-scope-choice={id} aria-checked={scope === id}
                  className="pq-buddy-option" disabled={disabled}
                  autoFocus={id === scope || (id === 'auto' && active.disabled)}
                  onClick={() => { controls.setScope(id as BuddyScope); close(); }}>
                  <Icon size={16} />
                  <span className="min-w-0 flex-1"><strong>{name}</strong><small>{description}</small></span>
                  {id === scope && <Check size={15} />}
                </button>
              ))}
            </div>
          )}
        </FloatingMenuSurface>
      )}
    </div>
  );
}

export function BuddyReferenceLinks({ controls }: { controls: BuddyControls }) {
  const l = useLocaleText();
  const { preview, currentPage, pinnedPage } = controls;
  if (!preview || controls.scope !== 'auto' || preview.issue) return null;
  const { references: refs, reading, alternateFocus } = preview;
  const offPage = reading.page !== currentPage || (pinnedPage && pinnedPage !== currentPage);
  if (!refs.length && !offPage && !alternateFocus && reading.source !== 'previous' && reading.source !== 'explicit') return null;
  const pages = [...new Set(reading.pages)].sort((a, b) => a - b);
  if (!pages.length) return null;
  const pageList = (items: number[]) => l(`第 ${items.join('、')} 页`, 'p.' + items.join(', '));
  const detail = reading.source === 'previous' ? l('沿用上轮位置', 'Follow-up')
    : reading.source === 'attachment' ? l('跟随选区', 'Selection') : '';
  return (
    <div className="pq-buddy-references" aria-label={l('本轮引用', 'Sources for this turn')} role="group">
      <span title={pageList(pages)} className="rx-buddy-pages">
        {pinnedPage && pinnedPage !== currentPage ? l(`正在读第 ${currentPage} 页 · `, `Reading p.${currentPage} · `) : ''}
        {detail && detail + ' · '}{l('本轮引用 ', 'Using ')}
        {pageList(pages.slice(0, 5))}{pages.length > 5 ? ` +${pages.length - 5}` : ''}
        {!reading.imageCount && !preview.attachments.length && l(' · 仅文字', ' · Text only')}
      </span>
      {alternateFocus && (
        <button type="button" data-switch-buddy-focus onClick={() => controls.chooseFocus(alternateFocus.source)}>
          {alternateFocus.source === 'viewport' ? l('改用当前页', 'Use current page') : l('改用上轮', 'Use previous')}
          {' · p.' + alternateFocus.page}
        </button>
      )}
      {refs.map(item => {
        const name = referenceLabel(item, l('zh', 'en') === 'en');
        const label = name + ' · p.' + item.page;
        const pin = l('固定', 'Pin ') + name;
        return <div className="rx-buddy-ref-pair" key={item.page + '-' + item.offset}>
          <button type="button" data-buddy-reference={item.kind} onClick={() => controls.inspectReference(item)}
            title={l('预览原页', 'Preview source') + ' · ' + label + '\n' + item.text.slice(0, 180)}>
            {label}<ArrowUpRight size={12} aria-hidden />
          </button>
          <button type="button" data-pin-reference={item.kind} title={pin + ' · p.' + item.page}
            onClick={() => {
              const target = controls.index && fragmentAt(controls.index, item.page, item.offset);
              controls.pinFragment(target?.current ?? { page: item.page, start: item.offset, text: item.text });
            }}>
            <Pin size={11} />{pin}
          </button>
        </div>;
      })}
    </div>
  );
}

export function BuddySectionChips({ controls, onJump }: { controls: BuddyControls; onJump?: (page: number) => void }) {
  const l = useLocaleText();
  if (controls.scope !== 'sections' || !controls.sections.length) return null;
  return (
    <div className="pq-chosen-sections">
      {controls.sections.map((section, i) => (
        <div key={section.startPage + '-' + section.start} className="pq-chosen-section">
          <button type="button" onClick={() => onJump?.(section.startPage)} disabled={!onJump}
            title={section.title + ' · p.' + section.startPage}>
            <span>p.{section.startPage}</span>
            <span className="truncate">{section.title}</span>
          </button>
          <button type="button" onClick={() => controls.chooseSections(controls.sections.filter((_, n) => n !== i))}
            title={l('移除', 'Remove') + ' ' + section.title}><X size={12} /></button>
        </div>
      ))}
    </div>
  );
}

function passageLink(fragment: ReadingFragment, label: string): QaPassageHoverPayload {
  const quote = fragment.text.replace(/\s+/g, ' ').trim();
  return { text: quote, label, sourceAnchors: [{ pageNumber: fragment.page, quote }] };
}

export function BuddyFragmentPicker({ controls, onJump }: {
  controls: BuddyControls;
  onJump?: (target: QaPassageHoverPayload) => void;
}) {
  const l = useLocaleText();
  const fragment = controls.preview?.fragment;
  if (controls.scope !== 'passage' || !fragment) return null;
  const { previous, current, next, number, count } = fragment;
  const go = (target: ReadingFragment | undefined) => {
    if (!target) return;
    controls.pinFragment(target);
    onJump?.(passageLink(target, l('提问段落', 'Focused passage')));
  };
  return (
    <div className="pq-fragment" role="group" aria-label={l('本页段落', 'Passages on this page')}>
      <button type="button" className="pq-fragment-text" onClick={() => go(current)}
        title={l('固定这一段并在 PDF 中查看', 'Pin and show this passage in the PDF') + '\n' + current.text}>
        <span>{current.text}</span>
      </button>
      <div className="pq-fragment-steps">
        <button type="button" data-step="-1" disabled={!previous} onClick={() => go(previous)}
          title={l('固定到上一段', 'Pin previous passage')}><ChevronLeft size={14} /></button>
        <span aria-live="polite">{number}/{count}</span>
        <button type="button" data-step="1" disabled={!next} onClick={() => go(next)}
          title={l('固定到下一段', 'Pin next passage')}><ChevronRight size={14} /></button>
      </div>
    </div>
  );
}

export function BuddyGuideChip({ controls, onUse }: {
  controls: BuddyControls;
  onUse: (item: ReadingFragment) => void;
}) {
  const l = useLocaleText();
  const quote = controls.preview?.guideQuote;
  if (controls.scope !== 'auto' || !quote) return null;
  const title = l('仅附上这一句，不带其他段落和对话历史。发送前可以预览。', 'Use just this sentence without other passages or chat history. Preview before sending.');
  return (
    <div className="pq-fragment rx-guide-quote">
      <span className="pq-fragment-text" title={quote.text}><span data-guide-line>{quote.text}</span></span>
      <button type="button" title={title} data-guide-only onClick={() => onUse(quote)}>
        {l('只问这句', 'Just this sentence')}
      </button>
    </div>
  );
}

export function BuddyStarter({ controls, sessions, onFill, onResume }: {
  controls: BuddyControls;
  sessions: DocumentChatSession[];
  onFill: (question: string) => void;
  onResume: (id: string, messageId: string) => void;
}) {
  const l = useLocaleText();
  const scene = useThemeStore(state => state.scene);
  const night = useThemeStore(state => state.resolved === 'dark');
  const pageLayout = useThemeStore(state => state.appearance.readerLayout === 'page');
  const info = controls.preview?.reading;
  const page = controls.pinnedPage ?? controls.currentPage;
  const selected = controls.scope === 'sections' && controls.sections.length > 0;
  const comparing = selected && controls.sections.length === 2;
  const previous = selected ? undefined : previousPageAnswer(sessions, page, undefined, controls.scope === 'passage' ? info : undefined);
  const prompts = [
    { icon: TextSearch, name: l('读懂这一页', 'Explain this page'),
      question: l('用一个例子解释这页最重要的概念，并标出原文依据。', 'Explain the main idea on this page with an example and cite the text.') },
    { icon: Waypoints, name: l('梳理方法和推导', 'Walk through the method'),
      question: l('从要解决的问题开始，逐步解释论文的方法，标出关键假设和省略的推导。', 'Walk through the method, its assumptions and any skipped steps.') },
    { icon: MessageCircle, name: l('核对结论与实验证据', 'Check the evidence'),
      question: l('这篇论文的核心结论有哪些实验证据？请区分作者报告的结果、你的推断和仍然缺少的证据。', 'Which experiments support the main claims? Separate reported findings, inferences and gaps.') },
  ];
  const heading = selected ? controls.sections.map(item => item.title).join(' · ') :
    controls.focusHeading ?? '';
  if (/experiment|result|evaluat|ablation|实验|消融|结果/i.test(heading)) {
    prompts[1] = { icon: Waypoints, name: l('看懂实验设计', 'Unpack the experiment'),
      question: l('这组实验改变了什么，控制了什么？列出对比基线、指标和关键数字，标出证据。', 'Which variables change, and which stay fixed? Cite baselines, metrics and key numbers.') };
  } else if (/abstract|introduction|摘要|引言/i.test(heading)) {
    prompts[1] = { icon: Waypoints, name: l('拆解论文的核心贡献', 'Identify the contributions'),
      question: l('用“已有方法的不足、本文的改动、验证依据”三点概括论文的核心贡献。', 'Explain the gap, the contribution and the evidence for it.') };
  } else if (/method|approach|framework|model|方法|模型/i.test(heading)) {
    prompts[1] = { icon: Waypoints, name: l('拆解方法和公式', 'Break down the method'),
      question: l('按输入、关键步骤和输出讲解这段方法。遇到公式，说明各项的含义和作用。', 'Walk through this method from inputs to outputs. Explain the role of each term in the equations.') };
  }
  const short = controls.scope === 'passage';
  const equation = short && /[=≈∝∑∫≤≥]/.test(controls.preview?.fragment?.current.text ?? '');
  if (equation) {
    prompts[0] = { icon: TextSearch, name: l('读懂公式里的每一项', 'Explain each term'),
      question: l('先讲这个公式的直觉，再解释各项的作用。原文没定义的符号请标出来。', 'Give the intuition, then explain each term. Flag symbols not defined here.') };
    prompts[1] = { icon: Waypoints, name: l('用简单数值算一遍', 'Try a numerical example'),
      question: l('用一组简单数值演示这个公式怎么算，写清代入过程，标明哪些是你假设的示例值。', 'Work through this equation with simple numbers. Label any assumed values.') };
    prompts[2] = { icon: MessageCircle, name: l('检查条件和边界', 'Check assumptions and limits'),
      question: l('这个公式有哪些取值限制和边界情况？区分原文说明、数学推论和缺少的信息。', 'Check domain restrictions and edge cases. Separate explicit statements, deductions and gaps.') };
  } else if (short) {
    prompts[0] = { icon: TextSearch, name: l('用白话讲这一段', 'Explain in plain terms'),
      question: l('用三句话解释这一段，保留原文的限制条件。', 'Explain this passage in three sentences, keeping its qualifications.') };
    prompts[1] = { icon: Waypoints, name: l('拆开句子和术语', 'Unpack the wording'),
      question: l('拆解这一段中最难懂的一句，解释关键术语及其在这里的含义。', 'Unpack the hardest sentence and explain the key terms in context.') };
    prompts[2] = { icon: MessageCircle, name: l('区分假设与结论', 'Assumptions and claims'),
      question: l('只看这一段，哪些是前提，哪些是结论？请附原文。', 'Identify the premises and conclusions in this passage. Cite the text.') };
  } else if (comparing) {
    prompts[0] = { icon: TextSearch, name: l('逐项对照两节', 'Compare point by point'),
      question: l('用表格对照这两节的研究问题、关键假设和结论。每项附原文页码，缺少证据的地方请留空。', 'Compare the questions, assumptions and findings of these two sections in a table. Cite each item by page. Leave gaps blank.') };
    prompts[1] = { icon: Waypoints, name: l('从方法追到实验', 'Connect method and experiment'),
      question: l('这两节中，方法里的每个关键设计分别由哪些实验验证？列出指标和数字，指出哪些设计还缺少独立验证。', 'Which experiments test each design choice? Report the metrics, numbers and any untested choices.') };
    prompts[2] = { icon: MessageCircle, name: l('找出矛盾和遗漏', 'Look for gaps and conflicts'),
      question: l('交叉核对这两节的定义、数字和适用条件，有哪些不一致或证据缺口？分别引用原文。', 'Check these sections for conflicting definitions, numbers and conditions. Cite the source for each discrepancy.') };
  } else if (selected) {
    prompts[0] = { icon: TextSearch, name: l('读懂这一节', 'Explain the section'),
      question: l('按问题、方法、证据和结论讲解这一节，用原文解释关键术语。', 'Explain the question, approach, evidence and findings in this section, citing the original terms.') };
    prompts[2] = { icon: MessageCircle, name: l('找出隐含假设', 'Identify assumptions'),
      question: l('这一节依赖哪些没有直接写明的假设？请区分作者原话与推断。', 'What assumptions does this section rely on? Distinguish the text from inferences.') };
  }
  const attachmentsOnly = controls.scope === 'attachments';
  const quotes = controls.preview?.attachments ?? [];
  const comparingQuotes = attachmentsOnly && quotes.length > 1 &&
    quotes.every(item => item.kind === 'quote' && item.pdfLocation?.pageNumber);
  if (comparingQuotes) {
    prompts[0] = { icon: TextSearch, name: l('核对说法是否一致', 'Check for contradictions'),
      question: l('逐条引用这些原文和页码。它们的说法一致吗？哪些差异只是表述不同，哪些会改变结论？',
        'Compare the claims, citing each quote and page. Which differences are just wording, and which affect the conclusion?') };
    prompts[1] = { icon: Waypoints, name: l('比较适用条件', 'Compare conditions'),
      question: l('逐条列出原句中的对象、条件和范围。哪些可以直接比较？哪些还缺上下文？请标页码。',
        'List each passage’s subject, conditions and scope with page numbers. Which are comparable, and what context is missing?') };
    prompts[2] = { icon: MessageCircle, name: l('区分证据和推断', 'Separate evidence from inference'),
      question: l('这些原句之间有哪些证据联系？带页码列出原文明确支持的判断，再单独列出仍需验证的推断。',
        'Explain how the passages relate. Cite the pages for supported claims and list unverified inferences separately.') };
  } else if (attachmentsOnly) {
    prompts[0] = { icon: TextSearch, name: l('用白话解释', 'Explain in plain terms'),
      question: l('只根据附件，用简短的话解释它的含义。指出需要补充哪些上下文。', 'Explain the attached material briefly in plain terms. Point out any missing context.') };
    prompts[1] = { icon: Waypoints, name: l('解释术语和符号', 'Unpack terms and symbols'),
      question: l('解释附件中的关键术语和符号，标出材料没有给出定义的地方。', 'Explain key terms and symbols in the attachment, flagging missing definitions.') };
    prompts[2] = { icon: MessageCircle, name: l('哪些结论有依据', 'Which claims are supported?'),
      question: l('哪些结论能直接从附件得出？哪些还需要更多证据？', 'What follows directly from the attachment, and what needs more evidence?') };
  }
  const scanned = !attachmentsOnly && controls.ready && controls.fullTokens === 0;
  const guidedLine = !scanned && !controls.pinned && controls.viewport?.guided &&
    (controls.scope === 'auto' || short) && (!info || info.source === 'viewport') && controls.visibleLine;
  const showQuoteBelow = controls.scope === 'auto' && controls.preview?.guideQuote;
  if (guidedLine && !equation) {
    prompts[0] = { icon: TextSearch, name: l('解释尺内这句话', 'Explain the line under the guide'),
      question: l('结合上下文，解释这里的含义和它在论证中的作用。', 'In context, explain the meaning of this passage and its role in the argument.') };
  }
  return (
    <div className="pq-buddy-starter">
      <div className="pq-buddy-starter-inner">
        {pageLayout ? (
          <div className="rx-bookplate" aria-hidden="true">
            <span>{String(page).padStart(2, '0')}</span>
            {controls.viewport?.pageCount && <small>/ {String(controls.viewport.pageCount).padStart(2, '0')}</small>}
            {scene !== 'classic' && <div><SceneArt scene={scene} night={night} crop /></div>}
          </div>
        ) : scene === 'classic' ? (
          <div className="pq-reading-mark" aria-hidden="true">
            <BookOpen size={24} strokeWidth={1.6} />
          </div>
        ) : (
          <div className="rx-buddy-postcard"><SceneArt scene={scene} night={night} /></div>
        )}
        <h2>{comparingQuotes ? l('对照 ' + quotes.length + ' 处引文', 'Compare ' + quotes.length + ' quotes') :
          attachmentsOnly ? l('只看这次的附件', 'Focus on the attachments') :
          scanned ? l('从框选原文开始', 'Start with a region') :
          equation ? l('读懂这条公式', 'Read the equation') :
          short ? l('精读当前段', 'Read one passage') :
          comparing ? l('对照两节', 'Compare sections') :
          selected ? l('精读选中章节', 'Read selected section') :
          controls.pinned ? l('已固定第 ' + page + ' 页', 'Pinned to page ' + page) :
          pageLayout ? heading || l('从这一页开始', 'On this page') :
          l('正在读第 ' + page + ' 页', 'Reading page ' + page)}</h2>
        {attachmentsOnly ? <p>{l('仅附件，不含历史对话', 'Attachments only, no chat history')}</p>
          : scanned ? <p>{l('未检测到文字，可框选图片提问。', 'No text detected. Select a region to ask about it.')}</p>
          : (heading || (guidedLine && !showQuoteBelow) || equation || short) && <p className="pq-starter-focus" title={selected ? heading : controls.visibleLine || heading}>
              {guidedLine && !equation && !showQuoteBelow ? <span data-guide-line>{guidedLine}</span>
                : equation ? l('请核对公式的上下标', 'Check subscripts and superscripts')
                : short ? l('仅当前段，不含历史对话', 'Current passage only, no chat history')
                : pageLayout && !selected && !controls.pinned ? null : heading}
            </p>}
        <div className="pq-buddy-prompts">
          {!scanned && prompts.map(item => (
            <button type="button" key={item.name} onClick={() => onFill(item.question)} title={item.question}>
              <item.icon size={16} strokeWidth={1.7} />
              <span>{item.name}</span><ArrowUpRight size={14} />
            </button>
          ))}
          <button type="button" onClick={controls.onCrop} title={l('按住 Alt 拖动也可以框选', 'Or hold Alt and drag')}>
            <ScanLine size={16} strokeWidth={1.7} />
            <span>{l('框选图表或公式', 'Select a figure or equation')}</span><small>{l('Alt 拖动', 'Alt drag')}</small>
          </button>
          {previous && !attachmentsOnly && <button type="button" onClick={() => onResume(previous.session, previous.message)} title={previous.title}>
            <MessageCircle size={16} /><span>{short ? l('回看这一段的回答', 'Last answer on this passage')
              : l('继续本页上次的对话', 'Resume the last chat on this page')}</span>
            <ArrowUpRight size={14} />
          </button>}
        </div>
      </div>
    </div>
  );
}

export function BuddyAnswerSource({ message, onJump, onReuse, index, onPassage }: {
  message: DocumentChatMessage;
  index?: BuddyControls['index'];
  onPassage?: (target: QaPassageHoverPayload) => void;
  onReuse?: BuddyControls['chooseSections'];
  onJump?: (page: number) => void;
}) {
  const l = useLocaleText();
  const context = message.qaContext;
  const info = context?.reading;
  if (!info) return null;
  const showSource = () => {
    const fragment = info.scope === 'passage' && index ? fragmentAt(index, info.page, info.offset, true) : undefined;
    if (fragment && onPassage) onPassage(passageLink(fragment.current, l('提问段落', 'Focused passage')));
    else onJump?.(info.page);
  };
  const usage = context.usage;
  const timing = context.timing;
  const seconds = (ms: number) => (ms / 1000).toFixed(2) + 's';
  const counts = [
    usage?.input !== undefined && l('输入 ', 'In ') + usage.input.toLocaleString(),
    usage?.output !== undefined && l('输出 ', 'Out ') + usage.output.toLocaleString(),
  ].filter(Boolean).join(' · ');
  return (
    <div className="pq-buddy-source" title={formatQaContextHint(context, l) ?? undefined}>
      <button type="button" disabled={!onJump || info.scope === 'attachments'} onClick={showSource}>
        <FileText size={12} />{formatQaContextBadge(context, l)}
      </button>
      {isSectionSelection(info.sections) && onReuse ? (
        <button type="button" onClick={() => onReuse(info.sections!)} title={info.heading}>
          <ListTree size={12} />{l('复用选节', 'Reuse')}
        </button>
      ) : null}
      <span title={usage?.cached != null ? l('其中缓存命中 ', 'Cached input ') + usage.cached.toLocaleString() + ' tokens' : undefined}>
        {counts ? counts + ' tokens' : l('预计输入 ', 'Est. in ') + compact(info.estimatedInput) + ' tokens' +
        (info.imageCount ? ' + ' + info.imageCount + l(' 图', ' img') : '')}
      </span>
      {timing && <span data-cli-timing>
        {l('首字 ', 'First text ') + seconds(timing.firstTokenMs)}
        {timing.durationMs != null && ' · ' + l('完成 ', 'Total ') + seconds(timing.durationMs)}
      </span>}
    </div>
  );
}
