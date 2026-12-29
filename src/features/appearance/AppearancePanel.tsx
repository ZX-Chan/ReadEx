import { useCallback, useEffect, useRef, useState } from 'react';
import { LocalDialog } from '../../components/LocalDialog';
import { BookOpen, PanelsTopLeft, CalendarDays, Check, ChevronDown, Clock3, Images, ListFilter, Maximize2, Monitor, Moon, PanelTop, ArrowRight, SkipForward, Sun, SunMoon, SwatchBook, Wind, X } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import { useThemeStore } from '../../stores/useThemeStore';
import { SCENES, resolveScene, rotateFrom, sceneChoice, sceneNames, type Appearance, type Illustration, type Scene, type ThemeMode } from './appearance';
import { CompanionOptions } from './CompanionOptions';
import { SceneArt } from './SceneArt';
import './appearancePanel.css';

const modes = [
  ['light', Sun, '浅色', 'Light'],
  ['dark', Moon, '深色', 'Dark'],
  ['system', Monitor, '系统', 'System'],
  ['clock', Clock3, '定时', 'Schedule'],
] as const;

function Hours({ dayAt, nightAt }: Pick<Appearance, 'dayAt' | 'nightAt'>) {
  const l = useLocaleText();
  const save = useThemeStore(state => state.setAppearance);
  const [draft, setDraft] = useState({ dayAt, nightAt });
  useEffect(() => setDraft({ dayAt, nightAt }), [dayAt, nightAt]);
  const invalid = !draft.dayAt || !draft.nightAt || draft.dayAt === draft.nightAt;
  return (
    <div className="rx-schedule">
      {(['dayAt', 'nightAt'] as const).map(key => (
        <label key={key}>
          {key === 'dayAt' ? l('白天从', 'Light from') : l('夜晚从', 'Dark from')}
          <input type="time" value={draft[key]} aria-invalid={invalid} onChange={event => {
            const times = { ...draft, [key]: event.target.value };
            setDraft(times);
            if (times.dayAt && times.nightAt && times.dayAt !== times.nightAt) save(times);
          }} />
        </label>
      ))}
      {invalid && <p role="status">{l('请设两个不同的时间，暂时沿用上次的设置。', 'Choose two different times. Your previous schedule is still active.')}</p>}
    </div>
  );
}

function PersonalDesk({ current }: { current: Scene }) {
  const l = useLocaleText();
  const { appearance, setAppearance } = useThemeStore();
  const { scene, nightScene, nickname } = appearance;
  const enabled = !!nightScene;
  return (
    <details id="pref-daynight" className="rx-desk-options">
      <summary>
        <SunMoon size={15} />
        {l('昼夜搭配与问候', 'Scene pairs and greeting')}
        <span>{nightScene && (l(...sceneNames[scene]) + ' / ' + l(...sceneNames[nightScene]))}</span>
        <ChevronDown size={15} />
      </summary>
      <div className="rx-desk-options-body">
        <button type="button" role="switch" aria-checked={enabled} data-scene-option="pair" onClick={() => {
          const day = current === 'classic' ? 'pine' : current;
          setAppearance({ scene: day, daily: false, nightScene: enabled ? null : day === 'orbit' ? 'rain' : 'orbit' });
        }}>
          {l('浅色和深色用不同的风景', 'Separate light and dark scenes')}<span className="rx-switch" />
        </button>
        {enabled && (
          <div className="rx-pair">
            {(['scene', 'nightScene'] as const).map(key => (
              <label key={key}>
                <span className="rx-pair-art"><SceneArt scene={appearance[key]!} night={key === 'nightScene'} /></span>
                <span>{key === 'nightScene' ? l('深色', 'Dark') : l('浅色', 'Light')}</span>
                <select value={appearance[key]!} data-pair={key}
                  aria-label={key === 'nightScene' ? l('深色场景', 'Dark scene') : l('浅色场景', 'Light scene')}
                  onChange={event => setAppearance({ [key]: event.target.value })}>
                  {SCENES.map(item => <option key={item} value={item}>{l(...sceneNames[item])}</option>)}
                </select>
              </label>
            ))}
          </div>
        )}
        <p>{l('跟随明暗模式切换。昼夜搭配和每日换景可选其一。',
          'Scene pairs follow brightness and replace daily rotation.')}</p>
        <label className="rx-nickname">
          {l('首页怎么称呼你', 'Name in your greeting')}
          <input type="text" autoComplete="off" maxLength={16} value={nickname}
            onChange={event => setAppearance({ nickname: event.target.value })}
            placeholder={l('留空也可以', 'Optional')} data-greeting-name />
        </label>
        <p>{l('称呼仅保存在本机。精简页头和纯色外观会隐藏问候。', 'Your name stays on this device. Compact and classic views hide the greeting.')}</p>
      </div>
    </details>
  );
}

