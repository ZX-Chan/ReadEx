import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, FolderPlus, Pencil, Star, Tags, Undo2, X } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { useLocaleText } from '../../i18n/uiLanguage';
import { listLibraryCategories, listLibraryPapers, organizeWithBuddy, undoBuddyOrganization } from '../../services/library';
import type { LiteraturePaper } from '../../types/library';
import { emitLibraryDataUpdated } from '../literature/libraryEvents';
import {
  blankAction, folderChoices, prepareEdit, resolveFolder, splitTags,
  type FolderChoice, type OrganizeAction, type OrganizeReceipt,
} from './buddyActions';
import './buddyOrganize.css';

export interface OrganizeTarget {
  ids: string[];
  action?: OrganizeAction;
  suggestions?: Map<string, OrganizeAction>;
  command?: string;
}

type Draft = { tags: string; folder: string; selectedId?: string; favorite?: boolean };
function draft(action = blankAction): Draft {
  return { tags: action.tags.join(', '), folder: action.folder, favorite: action.favorite };
}

export function BuddyOrganizeDialog({ target, onClose, onApplied, onUndone }: {
  target: OrganizeTarget;
  onClose: () => void;
  onApplied: (receipt: OrganizeReceipt) => void;
  onUndone?: () => void;
}) {
  const l = useLocaleText();
  const [papers, setPapers] = useState<LiteraturePaper[]>([]);
  const [folders, setFolders] = useState<FolderChoice[]>([]);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(true);
  const [receipt, setReceipt] = useState<OrganizeReceipt>();
  const [problem, setProblem] = useState('');
  const [excluded, setExcluded] = useState(() => new Set<string>());
  const [picker, setPicker] = useState(false);
  const [current, setCurrent] = useState(target.ids[0]);
  const [drafts, setDrafts] = useState(() => target.suggestions
    ? new Map([...target.suggestions].map(([id, action]) => [id, draft(action)]))
    : new Map([['', draft(target.action)]]));
  const field = target.suggestions ? current : '';
  const value = drafts.get(field)!;
  function change(patch: Partial<Draft>) {
    setDrafts(prev => new Map(prev).set(field, { ...prev.get(field)!, ...patch }));
  }

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setProblem('');
    Promise.all([listLibraryPapers({ paperIds: target.ids, allMatches: true }), listLibraryCategories()])
      .then(([rows, categories]) => {
        if (cancelled) return;
        const byId = new Map(rows.map(p => [p.id, p]));
        if (!target.ids.length || target.ids.some(id => !byId.has(id))) throw Error('BUDDY_STALE');
        setPapers(target.ids.map(id => byId.get(id)!));
        setFolders(folderChoices(categories));
      })
      .catch(err => { if (!cancelled) setProblem(String(err)); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [target.ids, retry]);

  const rows = useMemo(() => {
    const resolve = (input: Draft) => ({
      folder: resolveFolder(input.folder, folders, input.selectedId),
      tags: splitTags(input.tags), favorite: input.favorite,
    });
    const common = !target.suggestions && resolve(drafts.get('')!);
    return papers.map(paper => {
      const { folder, tags, favorite } = common || resolve(drafts.get(paper.id)!);
      const issue = tags.length > 100 || tags.some(tag => tag.length > 100) ? 'tags' : folder.error;
      const edit = prepareEdit(paper, tags, folder.path, favorite);
      return { paper, edit, issue, folder };
    });
  }, [drafts, folders, papers, target.suggestions]);
  const active = rows.find(row => row.paper.id === current);
  const selected = rows.filter(row => !excluded.has(row.paper.id));
  const alreadyFavorite = target.suggestions ? !!active?.paper.isFavorite
    : selected.length > 0 && selected.every(row => row.paper.isFavorite);
  const favorite = value.favorite ?? alreadyFavorite;
  const edits = selected.flatMap(row => row.edit ? [row.edit] : []);
  const blocked = !!problem || selected.some(row => row.issue);
  const currentTags = splitTags(value.tags);
  const keywords = useMemo(() => {
    const source = target.suggestions ? papers.filter(p => p.id === current) : papers;
    return splitTags(source.flatMap(p => p.keywords).join(', ')).filter(k => k.length <= 48).slice(0, 8);
  }, [papers, current, target.suggestions]);
  const matches = folders.filter(c => value.selectedId || c.label.toLowerCase().replace(/\s*\/\s*/g, '/')
    .includes(value.folder.toLowerCase().trim().replace(/\s*\/\s*/g, '/')));
  const describe = (issue?: string) => issue === 'ambiguous' ? l('有同名分类，请选完整路径', 'Choose the full path for this name')
    : issue === 'tags' ? l('最多 100 个标签，每个不超过 100 字', 'Use up to 100 tags of 100 characters each')
    : issue === 'missing' ? l('分类已更改，请重新选择', 'Folder changed. Choose again')
    : l('请检查分类路径，最多 12 层', 'Check the folder path (12 levels max)');
  const existing = useMemo(() => new Map(folders.map(c => [c.id, c.label])), [folders]);
  const label = l('整理文献', 'Organize papers');

  async function commit() {
    if (busy || blocked || !edits.length) return;
    setPicker(false);
    setBusy(true);
    try {
      const applied = await organizeWithBuddy(edits);
      setReceipt(applied);
      emitLibraryDataUpdated('buddy-organize');
      onApplied(applied);
    } catch (e) { setProblem(String(e)); }
    finally { setBusy(false); }
  }

  async function undo() {
    if (!receipt || busy) return;
    setBusy(true);
    try {
      await undoBuddyOrganization(receipt.token);
      emitLibraryDataUpdated('buddy-organize');
      onUndone?.();
      onClose();
    } catch (e) { setProblem(String(e)); }
    finally { setBusy(false); }
  }

  return (
    <Modal open layer="palette" closeOnEscape={!picker || !matches.length} ariaLabel={label} panelClassName="rx-organize" onClose={busy && papers.length ? undefined : onClose}>
      <header>
        <Tags size={16} /><h2>{label}</h2>
        <span>{l('本机操作 · 不调用模型', 'Local · No model call')}</span>
        <button type="button" disabled={busy && !!papers.length} onClick={onClose} aria-label={l('关闭', 'Close')}><X size={16} /></button>
      </header>
      {receipt ? (
        <div className="rx-org-done" role="status">
          <Check size={20} />
          <div><strong>{l('已整理 ' + receipt.count + ' 篇文献', 'Organized ' + receipt.count + ' papers')}</strong>
            <p>{receipt.created ? l('新建了 ' + receipt.created + ' 个分类。', 'Created ' + receipt.created + ' folders. ') : ''}
              {l('关闭前可以撤销这次整理。', 'You can undo before closing.')}</p>
          </div>
        </div>
      ) : !papers.length ? (
        <p className="rx-org-loading">{busy ? l('正在读取文献…', 'Loading papers…') : l('无法加载这些文献', 'Could not load these papers')}</p>
      ) : (
        <div className="rx-org-body" data-wheel-scroll-target>
          <div className="rx-org-title">
            <strong>{papers.length === 1 || target.suggestions ? active?.paper.title :
              l('已选 ' + selected.length + ' / ' + papers.length + ' 篇', selected.length + ' / ' + papers.length + ' selected')}</strong>
            <button type="button" aria-pressed={favorite} className="rx-org-star" disabled={busy}
              onClick={() => change({ favorite: favorite === alreadyFavorite ? !favorite : undefined })}>
              <Star size={14} />{l('收藏', 'Favorite')}
            </button>
          </div>
          <label className="rx-org-label">{l('添加标签', 'Add tags')}
            <input type="text" autoFocus data-org-tags value={value.tags} spellCheck={false} disabled={busy}
              placeholder={l('用逗号分隔，例如 RAG、待复现', 'Separate tags with commas')}
              onChange={e => change({ tags: e.target.value })} />
          </label>
          {keywords.length > 0 && <div className="rx-org-keywords">
            <span>{l('论文关键词', 'Keywords')}</span>
            {keywords.map(name => {
              const included = currentTags.some(t => t.toLowerCase() === name.toLowerCase());
              return <button type="button" key={name} aria-pressed={included}
                onClick={() => change({ tags: (included ? currentTags.filter(t => t.toLowerCase() !== name.toLowerCase()) : [...currentTags, name]).join(', ') })}>
                {included ? '✓ ' : '+ '}{name}
              </button>;
            })}
          </div>}
          <div className="rx-org-folder" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setPicker(false); }}
            onKeyDown={e => { if (e.key === 'Escape' && picker) { e.stopPropagation(); setPicker(false); } }}>
            <label className="rx-org-label">{l('加入分类', 'Add to folder')}
              <input type="text" value={value.folder} data-org-folder disabled={busy} autoComplete="off"
                placeholder={l('搜索已有分类，或输入 方向/子分类', 'Find a folder or enter Parent/Child')}
                onChange={e => { change({ folder: e.target.value, selectedId: undefined }); setPicker(true); }} />
            </label>
            <button type="button" disabled={busy} aria-expanded={picker} aria-label={l('选择分类', 'Choose folder')} onClick={() => setPicker(!picker)}><ChevronDown size={15} /></button>
            {(picker || active?.issue === 'ambiguous') && matches.length > 0 && <div className="rx-org-choices" data-wheel-scroll-target>
              {matches.map(c => <button type="button" key={c.id} onClick={() => {
                change({ folder: c.label, selectedId: c.id }); setPicker(false);
              }}>{c.label}</button>)}
            </div>}
          </div>
          <div className="rx-org-caption">
            {l('变更预览', 'Preview')} · {l('保留已有标签和分类', 'Keeps existing tags and folders')}
          </div>
          <div className="rx-org-rows" data-wheel-scroll-target>
            {rows.map(({ paper, edit, issue }) => (
              <div key={paper.id} className="rx-org-row" data-current={!!target.suggestions && current === paper.id}>
                {papers.length > 1 && <input type="checkbox" checked={!excluded.has(paper.id)} aria-label={paper.title}
                  onChange={() => setExcluded(prev => {
                    const next = new Set(prev);
                    if (!next.delete(paper.id)) next.add(paper.id);
                    return next;
                  })} />}
                <div>
                  {papers.length > 1 && <strong title={paper.title}>{paper.title}</strong>}
                  <div className="rx-org-details">
                    {paper.tags.map(t => <span key={t.id}>#{t.name}</span>)}
                    {paper.categoryIds.map(id => existing.has(id) && <span key={id}>{existing.get(id)}</span>)}
                    {issue ? <span role="alert">{describe(issue)}</span> : edit ? <>
                      {edit.tags.map(name => <b key={name}>+ #{name}</b>)}
                      {edit.destination.length > 0 && <b><FolderPlus size={13} />
                        {edit.destination.map(p => p.name).join(' / ')}
                        {edit.destination.some(p => !p.id) && l('（新建）', ' (new)')}</b>}
                      {edit.isFavorite !== undefined && <b>{edit.isFavorite ? l('+ 收藏', '+ Favorite') : l('取消收藏', 'Unfavorite')}</b>}
                    </> : <span>{l('无变化', 'No changes')}</span>}
                  </div>
                </div>
                {target.suggestions && papers.length > 1 && <button type="button" aria-label={l('编辑', 'Edit') + ' ' + paper.title}
                  onClick={() => { setCurrent(paper.id); setPicker(false); }}><Pencil size={13} /></button>}
              </div>
            ))}
          </div>
        </div>
      )}
      {problem && <div className="rx-org-warning" role="alert">
        {problem.includes('BUDDY_EXPIRED') ? l('撤销已过期。', 'Undo expired.') : problem.includes('BUDDY_STALE')
          ? l('文献或分类已变化，已停止操作。', 'Papers or folders changed. Operation stopped.')
          : l('未能完成，请重试。', 'Could not complete the action. Please retry.')}
        {!receipt && <button type="button" onClick={() => setRetry(x => x + 1)}>{l('重新核对', 'Reload preview')}</button>}
      </div>}
      <footer>
        {receipt ? <>
          <button type="button" data-org-undo disabled={busy || !!problem} onClick={undo}><Undo2 size={14} />{l('撤销', 'Undo')}</button>
          <button type="button" className="rx-org-primary" disabled={busy} onClick={onClose}>{l('完成', 'Done')}</button>
        </> : <>
          <button type="button" disabled={busy} onClick={onClose}>{l('取消', 'Cancel')}</button>
          <button type="button" className="rx-org-primary" data-org-apply onClick={commit} disabled={busy || blocked || !edits.length}>
            {edits.length ? l('应用到 ' + edits.length + ' 篇', 'Apply to ' + edits.length) : l('应用', 'Apply')}
          </button>
        </>}
      </footer>
    </Modal>
  );
}
