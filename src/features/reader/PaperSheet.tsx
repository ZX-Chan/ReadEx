import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { LocalDialog } from '../../components/LocalDialog';
import { useLocaleText } from '../../i18n/uiLanguage';
import { useThemeStore } from '../../stores/useThemeStore';
import { SceneArt } from '../appearance/SceneArt';
import './highlightPicker.css';

export function PaperSheet({ label, count, title, className, children, onClose }: {
  label: string;
  count: number | string;
  title: string;
  className: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const l = useLocaleText();
  const scene = useThemeStore(state => state.scene);
  const night = useThemeStore(state => state.resolved === 'dark');
  return (
    <LocalDialog label={label} className={'rx-desk-dialog rx-paper-sheet ' + className} onDismiss={onClose}>
      <header>
        <div className="min-w-0 flex-1">
          <h2>{label}<small>{count}</small></h2>
          <p title={title}>{title}</p>
        </div>
        {scene !== 'classic' && <SceneArt scene={scene} night={night} crop />}
        <button type="button" onClick={onClose} aria-label={l('关闭', 'Close')}><X size={16} /></button>
      </header>
      {children}
    </LocalDialog>
  );
}