function RotationBar({ current, editing, onEdit }: {
  current: Illustration;
  editing: boolean;
  onEdit: (open: boolean) => void;
}) {
  const l = useLocaleText();
  const { appearance: { rotation }, setAppearance } = useThemeStore();
  const next = rotation[(rotation.indexOf(current) + 1) % rotation.length];
  const tomorrow = l('明天', 'Tomorrow') + ' · ' + l(...sceneNames[next]);
  return (
    <div className="rx-rotation" data-rotation>
      {editing ? (
        <>
          <span role="status">{l('已选 ' + rotation.length + ' 幅 · 至少保留 2 幅',
            rotation.length + ' selected · Keep at least 2')}</span>
          <button type="button" data-all-scenes disabled={rotation.length === SCENES.length}
            onClick={() => setAppearance(rotateFrom(SCENES, current, new Date()))}>
            {l('全选', 'Select all')}
          </button>
        </>
      ) : (
        <>
          <span role="status" data-tomorrow={next}>
            {l('今天', 'Today') + ' · ' + l(...sceneNames[current])}
            <ArrowRight size={13} />{tomorrow}
          </span>
          <button type="button" data-next-scene onClick={() => setAppearance(rotateFrom(rotation, next, new Date()))}
            title={l('今天提前换到下一幅，明天继续轮换', 'Skip to the next scene and keep rotating tomorrow')}>
            <SkipForward size={14} />{l('换一幅', 'Skip')}
          </button>
        </>
      )}
      <button type="button" data-edit-rotation aria-pressed={editing} onClick={() => onEdit(!editing)}>
        {editing ? <Check size={14} /> : <ListFilter size={14} />}
        {editing ? l('完成', 'Done') : l('选图', 'Choose scenes')}
      </button>
    </div>
  );
}

