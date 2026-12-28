import { useState } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import type { DraftPrompt } from './buddyDrafts';
import { estimateTextTokens } from './buddyIndex';
import { buildHighlightComparison, type HighlightClip } from './highlightClips';

interface PairProps {
  currentPage?: number;
  papers: [{ title: string; clips: HighlightClip[] }, { title: string; clips: HighlightClip[] }];
  onBack: () => void;
  onClose: () => void;
  onCompose: (prompt: DraftPrompt) => void;
}

export function BuddyHighlightPair({ papers, currentPage, onBack, onClose, onCompose }: PairProps) {
  const l = useLocaleText();
  const english = useAppLocale() === 'en-US';
  const [ids, setIds] = useState(() => [
    papers[0].clips.find(item => item.page === currentPage)?.id, papers[1].clips[0]?.id,
  ]);
  const [a, b] = papers.map(({ clips }, i) => clips.find(clip => clip.id === ids[i]) ?? clips[0]);
  if (!a || !b) return null;
  const prompt = buildHighlightComparison(papers[0].title, a, papers[1].title, b, english);
  const tokens = prompt.attachments.reduce((sum, item) => sum + estimateTextTokens(item.textContent ?? ''), 0);
  return (
    <div className="rx-comparison rx-clip-pair" data-clip-pair>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={l('重选论文', 'Choose another paper')} onClick={onBack} className="pq-icon-button h-6 w-6"><ChevronLeft size={16} /></button>
        <strong className="flex-1 font-semibold">{l('高亮对读', 'Compare highlights')}</strong>
        <button type="button" aria-label={l('关闭', 'Close')} onClick={onClose} className="pq-icon-button h-6 w-6"><X size={14} /></button>
      </div>
      {papers.map(({ title, clips }, index) => {
        const clip = index === 0 ? a : b;
        const label = index === 0 ? 'A' : 'B';
        return (
          <section key={label}>
            <div className="mb-1 flex items-center gap-1.5">
              <b>{label}</b><span title={title} className="min-w-0 flex-1 truncate font-medium">{title}</span>
              {clip.partial && <span className="rx-compare-meta">{l('节选', 'Partial')}</span>}
              {clips.length > 1 ? <select aria-label={label + ' · ' + l('选择高亮', 'Choose highlight')} value={clip.id}
                onChange={event => {
                  const next = [...ids];
                  next[index] = event.target.value;
                  setIds(next);
                }}>
                {clips.map((item, i) => <option key={item.id} value={item.id}>
                  {i + 1} · p.{item.page} · {item.text.replace(/\s+/g, ' ').slice(0, 42)}
                </option>)}
              </select> : <span className="rx-compare-meta">p.{clip.page}</span>}
            </div>
            <blockquote key={clip.id} data-wheel-scroll-target tabIndex={0}>{clip.text}</blockquote>
          </section>
        );
      })}
      <div className="mt-2 flex items-center gap-2">
        <span className="rx-compare-meta flex-1">{l('两段引文', 'Excerpts')} ≈ {tokens} tokens</span>
        <button type="button" data-compose-pair className="pq-button-primary h-7 px-2.5 text-pq-sm"
          onClick={() => { onClose(); onCompose(prompt); }}>{l('起草对读问题', 'Draft question')}</button>
      </div>
    </div>
  );
}
