import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Loader2,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { AlbumProject } from '../../types/album';
import { AI_ALBUM_STYLES, type AlbumContextSnapshot } from '../../types/aiAssistant';
import { useAiAssistantStore } from '../../store/aiAssistantStore';
import { useEditorStore } from '../../store/editorStore';
import { requestAiAutoArrange } from '../../features/ai/aiApiClient';
import {
  buildAutoArrangeProposalFromAiPages,
  buildDeterministicAutoArrangeProposal,
  materializeAutoArrangeProposalToPages,
} from '../../features/ai/autoArrangeEngine';
import { getLayoutPresetById } from '../../features/templates/layoutPresets';
import { layoutPresetToTemplatePage } from '../../features/templates/templateEngine';
import { TemplatePageRenderer } from '../templates/TemplatePageRenderer';

interface AiAutoArrangeSectionProps {
  project: AlbumProject;
  context: AlbumContextSnapshot;
}

export function AiAutoArrangeSection({ project, context }: AiAutoArrangeSectionProps) {
  const {
    serviceStatus,
    arrangeStyle,
    arrangeImagesPerPage,
    arrangeSelectedAssetIds,
    autoArrangeProposal,
    analysisByAssetId,
    decisionByAssetId,
    setArrangeStyle,
    setArrangeImagesPerPage,
    setArrangeSelectedAssetIds,
    toggleArrangeAssetId,
    setAutoArrangeProposal,
    recordHistory,
  } = useAiAssistantStore();

  const applyAiAutoArrangePages = useEditorStore((s) => s.applyAiAutoArrangePages);
  const pagesCount = useEditorStore((s) => s.pages.length);

  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [applyMode, setApplyMode] = useState<'append-inside' | 'replace-inside'>('append-inside');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  const photos = context.libraryPhotos;
  const photosById = useMemo(
    () => new Map(photos.map((p) => [p.assetId, p])),
    [photos]
  );

  const selectedPhotos = useMemo(
    () => photos.filter((p) => arrangeSelectedAssetIds.includes(p.assetId)),
    [photos, arrangeSelectedAssetIds]
  );

  const acceptedIds = useMemo(
    () => photos.filter((p) => decisionByAssetId[p.assetId] === 'accepted').map((p) => p.assetId),
    [photos, decisionByAssetId]
  );

  const handleGenerateProposal = async (useGemini: boolean) => {
    setErrorMsg(null);
    setAppliedNotice(null);
    setConfirmOverwrite(false);

    if (selectedPhotos.length === 0) {
      setErrorMsg('Select at least one photograph from your library to arrange.');
      return;
    }

    if (!useGemini) {
      const proposal = buildDeterministicAutoArrangeProposal({
        style: arrangeStyle,
        imagesPerPage: arrangeImagesPerPage,
        dimensions: project.dimensions,
        photos: selectedPhotos,
        analysisByAssetId,
      });
      setAutoArrangeProposal(proposal);
      recordHistory({
        actionType: 'auto-arrange-proposed',
        status: 'generated',
        title: `Manual Style Arrangement (${arrangeStyle})`,
        summary: `Proposed ${proposal.pages.length} pages for ${proposal.totalImagesPlaced} photos using Phase 3 layout presets.`,
      });
      return;
    }

    setGenerating(true);
    try {
      const aiResp = await requestAiAutoArrange({
        context,
        dimensions: project.dimensions,
        style: arrangeStyle,
        imagesPerPage: arrangeImagesPerPage,
        photos: selectedPhotos,
        analysisByAssetId,
      });

      const proposal = buildAutoArrangeProposalFromAiPages({
        style: arrangeStyle,
        imagesPerPage: arrangeImagesPerPage,
        dimensions: project.dimensions,
        photos: selectedPhotos,
        aiResponse: aiResp,
      });

      setAutoArrangeProposal(proposal);
      recordHistory({
        actionType: 'auto-arrange-proposed',
        status: 'generated',
        title: `AI Auto-Arrange Proposed (${arrangeStyle})`,
        summary: `${proposal.pages.length} pages for ${proposal.totalImagesPlaced} photos via ${aiResp.model}.`,
        meta: { pageCount: proposal.pages.length, style: arrangeStyle },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Auto-Arrange request failed.';
      setErrorMsg(msg);
      recordHistory({
        actionType: 'auto-arrange-proposed',
        status: 'error',
        title: 'AI Auto-Arrange Error',
        summary: msg,
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleConfirmApply = () => {
    if (!autoArrangeProposal) return;
    if (applyMode === 'replace-inside' && !confirmOverwrite) return;

    const materialized = materializeAutoArrangeProposalToPages({
      proposal: autoArrangeProposal,
      project,
      photosById,
      startingPageNumber: applyMode === 'replace-inside' ? 2 : Math.max(2, pagesCount),
    });

    applyAiAutoArrangePages(
      materialized,
      applyMode,
      `AI Auto Arrange (${autoArrangeProposal.style})`
    );

    setAppliedNotice(
      applyMode === 'replace-inside'
        ? `Replaced interior pages with ${materialized.length} editable pages. Press Undo (Ctrl+Z) anytime to revert.`
        : `Appended ${materialized.length} editable pages before Back Cover. Press Undo (Ctrl+Z) anytime to revert.`
    );
    setConfirmOverwrite(false);

    recordHistory({
      actionType: 'auto-arrange-applied',
      status: 'applied',
      title: `Applied Auto-Arrange (${autoArrangeProposal.style})`,
      summary: `${applyMode === 'replace-inside' ? 'Replaced interior with' : 'Appended'} ${materialized.length} pages (${autoArrangeProposal.totalImagesPlaced} photos).`,
      meta: { mode: applyMode, pagesAdded: materialized.length },
    });
  };

  return (
    <div data-testid="ai-auto-arrange-section" className="space-y-4">
      {/* Step 1: Select Photos */}
      <div className="bg-white border border-[#E8E0D6] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-medium text-[#292826]">1. Select Library Photographs</h3>
          <span className="font-mono text-[11px] text-[#66615A]">
            {arrangeSelectedAssetIds.length} / {photos.length}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            data-testid="btn-arrange-select-all"
            onClick={() => setArrangeSelectedAssetIds(photos.map((p) => p.assetId))}
            className="px-2 py-1 border border-[#E8E0D6] text-[11px] text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
          >
            Select All ({photos.length})
          </button>
          {acceptedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setArrangeSelectedAssetIds(acceptedIds)}
              className="px-2 py-1 border border-[#8B7355] bg-[#FAF7F2] text-[11px] text-[#292826] cursor-pointer"
            >
              Use Accepted ({acceptedIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setArrangeSelectedAssetIds([])}
            className="px-2 py-1 border border-[#E8E0D6] text-[11px] text-[#66615A] cursor-pointer"
          >
            Clear
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto pt-1">
          {photos.map((photo) => {
            const active = arrangeSelectedAssetIds.includes(photo.assetId);
            return (
              <button
                key={photo.assetId}
                type="button"
                onClick={() => toggleArrangeAssetId(photo.assetId)}
                title={`${photo.fileName} (${photo.orientation})`}
                className={`relative aspect-square border overflow-hidden cursor-pointer ${
                  active ? 'border-[#292826] ring-1 ring-[#292826]' : 'border-[#E8E0D6] opacity-65 hover:opacity-100'
                }`}
              >
                <img
                  src={photo.thumbnailUrl || photo.src}
                  alt={photo.fileName}
                  className="w-full h-full object-cover"
                />
                {active && (
                  <span className="absolute top-1 right-1 w-4 h-4 bg-[#292826] text-white flex items-center justify-center">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Style & Pacing */}
      <div className="bg-white border border-[#E8E0D6] p-3.5 space-y-3">
        <div>
          <p className="text-xs font-medium text-[#292826] mb-1.5">2. Album Style</p>
          <div className="grid grid-cols-2 gap-1.5">
            {AI_ALBUM_STYLES.map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => setArrangeStyle(style)}
                className={`px-2.5 py-1.5 text-left text-[11px] border cursor-pointer ${
                  arrangeStyle === style
                    ? 'border-[#292826] bg-[#292826] text-white'
                    : 'border-[#E8E0D6] bg-white text-[#292826] hover:bg-[#F7F4EF]'
                }`}
              >
                {style}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-medium text-[#292826] mb-1.5">3. Photos Per Page</p>
          <div className="grid grid-cols-5 gap-1">
            {(['auto', 1, 2, 3, 4] as const).map((opt) => (
              <button
                key={String(opt)}
                type="button"
                onClick={() => setArrangeImagesPerPage(opt)}
                className={`py-1.5 text-[11px] border cursor-pointer ${
                  arrangeImagesPerPage === opt
                    ? 'border-[#292826] bg-[#292826] text-white'
                    : 'border-[#E8E0D6] bg-white text-[#292826] hover:bg-[#F7F4EF]'
                }`}
              >
                {opt === 'auto' ? 'AI Auto' : opt}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 pt-1">
          <button
            type="button"
            data-testid="btn-ai-propose-arrange"
            onClick={() => void handleGenerateProposal(true)}
            disabled={generating || selectedPhotos.length === 0 || serviceStatus?.configured === false}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#292826] text-white text-xs font-medium hover:bg-[#3F3D3A] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {generating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Curating Page Sequence…</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Propose Arrangement with Gemini</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="btn-manual-propose-arrange"
            onClick={() => void handleGenerateProposal(false)}
            disabled={generating || selectedPhotos.length === 0}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 border border-[#E8E0D6] bg-[#FAF7F2] text-[#292826] text-[11px] hover:border-[#292826] disabled:opacity-40 cursor-pointer"
          >
            <Wand2 className="w-3 h-3 text-[#8B7355]" />
            <span>Build Local Preset Proposal (No External AI)</span>
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="text-[11px] text-[#8F352E] bg-[#FDF4F3] border border-[#8F352E]/40 p-2.5 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Step 3: Proposed Arrangement Preview + Explicit Confirmation */}
      {autoArrangeProposal && (
        <div
          data-testid="ai-arrange-proposal-preview"
          className="bg-white border border-[#292826] p-3.5 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[#292826]">
                Proposed Arrangement · {autoArrangeProposal.pages.length} Pages
              </p>
              <p className="text-[11px] text-[#66615A] mt-0.5 leading-snug">
                {autoArrangeProposal.editorialSummary}
              </p>
            </div>
            <span className="font-mono text-[10px] uppercase text-[#8B7355] shrink-0">
              {autoArrangeProposal.style}
            </span>
          </div>

          <p className="text-[11px] text-[#66615A] bg-[#FAF7F2] border border-[#E8E0D6] p-2 leading-snug">
            {autoArrangeProposal.pacingNotes}
          </p>

          {/* Page-by-page Visual Previews using Phase 3 TemplatePageRenderer */}
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {autoArrangeProposal.pages.map((propPage, idx) => {
              const preset = getLayoutPresetById(propPage.presetId);
              const tplPage = preset ? layoutPresetToTemplatePage(preset) : null;
              const pagePhotos = propPage.assetIds
                .map((id) => photosById.get(id))
                .filter((p): p is NonNullable<typeof p> => Boolean(p));

              return (
                <div
                  key={propPage.id}
                  className="border border-[#E8E0D6] bg-[#FAF7F2] p-2.5 flex items-start gap-3"
                >
                  <div className="w-24 shrink-0 border border-[#E8E0D6] bg-white">
                    {tplPage && (
                      <TemplatePageRenderer
                        page={tplPage}
                        orientation={project.dimensions.orientation}
                        previewPhotos={pagePhotos.map((p) => p.thumbnailUrl || p.src)}
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 text-[11px]">
                    <div className="flex items-center justify-between gap-1">
                      <p className="font-medium text-[#292826] truncate">
                        {idx + 1}. {propPage.pageTitle}
                      </p>
                      <span className="font-mono text-[10px] text-[#2E6B47] shrink-0">
                        {propPage.aspectFitScore}% fit
                      </span>
                    </div>
                    <p className="font-mono text-[10px] text-[#8B7355]">
                      {propPage.presetName} · {propPage.assetIds.length}{' '}
                      {propPage.assetIds.length === 1 ? 'photo' : 'photos'}
                    </p>
                    <p className="text-[10px] text-[#66615A] mt-1 leading-snug">
                      {propPage.rationale}
                    </p>
                    {propPage.warnings.map((w, wIdx) => (
                      <p key={wIdx} className="text-[10px] text-[#8F352E] mt-0.5">
                        ! {w}
                      </p>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Explicit Confirmation Gate */}
          <div className="border-t border-[#E8E0D6] pt-3 space-y-2.5">
            <p className="text-[11px] font-medium text-[#292826]">
              Confirm How to Apply Proposal
            </p>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                type="button"
                data-testid="arrange-mode-append"
                onClick={() => {
                  setApplyMode('append-inside');
                  setConfirmOverwrite(false);
                }}
                className={`p-2 border text-left cursor-pointer ${
                  applyMode === 'append-inside'
                    ? 'border-[#292826] bg-[#FAF7F2] text-[#292826]'
                    : 'border-[#E8E0D6] text-[#66615A]'
                }`}
              >
                <p className="font-medium">Append New Pages</p>
                <p className="text-[10px] text-[#66615A]">Keeps all existing pages untouched</p>
              </button>
              <button
                type="button"
                data-testid="arrange-mode-replace"
                onClick={() => setApplyMode('replace-inside')}
                className={`p-2 border text-left cursor-pointer ${
                  applyMode === 'replace-inside'
                    ? 'border-[#8F352E] bg-[#FDF4F3] text-[#292826]'
                    : 'border-[#E8E0D6] text-[#66615A]'
                }`}
              >
                <p className="font-medium">Replace Interior Pages</p>
                <p className="text-[10px] text-[#66615A]">Keeps Front &amp; Back Covers</p>
              </button>
            </div>

            {applyMode === 'replace-inside' && (
              <label className="flex items-start gap-2 text-[11px] text-[#8F352E] bg-[#FDF4F3] border border-[#8F352E]/40 p-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmOverwrite}
                  onChange={(e) => setConfirmOverwrite(e.target.checked)}
                  className="mt-0.5 accent-[#8F352E]"
                />
                <span>
                  I confirm replacing existing interior pages with this arrangement (full Undo is
                  available).
                </span>
              </label>
            )}

            <button
              type="button"
              data-testid="btn-confirm-apply-arrange"
              onClick={handleConfirmApply}
              disabled={applyMode === 'replace-inside' && !confirmOverwrite}
              className="w-full py-2 bg-[#292826] text-white text-xs font-medium hover:bg-[#3F3D3A] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Confirm &amp; Apply {autoArrangeProposal.pages.length} Pages to Editor
            </button>
          </div>
        </div>
      )}

      {appliedNotice && (
        <div
          data-testid="ai-arrange-applied-notice"
          className="bg-[#F4F8F4] border border-[#2E6B47]/40 p-3 text-xs text-[#2E6B47] flex items-start gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{appliedNotice}</span>
        </div>
      )}
    </div>
  );
}
