import { useEffect, useMemo, useState } from 'react';
import { GitCompare, Plus, Search, X } from 'lucide-react';
import { loadPaperHistoryMap } from '../../utils/paperHistory';
import { BuddyHighlightPair } from './BuddyHighlightPair';
import { highlightClips, type HighlightClip } from './highlightClips';
import type { DraftPrompt } from './buddyDrafts';
import { useLocaleText } from '../../i18n/uiLanguage';
import { listLibraryPapers } from '../../services/library';
import type { LiteraturePaper } from '../../types/library';
import type { DocumentChatAttachment } from '../../types/reader';
import { buildPaperContextAttachment, compareCandidates, findRelatedLibraryPapers } from './readerBuddyTools';

interface Props {
  workspaceId: string;
  title: string;
  onClose: () => void;
  onAttach?: (attachment: DocumentChatAttachment) => void;
  onCompose: (prompt: DraftPrompt) => void;
  clips?: HighlightClip[];
  currentPage?: number;
}

export function BuddyComparisonPicker({ workspaceId, title, onClose, onAttach, onCompose, clips, currentPage }: Props) {
  const l = useLocaleText();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(12);
  const [papers, setPapers] = useState<LiteraturePaper[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [paired, setPaired] = useState<LiteraturePaper>();
  const [otherClips, setOtherClips] = useState<Map<string, HighlightClip[]>>();
  function toggleClips() {
    setLimit(12);
    if (otherClips) return setOtherClips(undefined);
    const collected = new Map<string, HighlightClip[]>();
    if (clips?.length) {
      const prefix = 'native-library:';
      for (const [key, history] of Object.entries(loadPaperHistoryMap())) {
        if (key === workspaceId || !key.startsWith(prefix)) continue;
        const items = highlightClips(history.annotations);
        if (items.length) collected.set(key.slice(prefix.length), items);
      }
    }
    setOtherClips(collected);
  }
  // Read the local catalog once per opening, including recent imports. Changing
  // the query must not fetch papers again or regenerate the similarity ranking.
  useEffect(() => {
    let active = true;
    setFailed(false);
    void listLibraryPapers({ sortBy: 'updatedAt', sortDirection: 'desc', allMatches: true })
      .then(rows => { if (active) setPapers(rows); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [retry]);

  const suggested = useMemo(() => {
    if (!papers) return [];
    return findRelatedLibraryPapers({ workspaceId, title }, papers, 3);
  }, [workspaceId, title, papers]);
  const rows = useMemo(() => {
    if (!papers) return [];
    const results = compareCandidates(workspaceId, papers, query);
    if (otherClips) return results.filter(paper => otherClips.has(paper.id));
    if (query.trim() || !suggested.length) return results;
    const first = suggested.map(match => match.paper);
    const ids = new Set(first.map(paper => paper.id));
    return [...first, ...results.filter(paper => !ids.has(paper.id))];
  }, [papers, workspaceId, query, suggested, otherClips]);

  const attachment = (paper: LiteraturePaper) => buildPaperContextAttachment(paper, l('zh-CN', 'en-US') as 'zh-CN' | 'en-US');
  const compose = (paper: LiteraturePaper) => {
    const prompt = l(
      `请对比本文与《${paper.title}》的研究问题、方法和实验条件。只根据提供的材料列出差异，给出本文页码。另一篇缺少证据的地方标为“未提供”，不要直接比较不同条件下的分数。`,
      `Compare this paper with “${paper.title}” on the research question, approach and experimental setup. Use only the supplied material. Cite pages in this paper, mark missing evidence as “not provided”, and flag incompatible metrics or conditions.`,
    );
    onClose();
    onCompose({ input: prompt, attachments: [attachment(paper)], scope: 'auto' });
  };

  const linked = paired && otherClips?.get(paired.id);
  if (paired && linked?.length && clips?.length) {
    return <BuddyHighlightPair currentPage={currentPage} onBack={() => setPaired(undefined)}
      papers={[{ title, clips }, { title: paired.title, clips: linked }]} onCompose={onCompose} onClose={onClose} />;
  }

  return (
    <div data-comparison-picker className="rx-comparison">
      <div className="flex items-center gap-2">
        <GitCompare size={15} className="text-[var(--pq-accent)]" />
        <strong className="flex-1 font-semibold">{l('选一篇对比', 'Compare with a paper')}</strong>
        {clips && <button className="rx-draft-filter" type="button" data-compare-clips aria-pressed={!!otherClips}
          onClick={toggleClips}>{l('高亮对读', 'Highlights')}</button>}
        <button type="button" className="pq-icon-button h-6 w-6" onClick={onClose} aria-label={l('关闭', 'Close')}><X size={14} /></button>
      </div>
      <label className="pq-history-search">
        <Search size={14} />
        <input autoFocus type="search" aria-label={l('搜索对比文献', 'Find a comparison paper')}
          placeholder={l('标题、作者、年份、标签或 DOI', 'Title, author, year, tag or DOI')}
          value={query} onChange={event => { setQuery(event.target.value); setLimit(12); }} />
      </label>
      <div className="rx-comparison-list" data-wheel-scroll-target key={query}>
        {failed ? <div role="alert" className="py-3">{l('读取文库失败。', 'Could not load the library. ')}
          <button className="underline" type="button" onClick={() => setRetry(value => value + 1)}>{l('重试', 'Retry')}</button></div>
          : !papers ? <p role="status">{l('正在读取本机文库…', 'Reading local library…')}</p>
          : otherClips && !clips?.length ? <p role="status">{l('先在本文选中文字并高亮或加下划线，再来选择另一篇。', 'Highlight or underline a passage in this paper first.')}</p>
          : !rows.length && otherClips && !query.trim() ? <p role="status">{l('其他文库论文还没有文字高亮。给另一篇标一段原文后，就可以在这里对读。', 'Mark a passage in a second library paper to compare it here.')}</p>
          : !rows.length ? <p role="status">{query ? l('未找到，试试作者或 DOI。', 'No matches. Try an author or DOI.')
            : l('文库中还没有其他论文。', 'No other papers in the library.')}</p>
          : rows.slice(0, limit).map((paper, index) => {
            const shared = !otherClips && !query.trim() && suggested[index]?.sharedTerms;
            const count = otherClips?.get(paper.id)?.length;
            const author = paper.authors?.[0]?.name;
            const coverage = paper.abstractText?.trim() && paper.aiSummary?.trim() ? l('摘要与概览', 'Abstract & overview')
              : paper.abstractText?.trim() ? l('摘要', 'Abstract') : paper.aiSummary?.trim() ? l('概览', 'Overview') : l('仅题录', 'Metadata only');
            return (
              <article key={paper.id}>
                <div className="line-clamp-2 break-words font-medium" title={paper.title}>{paper.title}</div>
                <div className="rx-compare-meta truncate">{[author, paper.year, paper.publication, shared && shared.slice(0, 2).join(' · ')].filter(Boolean).join(' · ')}</div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="rx-compare-meta mr-auto truncate">{count ? l(`${count} 处高亮`, `${count} highlights`) : coverage}</span>
                  {count ? (
                    <button type="button" className="pq-button" data-review-pair onClick={() => setPaired(paper)}>
                      {l('挑选两段', 'Pick passages')}
                    </button>
                  ) : (
                    <>
                      {onAttach && <button type="button" className="pq-button" title={l('将材料加到当前问题', 'Attach to your current draft')}
                        onClick={() => { onAttach(attachment(paper)); onClose(); }}><Plus size={13} />{l('加入当前', 'Attach')}</button>}
                      <button type="button" className="pq-button" data-compare-draft onClick={() => compose(paper)}>
                        {l('起草对比', 'Draft comparison')}
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        {rows.length > limit && <button type="button" className="w-full py-2 text-[var(--pq-accent)]" onClick={() => setLimit(value => value + 12)}>
          {l(`再看 ${Math.min(12, rows.length - limit)} 篇`, `Show ${Math.min(12, rows.length - limit)} more`)}
        </button>}
      </div>
      <div className="rx-compare-info">{otherClips
        ? l('每篇选一段。起草时自动切到「仅附件」。', 'Pick one passage per paper. The draft will use attachments only.')
        : l('仅附题录和已有摘要或概览片段。发送前可编辑。', 'Attaches metadata and available excerpts. Edit before sending.')}</div>
    </div>
  );
}
