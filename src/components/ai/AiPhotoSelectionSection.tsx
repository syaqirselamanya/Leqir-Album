import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckSquare,
  Loader2,
  RefreshCw,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { AlbumContextSnapshot } from '../../types/aiAssistant';
import { useAiAssistantStore } from '../../store/aiAssistantStore';
import { requestAiPhotoAnalysis } from '../../features/ai/aiApiClient';

interface AiPhotoSelectionSectionProps {
  context: AlbumContextSnapshot;
  onProceedToArrange: (assetIds: string[]) => void;
}

export function AiPhotoSelectionSection({
  context,
  onProceedToArrange,
}: AiPhotoSelectionSectionProps) {
  const {
    serviceStatus,
    privacyConsentAccepted,
    setPrivacyConsentAccepted,
    selectedAssetIdsForAnalysis,
    toggleAssetForAnalysis,
    setSelectedAssetsForAnalysis,
    analysisByAssetId,
    storeAnalysisResults,
    decisionByAssetId,
    setPhotoDecision,
    recordHistory,
  } = useAiAssistantStore();

  const [filterMode, setFilterMode] = useState<'all' | 'heroes' | 'duplicates' | 'low-res' | 'accepted'>('all');
  const [analyzing, setAnalyzing] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastBatchNote, setLastBatchNote] = useState<string | null>(null);

  const photos = context.libraryPhotos;

  const filteredPhotos = useMemo(() => {
    return photos.filter((p) => {
      const analysis = analysisByAssetId[p.assetId];
      const decision = decisionByAssetId[p.assetId] ?? 'pending';
      if (filterMode === 'heroes') return Boolean(analysis?.isHeroCandidate);
      if (filterMode === 'duplicates') {
        return Boolean(p.duplicateGroupId || analysis?.recommendation === 'alternate-similar');
      }
      if (filterMode === 'low-res') {
        return (
          p.resolutionTier === 'low' ||
          analysis?.qualityAssessment === 'blurry' ||
          analysis?.qualityAssessment === 'low-resolution'
        );
      }
      if (filterMode === 'accepted') return decision === 'accepted';
      return true;
    });
  }, [photos, filterMode, analysisByAssetId, decisionByAssetId]);

  const acceptedIds = useMemo(
    () => photos.filter((p) => decisionByAssetId[p.assetId] === 'accepted').map((p) => p.assetId),
    [photos, decisionByAssetId]
  );

  const handleSelectAll = () => {
    setSelectedAssetsForAnalysis(photos.slice(0, 16).map((p) => p.assetId));
  };

  const handleAnalyzeSelected = async (forceRefresh = false) => {
    setErrorMsg(null);
    setLastBatchNote(null);

    if (selectedAssetIdsForAnalysis.length === 0) {
      setErrorMsg('Select one or more photographs below before running AI analysis.');
      return;
    }
    if (!privacyConsentAccepted) {
      setErrorMsg('Please confirm the privacy consent checkbox before sending selected thumbnails to Gemini.');
      return;
    }

    const targets = photos.filter((p) => selectedAssetIdsForAnalysis.includes(p.assetId)).slice(0, 16);
    setAnalyzing(true);
    setProgressMsg(`Starting visual analysis for ${targets.length} selected photographs…`);

    try {
      const response = await requestAiPhotoAnalysis({
        context,
        photos: targets,
        forceRefresh,
        onProgress: (msg) => setProgressMsg(msg),
      });

      const cacheKeysByAssetId: Record<string, string> = {};
      targets.forEach((t) => {
        cacheKeysByAssetId[t.assetId] = t.cacheKey;
      });

      storeAnalysisResults(response.results, cacheKeysByAssetId);

      const heroCount = response.results.filter((r) => r.isHeroCandidate).length;
      setLastBatchNote(
        `Analyzed ${response.results.length} photos (${response.freshCount} fresh via ${response.model}, ${response.cachedCount} cached) · ${heroCount} hero candidates identified.`
      );

      recordHistory({
        actionType: 'photo-analysis',
        status: 'generated',
        title: `Analyzed ${response.results.length} Photographs`,
        summary: `${heroCount} hero candidates, ${response.cachedCount} cached, model ${response.model}.`,
        meta: { count: response.results.length, heroCount },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Photo analysis failed.';
      setErrorMsg(msg);
      recordHistory({
        actionType: 'photo-analysis',
        status: 'error',
        title: 'Photo Analysis Failed',
        summary: msg,
      });
    } finally {
      setAnalyzing(false);
      setProgressMsg('');
    }
  };

  return (
    <div data-testid="ai-photo-selection-section" className="space-y-3.5">
      {/* Privacy & Selection Action Box */}
      <div className="bg-white border border-[#E8E0D6] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-medium text-[#292826]">
              Select Photographs for Gemini Vision Review
            </h3>
            <p className="text-[11px] text-[#66615A] mt-0.5">
              Originals are never modified or deleted. Max 16 photos per visual analysis batch.
            </p>
          </div>
          <span className="font-mono text-[11px] text-[#292826] shrink-0">
            {selectedAssetIdsForAnalysis.length} selected
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleSelectAll}
            className="px-2 py-1 border border-[#E8E0D6] text-[11px] text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
          >
            Select Up to 16
          </button>
          <button
            type="button"
            onClick={() => setSelectedAssetsForAnalysis([])}
            className="px-2 py-1 border border-[#E8E0D6] text-[11px] text-[#66615A] hover:text-[#292826] cursor-pointer"
          >
            Clear Selection
          </button>
          {acceptedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onProceedToArrange(acceptedIds)}
              className="ml-auto px-2.5 py-1 border border-[#8B7355] text-[11px] text-[#292826] bg-[#FAF7F2] hover:bg-[#EFE8DC] cursor-pointer"
            >
              Arrange {acceptedIds.length} Accepted →
            </button>
          )}
        </div>

        {!privacyConsentAccepted && (
          <label className="flex items-start gap-2 bg-[#FAF7F2] border border-[#8B7355]/40 p-2 text-[11px] text-[#292826] cursor-pointer">
            <input
              type="checkbox"
              checked={privacyConsentAccepted}
              onChange={(e) => setPrivacyConsentAccepted(e.target.checked)}
              className="mt-0.5 accent-[#292826]"
            />
            <span>
              Allow sending compact thumbnails of only my selected photos to Google Gemini for
              visual quality &amp; hero analysis.
            </span>
          </label>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="btn-ai-analyze-photos"
            onClick={() => void handleAnalyzeSelected(false)}
            disabled={analyzing || selectedAssetIdsForAnalysis.length === 0 || serviceStatus?.configured === false}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#292826] text-white text-xs font-medium hover:bg-[#3F3D3A] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {analyzing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Analyzing…</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Analyze Selected ({selectedAssetIdsForAnalysis.length})</span>
              </>
            )}
          </button>

          {Object.keys(analysisByAssetId).length > 0 && (
            <button
              type="button"
              onClick={() => void handleAnalyzeSelected(true)}
              disabled={analyzing || selectedAssetIdsForAnalysis.length === 0}
              title="Re-analyze selected photos bypassing cache"
              aria-label="Re-analyze selected photos"
              className="p-2 border border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {analyzing && progressMsg && (
          <p className="text-[11px] text-[#8B7355]">{progressMsg}</p>
        )}
        {lastBatchNote && (
          <p data-testid="ai-analysis-summary" className="text-[11px] text-[#2E6B47] bg-[#F4F8F4] border border-[#2E6B47]/30 px-2.5 py-1.5">
            {lastBatchNote}
          </p>
        )}
        {errorMsg && (
          <div role="alert" className="text-[11px] text-[#8F352E] bg-[#FDF4F3] border border-[#8F352E]/40 px-2.5 py-2 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-1 text-[11px]">
        {(
          [
            ['all', `All (${photos.length})`],
            ['heroes', 'Heroes'],
            ['duplicates', 'Duplicates / Similar'],
            ['low-res', 'Quality Alerts'],
            ['accepted', `Accepted (${acceptedIds.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilterMode(id)}
            className={`px-2 py-1 border cursor-pointer ${
              filterMode === id
                ? 'border-[#292826] bg-[#292826] text-white'
                : 'border-[#E8E0D6] bg-white text-[#66615A] hover:text-[#292826]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Photo Review Cards */}
      {filteredPhotos.length === 0 ? (
        <div className="bg-white border border-[#E8E0D6] p-6 text-center text-xs text-[#66615A]">
          No photographs match this filter. Upload photos in the left library or switch filter.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredPhotos.map((photo) => {
            const selected = selectedAssetIdsForAnalysis.includes(photo.assetId);
            const analysis = analysisByAssetId[photo.assetId];
            const decision = decisionByAssetId[photo.assetId] ?? 'pending';

            return (
              <div
                key={photo.assetId}
                data-testid={`ai-photo-card-${photo.assetId}`}
                className={`bg-white border p-2.5 space-y-2 ${
                  selected ? 'border-[#292826]' : 'border-[#E8E0D6]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    aria-label={selected ? `Deselect ${photo.fileName}` : `Select ${photo.fileName}`}
                    onClick={() => toggleAssetForAnalysis(photo.assetId)}
                    className="mt-0.5 text-[#292826] cursor-pointer shrink-0"
                  >
                    {selected ? (
                      <CheckSquare className="w-4 h-4" />
                    ) : (
                      <Square className="w-4 h-4 text-[#A9A39B]" />
                    )}
                  </button>

                  <img
                    src={photo.thumbnailUrl || photo.src}
                    alt={photo.fileName}
                    className="w-14 h-14 object-cover bg-[#F7F4EF] border border-[#E8E0D6] shrink-0"
                  />

                  <div className="min-w-0 flex-1 text-[11px]">
                    <div className="flex items-center justify-between gap-1.5">
                      <p className="font-medium text-[#292826] truncate">{photo.fileName}</p>
                      <span className="font-mono text-[10px] uppercase text-[#66615A] shrink-0">
                        {photo.orientation}
                      </span>
                    </div>
                    <p className="font-mono text-[10px] text-[#66615A] mt-0.5">
                      {photo.widthPx}×{photo.heightPx}px ·{' '}
                      {photo.resolutionTier === 'low' ? (
                        <span className="text-[#8F352E] font-medium">Low Print Res</span>
                      ) : photo.resolutionTier === 'excellent' ? (
                        <span className="text-[#2E6B47]">300 DPI Ready</span>
                      ) : (
                        <span>Good Res</span>
                      )}
                      {photo.duplicateGroupId && (
                        <span className="text-[#8B7355]">
                          {' '}
                          · {photo.duplicateKind === 'exact' ? 'Exact Duplicate' : 'Similar Photo'}
                        </span>
                      )}
                    </p>

                    {analysis ? (
                      <div className="mt-1.5 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                          {analysis.isHeroCandidate && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-[#FAF7F2] border border-[#8B7355] text-[#292826]">
                              <Award className="w-2.5 h-2.5 text-[#8B7355]" />
                              HERO {analysis.heroScore}
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 bg-[#F7F4EF] text-[#292826]">
                            {analysis.visualCategory}
                          </span>
                          <span className="px-1.5 py-0.5 bg-[#F7F4EF] text-[#66615A]">
                            Ch: {analysis.suggestedChapter}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 ${
                              analysis.qualityAssessment === 'sharp'
                                ? 'bg-[#F4F8F4] text-[#2E6B47]'
                                : 'bg-[#FDF4F3] text-[#8F352E]'
                            }`}
                          >
                            {analysis.qualityAssessment}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#292826] leading-snug">
                          {analysis.visualSummary}
                        </p>
                        <p className="text-[10px] text-[#66615A] leading-snug">
                          {analysis.rationale}
                        </p>
                      </div>
                    ) : (
                      <p className="text-[10px] text-[#A9A39B] mt-1">
                        Not analyzed yet — select and click Analyze Selected.
                      </p>
                    )}
                  </div>
                </div>

                {/* Accept / Reject Controls */}
                <div className="flex items-center justify-between border-t border-[#F0EAE1] pt-2 text-[11px]">
                  <span className="text-[10px] uppercase tracking-wider text-[#66615A]">
                    Status:{' '}
                    <strong
                      className={
                        decision === 'accepted'
                          ? 'text-[#2E6B47]'
                          : decision === 'rejected'
                          ? 'text-[#8F352E]'
                          : 'text-[#66615A]'
                      }
                    >
                      {decision}
                    </strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPhotoDecision(photo.assetId, 'accepted', photo.fileName)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 border text-[11px] cursor-pointer ${
                        decision === 'accepted'
                          ? 'border-[#2E6B47] bg-[#2E6B47] text-white'
                          : 'border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF]'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoDecision(photo.assetId, 'rejected', photo.fileName)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 border text-[11px] cursor-pointer ${
                        decision === 'rejected'
                          ? 'border-[#8F352E] bg-[#8F352E] text-white'
                          : 'border-[#E8E0D6] text-[#66615A] hover:bg-[#F7F4EF]'
                      }`}
                    >
                      <X className="w-3 h-3" />
                      Reject
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
