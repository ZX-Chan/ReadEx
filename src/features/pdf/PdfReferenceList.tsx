import { memo, useMemo, useState } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { BuddyIndex } from '../reader/buddyIndex';
import {
  filterReferences, referenceIndex, referenceLabel, type PaperReference, type ReferenceKind,
} from './pdfReferenceIndex';

export interface ReferenceListProps {
  index?: BuddyIndex;
  onPreview: (entry: PaperReference, group: PaperReference[]) => void;
  onLocate: (entry: PaperReference) => void;
}

export const PdfReferenceList = memo(function PdfReferenceList({ index, onPreview, onLocate }: ReferenceListProps) {
  const l = useLocaleText();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<ReferenceKind>();
  const [limit, setLimit] = useState(60);
  const entries = useMemo(() => index ? referenceIndex(index).entries : [], [index]);
  const results = useMemo(() => filterReferences(entries, query, kind), [entries, kind, query]);
  const kinds: Array<[ReferenceKind | undefined, string]> = [
    [undefined, l('全部', 'All')], ['figure', l('图', 'Fig.')], ['table', l('表', 'Table')],
    ['equation', l('公式', 'Eq.')], ['citation', l('文献', 'Refs')],
  ];
  const waiting = !index;
  const empty = !entries.length;
  const first = results[0];

  return (
    <div className="pq-navigation-body pq-reference-list">
      <div className="pq-navigation-search">
        <Search size={14} />
        <input value={query} spellCheck={false}
          aria-label={l('搜索图表、公式与参考文献', 'Search figures, tables, equations and references')}
          placeholder={l('搜编号、题注或 p.12', 'Label, caption or p.12')}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter' && first) { event.preventDefault(); onPreview(first, results); }
            if (event.key === 'Escape' && query) { event.preventDefault(); setQuery(''); }
          }}
          onChange={event => { setQuery(event.target.value); setLimit(60); }} />
        {query && <button type="button" aria-label={l('清空搜索', 'Clear search')} onClick={() => setQuery('')}><X size={13} /></button>}
      </div>
      <div className="pq-ref-filters" role="group" aria-label={l('类型', 'Type')}>
        {kinds.map(([id, label]) => (
          <button key={label} type="button" data-ref-kind={id ?? 'all'} aria-pressed={id === kind}
            onClick={() => { setKind(id); setLimit(60); }}>
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="pq-ref-count">
        {waiting ? l('正在读取 PDF 文字…', 'Reading PDF text…') :
          empty ? l('未识别到带编号的条目', 'No numbered entries found') :
          l(results.length + ' 项', results.length === 1 ? '1 item' : results.length + ' items')}
        {!!results.length && <span>{l('点击预览', 'Click to preview')}</span>}
      </div>
      {!first && !waiting ? (
        <p className="pq-ref-empty">{empty
          ? l('根据本机 PDF 文字层识别。扫描件或无编号的图片可用 Alt + 拖动框选。', 'Based on the PDF text layer. Use Alt + drag to capture unnumbered figures or scans.')
          : l('换个编号试试，或切回「全部」。', 'Try a different label or choose All.')}</p>
      ) : (
        <div key={(kind ?? 'all') + ':' + query} className="pq-ref-rows">
          {results.slice(0, limit).map(entry => {
            const name = l(referenceLabel(entry), referenceLabel(entry, true));
            const page = 'p.' + entry.page;
            const text = entry.kind === 'equation' ? entry.text : entry.text.replace(
              /^(?:[\[［]\s*\d+\s*[\]］]|\d+[.、]|(?:fig(?:ure)?|tab(?:le)?|图|表)\.?\s*(?:[A-Z]\.?)?\d+(?:[.-]\d+)*(?:[A-Z]|\([a-z]\))?|table\s+[IVX]+)\s*[.:：。–—-]?\s*/i, '',
            );
            return (
              <div key={entry.page + ':' + entry.offset} className="pq-ref-row">
                <button type="button" data-ref-open={entry.kind} onClick={() => onPreview(entry, results)}>
                  <strong>{name}</strong><span>{text || entry.text}</span>
                </button>
                <button type="button" data-pdf-go data-ref-go={entry.page}
                  title={l('跳转到原文', 'Go to source') + ' · ' + page}
                  aria-label={l('定位', 'Locate') + ' ' + name + ' · ' + page} onClick={() => onLocate(entry)}>
                  {page}<ArrowUpRight size={12} />
                </button>
              </div>
            );
          })}
          {limit < results.length && <button type="button" className="pq-ref-more" onClick={() => setLimit(n => n + 60)}>
            {l('查看更多', 'Show more')}
          </button>}
        </div>
      )}
    </div>
  );
});
