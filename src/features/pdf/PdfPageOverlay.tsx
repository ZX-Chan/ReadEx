import type {
  PaperAnnotation,
  PdfHighlightTarget,
  PositionedMineruBlock,
} from '../../types/reader';
import { bboxToCssStyle, type PageSize } from '../../utils/bbox';
import { cn } from '../../utils/cn';
import { resolveBBoxBaseSize } from './pdfViewerUtils';

type LocaleText = (zh: string, en: string) => string;

interface PdfPageOverlayProps {
  pageIndex: number;
  originalPage: PageSize;
  renderedPage: PageSize;
  pageBlocks: PositionedMineruBlock[];
  pageAnnotations: PaperAnnotation[];
  activeBlockId: string | null;
  hoveredBlockId: string | null;
  selectedAnnotationId: string | null;
  activeHighlight: PdfHighlightTarget | null;
  activeHighlightSource: PdfHighlightTarget | PositionedMineruBlock | null;
  allowLinkedInteractions: boolean;
  onAnnotationSelect?: (annotationId: string, anchorRect?: DOMRect) => void;
  l: LocaleText;
}

export function PdfPageOverlay({
  pageIndex,
  originalPage,
  renderedPage,
  pageBlocks,
  pageAnnotations,
  activeBlockId,
  hoveredBlockId,
  selectedAnnotationId,
  activeHighlight,
  activeHighlightSource,
  allowLinkedInteractions,
  onAnnotationSelect,
  l,
}: PdfPageOverlayProps) {
  return (
    <div className="paperquay-page-overlay relative h-full w-full pointer-events-none">
      {pageBlocks.map((block) => (
        <div
          key={block.blockId}
          aria-label={block.blockId}
          className={cn(
            'absolute rounded-lg border transition-all duration-150',
            hoveredBlockId === block.blockId && 'border-amber-300 bg-amber-200/18',
            activeBlockId === block.blockId &&
              'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)]',
            hoveredBlockId !== block.blockId &&
              activeBlockId !== block.blockId &&
              'border-transparent bg-transparent',
          )}
          style={bboxToCssStyle(
            block.bbox!,
            resolveBBoxBaseSize(block, originalPage),
            renderedPage,
          )}
        />
      ))}

      {pageAnnotations.map((annotation, index) => {
        const isNoteAnchor = annotation.id.startsWith('note-anchor:');
        const isBuddyNote = annotation.blockType === 'buddy-note';
        const annotationStyle = bboxToCssStyle(
          annotation.bbox,
          resolveBBoxBaseSize(annotation, originalPage),
          renderedPage,
        );
        const annotationTitle =
          annotation.note ||
          annotation.quote ||
          l(`批注 ${index + 1}`, `Annotation ${index + 1}`);

        if (isBuddyNote) {
          const isSelected = selectedAnnotationId === annotation.id;
          const isPagePin = annotation.blockId.startsWith('buddy-page:');

          if (isPagePin) {
            return (
              <button
                key={annotation.id}
                type="button"
                data-annotation-ui="true"
                onPointerDown={(event) => {
                  event.stopPropagation();
                }}
                onClick={(event) => {
                  event.stopPropagation();
                  onAnnotationSelect?.(annotation.id, event.currentTarget.getBoundingClientRect());
                }}
                className={cn(
                  'pointer-events-auto absolute inline-flex items-center justify-center rounded-[4px] border px-1.5 text-[10.5px] font-medium transition-colors',
                  isSelected
                    ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                    : 'border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-accent-border)] hover:text-[var(--pq-accent)]',
                )}
                style={annotationStyle}
                title={annotationTitle}
              >
                <span className="truncate">{l(`批注 ${index + 1}`, `Pin ${index + 1}`)}</span>
              </button>
            );
          }

          return (
            <div
              key={annotation.id}
              className={cn(
                'pointer-events-none absolute -ml-[6px] bg-transparent pl-[6px] transition-colors',
                isSelected
                  ? 'border-l-2 border-[var(--pq-accent)]'
                  : 'border-l-2 border-amber-500/45',
              )}
              style={annotationStyle}
            >
              <button
                type="button"
                data-annotation-ui="true"
                onPointerDown={(event) => {
                  event.stopPropagation();
                }}
                onClick={(event) => {
                  event.stopPropagation();
                  onAnnotationSelect?.(annotation.id, event.currentTarget.getBoundingClientRect());
                }}
                className={cn(
                  'pointer-events-auto absolute -left-[9px] -top-[2px] inline-flex h-4 min-w-4 items-center justify-center rounded-full border px-1 text-[9.5px] font-semibold leading-none transition-colors',
                  isSelected
                    ? 'border-[var(--pq-accent)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)]'
                    : 'border-amber-500/60 bg-[var(--pq-surface-1)] text-amber-600 hover:bg-amber-500 hover:text-white dark:text-amber-400',
                )}
                title={annotationTitle}
                aria-label={l(`批注 ${index + 1}`, `Annotation ${index + 1}`)}
              >
                {index + 1}
              </button>
            </div>
          );
        }

        if (isNoteAnchor) {
          return (
            <div
              key={annotation.id}
              className={cn(
                'pointer-events-none absolute rounded-lg border-2 transition-all duration-150',
                selectedAnnotationId === annotation.id
                  ? 'border-amber-500 bg-amber-200/18 shadow-[0_0_0_1px_rgba(245,158,11,0.20)]'
                  : 'border-amber-300/80 bg-amber-200/10',
              )}
              style={annotationStyle}
              title={annotationTitle}
            >
              {allowLinkedInteractions ? (
                <button
                  type="button"
                  data-annotation-ui="true"
                  onPointerDown={(event) => {
                    event.stopPropagation();
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    onAnnotationSelect?.(annotation.id);
                  }}
                  className="pointer-events-auto absolute -right-1.5 -top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold text-white shadow-sm transition hover:bg-amber-600"
                  title={annotationTitle}
                >
                  {index + 1}
                </button>
              ) : null}
            </div>
          );
        }

        return (
          <button
            key={annotation.id}
            type="button"
            data-annotation-ui="true"
            onPointerDown={(event) => {
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              onAnnotationSelect?.(annotation.id);
            }}
            className={cn(
              'absolute rounded-lg border-2 transition-all duration-150',
              allowLinkedInteractions ? 'pointer-events-auto' : 'pointer-events-none',
              selectedAnnotationId === annotation.id
                ? 'border-amber-500 bg-amber-200/18 shadow-[0_0_0_1px_rgba(245,158,11,0.20)]'
                : 'border-amber-300/90 bg-amber-200/10 hover:bg-amber-200/16',
            )}
            style={annotationStyle}
            title={annotationTitle}
          >
            <span className="absolute -right-1.5 -top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold text-white shadow-sm">
              {index + 1}
            </span>
          </button>
        );
      })}

      {activeHighlight && activeHighlight.pageIndex === pageIndex && activeHighlightSource ? (
        <div
          className="absolute z-[5] rounded-[4px] border border-[var(--pq-accent)] bg-[var(--pq-accent-soft)]"
          style={bboxToCssStyle(
            activeHighlight.bbox,
            resolveBBoxBaseSize(activeHighlightSource, originalPage),
            renderedPage,
          )}
        />
      ) : null}
    </div>
  );
}
