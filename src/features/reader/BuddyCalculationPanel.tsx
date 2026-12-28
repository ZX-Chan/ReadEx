import { useState } from 'react';
import { ArrowLeftRight, Check, Copy, MousePointer2, X } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { useLocaleText } from '../../i18n/uiLanguage';
import {
  calculateChange, changeUnits, displayChange, formatChange, metricUnits,
  type Cell, type Change, type Comparison, type ComparisonDraft,
} from './buddyCalculation';
import './buddyCalculation.css';

export function BuddyCalculationPanel({ draft, onChange, onClose, onAttach }: {
  draft: ComparisonDraft;
  onChange: (draft: ComparisonDraft) => void;
  onClose: () => void;
  onAttach?: (text: string) => void;
}) {
  const l = useLocaleText();
  const english = l('zh', 'en') === 'en';
  const title = l('验算实验结果', 'Compare results');
  const { data, sources, picking } = draft;
  const [result, setResult] = useState<Change>();
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const clear = () => { setResult(undefined); setError(''); setCopied(false); };
  const update = (patch: Partial<Comparison>) => {
    clear();
    onChange({ ...draft, data: { ...data, ...patch } });
  };
  const check = () => {
    try {
      setResult(calculateChange(data));
      setError('');
    } catch (cause) {
      setResult(undefined);
      const code = cause instanceof Error ? cause.message : '';
      setError(code === 'settings' ? l('请确认指标、单位和优劣方向。', 'Confirm the metric, unit and direction.')
        : code === 'unit' ? l('请换算到同一个单位，再核对单位选择。', 'Convert both values to the same unit and check the selection.')
        : code === 'negative' ? l('此单位不支持负数，请检查单位或数值。', 'This unit requires nonnegative values.')
        : l('每格填一个数值。若有误差范围，请只填需要比较的均值。', 'Enter one number per cell, without uncertainty ranges.'));
    }
  };
  const swap = () => {
    const next = { ...data, baseline: data.comparison, comparison: data.baseline };
    clear();
    onChange({ data: next, sources: { baseline: sources.comparison, comparison: sources.baseline } });
  };
  const input = (cell: Cell) => {
    const src = sources[cell];
    const label = cell === 'baseline' ? l('基准值 A', 'Baseline A') : l('对照值 B', 'Value B');
    return (
      <div className="rx-calc-cell">
        <label>
          <span>{label} {src && src.value === data[cell] && <small>p.{src.page}</small>}</span>
          <input data-metric-value={cell} value={data[cell]} maxLength={64} placeholder={cell === 'baseline' ? '69%' : '81%'}
            onChange={e => update({ [cell]: e.target.value })} />
        </label>
        <button type="button" data-pick-value={cell} onClick={() => { clear(); onChange({ ...draft, picking: cell }); }}>
          <MousePointer2 size={12} />{l('从 PDF 选取', 'Pick in PDF')}
        </button>
      </div>
    );
  };
  const absoluteUnit = changeUnits(data.unit, english).absoluteUnit;
  const pages = (['baseline', 'comparison'] as const).map(key => {
    const src = sources[key];
    return src && src.value === data[key] ? (key === 'baseline' ? 'A' : 'B') + ' · p.' + src.page : '';
  }).filter(Boolean);
  const text = result ? [formatChange(data, result, english), pages.join(' / ')].filter(Boolean).join('\n') : '';
  const copy = async () => {
    try {
      if (window.paperquay?.clipboard?.writeText) await window.paperquay.clipboard.writeText(text);
      else await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setError(l('复制失败，可选中结果手动复制。', 'Copy failed. Select the result to copy it manually.'));
    }
  };

  if (picking) return (
    <div className="rx-calc-pick" role="status">
      <button type="button" data-return-metric onClick={() => onChange({ ...draft, picking: undefined })}>
        <MousePointer2 size={14} />{l('划选数字后点「填入 ', 'Select a number and choose “Set ')}
        {picking === 'baseline' ? 'A' : 'B'}{l('」', '”')}<u>{l('返回验算', 'Return')}</u>
      </button>
      <button type="button" onClick={onClose} aria-label={l('关闭验算', 'Close comparison')}><X size={14} /></button>
    </div>
  );
  return (
    <Modal open onClose={onClose} ariaLabel={title} panelClassName="rx-calc-dialog">
      <header>
        <h2>{title}</h2>
        <button className="pq-icon-button" type="button" onClick={onClose} aria-label={l('关闭', 'Close')}><X size={16} /></button>
      </header>
      <main data-wheel-scroll-target>
        {draft.ambiguous && <p>
          {l('选区里可能含有多个数或误差项，请手动填写。', 'The selection may include several values or error bounds. Enter them manually.')}
          <br /><q>{draft.ambiguous}</q>
        </p>}
        <div className="rx-calc-values">
          {input('baseline')}
          <button type="button" className="pq-icon-button" aria-label={l('交换基准与对照', 'Swap values')}
            title={l('交换基准与对照', 'Swap values')} onClick={swap}><ArrowLeftRight size={16} /></button>
          {input('comparison')}
        </div>
        <div className="rx-calc-options">
          <label>{l('同一指标', 'Metric')}
            <input data-metric-name value={data.metric} maxLength={80} placeholder={l('如召回率', 'e.g. Recall')}
              onChange={e => update({ metric: e.target.value })} />
          </label>
          <label>{l('单位', 'Unit')}
            <select data-metric-unit value={data.unit} onChange={e => update({ unit: e.target.value as Comparison['unit'] })}>
              <option value="">{l('请选择', 'Select')}</option>
              {metricUnits.map(unit => <option key={unit} value={unit}>
                {unit === 'score' ? l('分值', 'Score') : unit === 'count' ? l('计数', 'Count') : unit === '%' ? l('百分比 %', 'Percent %') : unit}
              </option>)}
            </select>
          </label>
          <label>{l('优劣方向', 'Direction')}
            <select data-metric-direction value={data.direction}
              onChange={e => update({ direction: e.target.value as Comparison['direction'] })}>
              <option value="">{l('请选择', 'Select')}</option>
              <option value="higher">{l('越高越好', 'Higher is better')}</option>
              <option value="lower">{l('越低越好', 'Lower is better')}</option>
            </select>
          </label>
        </div>
        {result ? <section aria-live="polite" data-metric-result>
          <span>{data.metric} · {result.improved === null ? l('持平', 'No change') : result.improved
            ? l('对照值更好', 'B is better') : l('基准值更好', 'A is better')}</span>
          <div className="rx-calc-output">
            <div><small>{l('变化量 B − A', 'Change B − A')}</small>
              <strong>{displayChange(result.absolute)}{absoluteUnit}</strong></div>
            <div><small>{l('相对变化 (B − A) ÷ A', 'Relative change (B − A) ÷ A')}</small>
              <strong>{result.relative === null ? '—' : displayChange(result.relative, true) + '%'}</strong></div>
          </div>
          {result.relative === null && <p>{l('基准不大于 0，只展示差值。', 'For nonpositive baselines, only the difference is shown.')}</p>}
        </section> : <p>{l('请确认两列来自同一任务和评测设置。百分比按 0–100 填写，例如 69%。',
          'Check that both values use the same task and evaluation settings. Enter percentages on a 0–100 scale, e.g. 69%.')}</p>}
        {error && <p role="alert">{error}</p>}
      </main>
      <footer>
        {result ? <>
          <button type="button" className="pq-button" onClick={() => void copy()}>
            {copied ? <Check size={14} /> : <Copy size={14} />}{copied ? l('已复制', 'Copied') : l('复制结果', 'Copy result')}
          </button>
          {onAttach && <button type="button" className="pq-button-primary" data-attach-metric onClick={() => { onAttach(text); onClose(); }}>
            {l('加入 Buddy 草稿', 'Add to Buddy draft')}
          </button>}
        </> : <>
          <button type="button" className="pq-button" onClick={onClose}>{l('取消', 'Cancel')}</button>
          <button type="button" className="pq-button-primary" data-run-metric onClick={check}>{l('确认并验算', 'Calculate')}</button>
        </>}
      </footer>
    </Modal>
  );
}
