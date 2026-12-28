import { Bookmark } from 'lucide-react';
import { markSegments } from './selectionLines';
import { markColor } from './pdfMarkGeometry';
import type {
  PaperAnnotation,
  PdfHighlightTarget,
  PositionedMineruBlock,
} from '../../types/reader';
import { bboxToCssStyle, type PageSize } from '../../utils/bbox';
import { cn } from '../../utils/cn';
import { resolveBBoxBaseSize } from './pdfViewerUtils';

type LocaleText = (zh: string, en: string) => string;

// The small tab beside a highlight is just a handle. Use all of its lines
// when anchoring the popover, even when an underline was clicked mid-quote.
function quoteBounds(button: HTMLButtonElement, id: string) {
  const layer = button.parentElement?.parentElement;
  const rects = Array.from(layer?.querySelectorAll<HTMLElement>('[data-mark-segment]') ?? [])
    .filter(item => item.dataset.markSegment === id)
    .map(item => item.getBoundingClientRect());
  if (!rects.length) return button.getBoundingClientRect();
  const left = Math.min(...rects.map(box => box.left));
  const top = Math.min(...rects.map(box => box.top));
  return new DOMRect(left, top, Math.max(...rects.map(box => box.right)) - left,
    Math.max(...rects.map(box => box.bottom)) - top);
}

