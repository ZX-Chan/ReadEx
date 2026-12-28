import { BookOpen, FilePlus2, FolderOpen, Link2, Search, X } from 'lucide-react';
import { useLocaleText } from '../../../i18n/uiLanguage';
import { parseQuickAddIdentifier } from '../../../utils/quickAddIdentifier';

interface LibraryEmptyProps {
  query: string;
  scope: string;
  filtered: boolean;
  mentions?: boolean;
  busy: boolean;
  onClear: () => void;
  onReset: () => void;
  onShowLibrary: () => void;
  onImport: () => void;
  onFolder?: () => void;
  onIdentifier?: () => void;
}

function OpenBook() {
  return (
    <svg width="150" height="86" viewBox="0 0 150 86" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mb-2 text-[var(--pq-accent)]">
      <ellipse cx="75" cy="74" rx="54" ry="4" fill="currentColor" opacity=".08" stroke="none" />
      <path d="M27 38 Q47 30 75 47 Q99 29 123 38 L123 68 Q97 63 75 73 Q53 63 27 68Z" fill="currentColor" fillOpacity=".16" />
      <path fill="var(--pq-surface-1)" d="M32 32 Q54 29 75 46 Q92 30 118 32 V63 Q96 59 75 71 Q55 59 32 63Z" />
      <path d="M38 27 Q56 28 75 46 Q92 28 111 27 V57 Q91 57 75 71 Q58 57 38 57Z" fill="var(--pq-surface-1)" />
      <path d="M75 46 V70 M46 39 Q55 41 66 49 M46 47 Q55 49 63 55 M103 39 Q94 41 84 49" opacity=".44" />
      <path d="M96 31 Q100 29 104 29 V50 L100 47 L96 52Z" fill="currentColor" />
      <path d="M53 26 C41 8 63 9 62 16 S52 18 62 10 Q70 5 79 9" strokeDasharray="2 4" opacity=".68" />
      <path d="M81 10 L99 4 L89 21 L88 14Z M88 14 L99 4" fill="currentColor" fillOpacity=".15" />
      <path d="M23 20V28M19 24H27M126 12V22M121 17H131" opacity=".65" />
    </svg>
  );
}

export function LibraryEmpty({ query, scope, filtered, mentions, busy, onClear, onReset, onShowLibrary, onImport,
  onFolder, onIdentifier }: LibraryEmptyProps) {
  const l = useLocaleText();
  const search = query.trim();
  const id = search && onIdentifier && !mentions ? parseQuickAddIdentifier(search) : null;
  const kind = id?.kind === 'arxiv' ? 'arXiv' : id?.kind === 'anthology' ? 'ACL Anthology' : 'DOI';
  const library = scope === 'all';
  const specialFolder = !library && scope !== 'folder';
  const canImport = !search && !filtered && !specialFolder;
  const title = filtered ? l('没有符合筛选条件的文献', 'No matching papers')
    : search ? l('没有找到相关文献', 'No results here')
      : library ? l('从第一篇论文开始', 'Start with your first paper')
        : scope === 'favorites' ? l('把想反复读的论文留在这里', 'Keep your favorites here')
          : scope === 'uncategorized' ? l('都归好类了', 'Everything is filed')
            : scope === 'recent' ? l('还没有导入论文', 'No recent imports')
              : l('这个分类还是空的', 'This folder is empty');
  const hint = filtered ? (search
    ? l('重置筛选会保留搜索内容。', 'Reset filters to keep searching for the same text.')
    : l('试试放宽年份、标签或阅读状态。', 'Try a wider year range or fewer filters.'))
    : search ? (!library ? l('可以保留关键词，在全部文献中再搜一次。', 'Try the same search across your library.')
      : mentions ? l('已索引的 PDF 里没有这个编号。可在文库设置中建立全文索引。', 'No indexed PDF contains this identifier. You can build the index in library settings.')
        : id ? l('已识别 ' + kind + '，确认添加后才会联网查找。', kind + ' detected. We only look it up when you confirm.')
        : l('试试更短的标题、作者名或 DOI。', 'Try a shorter title, author name or DOI.'))
      : scope === 'favorites' ? l('点一下文献详情里的星标，就能在这里找到它。', 'Star a paper in its details to find it here.')
        : scope === 'uncategorized' ? l('新导入且还没分类的论文会出现在这里。', 'New papers without a folder will appear here.')
          : scope === 'recent' ? l('这里会显示最近导入的 30 篇论文。', 'Your 30 most recent imports appear here.')
            : library ? l('把 PDF 拖到这里，也可以从整个文件夹导入。', 'Drop PDFs here, or import a whole folder.')
              : l('从全部文献拖入论文，或直接导入 PDF。', 'Drag papers from your library or import PDFs.');
  return (
    <div data-library-empty className="flex h-full min-h-[250px] flex-col items-center justify-center px-4 py-6 text-center">
      <OpenBook />
      <h3 className="text-[.96rem] font-semibold text-[var(--pq-text)]" role="status">{title}</h3>
      <p className="mt-1 max-w-[36em] text-pq-sm leading-relaxed text-[var(--pq-text-muted)]">{hint}</p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {filtered && <button type="button" onClick={onReset} className="pq-button-primary h-8 px-3 text-pq-sm">
          {l('重置筛选', 'Reset filters')}
        </button>}
        {!filtered && !library && <button type="button" data-show-library onClick={onShowLibrary}
          className="pq-button h-8 gap-1.5 px-3 text-pq-sm">
          {search ? <Search size={14} /> : <BookOpen size={14} />}
          {search ? l('搜索全部文献', 'Search all papers') : l('查看全部文献', 'All papers')}
        </button>}
        {canImport && <button type="button" onClick={onImport} disabled={busy} className="pq-button-primary h-8 gap-1.5 px-3 text-pq-sm">
          <FilePlus2 size={14} />{l('导入 PDF', 'Import PDF')}
        </button>}
        {canImport && onFolder && <button type="button" onClick={onFolder} disabled={busy} className="pq-button h-8 gap-1.5 px-3 text-pq-sm">
          <FolderOpen size={14} />{l('导入文件夹', 'Import folder')}
        </button>}
        {(canImport || (id && library && !filtered)) && onIdentifier &&
          <button type="button" data-add-missing onClick={onIdentifier} disabled={busy}
            className={(id ? 'pq-button-primary' : 'pq-button') + ' h-8 gap-1.5 px-3 text-pq-sm'}>
            <Link2 size={14} />{id ? l('通过 ' + kind + ' 添加', 'Add via ' + kind) : l('DOI 或链接', 'DOI or link')}
          </button>}
        {search && <button type="button" data-clear-search onClick={onClear} className="pq-button h-8 gap-1.5 px-3 text-pq-sm">
          <X size={14} />{l('清空搜索', 'Clear search')}
        </button>}
      </div>
    </div>
  );
}
