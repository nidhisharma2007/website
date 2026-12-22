import React, { useEffect, useState } from 'react';
import { Maximize2, Trash2, RefreshCw, X, Image as ImageIcon } from 'lucide-react';
import type { ProjectSource } from '../../shared/types';

function inferImageCategory(src: ProjectSource): string {
  const hay = `${src.title} ${src.originalText}`.toLowerCase();
  if (/wireframe|sketch|whiteboard|hand[- ]?drawn/.test(hay)) return 'Sketch / Wireframe';
  if (/diagram|flow|architecture|chart|map/.test(hay)) return 'Diagram';
  if (/logo|brand|palette|color|colour|typography/.test(hay)) return 'Brand Reference';
  if (/screenshot|screen|dashboard|homepage|landing|ui|interface/.test(hay)) return 'Screenshot';
  if (/photo|product|office|building|room|interior/.test(hay)) return 'Photograph';
  return 'Visual Reference';
}

function getOneLineCaption(src: ProjectSource): string {
  const cleaned = src.originalText
    .replace(/\*\*|#{1,6}\s*/g, '')
    .replace(/Visible Text:?/gi, '')
    .replace(/Visual Observations:?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Uploaded visual reference';
  return cleaned.length > 92 ? `${cleaned.slice(0, 90).trim()}…` : cleaned;
}

export function getVisualSources(sources: ProjectSource[]): ProjectSource[] {
  return sources.filter((s) => s.type === 'image' && Boolean(s.previewDataUrl));
}

export function ImageLightboxModal({
  source,
  onClose,
  linkedRequirementTitles,
}: {
  source: ProjectSource | null;
  onClose: () => void;
  linkedRequirementTitles?: string[];
}) {
  useEffect(() => {
    if (!source) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, source]);

  if (!source) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#061320]/70 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Preview of ${source.title}`}
    >
      <div
        className="bg-white rounded-2xl max-w-[960px] w-full max-h-[88vh] flex flex-col lg:flex-row overflow-hidden shadow-2xl border border-[#E2E8F0]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Original Visual Evidence */}
        <div className="lg:w-[60%] bg-[#F1F5F9] flex items-center justify-center p-4 sm:p-6 min-h-[240px] max-h-[55vh] lg:max-h-none overflow-auto">
          {source.previewDataUrl ? (
            <img
              src={source.previewDataUrl}
              alt={source.title}
              className="max-h-full max-w-full w-auto h-auto rounded-xl object-contain shadow-sm"
            />
          ) : (
            <div className="text-[#64748B] flex flex-col items-center gap-2 text-[13px]">
              <ImageIcon className="w-8 h-8" />
              <span>Preview unavailable for large image</span>
            </div>
          )}
        </div>

        {/* Separated AI Interpretation */}
        <div className="lg:w-[40%] flex flex-col max-h-[40vh] lg:max-h-[88vh]">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0284C7]">
                {inferImageCategory(source)}
              </p>
              <h3 className="text-[15px] font-semibold text-[#0F172A] truncate mt-0.5">
                {source.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg shrink-0"
              aria-label="Close image preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto panel-scroll space-y-4 text-[13.5px]">
            <div className="space-y-1.5">
              <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#64748B]">
                AI interpretation
              </p>
              <p className="text-[#334155] whitespace-pre-wrap leading-relaxed">
                {source.originalText || 'No interpretation extracted yet.'}
              </p>
            </div>

            {linkedRequirementTitles && linkedRequirementTitles.length > 0 && (
              <div className="pt-3 border-t border-[#F1F5F9] space-y-1.5">
                <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#64748B]">
                  Connected requirements
                </p>
                <ul className="space-y-1 text-[13px] text-[#0284C7]">
                  {linkedRequirementTitles.map((title, i) => (
                    <li key={i} className="leading-snug">
                      {title}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface VisualGalleryProps {
  images: ProjectSource[];
  columnsClass?: string;
  compact?: boolean;
  onReplaceImage?: (sourceId: string) => void;
  onRemoveImage?: (sourceId: string) => void;
  linkedTitlesBySourceId?: Map<string, string[]>;
}

/**
 * Pinterest / Fiverr-inspired responsive masonry gallery preserving each image's
 * natural aspect ratio, rounded corners, minimal captions, and subtle hover transitions.
 * Strictly renders real user-uploaded images only.
 */
export function VisualGallery({
  images,
  columnsClass = 'columns-1 sm:columns-2 lg:columns-3 gap-4',
  compact = false,
  onReplaceImage,
  onRemoveImage,
  linkedTitlesBySourceId,
}: VisualGalleryProps) {
  const [activeImage, setActiveImage] = useState<ProjectSource | null>(null);

  if (images.length === 0) return null;

  return (
    <>
      <div className={columnsClass}>
        {images.map((src) => {
          const category = inferImageCategory(src);
          const caption = getOneLineCaption(src);
          const displayTitle = src.title.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

          return (
            <figure
              key={src.id}
              className="group break-inside-avoid mb-4 space-y-2"
            >
              <div
                onClick={() => setActiveImage(src)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveImage(src);
                  }
                }}
                aria-label={`Open full view of ${displayTitle}`}
                className="relative overflow-hidden rounded-xl bg-[#E2E8F0]/60 cursor-zoom-in shadow-[0_1px_3px_rgba(15,23,42,0.06)] hover:shadow-[0_8px_24px_rgba(15,23,42,0.12)] transition-shadow duration-300"
              >
                <img
                  src={src.previewDataUrl}
                  alt={`${displayTitle} — ${category}`}
                  loading="lazy"
                  className="w-full h-auto block transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                />

                {/* Subtle hover controls — clean and minimal */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#061320]/55 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200">
                  <span
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/95 text-[#0F172A] shadow-sm"
                    title="Enlarge image"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </span>
                  {onReplaceImage && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReplaceImage(src.id);
                      }}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/95 text-[#0F172A] hover:text-[#0284C7] shadow-sm"
                      title="Replace image"
                      aria-label={`Replace ${displayTitle}`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {onRemoveImage && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveImage(src.id);
                      }}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/95 text-[#0F172A] hover:text-[#B91C1C] shadow-sm"
                      title="Remove image"
                      aria-label={`Remove ${displayTitle}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <figcaption className="px-0.5 space-y-0.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={`${compact ? 'text-[12.5px]' : 'text-[13.5px]'} font-semibold text-[#0F172A] truncate`}>
                    {displayTitle}
                  </p>
                  <span className="text-[11px] text-[#64748B] shrink-0">{category}</span>
                </div>
                {!compact && (
                  <p className="text-[12.5px] text-[#64748B] line-clamp-1 leading-snug">
                    {caption}
                  </p>
                )}
              </figcaption>
            </figure>
          );
        })}
      </div>

      <ImageLightboxModal
        source={activeImage}
        onClose={() => setActiveImage(null)}
        linkedRequirementTitles={
          activeImage ? linkedTitlesBySourceId?.get(activeImage.id) : undefined
        }
      />
    </>
  );
}
