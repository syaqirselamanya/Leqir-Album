import { Copy, Layers, RefreshCw, Sparkles, X } from 'lucide-react';
import { useEditorStore } from '../../store/editorStore';
import { assessTemplateCompatibility } from '../../features/templates/templateEngine';
import { TemplatePageRenderer } from '../templates/TemplatePageRenderer';

export function ApplyLayoutModal() {
  const {
    project,
    pages,
    pendingLayoutRequest,
    confirmApplyLayout,
    cancelApplyLayout,
  } = useEditorStore();

  if (!project || !pendingLayoutRequest) return null;

  const { layoutPage, targetPageIds, sourceOrientation } = pendingLayoutRequest;
  const targetPages = pages.filter((p) => targetPageIds.includes(p.id));
  const totalPhotos = targetPages.reduce(
    (sum, p) => sum + p.objects.filter((o) => o.type === 'image' && Boolean(o.src)).length,
    0
  );
  const totalObjects = targetPages.reduce((sum, p) => sum + p.objects.length, 0);

  const compatibility = sourceOrientation
    ? assessTemplateCompatibility(sourceOrientation, project.dimensions)
    : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1E1D1B]/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-layout-title"
      data-testid="apply-layout-modal"
    >
      <div className="bg-white border border-[#E8E0D6] max-w-lg w-full overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.28)]">
        {/* Header */}
        <div className="px-6 py-4 bg-[#FAF8F5] border-b border-[#E8E0D6] flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-[#66615A] mb-1">
              Layout Replacement Protection
            </p>
            <h2 id="apply-layout-title" className="font-serif text-2xl text-[#292826]">
              Apply “{layoutPage.name}”
            </h2>
          </div>
          <button
            type="button"
            onClick={cancelApplyLayout}
            aria-label="Cancel layout change"
            className="p-1.5 border border-[#E8E0D6] bg-white text-[#292826] hover:border-[#292826] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary & Miniature Preview */}
        <div className="p-6 space-y-5">
          <div className="flex items-start gap-5">
            <div className="w-28 shrink-0">
              <TemplatePageRenderer
                page={layoutPage}
                orientation={project.dimensions.orientation}
                showPhotos={false}
                compact={true}
              />
            </div>
            <div className="text-xs text-[#66615A] space-y-2 leading-relaxed">
              <p className="text-[#292826] font-medium">
                {targetPages.length === 1
                  ? `Page ${targetPages[0].pageNumber} currently holds ${totalObjects} editable ${
                      totalObjects === 1 ? 'layer' : 'layers'
                    }${totalPhotos > 0 ? ` (${totalPhotos} placed ${totalPhotos === 1 ? 'photo' : 'photos'})` : ''}.`
                  : `${targetPages.length} selected pages currently hold ${totalObjects} editable layers (${totalPhotos} placed photos).`}
              </p>
              <p>
                Choose how you want to apply this layout without losing your photographs or writing.
                All options support one-step Undo.
              </p>
            </div>
          </div>

          {compatibility && compatibility.status !== 'exact' && (
            <div className="bg-[#F7F4EF] border border-[#E8E0D6] p-3 text-[11px] text-[#292826] flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[#66615A] shrink-0 mt-0.5" />
              <span>{compatibility.message}</span>
            </div>
          )}

          {/* Action Options */}
          <div className="space-y-2">
            <button
              type="button"
              data-testid="confirm-layout-preserve"
              onClick={() => confirmApplyLayout('preserve')}
              className="w-full p-3.5 bg-[#292826] text-white hover:bg-[#3f3d3a] text-left transition-colors cursor-pointer flex items-start gap-3"
            >
              <Layers className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-medium">Preserve Compatible Content (Recommended)</p>
                <p className="text-[11px] text-[#E8E0D6] mt-0.5">
                  Reflows your existing photographs and captions directly into the new layout slots.
                </p>
              </div>
            </button>

            <button
              type="button"
              data-testid="confirm-layout-duplicate"
              onClick={() => confirmApplyLayout('duplicate-first')}
              className="w-full p-3.5 border border-[#E8E0D6] bg-white hover:border-[#292826] text-left transition-colors cursor-pointer flex items-start gap-3"
            >
              <Copy className="w-4 h-4 text-[#292826] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-medium text-[#292826]">
                  Duplicate Page First, Then Apply
                </p>
                <p className="text-[11px] text-[#66615A] mt-0.5">
                  Keeps your original page untouched and creates a duplicate using this layout.
                </p>
              </div>
            </button>

            <button
              type="button"
              data-testid="confirm-layout-replace"
              onClick={() => confirmApplyLayout('replace')}
              className="w-full p-3.5 border border-[#E8E0D6] bg-white hover:border-[#8F352E] text-left transition-colors cursor-pointer flex items-start gap-3"
            >
              <RefreshCw className="w-4 h-4 text-[#8F352E] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-medium text-[#8F352E]">Replace Existing Layout</p>
                <p className="text-[11px] text-[#66615A] mt-0.5">
                  Clears current layers on the target page(s) and loads clean template placeholders.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-[#FAF8F5] border-t border-[#E8E0D6] flex justify-end">
          <button
            type="button"
            data-testid="confirm-layout-cancel"
            onClick={cancelApplyLayout}
            className="px-4 py-2 border border-[#E8E0D6] bg-white text-xs text-[#292826] hover:border-[#292826] cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
