import type { MouseEvent } from 'react';
import { Sparkles, Trash2 } from 'lucide-react';
import type { Note } from '../../types/notes';
import { cn } from '../../utils/cn';

interface NoteCardProps {
  note: Note;
  active: boolean;
  onSelect: (note: Note) => void;
  onDelete: (note: Note) => void;
  onContextMenu?: (event: MouseEvent, note: Note) => void;
}

export function NoteCard({
  note,
  active,
  onSelect,
  onDelete,
  onContextMenu,
}: NoteCardProps) {
  return (
    <article
      onContextMenu={(event) => onContextMenu?.(event, note)}
      className={cn(
        'group relative overflow-hidden rounded-[var(--pq-radius-sm)] border transition',
        active
          ? 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-bg)]'
          : 'border-transparent bg-transparent hover:border-[var(--pq-border-subtle)] hover:bg-[var(--pq-hover)]',
      )}
    >
      {active ? <div className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-[var(--pq-accent)]" /> : null}

      <button type="button" onClick={() => onSelect(note)} className="flex w-full items-center gap-1.5 py-2 pl-3 pr-10 text-left">
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--pq-text)]">
          {note.title || 'Untitled Note'}
        </span>
        {note.type === 'ai-chat' ? (
          <span title="LLM 生成" className="shrink-0 text-[var(--pq-accent)]">
            <Sparkles className="h-3 w-3" strokeWidth={2} />
          </span>
        ) : null}
      </button>

      <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
        <button
          type="button"
          onClick={() => onDelete(note)}
          className="pq-icon-button h-7 w-7 rounded-[var(--pq-radius-sm)]"
          aria-label="Delete note"
          title="Delete"
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
      </div>
    </article>
  );
}
