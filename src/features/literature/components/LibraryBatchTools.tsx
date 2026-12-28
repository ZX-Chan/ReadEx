import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenText, Layers3, Library, Loader2, Pause, Play, RefreshCw, StopCircle, X } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { useLocaleText } from '../../../i18n/uiLanguage';
import { getIndexedTextLengths, listLibraryPapers, type MetadataRefreshResult } from '../../../services/library';
import { registerInstallSave } from '../../../services/pendingWrites';
import type { LiteraturePaper } from '../../../types/library';
import type { BatchProgressState } from '../../reader/readerShared';
import { emptyMetadataStats, planLibraryBatch, runMetadataBatch, type LibraryBatchKind } from '../libraryBatch';
import './libraryBatch.css';

export interface OverviewBatch {
  configured: boolean;
  model: string;
  concurrency: number;
  progress: BatchProgressState;
  start: (ids: string[]) => Promise<void>;
  pause: () => void;
  cancel: () => void;
  configure: () => void;
}

export interface LibraryBatchControls {
  overview: OverviewBatch;
  lookup: (ids: string[]) => Promise<MetadataRefreshResult>;
  setWorking: (busy: boolean) => void;
  refresh: () => Promise<void>;
}

type Inventory = { papers: LiteraturePaper[]; lengths: Record<string, number> };
type Scope = 'selected' | 'filtered' | 'all' | 'retry';
type Gate = { paused: boolean; cancel: boolean };

