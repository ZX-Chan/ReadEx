import { useEffect, useRef, useState } from 'react';
import { Check, FileUp, Paperclip, X, ZoomIn, ZoomOut } from 'lucide-react';
import { publicationSearch } from '../../../../electron/backend/publicationSearch.mjs';
import { LocalDialog } from '../../../components/LocalDialog';
import { useLocaleText } from '../../../i18n/uiLanguage';
import { selectLocalPdfSource } from '../../../services/desktop';
import { attachLibraryPdf } from '../../../services/library';
import { previewPdfAttachment, type PdfAttachmentPreview } from '../../../services/pdfMetadata';
import type { LiteraturePaper } from '../../../types/library';
import { attachmentTitleDiffers } from '../../../utils/pdfIdentifiers';
import { getFileNameFromPath } from '../../../utils/text';
import '../attachPdf.css';

interface Props {
  paper: LiteraturePaper;
  initialPath: string;
  onSaved: (paper: LiteraturePaper) => void;
  onLocate: (paper: LiteraturePaper) => void;
  onClose: () => void;
}

function identifier(source: { doi?: string | null; url?: string | null }) {
  return publicationSearch(source.doi) ?? publicationSearch(source.url);
}

export function AttachPdfDialog({ paper, initialPath, onSaved, onLocate, onClose }: Props) {
  const l = useLocaleText();
  const [source, setSource] = useState({ path: initialPath });
  const [preview, setPreview] = useState<PdfAttachmentPreview | null>(null);
  const [other, setOther] = useState<LiteraturePaper | null>(null);
  const [error, setError] = useState('');
  const [approved, setApproved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [large, setLarge] = useState(false);
  const section = useRef<HTMLElement>(null);
  const savedId = identifier(paper);
  const fileId = preview && identifier(preview);
  const comparable = savedId && fileId && (savedId.kind === 'arXiv') === (fileId.kind === 'arXiv');
  const conflict = comparable && savedId.key !== fileId.key;
  const fileName = getFileNameFromPath(source.path);
  const titlesDiffer = preview && attachmentTitleDiffers(paper.title, preview.title, fileName);
  const title = l('关联本地 PDF', 'Attach a PDF');
  const close = () => { if (!saving) onClose(); };

  useEffect(() => {
    let active = true;
    const frame = requestAnimationFrame(() => {
      void previewPdfAttachment(source.path).then(value => {
        if (active) setPreview(value);
      }).catch(() => {
        if (active) setError(l('无法预览。请检查文件能否打开，或选择一份未加密的 PDF。',
          'Could not preview this file. Choose a readable PDF without a password.'));
      });
    });
    return () => { active = false; cancelAnimationFrame(frame); };
  }, [source, l]);

  useEffect(() => {
    if (section.current) section.current.scrollTop = 0;
  }, [source, error, large]);

  const change = async () => {
    try {
      const next = await selectLocalPdfSource();
      if (next?.kind !== 'local-path') return;
      setPreview(null);
      setOther(null);
      setApproved(false);
      setLarge(false);
      setError('');
      setSource({ path: next.path });
    } catch {
      setError(l('未能选择文件，请再试一次。', 'Could not select a file. Please try again.'));
    }
  };
  const save = async () => {
    if (!preview || saving || other || (conflict && !approved)) return;
    setSaving(true);
    setError('');
    try {
      const result = await attachLibraryPdf(paper, source.path, preview.contentHash);
      switch (result.status) {
        case 'present':
        case 'saved':
          onSaved(result.paper);
          return;
        case 'occupied':
        case 'duplicate':
          setOther(result.paper);
          setError(result.status === 'duplicate'
            ? l('这份 PDF 已关联到另一篇文献。', 'This PDF is attached to another paper.')
            : l('这条题录已有 PDF。', 'This record already has a PDF.'));
          break;
        case 'invalid':
        case 'changed':
          setPreview(null);
          setError(l('文件有变化或内容不完整，请重新选择。', 'The file changed or is incomplete. Choose it again.'));
          break;
        case 'missing':
        case 'edited':
        case 'moved':
          setPreview(null);
          setError(l('文库或题录有变动，请关闭窗口并刷新文库后重试。', 'The library or record changed. Close this window and refresh the library.'));
          break;
      }
    } catch {
      setError(l('未能关联，请检查原文件、文库目录和可用空间。', 'Could not attach. Check the file, library folder and available space.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <LocalDialog className="rx-attach" label={title} onDismiss={close}>
      <header>
        <Paperclip size={17} /><strong>{title}</strong>
        <button type="button" onClick={close} disabled={saving} data-dialog-focus aria-label={l('关闭', 'Close')}><X size={17} /></button>
      </header>
      <section ref={section}>
        {error && <div role="alert">{error} {other?.title}</div>}
        <div className="rx-attach-body" data-large={large || undefined}>
          {preview ? (
            <button type="button" className="rx-attach-page" onClick={() => setLarge(value => !value)}
              aria-pressed={large} aria-label={large ? l('缩小首页', 'Shrink first page') : l('放大查看首页', 'Enlarge first page')}>
              <img src={preview.thumbnail} alt={l('PDF 首页', 'PDF first page')} />
              <span>{large ? <ZoomOut size={16} /> : <ZoomIn size={16} />}</span>
            </button>
          ) : <div className="rx-attach-page"><FileUp size={28} /></div>}
          <div className="rx-attach-details">
            {conflict && !other && <label>
              <input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} />
              {l('两边的编号不同，我已核对首页，仍要关联。', 'The identifiers differ. I checked the first page and want to attach this file.')}
            </label>}
            <div>
              <small>{l('文库题录', 'Library record')}</small>
              <strong>{paper.title}</strong>
              <p>{[paper.authors.map(a => a.name).join(', '), paper.publication, paper.year].filter(Boolean).join(' · ')}</p>
              {savedId && <code>{savedId.needle}</code>}
            </div>
            <div>
              <small>{l('本地文件', 'Local file')}{preview && l(' · ' + preview.pageCount + ' 页', ' · ' + preview.pageCount + ' pp.')}</small>
              <strong>{fileName}</strong>
              {preview?.title && <p>{preview.title}</p>}
              {fileId && <code>{fileId.needle}</code>}
              {!error && !preview && <p role="status">{l('正在读取首页…', 'Reading the first page…')}</p>}
            </div>
            {titlesDiffer && !conflict && <span className="rx-title-warning">
              {comparable
                ? l('编号一致，识别出的标题有差异，请核对首页。', 'The IDs match but the titles differ. Check the first page.')
                : l('识别出的标题有差异，请核对首页。', 'The detected title differs. Check the first page.')}
            </span>}
            {comparable && !conflict && !titlesDiffer && <span className="rx-id-match"><Check size={15} />{l('编号一致', 'Identifiers match')}</span>}
          </div>
        </div>
        {!error && <p className="rx-attach-note">{l('复制一份到文库，保留原文件和现有题录。', 'Adds a copy to your library. Your original file and metadata stay unchanged.')}</p>}
      </section>
      <footer>
        <button type="button" className="pq-button" data-other-file onClick={() => void change()} disabled={saving}>
          {l('换一份', 'Choose another')}
        </button>
        <button type="button" className="pq-button" onClick={close} disabled={saving}>{l('取消', 'Cancel')}</button>
        {other ? <button type="button" className="pq-button-primary" data-attach-locate onClick={() => onLocate(other)}>
          {l('查看已关联文献', 'Show existing paper')}
        </button> : <button type="button" className="pq-button-primary" data-confirm-attach onClick={() => void save()}
          disabled={saving || !preview || Boolean(conflict && !approved)}>
          {saving ? l('正在复制…', 'Copying…') : l('确认关联', 'Attach copy')}
        </button>}
      </footer>
    </LocalDialog>
  );
}