export function AppearancePanel() {
  const l = useLocaleText();
  const { mode, resolved, appearance, preview, setMode, setAppearance, previewScene } = useThemeStore();
  const timeout = useRef<number>();
  const [picking, setPicking] = useState(false);
  const editing = appearance.daily && picking;
  useEffect(() => { if (!appearance.daily) setPicking(false); }, [appearance.daily]);
  const cancelPreview = useCallback(() => {
    window.clearTimeout(timeout.current);
    previewScene(null);
  }, [previewScene]);
  useEffect(() => cancelPreview, [cancelPreview]);
  const current = resolveScene(appearance, new Date(), resolved);
  const tryScene = (scene: Scene) => {
    window.clearTimeout(timeout.current);
    // Crossing the gap between thumbnails should not repaint the saved
    // palette in between two consecutive previews.
    timeout.current = window.setTimeout(() => previewScene(scene === current ? null : scene), 125);
  };
  const choose = (scene: Scene) => {
    window.clearTimeout(timeout.current);
    setAppearance(sceneChoice(appearance, scene, resolved));
  };
  const previous = appearance.previousScenery;
  const modeLabel = l('明暗模式', 'Brightness');
  const switches = [
    { key: 'daily', Icon: CalendarDays, text: l('每日换景', 'New scene daily') },
    { key: 'motion', Icon: Wind, text: l('景物微动', 'Animate scenery') },
    { key: 'compact', Icon: PanelTop, text: l('精简页头', 'Compact header') },
  ] as const;
  return (
    <div className="rx-appearance">
      <div role="group" aria-label={modeLabel} className="rx-mode-strip">
        {modes.map(([value, Icon, zh, en]) => (
          <button key={value} type="button" aria-pressed={mode === value} data-mode={value}
            onClick={() => setMode(value as ThemeMode)} title={value === 'system' ? l('跟随系统', 'Match system') : undefined}>
            <Icon size={15} />{l(zh, en)}
          </button>
        ))}
      </div>
      {mode === 'clock' && <Hours dayAt={appearance.dayAt} nightAt={appearance.nightAt} />}
      <div className="rx-layout-choice" role="group" aria-label={l('阅读器版式', 'Reader layout')}>
        <span>{l('阅读器版式', 'Reader layout')}</span>
        <div className="rx-mode-strip">
          {([['classic', PanelsTopLeft, l('原版', 'Original')], ['page', BookOpen, l('书页', 'Book')]] as const)
            .map(([layout, Icon, label]) => (
              <button type="button" key={layout} data-reader-layout={layout}
                aria-pressed={appearance.readerLayout === layout} onClick={() => setAppearance({ readerLayout: layout })}>
                <Icon size={15} />{label}
              </button>
            ))}
        </div>
      </div>
      <div className="rx-scenes-heading">
        <span>{editing ? l('勾选参与轮换的风景', 'Pick scenes to rotate')
          : preview ? l('正在预览 · ', 'Preview · ') + l(...sceneNames[preview])
          : appearance.daily ? l('点选一幅会暂停每日换景', 'Choosing one pauses rotation')
          : appearance.nightScene ? resolved === 'dark' ? l('正在设置深色场景', 'Editing dark scene') : l('正在设置浅色场景', 'Editing light scene')
            : l('悬停预览，点击选用', 'Hover to preview, click to apply')}</span>
        {previous ? (
          <button type="button" data-resume-scene onClick={() => {
            cancelPreview();
            setAppearance(previous);
          }} title={l('恢复风景', 'Restore scenery')}>
            <Images size={14} />
            {previous.daily ? l('恢复每日换景', 'Resume rotation')
              : previous.nightScene ? l('恢复昼夜搭配', 'Restore scene pair')
                : l('回到' + sceneNames[previous.scene][0], 'Back to ' + sceneNames[previous.scene][1])}
          </button>
        ) : (
          <button type="button" aria-pressed={current === 'classic'} data-landscape="classic"
            disabled={current === 'classic'} onClick={() => choose('classic')}
            title={l('恢复设置里选过的纯色外观', 'Use your last plain palette')}>
            <SwatchBook size={14} /> {current === 'classic' ? l('已用纯色', 'Classic') : l('还原纯色', 'Use classic')}
          </button>
        )}
      </div>
      <div className="rx-scenes" role="group" aria-label={editing ? l('参与轮换的风景', 'Scenes to rotate') : l('阅读场景', 'Reading scenes')}
        data-picking={editing || undefined} onPointerLeave={cancelPreview}>
        {SCENES.map(scene => {
          const included = appearance.rotation.includes(scene);
          const checked = editing ? included : scene === current;
          const required = editing && included && appearance.rotation.length <= 2;
          return (
            <button type="button" key={scene} data-landscape={scene} aria-pressed={checked}
              aria-disabled={required || undefined} title={required ? l('至少保留 2 幅', 'Keep at least two scenes') : undefined}
              onPointerEnter={event => { if (!editing && event.pointerType === 'mouse') tryScene(scene); }}
              onPointerLeave={() => window.clearTimeout(timeout.current)}
              onBlur={event => {
                if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) cancelPreview();
              }}
              onFocus={event => { if (!editing && event.currentTarget.matches(':focus-visible')) tryScene(scene); }}
              onClick={() => {
                if (!editing) return choose(scene);
                if (required) return;
                const rotation = included ? appearance.rotation.filter(item => item !== scene) : [...appearance.rotation, scene];
                setAppearance(rotateFrom(rotation, current, new Date()));
              }}>
              <span className="rx-thumbnail"><SceneArt scene={scene} night={resolved === 'dark'} crop /></span>
              <span className="rx-scene-caption">
                {l(...sceneNames[scene])}
                {checked && <Check strokeWidth={2.6} size={14} />}
              </span>
            </button>
          );
        })}
      </div>
      {appearance.daily && current !== 'classic' &&
        <RotationBar current={current} editing={editing} onEdit={value => {
          cancelPreview();
          setPicking(value);
        }} />}
      <div className="rx-scene-options">
        {switches.map(({ key, text, Icon }) => (
          <button type="button" key={key} role="switch" aria-checked={appearance[key]} data-scene-option={key}
            disabled={key !== 'daily' && current === 'classic'}
            onClick={() => {
              if (key === 'daily') {
                setAppearance(appearance.daily ? { scene: current, daily: false }
                  : rotateFrom(appearance.rotation, current, new Date()));
              } else setAppearance({ [key]: !appearance[key] });
            }}>
            <Icon size={14} />{text}<span className="rx-switch" />
          </button>
        ))}
      </div>
      <PersonalDesk current={current} />
      <CompanionOptions current={current} />
    </div>
  );
}

export function AppearanceButton({ onOpen }: { onOpen: () => void }) {
  const l = useLocaleText();
  const scene = useThemeStore(state => state.scene);
  const resolved = useThemeStore(state => state.resolved);
  const label = l('主题画廊', 'Theme gallery');
  return (
    <button type="button" onClick={onOpen} className="pq-icon-button rx-appearance-button h-7"
      data-theme-gallery aria-haspopup="dialog" aria-label={label} title={label + ' · ' + l(...sceneNames[scene])}>
      {scene === 'classic' ? <Images size={16} /> :
        <span><SceneArt scene={scene} night={resolved === 'dark'} crop /></span>}
    </button>
  );
}

export function AppearanceDialog({ onClose }: { onClose: () => void }) {
  const l = useLocaleText();
  const label = l('主题画廊', 'Theme gallery');
  return (
    <LocalDialog className="rx-appearance-dialog" label={label} onDismiss={onClose}>
      <div className="rx-appearance-sheet">
        <div className="rx-appearance-title">
          <h2>{label}</h2>
          <button className="rx-panorama-link" type="button" data-open-scenery aria-haspopup="dialog" onClick={() => {
            onClose();
            useThemeStore.getState().showScenery(true);
          }}>
            <Maximize2 size={14} />{l('风景窗', 'Scenery window')}
          </button>
          <button type="button" className="pq-icon-button h-7 w-7" onClick={onClose} aria-label={l('关闭', 'Close')}><X size={16} /></button>
        </div>
        <AppearancePanel />
      </div>
    </LocalDialog>
  );
}
