import { useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import LibraryConfirmDialog from '../literature/components/LibraryConfirmDialog';

interface Props {
  existing: boolean;
  busy: boolean;
  disabled?: boolean;
  showIcon?: boolean;
  onGenerate: () => void;
}

// One explicit replacement action for the inspector and the reader. Opening
// a saved overview is free. Regeneration submits a new model request.
export function OverviewAction({ existing, busy, disabled, showIcon, onGenerate }: Props) {
  const l = useLocaleText();
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <button type="button" data-tour="generate-summary" disabled={busy || disabled}
        className="pq-button h-7 shrink-0 gap-1 px-2.5 text-pq-sm disabled:opacity-50"
        onClick={() => existing ? setConfirm(true) : onGenerate()}>
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : showIcon ? <Sparkles className="h-3 w-3" /> : null}
        {busy ? l('生成中…', 'Generating…') : existing ? l('重新生成', 'Regenerate') : l('生成概览', 'Generate')}
      </button>
      {confirm && <LibraryConfirmDialog
        open
        title={l('重新生成概览？', 'Regenerate this overview?')}
        description={l('将再次调用概览模型，可能消耗额度。生成成功后才替换当前概览。',
          'This sends a new request and may use model credits. Your current overview stays until the new one is ready.')}
        confirmLabel={l('确认重新生成', 'Regenerate')}
        cancelLabel={l('取消', 'Cancel')}
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          if (!busy && !disabled) onGenerate();
        }}
      />}
    </>
  );
}
