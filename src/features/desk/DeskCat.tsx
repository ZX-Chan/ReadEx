import { Timer } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import { useThemeStore } from '../../stores/useThemeStore';
import { ReadingCompanion } from './ReadingCompanion';
import { useFocusClock } from './useFocusClock';
import './focusClock.css';

export function DeskCat() {
  const l = useLocaleText();
  const scene = useThemeStore(state => state.scene);
  const hidden = useThemeStore(state => state.appearance.compact || !state.appearance.showCat);
  const friend = useThemeStore(state => state.appearance.companion);
  const name = useThemeStore(state => state.appearance.companionName.trim());
  const clock = useFocusClock(state => state.clock);
  const show = useFocusClock(state => state.show);
  if (scene === 'classic' || hidden) return null;
  const { session } = clock;
  const label = session?.status === 'done'
    ? session.phase === 'focus' ? l('伸个懒腰吧', 'Time to stretch') : l('歇好啦', 'Break complete')
    : session?.status === 'paused' ? l('等你回来', 'Paused')
      : session?.phase === 'break' ? l('休息一会儿', 'Taking a break')
        : session ? l('安静陪你读', 'Reading together')
          : name ? l(name + '陪你读', 'Read with ' + name) : l('一起读一会儿', 'Read together');
  return (
    <button type="button" className="rx-desk-cat" onClick={() => show(true)}
      title={l('打开专注钟', 'Open focus timer')} aria-haspopup="dialog">
      <ReadingCompanion scene={scene} friend={friend} />
      <span><Timer size={13} /><b>{label}</b></span>
    </button>
  );
}
