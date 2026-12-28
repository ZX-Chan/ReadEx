import { useLayoutEffect, useRef, useState } from 'react';
import { BookHeart, Check, Copy, Download, Moon, RotateCcw, Sun, X } from 'lucide-react';
import { LocalDialog } from '../../components/LocalDialog';
import { useLocaleText } from '../../i18n/uiLanguage';
import { useThemeStore } from '../../stores/useThemeStore';
import { SCENES, sceneNames, type Illustration } from './appearance';
import { SceneArt } from './SceneArt';
import { loadPanorama, paintPostcard, postcardPng, type Panorama, type PostcardSource } from './paintPostcard';
import { MAX_QUOTE, MAX_REFLECTION, postcardText, postcardTitle } from './postcardText';
import { cardRecord, editedExcerpt, type AlbumCard } from './postcardAlbum';
import { changePostcard, PostcardConflict } from './postcardStorage';
import './readingPostcard.css';

interface Props {
  source: PostcardSource;
  workspaceId: string;
  initial?: AlbumCard;
  onStored?: (next: AlbumCard) => void;
  onClose: () => void;
}

export default function ReadingPostcard({ source, workspaceId, initial, onStored, onClose }: Props) {
  const l = useLocaleText();
  const [scene, setScene] = useState<Illustration>(() => {
    if (initial) return initial.scene;
    const current = useThemeStore.getState().scene;
    return current === 'classic' ? 'pine' : current;
  });
  const [night, setNight] = useState(() => initial?.night ?? (useThemeStore.getState().resolved === 'dark'));
  const original = initial?.excerpt ?? postcardText(source.excerpt);
  const [excerpt, setExcerpt] = useState(original);
  const [note, setNote] = useState(initial?.note ?? '');
  const [saved, setSaved] = useState(initial);
  const [confirming, setConfirming] = useState(false);
  const [saveError, setSaveError] = useState('');
  const changedText = excerpt.trim() !== (saved?.excerpt ?? original) || note.trim() !== (saved?.note ?? '');
  const kept = !!saved && !changedText && saved.scene === scene && saved.night === night;
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [art, setArt] = useState<Panorama>();
  const [failed, setFailed] = useState(false);
  const paint = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const length = Array.from(excerpt).length;
  const noteLength = Array.from(note).length;
  const valid = !!postcardText(excerpt) && length <= MAX_QUOTE && noteLength <= MAX_REFLECTION;
  const title = l('摘录明信片', 'Reading postcard');
  const paperTitle = postcardTitle(source.title);
  const revision = editedExcerpt(source, excerpt) ? l('摘录有改动', 'Edited excerpt') : '';

  useLayoutEffect(() => {
    let active = true;
    setArt(undefined);
    setFailed(false);
    loadPanorama(paint.current!).then(
      image => { if (active) setArt(image); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [scene, night]);

  useLayoutEffect(() => {
    setResult('');
    if (!canvas.current || !art || !valid) return;
    try {
      paintPostcard(canvas.current, art, { ...source, excerpt, title: paperTitle }, note, revision);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [art, source, paperTitle, note, excerpt, valid, revision]);

  const close = () => {
    if (busy) return;
    // Only an album write preserves editable text. A requested download may
    // have been cancelled, and copying an image is temporary.
    if (changedText) setConfirming(true);
    else onClose();
  };
  const keep = async (thenClose = false) => {
    if (busy || kept || !valid) return;
    setBusy(true);
    setSaveError('');
    setConfirming(false);
    try {
      const next = cardRecord({ source, workspaceId, scene, night, excerpt, note }, saved);
      await changePostcard(saved, next);
      setSaved(next);
      onStored?.(next);
      setResult('');
      if (thenClose) onClose();
    } catch (error) {
      setSaveError(error instanceof PostcardConflict
        ? l('这张卡片已变更，请重新打开。', 'This postcard changed. Reopen it before editing.')
        : l('未能写入本机卡册，请重试或保存 PNG。', 'Could not save to this device. Retry or save the PNG.'));
    } finally {
      setBusy(false);
    }
  };

  const ready = valid && art && !failed;
  const send = async (action: 'download' | 'copy') => {
    if (!canvas.current || !ready || busy) return;
    setBusy(true);
    setSaveError('');
    setResult('');
    try {
      const blob = await postcardPng(canvas.current);
      if (action === 'copy') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setResult(l('已复制图片', 'Image copied'));
      } else {
        const link = document.createElement('a');
        link.download = 'ReadEx-' + scene + (source.page ? '-p' + source.page : '') + '.png';
        link.href = URL.createObjectURL(blob);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 5000);
        setResult(l('已请求保存 PNG', 'PNG download requested'));
      }
    } catch {
      setResult(action === 'copy'
        ? l('无法复制，请使用「保存 PNG」', 'Could not copy. Try saving the PNG.')
        : l('图片导出失败，请重试', 'Export failed. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const hint = failed ? l('预览失败，请切换风景重试。', 'Preview failed. Try another scene.')
    : !valid ? l('请检查摘录和手记的字数。', 'Check your excerpt and note length.')
      : l('正在排版…', 'Preparing preview…');
  const flip = night ? l('切换到日景', 'Use daylight') : l('切换到夜景', 'Use night scene');
  return (
    <LocalDialog className="rx-postcard-dialog" label={title} onDismiss={close}>
      <div className="rx-postcard-head">
        <h2>{title}</h2>
        <button className="pq-icon-button h-7 w-7" type="button" aria-label={l('关闭', 'Close')} data-postcard-close disabled={busy} onClick={close}><X size={16} /></button>
      </div>
      <div className="rx-postcard-body">
        <div className="rx-postcard-paper">
          <div aria-hidden ref={paint} className="rx-card-ink" data-window-scene={scene} data-landscape-mode={night ? 'dark' : 'light'}>
            <SceneArt scene={scene} night={night} />
          </div>
          <canvas ref={canvas} data-postcard-preview hidden={!ready} role="img"
            aria-label={[l(...sceneNames[scene]), excerpt, note, paperTitle, revision].filter(Boolean).join(' · ')} />
          {!ready && <span role="status">{hint}</span>}
        </div>
        <div className="rx-postcard-form">
          <div className="rx-postcard-label">
            <strong>{l(...sceneNames[scene])}</strong>
            <button type="button" disabled={busy} onClick={() => setNight(!night)} data-postcard-night title={flip} aria-label={flip}>
              {night ? <Sun size={14} /> : <Moon size={14} />}{flip}
            </button>
          </div>
          <div className="rx-postcard-scenes" role="group" aria-label={l('选择风景', 'Choose scene')}>
            {SCENES.map(key => (
              <button key={key} type="button" disabled={busy} aria-pressed={scene === key} data-card-art={key}
                title={l(...sceneNames[key])} aria-label={l(...sceneNames[key])} onClick={() => setScene(key)}>
                <SceneArt scene={key} night={night} crop />
                {key === scene && <Check size={14} />}
              </button>
            ))}
          </div>
          <div className="rx-postcard-label">
            <label htmlFor="rx-postcard-excerpt">{l('摘录', 'Excerpt')}</label>
            {excerpt !== original && <button type="button" disabled={busy} onClick={() => setExcerpt(original)} data-postcard-reset>
              <RotateCcw size={12} />{initial ? l('撤回修改', 'Reset edits') : l('恢复原文', 'Reset')}
            </button>}
            <span data-invalid={length > MAX_QUOTE}>{length} / {MAX_QUOTE}</span>
          </div>
          <textarea className="pq-input" id="rx-postcard-excerpt" rows={4} readOnly={busy} value={excerpt}
            aria-invalid={length > MAX_QUOTE || !postcardText(excerpt)} onChange={event => setExcerpt(event.target.value)} />
          <div className="rx-postcard-label">
            <label htmlFor="rx-postcard-note">{l('手记', 'Your note')}</label>
            <span data-invalid={noteLength > MAX_REFLECTION}>{noteLength} / {MAX_REFLECTION}</span>
          </div>
          <textarea className="pq-input" id="rx-postcard-note" rows={2} readOnly={busy} value={note} data-dialog-focus
            aria-invalid={noteLength > MAX_REFLECTION} onChange={event => {
              setNote(event.currentTarget.value);
              event.currentTarget.scrollIntoView({ block: 'nearest' });
            }}
            placeholder={l('读到这里，想到了什么？', 'What stood out to you?')} />
          <p>{l('卡册只存在本机。移除文库中的论文后，卡片仍会保留。',
              'The album stays on this device. Your card stays even if you remove the paper.')}</p>
        </div>
      </div>
      <div className="rx-postcard-actions">
        <span role="status" data-failed={!!saveError}>{saveError || result || (!ready ? hint :
          kept ? l('已保存到阅读清单 → 卡册', 'Saved to Reading list → Album')
            : l('本机排版 · 宽 1200 像素', 'On device · 1200 px wide'))}</span>
        <button type="button" className="pq-button" data-postcard-keep data-kept={kept}
          disabled={!valid || busy || kept} onClick={() => void keep()}>
          {kept ? <Check size={14} /> : <BookHeart size={14} />}
          {kept ? l('已收藏', 'Saved') : saved ? l('更新卡片', 'Update') : l('收进卡册', 'Add to album')}
        </button>
        <button type="button" className="pq-button" data-postcard-copy disabled={!ready || busy} onClick={() => void send('copy')}>
          <Copy size={14} />{l('复制图片', 'Copy image')}
        </button>
        <button type="button" className="pq-button-primary" data-postcard-save disabled={!ready || busy} onClick={() => void send('download')}>
          <Download size={14} />{l('保存 PNG', 'Save PNG')}
        </button>
      </div>
      {confirming && (
        <LocalDialog className="rx-desk-dialog rx-postcard-confirm" label={l('保留修改', 'Save changes')}
          onDismiss={() => setConfirming(false)}>
          <h3>{l('要保留刚写的内容吗？', 'Keep your changes?')}</h3>
          <p>{l('卡册里还没有这次修改。存下来，以后可以接着写。', 'Your changes are not in the album yet. Save them to continue writing later.')}</p>
          <div>
            <button type="button" data-card-discard onClick={onClose}>{l('不保存', 'Discard')}</button>
            <button type="button" data-dialog-focus onClick={() => setConfirming(false)}>{l('继续编辑', 'Keep editing')}</button>
            <button className="rx-desk-action" type="button" data-card-confirm disabled={!valid}
              onClick={() => void keep(true)}>{saved ? l('更新卡片', 'Update') : l('收进卡册', 'Add to album')}</button>
          </div>
        </LocalDialog>
      )}
    </LocalDialog>
  );
}