interface PdfPageOverlayProps {
  pageIndex: number;
  originalPage: PageSize;
  renderedPage: PageSize;
  pageBlocks: PositionedMineruBlock[];
  pageAnnotations: PaperAnnotation[];
  activeBlockId: string | null;
  hoveredBlockId: string | null;
  aiLinkedBlockIds?: string[];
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
  aiLinkedBlockIds = [],
  selectedAnnotationId,
  activeHighlight,
  activeHighlightSource,
  allowLinkedInteractions,
  onAnnotationSelect,
  l,
}: PdfPageOverlayProps) {
  let buddyNoteSequence = 0;
  const aiLinkedSet = aiLinkedBlockIds.length > 0 ? new Set(aiLinkedBlockIds) : null;

  return (
    <div className="paperquay-page-overlay relative h-full w-full pointer-events-none">
      {pageBlocks.map((block) => {
        const isHovered = hoveredBlockId === block.blockId;
        const isActive = activeBlockId === block.blockId;
        const isAiLinked = Boolean(aiLinkedSet?.has(block.blockId));

        return (
          <div
            key={block.blockId}
            aria-label={block.blockId}
            className={cn(
              'absolute rounded-[var(--pq-radius-md)] border transition-colors duration-200',
              isActive &&
                'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)]',
              !isActive && isHovered && 'border-amber-300 bg-amber-200/18',
              !isActive &&
                !isHovered &&
                isAiLinked &&
                'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)]',
              !isActive && !isHovered && !isAiLinked && 'border-transparent bg-transparent',
            )}
            style={bboxToCssStyle(
              block.bbox!,
              resolveBBoxBaseSize(block, originalPage),
              renderedPage,
            )}
          />
        );
      })}

      {pageAnnotations.map((annotation, index) => {
        const isNoteAnchor = annotation.id.startsWith('note-anchor:');
        const isBuddyNote = annotation.blockType === 'buddy-note';
        const isUserHighlight = annotation.blockType === 'user-highlight';
        const isUserUnderline = annotation.blockType === 'user-underline';
        const buddyNumber = isBuddyNote ? (buddyNoteSequence += 1) : 0;
        const effectiveBbox: [number, number, number, number] =
          isBuddyNote &&
          annotation.blockId.startsWith('buddy-page:') &&
          annotation.bboxCoordinateSystem === 'normalized-1000' &&
          annotation.bbox[0] >= 800
            ? [72, annotation.bbox[1], 920, Math.max(annotation.bbox[3], annotation.bbox[1] + 48)]
            : annotation.bbox;
        const annotationStyle = bboxToCssStyle(
          effectiveBbox,
          resolveBBoxBaseSize(annotation, originalPage),
          renderedPage,
        );
        const annotationTitle =
          annotation.note ||
          annotation.quote ||
          (isBuddyNote
            ? l(`批注 ${buddyNumber}`, `Annotation ${buddyNumber}`)
            : isUserUnderline
              ? l('下划线标记', 'Underline')
              : isUserHighlight
                ? l('高亮标记', 'Highlight')
                : l(`批注 ${index + 1}`, `Annotation ${index + 1}`));

        if (isUserHighlight || isUserUnderline) {
          const isSelected = selectedAnnotationId === annotation.id;
          const hexColor = markColor(annotation);
          const base = resolveBBoxBaseSize(annotation, originalPage);
          return markSegments(annotation).map((part, i) => (
            <div key={annotation.id + '-' + i}
              data-mark-segment={annotation.id}
              className="pointer-events-none absolute"
              style={bboxToCssStyle(part, base, renderedPage)}>
              <div className="pointer-events-none h-full w-full rounded-[2px]"
                style={isUserHighlight ? {
                  backgroundColor: `color-mix(in srgb, ${hexColor} ${isSelected ? 36 : 24}%, transparent)`,
                } : {
                  borderBottom: `${isSelected ? 2.5 : 2}px solid ${hexColor}`,
                }}
              />
              {(isUserUnderline || !i) && (
                <button
                  type="button"
                  data-annotation-ui="true"
                  tabIndex={i === 0 ? 0 : -1}
                  onPointerDown={event => event.stopPropagation()}
                  onClick={event => {
                    event.stopPropagation();
                    onAnnotationSelect?.(annotation.id, quoteBounds(event.currentTarget, annotation.id));
                  }}
                  title={annotationTitle}
                  aria-label={isUserUnderline ? l('下划线标记', 'Underline annotation') : l('高亮标记', 'Highlight annotation')}
                  className={isUserUnderline
                    ? 'pointer-events-auto absolute inset-x-0 -bottom-[4px] h-[8px] cursor-pointer bg-transparent'
                    : cn(
                      'pointer-events-auto absolute -left-[7px] top-[1px] h-[12px] w-[7px] cursor-pointer rounded-[var(--pq-radius-sm)] transition-opacity',
                      isSelected ? 'ring-1 ring-[var(--pq-accent)] opacity-100' : 'opacity-75 hover:opacity-100',
                    )}
                  style={isUserUnderline ? undefined : { backgroundColor: hexColor }}
                />
              )}
            </div>
          ));
        }

        const isSelected = selectedAnnotationId === annotation.id;
        const badgeNumber = isBuddyNote ? buddyNumber : index + 1;
        const interactive = isBuddyNote || allowLinkedInteractions;

        return (
          <div
            key={annotation.id}
            className="group/ann pointer-events-none absolute"
            style={annotationStyle}
          >
            {/* Soft Zotero/PDF-Expert-style translucent highlight so the annotated passage is immediately clear without obscuring text */}
            <div
              className={cn(
                'pointer-events-none absolute -inset-x-[2px] -inset-y-[1px] rounded-[var(--pq-radius-sm)] transition-colors duration-150',
                isSelected
                  ? 'bg-[var(--pq-accent)]/[0.18]'
                  : 'bg-amber-400/[0.12] group-hover/ann:bg-amber-400/[0.22]',
              )}
            />

            {/* Classic PDF bookmark ribbon anchored cleanly outside the left edge of the text */}
            {interactive ? (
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
                  'pointer-events-auto absolute -left-[28px] -top-[2px] inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-[var(--pq-radius-sm)] transition-colors duration-150 hover:scale-110 focus:outline-none',
                  isSelected
                    ? 'text-[var(--pq-accent)] drop-shadow-[0_1px_3px_rgba(0,0,0,0.32)]'
                    : 'text-amber-500/90 hover:text-amber-500 drop-shadow-[0_1px_3px_rgba(0,0,0,0.25)]',
                )}
                title={annotationTitle}
                aria-label={l(`批注 ${badgeNumber}`, `Annotation ${badgeNumber}`)}
              >
                <Bookmark className="h-[20px] w-[20px] fill-current" strokeWidth={1.75} />
              </button>
            ) : (
              <span
                className={cn(
                  'pointer-events-none absolute -left-[26px] top-0 inline-flex h-[22px] w-[22px] items-center justify-center',
                  isSelected ? 'text-[var(--pq-accent)]' : 'text-amber-500/75',
                )}
              >
                <Bookmark className="h-[18px] w-[18px] fill-current" strokeWidth={1.75} />
              </span>
            )}
          </div>
        );
      })}

      {activeHighlight && activeHighlight.pageIndex === pageIndex && activeHighlightSource &&
        markSegments(activeHighlight).map((part, i) => (
          <div key={i}
            className="pointer-events-none absolute z-[5] rounded-[var(--pq-radius-sm)] border border-[var(--pq-accent)] bg-[var(--pq-accent-soft)]"
            style={bboxToCssStyle(part, resolveBBoxBaseSize(activeHighlightSource, originalPage), renderedPage)}
          />
        ))}
    </div>
  );
}