export function LibraryBatchTools({ controls, storageDir, filtered, selected, disabled }: {
  controls: LibraryBatchControls;
  storageDir?: string;
  filtered: LiteraturePaper[];
  selected: string[];
  disabled: boolean;
}) {
  const l = useLocaleText();
  const { overview } = controls;
  const [open, setOpen] = useState(false);
  const [inventory, setInventory] = useState<Inventory>();
  const [error, setError] = useState('');
  const [scope, setScope] = useState<Scope>('filtered');
  const [kind, setKind] = useState<LibraryBatchKind>('overview');
  const [retry, setRetry] = useState<string[]>([]);
  const [task, setTask] = useState<LibraryBatchKind>();
  const [stats, setStats] = useState(emptyMetadataStats);
  const [metadata, setMetadata] = useState<{ running: boolean; total: number; paused: boolean; cancel: boolean }>({
    running: false, total: 0, paused: false, cancel: false,
  });
  const request = useRef(0);
  const gate = useRef<Gate>({ paused: false, cancel: false });
  const running = metadata.running || overview.progress.running;
  const current = metadata.running ? 'metadata' : overview.progress.running ? 'overview' : task;
  const progress = current === 'metadata' ? {
    ...metadata, completed: stats.completed, failed: stats.failedIds.length,
    failedIds: stats.failedIds, lastError: stats.error, cancelRequested: metadata.cancel,
    currentLabel: l(
      `更新 ${stats.updated} · 待核对 ${stats.review} · 未匹配 ${stats.missed} · 跳过 ${stats.skipped} · 失败 ${stats.failedIds.length}`,
      `Updated ${stats.updated} · Review ${stats.review} · Unmatched ${stats.missed} · Skipped ${stats.skipped} · Failed ${stats.failedIds.length}`,
    ),
  } : overview.progress;
  const ids = useMemo(() => {
    if (scope === 'all') return 'all';
    if (scope === 'filtered') return filtered.map(paper => paper.id);
    return scope === 'retry' ? retry : selected;
  }, [scope, filtered, selected, retry]);
  const plan = useMemo(() => inventory && planLibraryBatch(
    inventory.papers, ids, kind, inventory.lengths, storageDir,
  ), [inventory, ids, kind, storageDir]);
  const overviewMode = kind === 'overview';
  const title = l('批量处理', 'Batch tools');
  const missingModel = overviewMode && !overview.configured;
  const failed = progress.failedIds ?? [];

  useEffect(() => {
    if (running) return registerInstallSave(() => false);
  }, [running]);
  useEffect(() => () => {
    request.current++;
    gate.current.cancel = true;
  }, []);

  const prepare = async (failedIds: string[] = []) => {
    const loading = ++request.current;
    setInventory(undefined);
    setError('');
    setOpen(true);
    setTask(undefined);
    setScope(failedIds.length ? 'retry' : selected.length ? 'selected' : 'filtered');
    setRetry(failedIds);
    if (failedIds.length && current) setKind(current);
    try {
      const [papers, lengths] = await Promise.all([
        listLibraryPapers({ allMatches: true }),
        getIndexedTextLengths().catch(() => ({})),
      ]);
      if (loading === request.current) setInventory({ papers, lengths });
    } catch (cause) {
      if (loading === request.current) setError(String(cause));
    }
  };
  const close = () => {
    setOpen(false);
    request.current++;
    if (!running) {
      setInventory(undefined);
      setTask(undefined);
    }
  };
  const start = async () => {
    if (!plan?.ids.length || running || disabled || missingModel) return;
    setTask(kind);
    setError('');
    if (overviewMode) {
      await overview.start(plan.ids);
      return;
    }
    const control = { paused: false, cancel: false };
    gate.current = control;
    controls.setWorking(true);
    setMetadata({ ...control, running: true, total: plan.ids.length });
    setStats(emptyMetadataStats());
    try {
      const result = await runMetadataBatch(plan.ids, controls.lookup, async () => {
        while (control.paused && !control.cancel) await new Promise(resolve => setTimeout(resolve, 120));
        return !control.cancel;
      }, setStats);
      if (result.updated) await controls.refresh();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setMetadata(state => ({ ...state, running: false, paused: false }));
      controls.setWorking(false);
    }
  };
  const change = (cancel: boolean) => {
    if (current === 'overview') return cancel ? overview.cancel() : overview.pause();
    gate.current.paused = !cancel && !gate.current.paused;
    gate.current.cancel = cancel;
    setMetadata(state => ({ ...state, ...gate.current }));
  };
  const scopeOptions: [Scope, string, number][] = [
    ['selected', l('已勾选', 'Selected'), selected.length],
    ['filtered', l('当前筛选', 'Filtered'), filtered.length],
    ['all', l('整个文库', 'Library'), inventory?.papers.length ?? 0],
  ];
  const confirm = overviewMode ? l('生成概览', 'Generate') : l('核对元数据', 'Check metadata');
  const jobTitle = current === 'overview' ? l('补全缺失概览', 'Fill missing overviews') : l('补全元数据', 'Refresh metadata');
  return <>
    <button type="button" className="pq-icon-button rx-batch-button" aria-label={title} title={current ? jobTitle : title}
      disabled={!current && disabled} onClick={() => current ? setOpen(true) : void prepare()}>
      {running ? progress.paused ? <Pause size={14} /> : <Loader2 className="animate-spin" size={14} /> : <Layers3 size={16} />}
      {current && <span>{running ? `${progress.completed}/${progress.total}` : l('结果', 'Results')}</span>}
    </button>
    <Modal open={open} onClose={close} ariaLabel={title} panelClassName="rx-batch-dialog">
      <header>
        <h2>{current ? jobTitle : title}</h2>
        <button type="button" className="pq-icon-button" aria-label={l('关闭', 'Close')} onClick={close}><X size={16} /></button>
      </header>
      <main>
        {current ? <>
          <div className="rx-batch-row" role="status">
            <strong>{running ? progress.cancelRequested ? l('正在停止', 'Stopping') : progress.paused
              ? l('已暂停', 'Paused') : l('处理中', 'In progress')
              : progress.cancelRequested ? l('已停止', 'Stopped') : l('处理结果', 'Results')}</strong>
            <span>{progress.completed} / {progress.total}</span>
          </div>
          <progress value={progress.completed} max={progress.total || 1} aria-label={jobTitle} />
          <p className="rx-batch-description">{progress.currentLabel}</p>
          {running && <p>{l('可关闭窗口继续处理。暂停或停止后，已发出的请求仍会完成。', 'Close to work in the background. In-flight requests will finish if paused or stopped.')}</p>}
          {!running && progress.lastError && <p role="alert">{progress.lastError}</p>}
          {!running && failed.length > 0 && inventory && <details>
            <summary>{l(`查看失败项 · ${failed.length}`, `Failed items · ${failed.length}`)}</summary>
            <ol>{inventory.papers.filter(p => failed.includes(p.id)).map(p => <li key={p.id}>{p.title}</li>)}</ol>
          </details>}
        </> : <>
          <div className="rx-batch-type" role="group" aria-label={l('任务类型', 'Task')}>
            <button type="button" aria-pressed={overviewMode} disabled={scope === 'retry' && !overviewMode}
              onClick={() => setKind('overview')}><BookOpenText size={16} />{l('补全缺失概览', 'Fill missing overviews')}</button>
            <button type="button" aria-pressed={!overviewMode} disabled={scope === 'retry' && overviewMode}
              onClick={() => setKind('metadata')}><Library size={16} />{l('补全元数据', 'Refresh metadata')}</button>
          </div>
          {scope === 'retry' ? <strong>{l('仅重试上次失败的论文', 'Retry failed papers only')}</strong> :
            <div className="rx-batch-scopes" role="group" aria-label={l('范围', 'Scope')}>
              {scopeOptions.map(([value, label, count]) => <button key={value} type="button" aria-pressed={scope === value}
                disabled={!count} onClick={() => setScope(value)}>{label} <span>{count}</span></button>)}
            </div>}
          {plan ? <>
            <div className="rx-batch-preview">
              <div className="rx-batch-row">
                <strong>{l(`将处理 ${plan.ids.length} 篇`, `${plan.ids.length} to process`)}</strong>
                <span>{l(`范围内共 ${plan.count} 篇`, `${plan.count} in scope`)}</span>
              </div>
              {overviewMode ? <>
                <p>{l(`跳过已有概览 ${plan.existing} 篇 · 缺少本地 PDF ${plan.missing} 篇`,
                  `Skipping ${plan.existing} existing · ${plan.missing} without local PDFs`)}</p>
                {missingModel ? <button type="button" className="rx-batch-link" onClick={() => { close(); overview.configure(); }}>
                  {l('先设置概览模型 →', 'Choose an overview model →')}</button> : <>
                  <p className="rx-batch-description">{overview.model} · {l(`并发上限 ${overview.concurrency}`, `Concurrency ${overview.concurrency}`)}</p>
                  {plan.indexed > 0 && <p>{l(
                    `${plan.indexed} 篇已索引，正文约 ${Math.ceil(plan.chars / 4).toLocaleString()}–${plan.chars.toLocaleString()} tokens。`,
                    `${plan.indexed} indexed · roughly ${Math.ceil(plan.chars / 4).toLocaleString()}–${plan.chars.toLocaleString()} body tokens.`,
                  )}</p>}
                  {plan.ids.length > plan.indexed && <p>{l(
                    `${plan.ids.length - plan.indexed} 篇未索引，用量未知。`,
                    `${plan.ids.length - plan.indexed} unindexed · usage unknown.`,
                  )}</p>}
                </>}
              </> : <p>{l(`缺少标题和 DOI，跳过 ${plan.missing} 篇。未能确认的记录会标为待核对。`,
                `Skipping ${plan.missing} without titles or DOIs. Ambiguous matches are marked for review.`)}</p>}
            </div>
            <p>{overviewMode
              ? l('每篇通常发起一次生成，缓存命中会跳过，失败可能重试。估算仅含已索引正文，不含提示词和回答。',
                'Typically one generation per paper. Cache hits skip calls and errors may retry. Estimates exclude prompts and replies.')
              : l('联网核对 DOI、作者和收录信息，会向学术数据源查询题录。无需 AI 额度。',
                'Checks DOI, authors and venues using public metadata sources. No AI usage.')}</p>
          </> : !error && <p role="status">{l('读取文库…', 'Reading library…')}</p>}
        </>}
        {error && <p role="alert">{error}</p>}
      </main>
      <footer>
        {running ? <>
          <button type="button" disabled={progress.cancelRequested} onClick={() => change(true)}>
            <StopCircle size={14} />{l('停止', 'Stop')}</button>
          <button type="button" disabled={progress.cancelRequested} onClick={() => change(false)}>
            {progress.paused ? <Play size={14} /> : <Pause size={14} />}{progress.paused ? l('继续', 'Resume') : l('暂停', 'Pause')}</button>
          <button type="button" className="primary" onClick={close}>{l('转到后台', 'Background')}</button>
        </> : current ? <>
          <button type="button" onClick={() => void prepare()}>{l('新任务', 'New batch')}</button>
          {failed.length > 0 && <button type="button" onClick={() => void prepare(failed)}>
            <RefreshCw size={14} />{l(`重试失败项 · ${failed.length}`, `Retry · ${failed.length}`)}</button>}
          <button type="button" className="primary" onClick={close}>{l('完成', 'Done')}</button>
        </> : <>
          <button type="button" onClick={close}>{l('取消', 'Cancel')}</button>
          {error ? <button type="button" onClick={() => void prepare(retry)}>{l('重新读取', 'Reload')}</button> :
            <button type="button" className="primary" disabled={!plan?.ids.length || disabled || missingModel}
              onClick={() => void start()}>{confirm}{plan ? ' · ' + plan.ids.length : ''}</button>}
        </>}
      </footer>
    </Modal>
  </>;
}
