import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Award,
  BookOpen,
  Calendar,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AlbumContextSnapshot, StorytellingPlan } from '../../types/aiAssistant';
import { useAiAssistantStore } from '../../store/aiAssistantStore';
import { requestAiStorytellingPlan } from '../../features/ai/aiApiClient';
import {
  SUGGESTED_STARTER_CHAPTERS,
  buildManualChaptersFromPhotos,
  computeChapterDateRangeLabel,
} from '../../features/ai/storytellingEngine';

interface AiStorytellingSectionProps {
  context: AlbumContextSnapshot;
  onSendChapterToArrange: (assetIds: string[]) => void;
}

export function AiStorytellingSection({
  context,
  onSendChapterToArrange,
}: AiStorytellingSectionProps) {
  const {
    serviceStatus,
    analysisByAssetId,
    storyUserContext,
    storyChapterNames,
    storyUseChronological,
    storyPlan,
    setStoryUserContext,
    setStoryChapterNames,
    setStoryUseChronological,
    setStoryPlan,
    updateStoryChapter,
    addCustomStoryChapter,
    removeStoryChapter,
    moveStoryChapter,
    recordHistory,
  } = useAiAssistantStore();

  const [newChapterInput, setNewChapterInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const photosById = useMemo(
    () => new Map(context.libraryPhotos.map((p) => [p.assetId, p])),
    [context.libraryPhotos]
  );

  const handleAddChapterName = () => {
    const trimmed = newChapterInput.trim();
    if (!trimmed) return;
    addCustomStoryChapter(trimmed);
    setNewChapterInput('');
  };

  const handleTogglePresetChapter = (name: string) => {
    if (storyChapterNames.includes(name)) {
      setStoryChapterNames(storyChapterNames.filter((n) => n !== name));
    } else {
      setStoryChapterNames([...storyChapterNames, name]);
    }
  };

  const handleBuildWithGemini = async () => {
    setErrorMsg(null);
    if (context.libraryPhotos.length === 0) {
      setErrorMsg('Upload photographs to your album library first.');
      return;
    }

    setLoading(true);
    try {
      const resp = await requestAiStorytellingPlan({
        albumTitle: context.title,
        albumCategory: context.category,
        userContext: storyUserContext,
        preferredChapters: storyChapterNames,
        useChronologicalOrder: storyUseChronological,
        photos: context.libraryPhotos,
        analysisByAssetId,
      });

      const chapters = resp.chapters
        .map((ch, idx) => {
          const validAssetIds = ch.assetIds.filter((id) => photosById.has(id));
          return {
            id: `chapter_ai_${idx + 1}_${Date.now().toString(36)}`,
            title: ch.title.trim() || `Chapter ${idx + 1}`,
            assetIds: validAssetIds,
            heroAssetId:
              ch.heroAssetId && validAssetIds.includes(ch.heroAssetId)
                ? ch.heroAssetId
                : validAssetIds[0] ?? null,
            pacingNote: ch.pacingNote || 'Balanced editorial rhythm.',
            dateRangeLabel: computeChapterDateRangeLabel(validAssetIds, photosById),
          };
        })
        .filter((ch) => ch.assetIds.length > 0);

      const plan: StorytellingPlan = {
        id: `story_${Date.now().toString(36)}`,
        createdAt: new Date().toISOString(),
        model: resp.model,
        narrativeArc: resp.narrativeArc,
        openingSuggestion: resp.openingSuggestion,
        closingSuggestion: resp.closingSuggestion,
        missingContextPrompt: resp.missingContextPrompt,
        usedChronologicalOrder: storyUseChronological && context.reliableDateCount > 0,
        reliableDateCount: context.reliableDateCount,
        chapters,
      };

      setStoryPlan(plan);
      recordHistory({
        actionType: 'story-plan-generated',
        status: 'generated',
        title: `Storytelling Plan (${chapters.length} Chapters)`,
        summary: `Structured ${context.libraryPhotos.length} photos into ${chapters.length} chapters with Gemini (${resp.model}).`,
        meta: { chapterCount: chapters.length, source: 'gemini' },
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate storytelling plan right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleBuildLocalChapters = () => {
    setErrorMsg(null);
    if (context.libraryPhotos.length === 0) {
      setErrorMsg('Upload photographs to your album library first.');
      return;
    }

    const chapters = buildManualChaptersFromPhotos({
      photos: context.libraryPhotos,
      chapterNames: storyChapterNames,
      analysisByAssetId,
      useChronologicalOrder: storyUseChronological,
    });

    const plan: StorytellingPlan = {
      id: `story_local_${Date.now().toString(36)}`,
      createdAt: new Date().toISOString(),
      narrativeArc:
        context.reliableDateCount > 0 && storyUseChronological
          ? `Manual local chapter flow ordered by ${context.reliableDateCount} verified EXIF timestamps across ${chapters.length} chapters.`
          : `Manual local chapter outline grouping ${context.libraryPhotos.length} photographs across ${chapters.length} customizable chapters.`,
      openingSuggestion:
        'Open with an unhurried full-bleed or minimal single-plate hero frame to establish atmosphere.',
      closingSuggestion:
        'Close with a quiet portrait or detail frame balanced by generous editorial whitespace.',
      missingContextPrompt:
        context.reliableDateCount === 0
          ? 'No verified EXIF capture timestamps were found in these photographs. Add custom chapter titles or reorder manually as desired.'
          : '',
      usedChronologicalOrder: storyUseChronological && context.reliableDateCount > 0,
      reliableDateCount: context.reliableDateCount,
      chapters,
    };

    setStoryPlan(plan);
    recordHistory({
      actionType: 'story-plan-generated',
      status: 'generated',
      title: `Local Chapter Outline (${chapters.length} Chapters)`,
      summary: `Organized ${context.libraryPhotos.length} photos into ${chapters.length} local chapters without external AI.`,
      meta: { chapterCount: chapters.length, source: 'local' },
    });
  };

  const handleSendAllToArrange = () => {
    if (!storyPlan) return;
    const orderedIds = storyPlan.chapters.flatMap((c) => c.assetIds);
    const unique = Array.from(new Set(orderedIds));
    if (unique.length > 0) {
      onSendChapterToArrange(unique);
    }
  };

  return (
    <div data-testid="ai-storytelling-section" className="space-y-3.5">
      {/* Chapter Configuration */}
      <div className="bg-white border border-[#E8E0D6] p-3.5 space-y-3">
        <div>
          <h3 className="text-xs font-medium text-[#292826]">
            Storytelling &amp; Chapter Builder
          </h3>
          <p className="text-[11px] text-[#66615A] mt-0.5 leading-relaxed">
            Define custom chapters and sequence pacing. LEQIR ALBUM never invents names, dates,
            locations, or events that you have not provided.
          </p>
        </div>

        {/* Custom Chapter Input */}
        <div className="space-y-2">
          <p className="text-[10px] uppercase tracking-wider text-[#66615A]">
            Custom Chapters ({storyChapterNames.length})
          </p>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              data-testid="input-custom-chapter"
              value={newChapterInput}
              onChange={(e) => setNewChapterInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddChapterName();
                }
              }}
              placeholder="Add custom chapter (e.g., Akad Nikah, Kyoto Morning)…"
              maxLength={60}
              className="flex-1 border border-[#E8E0D6] bg-white px-2.5 py-1.5 text-xs text-[#292826] placeholder:text-[#9A948C] focus:border-[#292826] outline-none"
            />
            <button
              type="button"
              data-testid="btn-add-custom-chapter"
              onClick={handleAddChapterName}
              disabled={!newChapterInput.trim()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#292826] text-white text-xs hover:bg-[#3F3D3A] disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>

          {/* Active Chapter Tags */}
          <div className="flex flex-wrap gap-1.5">
            {storyChapterNames.map((name) => (
              <span
                key={name}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#FAF7F2] border border-[#E8E0D6] text-[11px] text-[#292826]"
              >
                {name}
                <button
                  type="button"
                  onClick={() => handleTogglePresetChapter(name)}
                  aria-label={`Remove chapter ${name}`}
                  className="text-[#66615A] hover:text-[#8F352E] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>

          {/* Optional Starter Chapter Suggestions */}
          <div className="pt-1">
            <p className="text-[10px] text-[#66615A] mb-1">Starter examples (optional):</p>
            <div className="flex flex-wrap gap-1">
              {SUGGESTED_STARTER_CHAPTERS.filter((s) => !storyChapterNames.includes(s)).map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleTogglePresetChapter(preset)}
                    className="px-2 py-0.5 border border-dashed border-[#D5CBC0] text-[10px] text-[#66615A] hover:border-[#292826] hover:text-[#292826] cursor-pointer"
                  >
                    + {preset}
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {/* Optional User Factual Context */}
        <label className="block">
          <span className="text-[10px] uppercase tracking-wider text-[#66615A]">
            Optional Event Notes (Only facts you want referenced)
          </span>
          <textarea
            rows={2}
            data-testid="textarea-story-context"
            value={storyUserContext}
            onChange={(e) => setStoryUserContext(e.target.value)}
            placeholder="Optional: e.g. Intimate garden reception, soft morning light, documentary pace…"
            maxLength={500}
            className="mt-1 w-full border border-[#E8E0D6] bg-white px-2.5 py-1.5 text-xs text-[#292826] placeholder:text-[#9A948C] focus:border-[#292826] outline-none resize-none"
          />
        </label>

        {/* Honest EXIF Chronological Ordering Toggle */}
        <label className="flex items-start gap-2 text-[11px] text-[#292826] cursor-pointer bg-[#FAF7F2] border border-[#E8E0D6] p-2.5">
          <input
            type="checkbox"
            checked={storyUseChronological}
            onChange={(e) => setStoryUseChronological(e.target.checked)}
            className="mt-0.5 accent-[#292826]"
          />
          <div>
            <span className="font-medium">Prefer verified EXIF chronological order</span>
            <p className="text-[10px] text-[#66615A] mt-0.5">
              {context.reliableDateCount > 0
                ? `${context.reliableDateCount} of ${context.libraryPhotos.length} photos contain verified EXIF capture timestamps.`
                : 'No verified EXIF capture timestamps detected — photos will keep visual & manual order without fabricated dates.'}
            </p>
          </div>
        </label>

        {/* Actions */}
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            data-testid="btn-ai-build-story"
            onClick={() => void handleBuildWithGemini()}
            disabled={loading || serviceStatus?.configured === false || context.libraryPhotos.length === 0}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#292826] text-white text-xs font-medium hover:bg-[#3F3D3A] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Structuring Chapters with Gemini…</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Build Story Plan with Gemini</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="btn-local-build-story"
            onClick={handleBuildLocalChapters}
            disabled={loading || context.libraryPhotos.length === 0}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 border border-[#E8E0D6] bg-white text-[11px] text-[#292826] hover:border-[#292826] disabled:opacity-40 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Build Local Chapter Outline (No AI)</span>
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="text-[11px] text-[#8F352E] bg-[#FDF4F3] border border-[#8F352E]/40 p-2 flex items-start gap-1.5"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Generated / Editable Story Plan */}
      {storyPlan && (
        <div data-testid="story-plan-result" className="space-y-3">
          {/* Narrative Arc Overview */}
          <div className="bg-[#FAF7F2] border border-[#8B7355]/50 p-3.5 space-y-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="uppercase tracking-[0.14em] text-[10px] font-medium text-[#8B7355]">
                Editorial Narrative Arc {storyPlan.model ? `· ${storyPlan.model}` : '· Local'}
              </span>
              <button
                type="button"
                data-testid="btn-send-story-to-arrange"
                onClick={handleSendAllToArrange}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#292826] text-white text-[10px] hover:bg-[#3F3D3A] cursor-pointer"
              >
                <span>Arrange in Sequence</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <p className="text-[#292826] leading-relaxed">{storyPlan.narrativeArc}</p>
            <div className="grid grid-cols-1 gap-1.5 pt-1 border-t border-[#E8E0D6] text-[11px]">
              <p className="text-[#66615A]">
                <strong className="text-[#292826]">Opening:</strong> {storyPlan.openingSuggestion}
              </p>
              <p className="text-[#66615A]">
                <strong className="text-[#292826]">Closing:</strong> {storyPlan.closingSuggestion}
              </p>
              {storyPlan.missingContextPrompt && (
                <p className="text-[#8B7355] italic">{storyPlan.missingContextPrompt}</p>
              )}
            </div>
          </div>

          {/* Editable Chapter Cards */}
          <div className="space-y-2">
            {storyPlan.chapters.map((chapter, idx) => {
              const heroPhoto = chapter.heroAssetId ? photosById.get(chapter.heroAssetId) : null;
              return (
                <div
                  key={chapter.id}
                  data-testid={`story-chapter-card-${idx}`}
                  className="bg-white border border-[#E8E0D6] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <span className="font-mono text-[10px] text-[#8B7355] shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <input
                        type="text"
                        value={chapter.title}
                        onChange={(e) =>
                          updateStoryChapter(chapter.id, { title: e.target.value })
                        }
                        aria-label={`Chapter ${idx + 1} title`}
                        className="font-serif text-sm text-[#292826] bg-transparent border-b border-transparent hover:border-[#E8E0D6] focus:border-[#292826] outline-none flex-1 min-w-0"
                      />
                    </div>
                    <div className="inline-flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveStoryChapter(chapter.id, 'up')}
                        disabled={idx === 0}
                        aria-label="Move chapter up"
                        className="p-1 text-[#66615A] hover:text-[#292826] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStoryChapter(chapter.id, 'down')}
                        disabled={idx === storyPlan.chapters.length - 1}
                        aria-label="Move chapter down"
                        className="p-1 text-[#66615A] hover:text-[#292826] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeStoryChapter(chapter.id)}
                        aria-label="Remove chapter"
                        className="p-1 text-[#66615A] hover:text-[#8F352E] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {chapter.dateRangeLabel && (
                    <p className="inline-flex items-center gap-1 font-mono text-[10px] text-[#66615A]">
                      <Calendar className="w-3 h-3 text-[#8B7355]" />
                      {chapter.dateRangeLabel}
                    </p>
                  )}

                  <p className="text-[11px] text-[#66615A] leading-snug">{chapter.pacingNote}</p>

                  {/* Thumbnails Strip */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {chapter.assetIds.map((assetId) => {
                      const p = photosById.get(assetId);
                      if (!p) return null;
                      const isHero = assetId === chapter.heroAssetId;
                      return (
                        <button
                          key={assetId}
                          type="button"
                          onClick={() => updateStoryChapter(chapter.id, { heroAssetId: assetId })}
                          title={`${p.fileName} — click to set as chapter hero`}
                          className={`relative w-12 h-12 shrink-0 border overflow-hidden cursor-pointer ${
                            isHero ? 'border-[#8B7355] ring-1 ring-[#8B7355]' : 'border-[#E8E0D6]'
                          }`}
                        >
                          <img
                            src={p.thumbnailUrl || p.src}
                            alt={p.fileName}
                            className="w-full h-full object-cover"
                          />
                          {isHero && (
                            <span className="absolute top-0.5 left-0.5 bg-[#292826]/85 text-[#E8C98F] p-0.5">
                              <Award className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-[#F0EAE1] text-[10px] text-[#66615A]">
                    <span>
                      {chapter.assetIds.length} photos
                      {heroPhoto ? ` · Hero: ${heroPhoto.fileName}` : ''}
                    </span>
                    {chapter.assetIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onSendChapterToArrange(chapter.assetIds)}
                        className="text-[#292826] underline underline-offset-2 hover:opacity-75 cursor-pointer"
                      >
                        Arrange Chapter
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
