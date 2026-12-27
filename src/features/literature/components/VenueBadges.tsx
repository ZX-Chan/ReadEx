import clsx from 'clsx';
import { useLocaleText } from '../../../i18n/uiLanguage';
import { ccfBadgeClassName } from '../../../utils/ccfRank';
import type { JournalRank } from '../../../utils/journalRank';
import { venueRankTooltip, type VenueRankings } from '../../../utils/venueRankings';

interface Props {
  ranks: VenueRankings;
  journal?: JournalRank | null;
  compact?: boolean;
}

export function VenueBadges({ ranks, journal, compact = false }: Props) {
  const l = useLocaleText();
  const { ccf, icore, reason } = ranks;
  const tooltip = [
    venueRankTooltip(ranks),
    ranks.proceedings?.anthologyId && 'ACL Anthology · ' + ranks.proceedings.anthologyId,
    reason === 'conflict' && l('标识符与收录信息不一致。请核对论文集或 DOI。', 'The identifier and venue disagree. Check the proceedings or DOI.'),
    reason === 'track' && l('此分轨不沿用主会等级。', 'This track has no main conference grade.'),
    ranks.basis === 'doi' && l('已按 DOI 核实论文和收录全称。', 'Paper and venue verified against the DOI record.'),
    ranks.basis === 'series' && l('已根据 DBLP 会议系列确认。', 'Venue confirmed by the DBLP series.'),
    journal && l('挪威科研出版目录 2026 · 期刊等级 ', 'Norwegian Register 2026 · Journal level ') + journal.level + '\n' + journal.title,
  ].filter(Boolean).join('\n\n');
  const badge = clsx('inline-flex shrink-0 items-center gap-1 rounded border font-medium tabular-nums leading-none',
    compact ? 'h-[17px] px-1 text-[10.5px]' : 'h-[22px] px-1.5 text-pq-xs');
  const quiet = 'border-[var(--pq-border)] bg-[var(--pq-surface-2)] text-[var(--pq-text-muted)]';
  if (!ccf && !icore?.tier && !journal) {
    const text = reason === 'checking' ? l('核对中…', 'Checking…')
      : reason === 'conflict' ? l('收录有冲突', 'Check source')
      : reason === 'ambiguous' ? l('待确认全称', 'Check venue')
      : reason === 'preprint' ? l('预印本', 'Preprint')
      : reason === 'track' ? l('不计主会等级', 'Separate track')
      : icore ? l('ICORE 未定级', 'No ICORE tier') : l('目录未匹配', 'No directory match');
    if (!ranks.shortName || (compact && reason === 'unmatched')) return null;
    return <span title={tooltip || l('需要明确的期刊或会议全称才能核对分级', 'Check the full venue name to confirm its listing')}
      className="min-w-0 truncate text-pq-xs text-[var(--pq-text-faint)]">{text}</span>;
  }
  return (
    <span className={clsx('inline-flex min-w-0 items-center gap-1', compact ? 'overflow-hidden' : 'flex-wrap')} title={tooltip}>
      {ccf && <span className={clsx(badge,ccfBadgeClassName(ccf.tier))}>CCF <strong>{ccf.tier}</strong></span>}
      {icore?.tier && <span className={clsx(badge,quiet)}>ICORE <strong>{icore.tier}</strong></span>}
      {journal && <span className={clsx(badge,quiet)}>{l('挪威', 'Norway')} <strong>{journal.level}</strong></span>}
    </span>
  );
}

interface FilterProps {
  label: string;
  options: string[];
  active: Set<string>;
  toggle: (id: string) => void;
}

export function RankingFilter({label, options, active, toggle}: FilterProps) {
  const l = useLocaleText();
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={label}>
      <span className="w-[58px] shrink-0 text-pq-xs font-medium text-[var(--pq-text-muted)]">{label}</span>
      {[...options,'none'].map((id) => (
        <button key={id} type="button" aria-pressed={active.has(id)} onClick={() => toggle(id)}
          className={clsx('min-w-7 rounded-[var(--pq-radius-sm)] border px-2 py-1 text-pq-sm font-medium',
            active.has(id)
              ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
              : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]')}>
          {id === 'none' ? l('未分级', 'Unrated') : id === 'B*' ? 'B + A*' : id}
        </button>
      ))}
    </div>
  );
}
