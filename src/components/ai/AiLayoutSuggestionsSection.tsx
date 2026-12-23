import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Columns2,
  Loader2,
  RefreshCw,
  Sparkles,
  Undo2,
} from 'lucide-react';
import type { AlbumProject } from '../../types/album';
import {
  AI_ALBUM_STYLES,
  type AlbumContextSnapshot,
  type LayoutRecommendationItem,
} from '../../types/aiAssistant';
import { useAiAssistantStore } from '../../store/aiAssistantStore';
import { useEditorStore } from '../../store/editorStore';
import {
  mergeGeminiLayoutRankings,
  recommendLayoutsForPhotos,
} from '../../features/ai/layoutRecommender';
import { requestAiLayoutRanking } from '../../features/ai/aiApiClient';
import { layoutPresetToTemplatePage } from '../../features/templates/templateEngine';
import { TemplatePageRenderer } from '../templates/TemplatePageRenderer';

interface AiLayoutSuggestionsSectionProps {
  project: AlbumProject;
  context: AlbumContextSnapshot;
}

export function AiLayoutSuggestionsSection({
  project,
  context,
}: AiLayoutSuggestionsSectionProps) {
  const {
    serviceStatus,
    layoutStyle,
    aiLayoutRecommendations,
    setLayoutStyle,
    setAiLayoutRecommendations,
    recordHistory,
  } = useAiAssistantStore();

  const {
    activePageId,
    pages,
    history,
    requestApplyLayout,
    undo,
  } = useEditorStore();

  const [targetPhotoCount, setTargetPhotoCount] = useState<number>(
    Math.max(1, context.activePageImageCount || 2)
  );
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [loadingAi, setLoadingAi] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0];
  const activePhotoSrcs = useMemo(() => {
    const pageImgs = (activePage?.objects ?? [])
      .filter((o) => o.type === 'image' && Boolean(o.src))
      .map((o) => (o as { src: string }).src);
    if (pageImgs.length > 0) return pageImgs;
    return context.libraryPhotos.slice(0, 5).map((p) => p.thumbnailUrl || p.src);
  }, [activePage, context.libraryPhotos]);

  const deterministicRecs = useMemo(() => {
    const ratios =
      context.activePageImageAspectRatios.length > 0 &&
      targetPhotoCount === context.activePageImageCount
        ? context.activePageImageAspectRatios
        : context.libraryPhotos.slice(0, targetPhotoCount).map((p) => p.aspectRatio);

    return recommendLayoutsForPhotos({
      dimensions: project.dimensions,
      albumStyle: layoutStyle,
      photoAspectRatios: ratios,
      photoCount: targetPhotoCount,
      hasLowResPhotos: context.lowResCount > 0,
      limit: 6,
    });
  }, [
    project.dimensions,
    layoutStyle,
    targetPhotoCount,
    context.activePageImageAspectRatios,
    context.activePageImageCount,
    context.libraryPhotos,
    context.lowResCount,
  ]);

  const displayedRecs: LayoutRecommendationItem[] = useMemo(() => {
    if (!aiLayoutRecommendations || aiLayoutRecommendations.length === 0) {
      return deterministicRecs;
    }
    // Only show AI rankings if they still correspond to current candidate set
    const detIds = new Set(deterministicRecs.map((d) => d.preset.id));
    const matchesCurrent = aiLayoutRecommendations.some((a) => detIds.has(a.preset.id));
    return matchesCurrent ? aiLayoutRecommendations : deterministicRecs;
  }, [deterministicRecs, aiLayoutRecommendations]);

  const handleEnhanceWithGemini = async () => {
    setErrorMsg(null);
    setLoadingAi(true);
    try {
      const imageSummary = context.libraryPhotos.slice(0, targetPhotoCount).map((p) => ({
        orientation: p.orientation,
        aspectRatio: p.aspectRatio,
        resolutionLabel: `${p.widthPx}x${p.heightPx}px`,
      }));

      const resp = await requestAiLayoutRanking({
        albumStyle: layoutStyle,
        pageOrientation: project.dimensions.orientation,
        imageSummary,
        candidates: deterministicRecs.map((d) => ({
          presetId: d.preset.id,
          name: d.preset.name,
          group: d.preset.group,
          imageSlotCount: d.preset.imageSlotCount,
          deterministicScore: d.deterministicScore,
          description: d.preset.description,
        })),
      });

      const merged = mergeGeminiLayoutRankings(deterministicRecs, resp.recommendations);
      setAiLayoutRecommendations(merged);
      recordHistory({
        actionType: 'layout-recommended',
        status: 'generated',
        title: `AI Layout Ranking (${layoutStyle})`,
        summary: `Ranked ${merged.length} Phase 3 presets for ${targetPhotoCount} photos on ${context.activePageName}.`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch Gemini layout rationale.');
    } finally {
      setLoadingAi(false);
    }
  };

  const handleApplyRecommendation = (item: LayoutRecommendationItem) => {
    const tplPage = layoutPresetToTemplatePage(item.preset);
    requestApplyLayout(tplPage, {
      targetPageIds: activePage ? [activePage.id] : undefined,
      sourceOrientation: project.dimensions.orientation,
    });
    recordHistory({
      actionType: 'layout-applied',
      status: 'applied',
      title: `Selected Layout: ${item.preset.name}`,
      summary: `Opened Phase 3 layout confirmation for ${context.activePageName} (${item.combinedScore}% fit).`,
      meta: { presetId: item.preset.id, pageName: context.activePageName },
    });
  };

  const toggleCompare = (presetId: string) => {
    setCompareIds((prev) =>
      prev.includes(presetId)
        ? prev.filter((id) => id !== presetId)
        : [...prev.slice(-1), presetId]
    );
  };

  const comparedItems = displayedRecs.filter((r) => compareIds.includes(r.preset.id));

  return (
    <div data-testid="ai-layout-suggestions-section" className="space-y-3.5">
      {/* Controls */}
      <div className="bg-white border border-[#E8E0D6] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-medium text-[#292826]">
              Smart Layout Recommendations
            </h3>
            <p className="text-[11px] text-[#66615A] mt-0.5">
              Active target: <strong className="text-[#292826]">{context.activePageName}</strong>{' '}
              ({context.activePageImageCount} photos on page)
            </p>
          </div>

          {history.past.length > 0 && (
            <button
              type="button"
              onClick={undo}
              className="inline-flex items-center gap-1 px-2 py-1 border border-[#E8E0D6] text-[11px] text-[#292826] hover:bg-[#F7F4EF] cursor-pointer shrink-0"
            >
              <Undo2 className="w-3 h-3" />
              Undo
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <label className="block">
            <span className="text-[10px] uppercase tracking-wider text-[#66615A]">Album Style</span>
            <select
              value={layoutStyle}
              onChange={(e) => {
                setLayoutStyle(e.target.value as typeof layoutStyle);
                setAiLayoutRecommendations(null);
              }}
              className="mt-1 w-full border border-[#E8E0D6] bg-white px-2 py-1.5 text-xs text-[#292826]"
            >
              {AI_ALBUM_STYLES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[10px] uppercase tracking-wider text-[#66615A]">
              Images on Page
            </span>
            <select
              value={targetPhotoCount}
              onChange={(e) => {
                setTargetPhotoCount(Number(e.target.value));
                setAiLayoutRecommendations(null);
              }}
              className="mt-1 w-full border border-[#E8E0D6] bg-white px-2 py-1.5 text-xs text-[#292826]"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'Photograph' : 'Photographs'}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="btn-ai-enhance-layouts"
            onClick={() => void handleEnhanceWithGemini()}
            disabled={loadingAi || serviceStatus?.configured === false}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#292826] text-white text-xs font-medium hover:bg-[#3F3D3A] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {loadingAi ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Evaluating with Gemini…</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Curate &amp; Explain with Gemini</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setAiLayoutRecommendations(null)}
            title="Reset to deterministic Phase 3 layout scores"
            aria-label="Reset layout recommendations"
            className="p-2 border border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="text-[11px] text-[#8F352E] bg-[#FDF4F3] border border-[#8F352E]/40 p-2 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Side-by-Side Comparison Panel (when 2 layouts selected) */}
      {comparedItems.length === 2 && (
        <div className="bg-[#FAF7F2] border border-[#8B7355] p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-[#292826] inline-flex items-center gap-1.5">
              <Columns2 className="w-3.5 h-3.5 text-[#8B7355]" />
              Side-by-Side Comparison
            </span>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="text-[10px] underline text-[#66615A] cursor-pointer"
            >
              Close Compare
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {comparedItems.map((item) => (
              <div key={item.preset.id} className="bg-white border border-[#E8E0D6] p-2 space-y-1.5">
                <TemplatePageRenderer
                  page={layoutPresetToTemplatePage(item.preset)}
                  orientation={project.dimensions.orientation}
                  previewPhotos={activePhotoSrcs}
                />
                <p className="text-[11px] font-medium text-[#292826] truncate">
                  {item.preset.name}
                </p>
                <p className="font-mono text-[10px] text-[#2E6B47]">
                  Score {item.combinedScore}% · Fit {item.aspectFitScore}%
                </p>
                <button
                  type="button"
                  onClick={() => handleApplyRecommendation(item)}
                  className="w-full py-1 bg-[#292826] text-white text-[11px] hover:bg-[#3F3D3A] cursor-pointer"
                >
                  Apply This
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ranked Phase 3 Preset Cards */}
      <div className="space-y-2.5">
        {displayedRecs.map((item) => {
          const isCompared = compareIds.includes(item.preset.id);
          return (
            <div
              key={item.preset.id}
              data-testid={`ai-layout-rec-${item.preset.id}`}
              className="bg-white border border-[#E8E0D6] p-3 space-y-2.5"
            >
              <div className="flex items-start gap-3">
                <div className="w-28 shrink-0 border border-[#E8E0D6] bg-[#FAF7F2]">
                  <TemplatePageRenderer
                    page={layoutPresetToTemplatePage(item.preset)}
                    orientation={project.dimensions.orientation}
                    previewPhotos={activePhotoSrcs}
                  />
                </div>
                <div className="min-w-0 flex-1 text-[11px]">
                  <div className="flex items-center justify-between gap-1">
                    <p className="font-medium text-[#292826] truncate">{item.preset.name}</p>
                    <span className="font-mono text-[10px] text-[#2E6B47] shrink-0">
                      {item.combinedScore}%
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-[#8B7355] mt-0.5">
                    {item.bestForTag} · {item.orientationMatchLabel}
                    {item.source === 'gemini-enhanced' ? ' · Gemini' : ''}
                  </p>
                  <p className="text-[11px] text-[#66615A] mt-1 leading-snug">
                    {item.rationale}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#F0EAE1]">
                <button
                  type="button"
                  onClick={() => toggleCompare(item.preset.id)}
                  className={`px-2.5 py-1 border text-[11px] cursor-pointer ${
                    isCompared
                      ? 'border-[#8B7355] bg-[#FAF7F2] text-[#292826]'
                      : 'border-[#E8E0D6] text-[#66615A] hover:text-[#292826]'
                  }`}
                >
                  {isCompared ? 'Comparing' : 'Compare'}
                </button>
                <button
                  type="button"
                  data-testid={`btn-apply-ai-layout-${item.preset.id}`}
                  onClick={() => handleApplyRecommendation(item)}
                  className="px-3 py-1 bg-[#292826] text-white text-[11px] hover:bg-[#3F3D3A] cursor-pointer"
                >
                  Apply to {context.activePageName}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
