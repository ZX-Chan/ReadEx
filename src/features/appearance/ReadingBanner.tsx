import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, BookOpen, ChevronDown, ChevronUp, MoonStar, Shuffle, Sun, Sunset } from 'lucide-react';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import { useThemeStore } from '../../stores/useThemeStore';
import type { LiteraturePaper } from '../../types/library';
import type { PdfReadingHeatmap } from '../../types/reader';
import type { PaperResume } from '../literature/readingResume';
import { paperPdfPath } from '../literature/literatureUi';
import { greetingAt, readingPicks } from '../literature/readingPick';
import { sceneNames } from './appearance';
import { SceneArt } from './SceneArt';
import { usePaperSlip } from '../desk/ReadingSlip';
import './readingBanner.css';

interface ReadingBannerProps {
  papers: LiteraturePaper[];
  storageDir?: string;
  resumes?: Map<string, PaperResume>;
  readingTime: Record<string, PdfReadingHeatmap | null>;
  onOpenPaper: (paper: LiteraturePaper, page?: number) => void;
  onSelect: (id: string) => void;
}

function useLocalClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer = 0;
    function tick() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const date = new Date();
      setNow(date);
      const next = new Date(date);
      next.setHours(date.getHours() + 1, 0, 0, 0);
      timer = window.setTimeout(tick, next.getTime() - date.getTime() + 50);
    }
    tick();
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}

export function ReadingBanner(props: ReadingBannerProps) {
  const scene = useThemeStore(state => state.scene);
  return scene === 'classic' ? null : <IllustratedBanner {...props} />;
}

function IllustratedBanner({ papers, storageDir, resumes, readingTime, onOpenPaper, onSelect }: ReadingBannerProps) {
  const l = useLocaleText();
  const locale = useAppLocale();
  const { scene, resolved, appearance, setAppearance } = useThemeStore();
  const now = useLocalClock();
  const hour = now.getHours();
  const nick = appearance.nickname.trim();
  const greeting = l(...greetingAt(hour)) + (nick ? l('，', ', ') + nick : '');
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
  const picks = useMemo(() => readingPicks(papers, resumes,
    paper => !!paperPdfPath(paper, storageDir), day, paper => !!readingTime[paper.id]?.totalMs),
  [papers, resumes, storageDir, day, readingTime]);
  const [pickId, setPickId] = useState<string>();
  useEffect(() => setPickId(undefined), [picks[0]?.id, picks[0]?.lastReadAt]);
  const index = pickId ? Math.max(0, picks.findIndex(paper => paper.id === pickId)) : 0;
  const pick = picks[index];
  const slip = usePaperSlip(pick?.id);
  const resume = pick && resumes?.get(pick.id);
  const reading = pick && Boolean(resume || pick.lastReadAt || readingTime[pick.id]?.totalMs);
  const DateIcon = hour < 5 || hour >= 19 ? MoonStar : hour >= 17 ? Sunset : Sun;
  const compactLabel = appearance.compact ? l('展开页头', 'Expand header') : l('精简页头', 'Compact header');
  const pickLabel = slip ? l('便签 · 第 ' + slip.page + ' 页', 'Reminder · p. ' + slip.page) : reading
    ? resume?.page ? l('继续 · 第 ' + resume.page + ' 页', 'Resume · p. ' + resume.page) : l('继续阅读', 'Resume')
    : l('随手一篇', 'Daily pick');
  const date = locale === 'zh-CN'
    ? now.toLocaleDateString(locale, { month: 'long', day: 'numeric' }) + '  ·  ' + now.toLocaleDateString(locale, { weekday: 'long' })
    : now.toLocaleDateString(locale, { month: 'long', day: 'numeric', weekday: 'long' });
  const shuffle = l('换一篇', 'Another paper');
  return (
    <div className="rx-library-scene" data-compact={appearance.compact}>
      <button className="rx-library-art" type="button" data-open-scenery aria-haspopup="dialog"
        title={l('打开风景窗', 'Open scenery window')} aria-label={l('打开风景窗', 'Open scenery window')}
        onClick={() => useThemeStore.getState().showScenery(true)}>
        <SceneArt scene={scene} night={resolved === 'dark'} animated={!appearance.compact} />
      </button>
      <div className="rx-banner-copy">
        <div className="rx-banner-date"><DateIcon size={14} />{date}</div>
        <div className="rx-greeting" title={greeting}>{greeting}</div>
        {pick ? (
          <div className="rx-pick" aria-live="polite">
            <button type="button" className="rx-open-pick" data-banner-paper={pick.id}
              title={[pickLabel, pick.title, slip?.thought].filter(Boolean).join(' · ')}
              onClick={() => { onSelect(pick.id); onOpenPaper(pick, slip?.page); }}>
              <span><BookOpen size={14} />{pickLabel}</span>
              <strong>{slip?.thought || pick.title}</strong>
              <ArrowUpRight size={14} />
            </button>
            {picks.length > 1 && (
              <button className="rx-another" type="button" title={shuffle} aria-label={shuffle}
                onClick={() => setPickId(picks[(index + 1) % picks.length].id)}>
                <Shuffle size={14} />
              </button>
            )}
          </div>
        ) : (
          <span className="rx-banner-quiet">{l(...sceneNames[scene])}</span>
        )}
      </div>
      <button className="rx-banner-size" type="button" title={compactLabel} aria-label={compactLabel}
        aria-expanded={!appearance.compact} onClick={() => setAppearance({ compact: !appearance.compact })}>
        {appearance.compact ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
      </button>
    </div>
  );
}
