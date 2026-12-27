import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import clsx from 'clsx';

import type { BuddyCustomPrompts, BuddyLensPrompts, ReaderSettings } from '../../types/reader';
import { READER_LENSES } from './readerBuddyTools';
import type { ReaderPreferencesLocalizer } from './readerPreferencesTypes';
import {
  DEFAULT_BUDDY_PROMPTS,
  DEFAULT_BUDDY_SYSTEM_PROMPT,
  DEFAULT_BUDDY_SYSTEM_PROMPT_EN,
  DEFAULT_HEY_SPOTLIGHT_PROMPT_EN,
  DEFAULT_HEY_SPOTLIGHT_PROMPT_ZH,
  DEFAULT_MARGIN_ANNOTATION_PROMPT_EN,
  DEFAULT_MARGIN_ANNOTATION_PROMPT_ZH,
  DEFAULT_READER_QA_PROMPT_EN,
  DEFAULT_READER_QA_PROMPT_ZH,
} from './readerShared';

type PromptSurfaceKey = 'workspace' | 'readerQa' | 'heySpotlight' | 'marginAnnotation' | 'lenses';
type EditableLensKey = keyof BuddyLensPrompts;

interface ReaderPreferencesBuddyPromptsProps {
  l: ReaderPreferencesLocalizer;
  uiLanguage: ReaderSettings['uiLanguage'];
  buddySystemPrompt: string;
  buddyPrompts: BuddyCustomPrompts;
  onBuddySystemPromptChange: (value: string) => void;
  onBuddyPromptsChange: (next: BuddyCustomPrompts) => void;
  onRequestResetAll: () => void;
}

const EDITABLE_LENS_OPTIONS = READER_LENSES.filter(
  (item): item is typeof item & { key: EditableLensKey } => item.key !== 'default',
);

export function countCustomizedBuddyPrompts(
  buddySystemPrompt: string,
  buddyPrompts?: BuddyCustomPrompts | null,
): number {
  let count = 0;
  if (buddySystemPrompt.trim() && buddySystemPrompt.trim() !== DEFAULT_BUDDY_SYSTEM_PROMPT.trim()) {
    count += 1;
  }
  if (!buddyPrompts) return count;
  if (buddyPrompts.readerQa.trim()) count += 1;
  if (buddyPrompts.heySpotlight.trim()) count += 1;
  if (buddyPrompts.marginAnnotation.trim()) count += 1;
  for (const lens of EDITABLE_LENS_OPTIONS) {
    if (buddyPrompts.lenses?.[lens.key]?.trim()) {
      count += 1;
    }
  }
  return count;
}

