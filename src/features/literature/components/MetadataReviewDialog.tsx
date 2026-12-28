import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowUpRight, Check, Loader2, Search, X } from 'lucide-react';
import { useLocaleText } from '../../../i18n/uiLanguage';
import { openExternalUrl } from '../../../services/desktop';
import { lookupLiteratureMetadata } from '../../../services/metadata';
import type { LiteraturePaper, UpdatePaperRequest } from '../../../types/library';
import type { MetadataLookupResult } from '../../../types/metadata';
import { lookupVenueRankings } from '../../../utils/venueRankings';
import { canHaveJournalRank, lookupJournalRank } from '../../../utils/journalRank';
import { metadataRows, metadataSourceName, reviewPatch, type MetadataKey } from '../metadataReview';
import { useJournalRanks } from '../useJournalRanks';
import { VenueBadges } from './VenueBadges';
import './metadataReview.css';

interface Props {
  paper: LiteraturePaper;
  onClose: () => void;
  onSave: (request: UpdatePaperRequest) => Promise<void>;
}

function ReviewValue({value}: {value: string}) {
  const l = useLocaleText();
  if (!value) return <span className="pq-meta-empty">{l('未填写', 'Empty')}</span>;
  if (value.length < 190) return <>{value}</>;
  return <details><summary>{value.slice(0, 140)}…</summary>{value.slice(140)}</details>;
}

