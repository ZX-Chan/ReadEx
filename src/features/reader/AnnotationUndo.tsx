import { useEffect, useState } from 'react';
import { Undo2, X } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';

export function AnnotationUndo({ page, onUndo, onDismiss }: {
  page: number;
  onUndo: () => void;
  onDismiss: () => void;
}) {
  const l = useLocaleText();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (hovered || focused) return;
    const timer = window.setTimeout(onDismiss, 6500);
    return () => window.clearTimeout(timer);
  }, [hovered, focused, onDismiss]);
  return (
    <div className="rx-desk-feedback" style={{ top: 'auto', bottom: '52px' }}
      onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
      <span role="status">{l('已删除第 ' + page + ' 页的批注', 'Annotation removed on p. ' + page)}</span>
      <button type="button" data-annotation-undo onClick={onUndo}>
        <Undo2 size={14} />{l('撤销', 'Undo')}
      </button>
      <button type="button" aria-label={l('收起提示', 'Dismiss')} onClick={onDismiss}><X size={14} /></button>
    </div>
  );
}
