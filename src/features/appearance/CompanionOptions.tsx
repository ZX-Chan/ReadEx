import { Check, ChevronDown, PawPrint } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import { useThemeStore } from '../../stores/useThemeStore';
import { ReadingCompanion } from '../desk/ReadingCompanion';
import { COMPANIONS, companionNames, type Scene } from './appearance';

export function CompanionOptions({ current }: { current: Scene }) {
  const l = useLocaleText();
  const { appearance, setAppearance } = useThemeStore();
  const { showCat, companion, companionName, compact } = appearance;
  const label = l('陪读伙伴', 'Reading companion');
  const scene = current === 'classic' ? 'pine' : current;
  const name = companionName.trim();
  return (
    <details id="pref-companion" className="rx-desk-options rx-companion-options"
      onToggle={event => {
        const panel = event.currentTarget;
        if (panel.open) panel.scrollIntoView({ block: 'nearest' });
      }}>
      <summary>
        <PawPrint size={15} />
        {label}
        <span>{showCat ? [l(...companionNames[companion]), name].filter(Boolean).join(' · ') : l('已隐藏', 'Hidden')}</span>
        <ChevronDown size={15} />
      </summary>
      <div className="rx-desk-options-body">
        <button type="button" role="switch" aria-checked={showCat} data-scene-option="cat"
          onClick={() => setAppearance({ showCat: !showCat })}>
          {l('在文库左下角陪我读', 'Show in the library sidebar')}<span className="rx-switch" />
        </button>
        {showCat && <>
          <div className="rx-companion-choices" role="group" aria-label={label}>
            {COMPANIONS.map(item => (
              <button key={item} type="button" className="rx-companion-option"
                data-companion-choice={item} aria-pressed={companion === item}
                onClick={() => setAppearance({ companion: item })}>
                <ReadingCompanion scene={scene} friend={item} />
                <span>{l(...companionNames[item])}</span>
                {companion === item && <Check size={14} aria-hidden="true" />}
              </button>
            ))}
          </div>
          <label className="rx-nickname">
            {l('给伙伴起个名字', 'Companion’s name')}
            <input data-companion-name type="text" value={companionName} autoComplete="off"
              placeholder={l('留空也可以', 'Optional')} maxLength={12}
              onChange={event => setAppearance({ companionName: event.currentTarget.value })} />
          </label>
          <p>{compact || current === 'classic' ?
            l('精简页头和纯色外观会隐藏陪读伙伴。', 'Compact and classic views hide your companion.') :
            l('点伙伴可以打开专注钟。名字只留在本机。', 'Select your companion to open the timer. Names stay on this device.')}</p>
        </>}
      </div>
    </details>
  );
}