export function MetadataReviewDialog({paper, onClose, onSave}: Props) {
  const l = useLocaleText();
  const dialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef(0);
  const [title, setTitle] = useState(paper.title);
  const [doi, setDoi] = useState(paper.doi || '');
  const [results, setResults] = useState<MetadataLookupResult[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Set<MetadataKey>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const hit = results[index];
  const rows = hit ? metadataRows(paper, hit) : [];
  const ranks = lookupVenueRankings(hit?.publication, hit);
  const journalIndex = useJournalRanks(canHaveJournalRank(hit?.publication, ranks));
  const journal = lookupJournalRank(journalIndex, hit?.publication, ranks);
  const field: Record<MetadataKey,string> = {
    publication: l('期刊 / 会议', 'Venue'), doi: hit?.kind === 'preprint' ? l('预印本 DOI','Preprint DOI') : 'DOI',
    url: l('链接','URL'), authors: l('作者','Authors'), year: l('年份','Year'),
    title: l('标题','Title'), abstractText: l('摘要','Abstract'),
  };
  const warnings = {
    venue: l('来源与现有收录信息不一致。核对原文后，勾选要更新的字段。', 'The venue differs from your record. Check the paper before choosing fields.'),
    doi: l('原 DOI 和检索结果不一致。请确认论文版本。', 'The DOI differs. Verify the paper version.'),
    sources: l('同一标识符在不同来源中的记录有冲突。请对照原文选择，系统不会自动合并。', 'Sources disagree on this identifier. Compare the records with the paper before choosing fields.'),
    multiple: l('匹配到多个版本，请先选定一条记录。', 'Multiple versions found. Choose one record first.'),
    weak: l('题名近似或证据不足。请核对作者、年份和来源。', 'Limited evidence. Check the authors, year and source.'),
  };

  function invalidate() {
    requestId.current++;
    setLoading(false);
    setSelected(new Set());
    setNotice('');
    setResults([]);
    setIndex(0);
  }

  async function search() {
    invalidate();
    if (!title.trim() && !doi.trim()) return;
    const id = requestId.current;
    setLoading(true);
    try {
      const found = await lookupLiteratureMetadata({
        title: title.trim() || null,
        doi: doi.trim() || null,
        url: doi.trim() === (paper.doi || '') ? paper.url : null,
        authors: paper.authors.map((a) => a.name),
        year: paper.year,
        publication: paper.publication,
      });
      if (requestId.current !== id) return;
      if (!found) {
        setNotice(l('未找到相符的记录。检查 DOI 或修改标题后再试，原数据已保留。', 'No matching record. Check the DOI or title and try again. Your data is unchanged.'));
        return;
      }
      setResults([found, ...(found.alternatives || []).map((row) => ({...row, reviewReason: found.reviewReason || 'multiple' as const}))]);
      setSelected(new Set(metadataRows(paper, found).filter((row) => row.suggested).map((row) => row.key)));
    } catch {
      if (requestId.current === id) {
        setNotice(l('暂时无法连接元数据服务，请稍后重试。', 'Metadata services are unavailable. Try again later.'));
      }
    } finally {
      if (requestId.current === id) setLoading(false);
    }
  }

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    const timer = window.setTimeout(() => { void search(); }, 0);
    return () => {
      requestId.current++;
      window.clearTimeout(timer);
      modal.close();
    };
  }, [paper.id]);

  async function save() {
    if (saving || loading || !hit || !selected.size) return;
    setSaving(true);
    try {
      await onSave(reviewPatch(paper, hit, selected));
    } catch (error) {
      setNotice(String(error).includes('METADATA_CHANGED')
        ? l('这篇论文刚被修改，请关闭后重新核对。', 'This record changed. Close the dialog and review it again.')
        : l('保存失败，请重试。', 'Could not save. Try again.'));
      setSaving(false);
    }
  }

  const toggle = (key: MetadataKey) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const sourceUrl = hit?.url && /^https?:\/\//i.test(hit.url) ? hit.url : null;
  const proof = [
    hit?.match?.doi && l('DOI 一致','Same DOI'),
    hit?.match?.title === 'exact' && l('标题一致','Same title'),
    hit?.match?.author && l('作者有重合','Author overlap'),
    hit?.match?.year && l('年份一致','Same year'),
  ].filter(Boolean).join(' · ');

  return (
    <dialog ref={dialog} className="pq-metadata-review" aria-labelledby="meta-dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}
      onKeyDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) {
          const box = event.currentTarget.getBoundingClientRect();
          if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
        }
      }}>
      <header>
        <div>
          <h2 id="meta-dialog-title">{l('核对元数据', 'Review metadata')}</h2>
          <p>{l('用标题或标识符查询公开目录，不上传 PDF，不调用 AI。', 'Search public catalogs by title or ID. No PDF upload or AI request.')}</p>
        </div>
        <button type="button" className="pq-button h-7 w-7" aria-label={l('关闭', 'Close')} onClick={onClose} disabled={saving}><X size={15} /></button>
      </header>
      <form className="pq-meta-query" onSubmit={(e) => { e.preventDefault(); if (!saving && !loading) void search(); }}>
        <label>{l('论文标题', 'Paper title')}
          <textarea value={title} rows={1} disabled={saving}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (!loading && !saving) void search();
              }
            }} onChange={(event) => { invalidate(); setTitle(event.target.value); }} />
        </label>
        <label>{l('DOI 或 arXiv 编号','DOI or arXiv ID')}
          <input value={doi} placeholder={l('可留空','Optional')} disabled={saving} onChange={(event) => { invalidate(); setDoi(event.target.value); }} />
        </label>
        <button type="submit" className="pq-button h-8 px-3" disabled={saving || loading || (!title.trim() && !doi.trim())}>
          {loading ? <Loader2 size={14} className="animate-spin"/> : <Search size={14} />}
          {l('查询','Search')}
        </button>
      </form>
      <section className="pq-meta-results" aria-live="polite">
        {loading ? <p className="pq-meta-placeholder">{l('正在核对标题、作者、年份和标识符…','Checking title, authors, year and identifiers…')}</p> : null}
        {!loading && !hit && !notice ? <p className="pq-meta-placeholder">{l('按 Enter 查询，更改只在保存时写入。','Press Enter to search. Changes are applied when you save.')}</p> : null}
        {notice && <div className="pq-meta-notice" role="alert"><AlertCircle size={15}/>{notice}</div>}
        {hit && (
          <>
            {results.length > 1 && (
              <select aria-label={l('选择版本','Choose version')} disabled={saving} value={index}
                onChange={(event) => { setIndex(Number(event.target.value)); setSelected(new Set()); }}>
                {results.map((item, i) => (
                  <option value={i} key={i}>
                    {[i + 1, metadataSourceName(item.source), item.year, item.publication, item.doi, item.authors[0]].filter(Boolean).join(' · ')}
                  </option>
                ))}
              </select>
            )}
            <div className="pq-meta-evidence">
              <div className="flex flex-wrap items-center gap-2">
                {sourceUrl ? (
                  <button type="button" title={sourceUrl} onClick={() => void openExternalUrl(sourceUrl)}>
                    {metadataSourceName(hit.source)} <ArrowUpRight size={14} />
                  </button>
                ) : <strong>{metadataSourceName(hit.source)}</strong>}
                {hit.kind === 'preprint' ? <strong>{l('预印本', 'Preprint')}</strong>
                  : <VenueBadges ranks={ranks} journal={journal} />}
              </div>
              <span>{proof}</span>
            </div>
            {hit.reviewReason && (
              <div className="pq-meta-notice">
                <AlertCircle size={15} />
                {hit.kind === 'preprint' && hit.reviewReason === 'venue'
                  ? l('仅核实到预印本。这个 DOI 指向预印本，不能证实现有会议收录。','Only the preprint was verified. Its DOI does not confirm the current venue.')
                  : warnings[hit.reviewReason]}
              </div>
            )}
            {rows.length === 0 ? <p className="pq-meta-placeholder"><Check size={15}/>{l('来源中的可用字段与当前记录一致。','All available fields agree with this record.')}</p> : (
              <div className="pq-meta-table">
                <div className="pq-meta-head">
                  <label>
                    <input type="checkbox" checked={selected.size === rows.length}
                      ref={(node) => { if (node) node.indeterminate = selected.size > 0 && selected.size < rows.length; }}
                      disabled={saving} onChange={(e) => setSelected(new Set(e.target.checked ? rows.map((row) => row.key) : []))} />
                    {l('字段','Field')}
                  </label>
                  <span>{l('当前值', 'Current')}</span>
                  <span>{l('来源值', 'Source')}</span>
                </div>
                {rows.map(({key, before, after}) => (
                  <div key={key} data-field={key} className="pq-meta-row" data-checked={selected.has(key)}>
                    <label>
                      <input type="checkbox" checked={selected.has(key)} disabled={saving} onChange={() => toggle(key)} />
                      {field[key]}
                    </label>
                    <div><ReviewValue value={before} /></div>
                    <div><ReviewValue value={after} /></div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>
      <footer>
        <span>{selected.size ? l('仅写入勾选的字段', 'Only selected fields will be saved') : l('尚未修改文库', 'No changes made')}</span>
        <button className="pq-button h-8 px-3" type="button" onClick={onClose} disabled={saving}>{l('关闭','Close')}</button>
        <button className="pq-button-primary h-8 px-4 disabled:opacity-50" type="button" disabled={!selected.size || saving || loading} onClick={() => void save()}>
          {saving ? l('正在保存…','Saving…') : selected.size ? l('保存 ' + selected.size + ' 项','Save ' + selected.size) : l('保存所选','Save selected')}
        </button>
      </footer>
    </dialog>
  );
}
