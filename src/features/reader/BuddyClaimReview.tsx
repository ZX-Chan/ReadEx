import { useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { DocumentChatAttachment } from '../../types/reader';
import { BuddyEvidencePanel } from './BuddyEvidencePanel';
import { reviewBuddyClaim, selectedClaimIndex, splitBuddyClaims } from './buddyEvidence';
import type { BuddyIndex } from './buddyIndex';
import type { QaPassageHoverPayload } from './qaPdfMatchEngine';

export function BuddyClaimReview({ index, messageId, content, selection, onClose, onJump, onPage, onQuote }: {
  index?: BuddyIndex;
  messageId: string;
  content: string;
  selection?: string;
  onClose: () => void;
  onJump?: (payload: QaPassageHoverPayload) => void;
  onPage?: (page: number) => void;
  onQuote?: (quote: DocumentChatAttachment) => void;
}) {
  const l = useLocaleText();
  const claims = useMemo(() => splitBuddyClaims(content), [content]);
  const [at, setAt] = useState(() => selection ? selectedClaimIndex(claims, selection) : 0);
  const [list, setList] = useState(at < 0);
  const selected = claims[at];
  const result = useMemo(() => selected && reviewBuddyClaim(index, selected), [selected, index]);
  const title = l('逐句核对', 'Review sentences');
  const choose = (i: number) => { setAt(i); setList(false); };
  const jump = onJump && ((target: QaPassageHoverPayload) => { onClose(); onJump(target); });
  return (
    <Modal open onClose={onClose} panelClassName="rx-claim-review" ariaLabel={title}>
      <header>
        <h2>{title}</h2>
        <button type="button" className="pq-icon-button" onClick={onClose} aria-label={l('关闭', 'Close')}><X size={16} /></button>
      </header>
      {!!claims.length && <nav>
        <button type="button" className="pq-icon-button" onClick={() => choose(at - 1)} disabled={at <= 0}
          aria-label={l('上一句', 'Previous sentence')}><ChevronLeft size={15} /></button>
        <button type="button" className="rx-claim-select" aria-expanded={list} onClick={() => setList(!list)}>
          {at < 0 ? l('选择一句', 'Choose a sentence') : l(`第 ${at + 1} 句，共 ${claims.length} 句`, `Sentence ${at + 1} of ${claims.length}`)}
          <ChevronDown size={13} />
        </button>
        <button type="button" className="pq-icon-button" onClick={() => choose(at + 1)} disabled={at + 1 >= claims.length}
          aria-label={l('下一句', 'Next sentence')}><ChevronRight size={15} /></button>
      </nav>}
      <main key={list ? 'list' : at} data-wheel-scroll-target>
        {list && claims.length ? <>
          {at < 0 && <p>{l('选段跨句或有相同文字，请选要核对的一句。', 'Choose the intended sentence for this partial or repeated selection.')}</p>}
          {claims.map((claim, i) => <button key={i} type="button" className="rx-claim-choice" aria-pressed={i === at}
            onClick={() => choose(i)}><span>{i + 1}</span>{claim.text}</button>)}
        </> : !result ? <p>{l('没有可拆分的正文。', 'No sentences to review.')}</p> :
          <>
            <blockquote data-review-sentence>{selected.text}</blockquote>
            {result.items.length ? (
              <BuddyEvidencePanel focused items={result.items} messageId={messageId} onJump={jump}
                onQuote={onQuote && (quote => { onQuote(quote); onClose(); })}
                onPage={onPage && (page => { onPage(page); onClose(); })} />
            ) : result.literal ? <div className="rx-question-quote">
              <button type="button" disabled={!jump} onClick={() => {
                const { match, page } = result.literal!;
                jump?.({ text: match, messageId, sourceAnchors: [{ quote: match, pageNumber: page }] });
              }}>
                {l('未标引文，找到相同文字', 'Uncited, identical text found')} · p.{result.literal.page} <ArrowUpRight size={13} />
              </button>
              <blockquote>{result.literal.before}<mark>{result.literal.match}</mark>{result.literal.after}</blockquote>
            </div> : <p>{l('这句没有标出原文，也未定位到唯一的同文段落。', 'No citation or unique literal match for this sentence.')}</p>}
            {result.unseen.length > 0 && <p className="rx-claim-alert" data-review-numbers>
              {l('请核对数字。以上原文片段中未见 ', 'Values not found in the excerpts above — ')}{result.unseen.join(' · ')}
            </p>}
            {result.qualifiers.length > 0 && <div className="rx-claim-limits">
              <p>{l('原文中还有这些条件，看看结论是否保留了适用范围。', 'Check whether the claim preserves these conditions.')}</p>
              {result.qualifiers.map(text => <q key={text}>{text}</q>)}
            </div>}
            {result.strong && <p>{l('这句用了绝对或因果表述，请核对实验能否支持这种说法。', 'Check whether the study supports this causal or absolute wording.')}</p>}
          </>}
      </main>
      <footer>{l('本地比对文字和数字。结论是否成立，还需结合上下文。', 'Local text and number checks. Read the context to assess the claim.')}</footer>
    </Modal>
  );
}