export function ReaderPreferencesBuddyPrompts({
  l,
  uiLanguage,
  buddySystemPrompt,
  buddyPrompts,
  onBuddySystemPromptChange,
  onBuddyPromptsChange,
  onRequestResetAll,
}: ReaderPreferencesBuddyPromptsProps) {
  const [activeSurface, setActiveSurface] = useState<PromptSurfaceKey>('workspace');
  const [activeLens, setActiveLens] = useState<EditableLensKey>('reviewer');

  const isEn = uiLanguage === 'en-US';
  const totalCustomized = useMemo(
    () => countCustomizedBuddyPrompts(buddySystemPrompt, buddyPrompts),
    [buddyPrompts, buddySystemPrompt],
  );

  const surfaces: Array<{
    key: PromptSurfaceKey;
    label: string;
    customized: boolean;
  }> = [
    {
      key: 'workspace',
      label: l('Buddy 工作台', 'Workspace'),
      customized: Boolean(
        buddySystemPrompt.trim() && buddySystemPrompt.trim() !== DEFAULT_BUDDY_SYSTEM_PROMPT.trim(),
      ),
    },
    {
      key: 'readerQa',
      label: l('阅读器问答', 'Reader QA'),
      customized: Boolean(buddyPrompts.readerQa.trim()),
    },
    {
      key: 'lenses',
      label: l('伴读视角 (5)', 'Lenses (5)'),
      customized: EDITABLE_LENS_OPTIONS.some((lens) => Boolean(buddyPrompts.lenses[lens.key].trim())),
    },
    {
      key: 'heySpotlight',
      label: l('hey 找文', 'hey Search'),
      customized: Boolean(buddyPrompts.heySpotlight.trim()),
    },
    {
      key: 'marginAnnotation',
      label: l('批注提炼', 'Margin Note'),
      customized: Boolean(buddyPrompts.marginAnnotation.trim()),
    },
  ];

  const activeLensMeta =
    EDITABLE_LENS_OPTIONS.find((item) => item.key === activeLens) ?? EDITABLE_LENS_OPTIONS[0];

  const currentDefault = (() => {
    switch (activeSurface) {
      case 'workspace':
        return isEn ? DEFAULT_BUDDY_SYSTEM_PROMPT_EN : DEFAULT_BUDDY_SYSTEM_PROMPT;
      case 'readerQa':
        return isEn ? DEFAULT_READER_QA_PROMPT_EN : DEFAULT_READER_QA_PROMPT_ZH;
      case 'heySpotlight':
        return isEn ? DEFAULT_HEY_SPOTLIGHT_PROMPT_EN : DEFAULT_HEY_SPOTLIGHT_PROMPT_ZH;
      case 'marginAnnotation':
        return isEn ? DEFAULT_MARGIN_ANNOTATION_PROMPT_EN : DEFAULT_MARGIN_ANNOTATION_PROMPT_ZH;
      case 'lenses':
        return isEn ? activeLensMeta.promptHintEn : activeLensMeta.promptHintZh;
    }
  })();

  const currentStoredValue = (() => {
    switch (activeSurface) {
      case 'workspace':
        return buddySystemPrompt;
      case 'readerQa':
        return buddyPrompts.readerQa;
      case 'heySpotlight':
        return buddyPrompts.heySpotlight;
      case 'marginAnnotation':
        return buddyPrompts.marginAnnotation;
      case 'lenses':
        return buddyPrompts.lenses[activeLens] ?? '';
    }
  })();

  const currentDescription = (() => {
    switch (activeSurface) {
      case 'workspace':
        return l(
          '控制左侧「Buddy」多论文对话、文库整理与笔记生成的整体风格与规范。',
          'Controls Buddy Workspace multi-paper chat, library organization, and note generation.',
        );
      case 'readerQa':
        return l(
          '调整伴读的语气、详略和解释方式。页码引用由 ReadEx 自动处理。「当前段」默认使用精简版，自定义后两处共用。',
          'Set the tone and level of detail. ReadEx handles page links. Passage uses a shorter default until you customize this prompt.',
        );
      case 'heySpotlight':
        return l(
          '决定 hey 如何筛选论文、解释匹配理由和追问线索。应用自动保留结果格式。',
          'Appended to the hey library spotlight prompt (the JSON response schema is preserved automatically).',
        );
      case 'marginAnnotation':
        return l(
          '自定义将阅读器问答「提炼为 PDF 批注」时的指令（原文引文与问答内容会自动附在末尾）。',
          'Customizes the instruction used when distilling a Reader Q&A into a PDF margin annotation (quote and Q&A are appended automatically).',
        );
      case 'lenses':
        return l(
          '决定所选视角重点回答什么。每次仅使用当前视角。',
          'Customizes the prompt injected by each Reading Lens chip in the PDF reader sidebar.',
        );
    }
  })();

  const isCurrentCustom =
    Boolean(currentStoredValue.trim()) && currentStoredValue.trim() !== currentDefault.trim();

  const handleCurrentChange = (nextValue: string) => {
    const normalized = nextValue.trim() === currentDefault.trim() ? '' : nextValue;
    switch (activeSurface) {
      case 'workspace':
        onBuddySystemPromptChange(normalized);
        break;
      case 'readerQa':
        onBuddyPromptsChange({ ...buddyPrompts, readerQa: normalized });
        break;
      case 'heySpotlight':
        onBuddyPromptsChange({ ...buddyPrompts, heySpotlight: normalized });
        break;
      case 'marginAnnotation':
        onBuddyPromptsChange({ ...buddyPrompts, marginAnnotation: normalized });
        break;
      case 'lenses':
        onBuddyPromptsChange({
          ...buddyPrompts,
          lenses: {
            ...buddyPrompts.lenses,
            [activeLens]: normalized,
          },
        });
        break;
    }
  };

  const handleResetCurrent = () => {
    handleCurrentChange('');
  };

  return (
    <div className="space-y-3">
      {/* Surface selector pills */}
      <div className="flex flex-wrap gap-1.5">
        {surfaces.map((surface) => {
          const active = activeSurface === surface.key;
          return (
            <button
              key={surface.key}
              type="button"
              onClick={() => setActiveSurface(surface.key)}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-[var(--pq-radius-sm)] border px-2.5 py-1 text-pq-sm font-medium transition-colors',
                active
                  ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent-strong)]'
                  : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:bg-[var(--pq-surface-2)] hover:text-[var(--pq-text)]',
              )}
            >
              <span>{surface.label}</span>
              {surface.customized ? (
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--pq-accent)]" />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Sub-pills for Reading Lenses */}
      {activeSurface === 'lenses' ? (
        <div className="flex flex-wrap gap-1.5 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] p-2">
          {EDITABLE_LENS_OPTIONS.map((lens) => {
            const active = activeLens === lens.key;
            const customized = Boolean(buddyPrompts.lenses[lens.key]?.trim());
            return (
              <button
                key={lens.key}
                type="button"
                onClick={() => setActiveLens(lens.key)}
                className={clsx(
                  'inline-flex items-center gap-1 rounded-[var(--pq-radius-sm)] px-2 py-0.5 text-pq-sm font-medium transition-colors',
                  active
                    ? 'bg-[var(--pq-surface-3)] text-[var(--pq-text)]'
                    : 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-surface-2)] hover:text-[var(--pq-text)]',
                )}
              >
                <span>{isEn ? lens.labelEn : lens.labelZh}</span>
                {customized ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--pq-accent)]" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      <p className="text-pq-sm leading-5 text-[var(--pq-text-muted)]">
        {currentDescription}
      </p>

      <textarea
        value={currentStoredValue || currentDefault}
        onChange={(event) => handleCurrentChange(event.target.value)}
        rows={activeSurface === 'workspace' ? 9 : 6}
        className="pq-input w-full resize-y px-2.5 py-2 text-pq-base leading-relaxed"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-pq-xs text-[var(--pq-text-faint)]">
          {isCurrentCustom ? l('已自定义', 'Customized') : l('默认', 'Default')}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetCurrent}
            disabled={!isCurrentCustom}
            className="pq-button inline-flex h-7 items-center gap-1 px-2.5 text-pq-sm disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            {l('恢复此项默认', 'Reset This')}
          </button>
          <button
            type="button"
            onClick={onRequestResetAll}
            disabled={totalCustomized === 0}
            className="pq-button h-7 px-2.5 text-pq-sm disabled:opacity-40"
          >
            {l('全部恢复默认', 'Reset All')}
          </button>
        </div>
      </div>
    </div>
  );
}

export { DEFAULT_BUDDY_PROMPTS };
