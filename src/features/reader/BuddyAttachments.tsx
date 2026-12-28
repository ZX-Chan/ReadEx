import { useEffect, useRef, useState } from 'react';
import { BookOpen, Paperclip, Quote, X, ZoomIn } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { DocumentChatAttachment } from '../../types/reader';
import { formatFileSize } from '../../utils/files';

const isImage = (item: DocumentChatAttachment) =>
  (item.kind === 'image' || item.kind === 'screenshot') && item.dataUrl?.startsWith('data:image/');

export function BuddyAttachments({ items, onRemove }: {
  items: DocumentChatAttachment[];
  onRemove: (id: string) => void;
}) {
  const l = useLocaleText();
  const [previewId, setPreviewId] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = items.find(item => item.id === previewId);
  useEffect(() => {
    if (preview) dialog.current?.showModal();
  }, [preview]);

  return (
    <div className="mb-2">
      <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
        {items.map(item => {
          const Icon = item.kind === 'quote' ? Quote : item.kind === 'paper' ? BookOpen : Paperclip;
          const caption = item.summary || formatFileSize(item.size);
          return (
            <div key={item.id} className="pq-attachment-item">
              <button type="button" className="pq-attachment-preview" aria-haspopup="dialog"
                title={l('预览', 'Preview') + ' · ' + item.name}
                onClick={() => setPreviewId(item.id)}>
                {isImage(item)
                  ? <span className="pq-attachment-thumb">
                      <img alt="" src={item.dataUrl} />
                      <ZoomIn size={14} />
                    </span>
                  : <Icon size={13} className="shrink-0 text-[var(--pq-accent)]" />}
                <span className="max-w-[65%] shrink-0 truncate font-medium">{item.name}</span>
                <small className="min-w-0 truncate text-pq-xs text-[var(--pq-text-muted)]">{caption}</small>
              </button>
              <button type="button" className="pq-attachment-remove" onClick={() => onRemove(item.id)}
                title={l('移除', 'Remove') + ' · ' + item.name} aria-label={l('移除', 'Remove')}>
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>
      {items.some(isImage) && <div className="mt-1 text-pq-xs text-[var(--pq-text-muted)]">
        {l('点击预览图片 · 请使用支持识图的模型', 'Click to preview · Requires a vision model')}
      </div>}
      {preview && (
        <dialog ref={dialog} className="pq-attachment-dialog" aria-label={preview.name}
          onClose={() => setPreviewId('')}
          onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
          <header>
            <strong className="min-w-0 truncate">{preview.name}</strong>
            <button type="button" aria-label={l('关闭预览', 'Close preview')} onClick={() => dialog.current?.close()}>
              <X size={16} />
            </button>
          </header>
          <div className="pq-attachment-body">
            {isImage(preview) ? <img src={preview.dataUrl} alt={preview.name} /> :
              <div>{preview.textContent || preview.summary || l('附件没有可读内容', 'No readable content')}</div>}
          </div>
        </dialog>
      )}
    </div>
  );
}
