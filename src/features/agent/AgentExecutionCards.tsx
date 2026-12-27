import { useState } from 'react';
import {
  AlertTriangle,
  Braces,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Copy,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import type { LibraryAgentPlanItem } from '../../services/libraryAgent';
import { durationLabel, toolLabel } from './AgentWorkspace.model';
import type { AgentStepStatus, AgentToolCallView, AgentTraceStep } from './AgentWorkspace.types';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';

function statusDotClass(status: AgentStepStatus): string {
  switch (status) {
    case 'success':
      return 'text-[var(--pq-success)]';
    case 'running':
      return 'text-[var(--pq-accent)]';
    case 'error':
      return 'text-[var(--pq-danger)]';
    default:
      return 'text-[var(--pq-text-faint)]';
  }
}

function StepStatusIcon({ status }: { status: AgentStepStatus }) {
  if (status === 'running') {
    return <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />;
  }

  if (status === 'success') {
    return <CheckCircle2 className="h-3 w-3" strokeWidth={2} />;
  }

  if (status === 'error') {
    return <AlertTriangle className="h-3 w-3" strokeWidth={2} />;
  }

  return <Circle className="h-2.5 w-2.5" strokeWidth={2} />;
}

export function PlanDiffCard({
  item,
  approved,
  onToggle,
  onInspect,
}: {
  item: LibraryAgentPlanItem;
  approved: boolean;
  onToggle: () => void;
  onInspect: () => void;
}) {
  const l = useLocaleText();
  const [detailOpen, setDetailOpen] = useState(false);

  const isDelete = item.tool === 'delete-category' || Boolean(item.deleteCategoryId || item.deleteCategoryName);

  return (
    <article
      className={[
        'group rounded-[var(--pq-radius-sm)] border px-2.5 py-2 transition-colors',
        approved
          ? isDelete
            ? 'border-[var(--pq-danger)] bg-[var(--pq-error-bg)]'
            : 'border-[var(--pq-accent-border)] bg-[var(--pq-surface-1)]'
          : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] opacity-60',
      ].join(' ')}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          aria-pressed={approved}
          onClick={onToggle}
          className={[
            'mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] border transition-colors',
            approved
              ? isDelete
                ? 'border-transparent bg-[var(--pq-danger-button-bg)] text-[var(--pq-danger-button-text)] hover:bg-[var(--pq-danger-button-bg-hover)]'
                : 'border-[var(--pq-accent)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)]'
              : 'border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] text-transparent',
          ].join(' ')}
        >
          <Check className="h-2.5 w-2.5" strokeWidth={3} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="line-clamp-1 text-pq-base font-medium text-[var(--pq-text)]">
              {item.paperTitle}
            </div>
            <button
              type="button"
              onClick={() => {
                setDetailOpen((prev) => !prev);
                onInspect();
              }}
              className="shrink-0 text-pq-xs text-[var(--pq-text-faint)] hover:text-[var(--pq-accent)]"
            >
              {detailOpen ? l('收起', 'Hide') : l('详情', 'Details')}
            </button>
          </div>
          {isDelete ? (
            <div className="mt-0.5 line-clamp-1 text-pq-sm text-[var(--pq-danger)]">
              {l(`删除分类文件夹：${item.deleteCategoryName || item.deleteCategoryId || item.paperTitle}`, `Delete category: ${item.deleteCategoryName || item.deleteCategoryId || item.paperTitle}`)}
            </div>
          ) : item.before ? (
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-pq-sm">
              <span className="max-w-full truncate text-[var(--pq-text-faint)] line-through">
                {item.before}
              </span>
              <span className="text-[var(--pq-text-faint)]">→</span>
              <span className="max-w-full truncate text-[var(--pq-text-muted)]">
                {item.after || item.description}
              </span>
            </div>
          ) : (
            <div className="mt-0.5 line-clamp-1 text-pq-sm text-[var(--pq-text-muted)]">
              {item.after || item.description}
            </div>
          )}
          {detailOpen ? (
            <div className="mt-2 space-y-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)] px-2 py-1.5 text-pq-xs text-[var(--pq-text-muted)]">
              {item.description ? (
                <div className="whitespace-pre-wrap leading-4">{item.description}</div>
              ) : null}
              {item.before ? (
                <div>
                  <span className="font-medium text-[var(--pq-text-faint)]">{l('原值：', 'Before: ')}</span>
                  <span className="break-words line-through">{item.before}</span>
                </div>
              ) : null}
              {item.after ? (
                <div>
                  <span className="font-medium text-[var(--pq-text-faint)]">{l('新值：', 'After: ')}</span>
                  <span className="break-words text-[var(--pq-text)]">{item.after}</span>
                </div>
              ) : null}
              {item.metadataSource ? (
                <div>
                  <span className="font-medium text-[var(--pq-text-faint)]">{l('来源：', 'Source: ')}</span>
                  <span>{item.metadataSource}</span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function TraceTimeline({
  steps,
  traceKey,
  expandedStepKeys,
  onToggleStep,
}: {
  steps: AgentTraceStep[];
  traceKey: string;
  expandedStepKeys: Set<string>;
  onToggleStep: (stepKey: string) => void;
}) {
  const locale = useAppLocale();

  return (
    <div className="space-y-1">
      {steps.map((step) => {
        const stepKey = `${traceKey}:${step.id}`;
        const expanded = expandedStepKeys.has(stepKey);

        return (
          <div key={step.id} className="min-w-0">
            <button
              type="button"
              onClick={() => onToggleStep(stepKey)}
              className="flex w-full items-start gap-2 rounded-[var(--pq-radius-sm)] px-1.5 py-1 text-left transition-colors hover:bg-[var(--pq-hover)]"
            >
              <span className={`mt-[3px] shrink-0 ${statusDotClass(step.status)}`}>
                <StepStatusIcon status={step.status} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-pq-sm font-medium text-[var(--pq-text)]">
                    {step.title}
                  </span>
                  {step.durationMs ? (
                    <span className="shrink-0 text-pq-xs tabular-nums text-[var(--pq-text-faint)]">
                      {durationLabel(step.durationMs, locale)}
                    </span>
                  ) : null}
                </span>
                {step.summary ? (
                  <span className="mt-0.5 line-clamp-1 block text-pq-sm leading-4 text-[var(--pq-text-muted)]">
                    {step.summary}
                  </span>
                ) : null}
              </span>
              {step.detail ? (
                <span className="mt-0.5 shrink-0 text-[var(--pq-text-faint)]">
                  {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                </span>
              ) : null}
            </button>

            {expanded && step.detail ? (
              <div className="ml-6 mt-0.5 rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-2.5 py-1.5 text-pq-sm leading-5 text-[var(--pq-text-muted)]">
                {step.detail}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function ToolCallCard({
  toolCall,
  expanded,
  onToggle,
  onCopyParameters,
  onRetry,
}: {
  toolCall: AgentToolCallView;
  expanded: boolean;
  onToggle: () => void;
  onCopyParameters: () => void;
  onRetry: () => void;
}) {
  const l = useLocaleText();
  const locale = useAppLocale();

  return (
    <section className="rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2.5 py-2 text-pq-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={`shrink-0 ${statusDotClass(toolCall.status)}`}>
            <StepStatusIcon status={toolCall.status} />
          </span>
          <span className="truncate font-medium text-[var(--pq-text)]">
            {toolLabel(toolCall.tool, locale)}
          </span>
          <span className="hidden truncate font-mono text-pq-xs text-[var(--pq-text-faint)] sm:inline">
            {toolCall.functionName}
          </span>
        </div>
        <span className="shrink-0 text-pq-xs tabular-nums text-[var(--pq-text-faint)]">
          {durationLabel(toolCall.durationMs, locale)}
        </span>
      </div>

      {(toolCall.parameterSummary || toolCall.resultSummary) ? (
        <div className="mt-1.5 space-y-0.5 text-pq-sm leading-5 text-[var(--pq-text-muted)]">
          {toolCall.parameterSummary ? (
            <div className="line-clamp-2">{toolCall.parameterSummary}</div>
          ) : null}
          {toolCall.resultSummary ? (
            <div className="line-clamp-2 text-[var(--pq-text-faint)]">{toolCall.resultSummary}</div>
          ) : null}
        </div>
      ) : null}

      {expanded ? (
        <pre className="mt-2 max-h-52 overflow-auto rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-2.5 font-mono text-pq-xs leading-5 text-[var(--pq-text)]">
          {JSON.stringify(toolCall.rawParameters, null, 2)}
        </pre>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-3 text-pq-xs text-[var(--pq-text-faint)]">
        <button
          type="button"
          onClick={onToggle}
          className="inline-flex items-center gap-1 hover:text-[var(--pq-text)]"
        >
          <Braces className="h-3 w-3" />
          {expanded ? l('收起参数', 'Hide JSON') : l('查看参数', 'View JSON')}
        </button>
        <button
          type="button"
          onClick={onCopyParameters}
          className="inline-flex items-center gap-1 hover:text-[var(--pq-text)]"
        >
          <Copy className="h-3 w-3" />
          {l('复制', 'Copy')}
        </button>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 hover:text-[var(--pq-text)]"
        >
          <RotateCcw className="h-3 w-3" />
          {l('重试', 'Retry')}
        </button>
      </div>
    </section>
  );
}
