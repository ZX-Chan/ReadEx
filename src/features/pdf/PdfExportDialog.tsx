import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Check, Download, Highlighter, Loader2, Underline } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import { saveMarkedPdfCopy } from '../../services/desktop';
import type { PaperAnnotation } from '../../types/reader';
import { PaperSheet } from '../reader/PaperSheet';
import { markKind } from './pdfMarkGeometry';
import { preparePdfCopy } from './preparePdfCopy';
import './pdfExportDialog.css';

interface Props {
  pdf: PDFDocumentProxy;
  items: PaperAnnotation[];
  fileName: string;
  directory?: string;
  onNativeSave: () => void;
  onClose: () => void;
}

export function PdfExportDialog({ pdf, items, fileName, directory, onNativeSave, onClose }: Props) {
  const l = useLocaleText();
  const [highlights, setHighlights] = useState(true);
  const [underlines, setUnderlines] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);
  const marked = items.filter(a => markKind(a) === 'Highlight');
  const lined = items.filter(a => markKind(a) === 'Underline');
  const selection = [...(highlights ? marked : []), ...(underlines ? lined : [])];
  const file = fileName || 'document.pdf';

  const save = async () => {
    if (task.current || !selection.length) return;
    const operation = new AbortController();
    task.current = operation;
    setBusy(true);
    setError('');
    try {
      const bytes = await preparePdfCopy(pdf, selection, operation.signal);
      if (operation.signal.aborted) return;
      const suggested = file.replace(/(?:\.(?:annotated|marked))?\.pdf$/i, '') + '.marked.pdf';
      const result = await saveMarkedPdfCopy(bytes, suggested, directory);
      if (operation.signal.aborted) return;
      if (result.status === 'saved') setSaved(result.path);
      if (result.status === 'exists') setError(l('这个文件已经存在，请换个文件名。', 'File already exists. Please choose another name.'));
      if (result.status === 'extension') setError(l('请使用 .pdf 扩展名。', 'Please use a .pdf extension.'));
    } catch (err) {
      if (operation.signal.aborted) return;
      const code = err instanceof Error ? err.message : '';
      setError(code === 'page' ? l('标记位置与这份 PDF 不一致。请核对论文版本。', 'The marks do not match this PDF. Check the paper version.')
        : code === 'signed' || code === 'encrypted' ? l('签名或加密的 PDF 不支持写入划词标记。', 'Cannot add selection marks to a signed or encrypted PDF.')
        : code === 'unsupported' ? l('无法处理这份 PDF，未写入副本。', 'Could not process this PDF. No copy was written.')
        : l('无法保存副本。请检查文件和保存位置。', 'Could not save the copy. Check the PDF and destination.'));
    } finally {
      task.current = null;
      if (!operation.signal.aborted) setBusy(false);
    }
  };

  return (
    <PaperSheet label={saved ? l('副本已保存', 'Copy saved') : l('导出 PDF', 'Export PDF')}
      title={file} count={selection.length + l(' 处', selection.length === 1 ? ' mark' : ' marks')}
      className="rx-pdf-export" onClose={onClose}>
      {saved ? <div className="rx-export-done" role="status"><Check size={18} /><span>{saved}</span></div> : (
        <div className="rx-export-options" data-wheel-scroll-target>
          <p>{l('把划词标记带到 PDF 副本里', 'Include text selections in your PDF copy')}</p>
          {marked.length > 0 && <label>
            <input type="checkbox" disabled={busy} checked={highlights}
              data-export-highlights onChange={event => setHighlights(event.target.checked)} />
            <Highlighter size={15} />{l('高亮', 'Highlights')}<span>{marked.length}</span>
          </label>}
          {lined.length > 0 && <label>
            <input type="checkbox" disabled={busy} checked={underlines}
              data-export-underlines onChange={event => setUnderlines(event.target.checked)} />
            <Underline size={15} />{l('下划线', 'Underlines')}<span>{lined.length}</span>
          </label>}
          <small>{l('保留 PDF 已有内容和工具栏批注。ReadEx 里的手记、便签和 Buddy 对话留在本机。',
            'Keeps existing PDF content and toolbar annotations. ReadEx notes, reminders and Buddy chats stay on this device.')}</small>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      <footer>
        {saved ? <button type="button" data-export-done onClick={onClose}>{l('完成', 'Done')}</button> : <>
          {busy ? <button type="button" onClick={onClose}>{l('取消', 'Cancel')}</button>
            : <button type="button" data-native-export onClick={onNativeSave}
              title={l('沿用原有流程，保存后切到批注版 PDF', 'Save and open the annotated PDF as usual')}>
              {l('仅保存工具栏批注', 'Toolbar annotations only')}
            </button>}
          <button type="button" disabled={busy || !selection.length} data-export-copy onClick={save}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
            {busy ? l('正在准备…', 'Preparing…') : l('另存副本', 'Save a copy')}
          </button>
        </>}
      </footer>
    </PaperSheet>
  );
}
