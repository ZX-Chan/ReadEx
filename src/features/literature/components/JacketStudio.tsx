import { useEffect, useState } from 'react';
import { BookImage, Check, Shapes, X } from 'lucide-react';
import { LocalDialog } from '../../../components/LocalDialog';
import { useAppLocale, useLocaleText } from '../../../i18n/uiLanguage';
import { listLibraryPapers } from '../../../services/library';
import { useThemeStore } from '../../../stores/useThemeStore';
import type { LiteraturePaper } from '../../../types/library';
import type { DocumentChatAttachment } from '../../../types/reader';
import { displayVenueName, lookupVenueRankings } from '../../../utils/venueRankings';
import { SCENES, sceneNames } from '../../appearance/appearance';
import { SceneArt } from '../../appearance/SceneArt';
import { jacketSize, type Jacket } from '../bookJacket';
import { paperAuthors } from '../literatureUi';
import { loadJacket, saveJacket, useJacketEditor, type JacketRequest } from '../useBookJacket';
import { JacketFace } from './PaperCover';
import '../jacketStudio.css';

async function thumbnail(shot: DocumentChatAttachment): Promise<Jacket> {
  const page = shot.pdfLocation?.pageNumber;
  if (!shot.dataUrl?.startsWith('data:image/png;base64,') || !page) throw new Error('Invalid PDF region');
  const img = new Image();
  img.src = shot.dataUrl;
  await img.decode();
  const size = jacketSize(img.naturalWidth, img.naturalHeight);
  if (!size) throw new Error('Empty PDF region');
  const canvas = document.createElement('canvas');
  Object.assign(canvas, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, size.width, size.height);
  return { image: canvas.toDataURL('image/webp', .93), page };
}

const close = () => useJacketEditor.setState({ request: null });

export default function JacketStudio({ request }: { request: JacketRequest }) {
  const l = useLocaleText();
  const locale = useAppLocale();
  const night = useThemeStore(state => state.resolved === 'dark');
  const [paper, setPaper] = useState<LiteraturePaper>();
  const [before, setBefore] = useState<Jacket | null>(null);
  const [art, setArt] = useState<Jacket | null>(null);
  const [crop, setCrop] = useState<Jacket | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const { id, shot } = request;
  const title = l('换书衣', 'Change cover');
  const cancel = l('取消', 'Cancel');

  useEffect(() => {
    let current = true;
    setError('');
    void Promise.all([
      listLibraryPapers({ paperIds: [id], limit: 1 }), loadJacket(id), shot ? thumbnail(shot) : null,
    ]).then(([papers, saved, image]) => {
      if (!current) return;
      const match = papers.find(p => p.id === id);
      if (!match) { setError(l('未找到这篇文献，请检查文库。', 'Paper not found in this library.')); return; }
      setPaper(match);
      setBefore(saved);
      setArt(image ?? saved);
      setCrop(image);
    }).catch(() => {
      if (current) setError(l('无法打开书衣，原封面没有变化。', 'Unable to load the cover. The original is unchanged.'));
    });
    return () => { current = false; };
  }, [id, shot, l, retry]);

  const save = async () => {
    if (!paper || saving) return;
    setSaving(true);
    try {
      await saveJacket(id, art);
      close();
    } catch {
      setError(l('未能保存书衣，请检查本机存储空间后重试。', 'Could not save. Check local storage and retry.'));
      setSaving(false);
    }
  };
  const original = before && 'image' in before ? before : null;
  const selected = art && 'scene' in art ? art.scene : null;
  const replacing = original && original !== art;
  return (
    <LocalDialog className="rx-jacket-studio pq-popover-in" label={title} onDismiss={() => { if (!saving) close(); }}>
      <header>
        <h2><BookImage size={18} />{title}</h2>
        <button type="button" aria-label={cancel} disabled={saving} onClick={close}><X size={17} /></button>
      </header>
      {paper ? (
        <div className="rx-jacket-layout">
          <div className="rx-jacket-preview">
            <JacketFace title={paper.title} favorite={!!paper.isFavorite} authors={paperAuthors(paper, locale)}
              imprint={[displayVenueName(lookupVenueRankings(paper.publication, paper).shortName, locale), paper.year]
                .filter(Boolean).join(' · ')} art={art} />
          </div>
          <fieldset disabled={saving}>
            <div className="rx-jacket-options">
              <button type="button" data-cover-choice="auto" aria-pressed={!art} onClick={() => setArt(null)}>
                <Shapes size={15} />{l('自动装帧', 'Automatic')}
              </button>
              {original && <button type="button" data-cover-choice="saved" aria-pressed={art === original}
                onClick={() => setArt(original)}><BookImage size={15} />{l('原图', 'Saved image')}</button>}
              {crop && 'image' in crop && <button type="button" data-cover-choice="figure" aria-pressed={art === crop}
                onClick={() => setArt(crop)}><BookImage size={15} />{l('对照图', 'Pinned')} · p.{crop.page}</button>}
            </div>
            <div className="rx-jacket-scenes">
              {SCENES.map(scene => (
                <button key={scene} type="button" data-cover-choice={scene} aria-pressed={scene === selected}
                  onClick={() => setArt({ scene })}>
                  <SceneArt scene={scene} night={night} />
                  <span>{l(...sceneNames[scene])}{scene === selected && <Check size={13} />}</span>
                </button>
              ))}
            </div>
            <p>
              {replacing ? l('保存后会移除原封面的小图。原 PDF 不受影响。', 'Saving removes the previous thumbnail. Your PDF stays intact.')
                : art && 'image' in art ? l('仅在这台设备保存缩略图与页码，原 PDF 不变。', 'Only the thumbnail and page number are saved on this device. Your PDF stays intact.')
                : l('只改变本机书架上的封面。风景跟随明暗切换。', 'Applies to this shelf on this device. Landscapes follow light and dark mode.')}
            </p>
          </fieldset>
        </div>
      ) : !error && <p role="status">{l('正在排版…', 'Preparing cover…')}</p>}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={saving} onClick={close}>{cancel}</button>
        {paper ? <button type="button" data-save-jacket disabled={saving}
          onClick={() => void save()}>{saving ? l('保存中…', 'Saving…') : l('保存书衣', 'Save cover')}</button>
          : error && <button type="button" onClick={() => setRetry(n => n + 1)}>{l('重试', 'Retry')}</button>}
      </footer>
    </LocalDialog>
  );
}
