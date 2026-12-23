import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Layers, Sparkles, X } from 'lucide-react';
import type { EditorialTemplate, TemplateCompatibilityReport } from '../../types/template';
import { TemplatePageRenderer } from './TemplatePageRenderer';

interface TemplatePreviewModalProps {
  template: EditorialTemplate | null;
  onClose: () => void;
  onUseTemplate?: (template: EditorialTemplate) => void;
  compatibility?: TemplateCompatibilityReport | null;
}

const PRESET_LABELS: Record<string, string> = {
  'square-12x12': '12 × 12 in',
  'landscape-12x8': '12 × 8 in',
  'portrait-8x12': '8 × 12 in',
  custom: 'Custom',
};

export function TemplatePreviewModal({
  template,
  onClose,
  onUseTemplate,
  compatibility,
}: TemplatePreviewModalProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [template?.id]);

  useEffect(() => {
    if (!template) return;
    const total = template.pages.length;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setActiveIndex((prev) => Math.min(total - 1, prev + 1));
      if (e.key === 'ArrowLeft') setActiveIndex((prev) => Math.max(0, prev - 1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [template, onClose]);

  if (!template) return null;

  const pages = template.pages;
  const activePage = pages[activeIndex] ?? template.coverDesign;
  const imageCount = activePage.elements.filter((e) => e.type === 'image').length;
  const textCount = activePage.elements.filter((e) => e.type === 'text').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1E1D1B]/85 flex items-center justify-center p-4 md:p-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-preview-title"
      data-testid="template-preview-modal"
    >
      <div className="bg-[#F7F4EF] border border-[#E8E0D6] max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-6 px-6 md:px-8 py-5 bg-white border-b border-[#E8E0D6]">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#66615A] mb-1">
              {template.collection} · {template.subCategory} · {template.style}
            </p>
            <h2
              id="template-preview-title"
              className="font-serif text-2xl md:text-3xl text-[#292826] truncate"
            >
              {template.name}
            </h2>
            <p className="text-xs text-[#66615A] mt-1 line-clamp-2 max-w-2xl">
              {template.description}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close template preview"
            className="p-2 border border-[#E8E0D6] bg-[#F7F4EF] text-[#292826] hover:border-[#292826] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Compatibility notice when launched from Create Album Wizard */}
        {compatibility && compatibility.status !== 'exact' && (
          <div className="px-6 md:px-8 py-2.5 bg-[#E8E0D6]/50 border-b border-[#E8E0D6] flex items-center gap-2 text-xs text-[#292826]">
            <Sparkles className="w-3.5 h-3.5 text-[#66615A] shrink-0" />
            <span>{compatibility.message}</span>
          </div>
        )}

        {/* Main Interactive Stage */}
        <div className="flex-1 overflow-y-auto px-6 md:px-8 py-6 flex flex-col items-center justify-between gap-6 bg-[#F7F4EF]">
          <div className="w-full flex items-center justify-between gap-4">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex((prev) => Math.max(0, prev - 1))}
              aria-label="Previous template page"
              data-testid="preview-prev-page"
              className="px-3 py-2 bg-white border border-[#E8E0D6] text-xs text-[#292826] disabled:opacity-40 hover:border-[#292826] flex items-center gap-1 cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </button>

            <div className="flex-1 flex flex-col items-center">
              <div
                className={`w-full ${
                  template.orientation === 'landscape'
                    ? 'max-w-[440px]'
                    : template.orientation === 'portrait'
                    ? 'max-w-[270px]'
                    : 'max-w-[340px]'
                }`}
              >
                <TemplatePageRenderer
                  page={activePage}
                  orientation={template.orientation}
                  previewPhotos={template.previewPhotos}
                  showPhotos={true}
                />
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-[#66615A]">
                <span className="font-mono tabular-nums text-[#292826]" data-testid="preview-page-counter">
                  {activeIndex + 1} / {pages.length}
                </span>
                <span>{activePage.name}</span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                  <Layers className="w-3 h-3" />
                  {activePage.elements.length} editable layers ({imageCount} photo, {textCount} text)
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={activeIndex === pages.length - 1}
              onClick={() => setActiveIndex((prev) => Math.min(pages.length - 1, prev + 1))}
              aria-label="Next template page"
              data-testid="preview-next-page"
              className="px-3 py-2 bg-white border border-[#E8E0D6] text-xs text-[#292826] disabled:opacity-40 hover:border-[#292826] flex items-center gap-1 cursor-pointer shrink-0"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Clickable Thumbnail Strip */}
          <div className="w-full border-t border-[#E8E0D6] pt-4">
            <div className="flex items-start gap-3 overflow-x-auto pb-1">
              {pages.map((p, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={`${p.pageId}-${idx}`}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    data-testid={`preview-thumb-${idx}`}
                    className={`shrink-0 p-1.5 bg-white border transition-colors text-left cursor-pointer ${
                      isSelected ? 'border-[#292826]' : 'border-[#E8E0D6] hover:border-[#A9A39B]'
                    }`}
                    style={{ width: template.orientation === 'landscape' ? 104 : 84 }}
                  >
                    <TemplatePageRenderer
                      page={p}
                      orientation={template.orientation}
                      previewPhotos={template.previewPhotos}
                      showPhotos={true}
                      compact={true}
                    />
                    <p className="mt-1.5 text-[10px] font-mono text-[#292826] truncate">
                      {idx === 0 ? 'Cover' : idx === pages.length - 1 ? 'Closing' : `Layout ${idx}`}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 md:px-8 py-4 bg-white border-t border-[#E8E0D6] flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-[#66615A]">
            <span className="font-mono text-[#292826]">{template.defaultPageCount} pages</span> ·{' '}
            Supported:{' '}
            {template.supportedDimensions.map((d) => PRESET_LABELS[d] ?? d).join(', ')}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to={`/editor/demo?template=${template.id}`}
              onClick={onClose}
              className="px-4 py-2.5 border border-[#292826]/25 text-xs text-[#292826] hover:border-[#292826] transition-colors whitespace-nowrap"
            >
              Open Live Demo Editor
            </Link>
            {onUseTemplate ? (
              <button
                type="button"
                onClick={() => {
                  onUseTemplate(template);
                  onClose();
                }}
                className="px-6 py-2.5 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] transition-colors cursor-pointer whitespace-nowrap"
              >
                Use This Template
              </button>
            ) : (
              <Link
                to={`/dashboard/new?template=${template.id}&category=${template.category}`}
                className="px-6 py-2.5 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] transition-colors whitespace-nowrap"
              >
                Use This Template
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
