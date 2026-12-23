import type { AlbumDimensions, AlbumOrientation } from '../../types/album';
import type { AiAlbumStyle, LayoutRecommendationItem } from '../../types/aiAssistant';
import type { LayoutPresetDefinition } from '../../types/template';
import { LAYOUT_PRESETS } from '../templates/layoutPresets';
import { getPageSizePt } from '../editor/coordinates';

export interface ImageSlotProfile {
  aspectRatio: number;
  orientation: AlbumOrientation;
  slotWidthPt: number;
  slotHeightPt: number;
}

/**
 * Extracts physical slot aspect ratios for a Phase 3 LayoutPresetDefinition
 * given the album's real page dimensions (in pt).
 */
export function getPresetImageSlotProfiles(
  preset: LayoutPresetDefinition,
  dimensions: AlbumDimensions
): ImageSlotProfile[] {
  const { widthPt, heightPt } = getPageSizePt(dimensions);
  return preset.elements
    .filter((el) => el.type === 'image')
    .map((el) => {
      const slotW = Math.max(1, el.nw * widthPt);
      const slotH = Math.max(1, el.nh * heightPt);
      const ratio = slotW / slotH;
      const orientation: AlbumOrientation =
        Math.abs(ratio - 1) <= 0.12 ? 'square' : ratio > 1 ? 'landscape' : 'portrait';
      return {
        aspectRatio: Math.round(ratio * 1000) / 1000,
        orientation,
        slotWidthPt: Math.round(slotW),
        slotHeightPt: Math.round(slotH),
      };
    });
}

/**
 * Computes aspect-ratio compatibility (0..100) between a set of photo aspect ratios
 * and a layout preset's physical image frames to prevent awkward image crops.
 */
export function computeAspectFitScore(
  photoAspectRatios: number[],
  slotProfiles: ImageSlotProfile[]
): number {
  if (photoAspectRatios.length === 0 || slotProfiles.length === 0) return 75;

  const pairCount = Math.min(photoAspectRatios.length, slotProfiles.length);
  const sortedPhotos = [...photoAspectRatios].sort((a, b) => a - b);
  const sortedSlots = [...slotProfiles].map((s) => s.aspectRatio).sort((a, b) => a - b);

  let totalScore = 0;
  for (let i = 0; i < pairCount; i++) {
    const pRatio = Math.max(0.25, Math.min(4, sortedPhotos[i]));
    const sRatio = Math.max(0.25, Math.min(4, sortedSlots[i]));
    // Log-ratio distance: 0 = perfect match, ~0.7 = 2x mismatch (portrait in landscape)
    const dist = Math.abs(Math.log(pRatio / sRatio));
    const slotScore = Math.max(15, Math.round(100 * Math.exp(-dist * 1.45)));
    totalScore += slotScore;
  }

  return Math.round(totalScore / pairCount);
}

const STYLE_PREFERENCE_RULES: Record<
  AiAlbumStyle,
  { preferredGroups: string[]; preferredIds: string[]; bonusNote: string }
> = {
  Minimalist: {
    preferredGroups: ['single-image', 'two-image'],
    preferredIds: ['single-centered', 'single-offset', 'two-side-by-side', 'special-quote-photo'],
    bonusNote: 'Generous negative space and quiet gallery margins',
  },
  Editorial: {
    preferredGroups: ['single-image', 'two-image', 'three-image'],
    preferredIds: ['single-offset', 'two-asymmetric', 'three-editorial', 'three-triptych'],
    bonusNote: 'Asymmetrical editorial tension with balanced captions',
  },
  Luxury: {
    preferredGroups: ['single-image', 'two-image', 'three-image'],
    preferredIds: ['single-full-page', 'single-centered', 'single-portrait-frame', 'two-side-by-side'],
    bonusNote: 'Museum-grade matte borders and unhurried hero framing',
  },
  Documentary: {
    preferredGroups: ['two-image', 'three-image', 'four-image', 'multi-image'],
    preferredIds: ['three-triptych', 'three-story-grid', 'four-equal-grid', 'multi-5-story'],
    bonusNote: 'Sequential narrative pacing for candid story beats',
  },
  Classic: {
    preferredGroups: ['single-image', 'two-image', 'three-image', 'four-image'],
    preferredIds: ['single-centered', 'two-side-by-side', 'two-vertical-stack', 'four-equal-grid'],
    bonusNote: 'Timeless symmetrical balance and traditional borders',
  },
  Modern: {
    preferredGroups: ['single-image', 'two-image', 'three-image', 'four-image'],
    preferredIds: ['single-full-page', 'two-asymmetric', 'three-hero-two', 'four-magazine'],
    bonusNote: 'Clean geometric grids and contemporary rhythm',
  },
  Creative: {
    preferredGroups: ['three-image', 'four-image', 'multi-image', 'special'],
    preferredIds: ['three-editorial', 'four-asymmetric', 'multi-5-collage', 'special-feature-story'],
    bonusNote: 'Dynamic multi-scale framing and expressive pacing',
  },
};

/**
 * Reuses the Phase 3 LAYOUT_PRESETS library (27 presets) to compute deterministic,
 * print-safe layout recommendations based on image count, orientation, aspect ratio,
 * resolution, page dimensions, and selected album style.
 */
export function recommendLayoutsForPhotos(params: {
  dimensions: AlbumDimensions;
  albumStyle: AiAlbumStyle;
  photoAspectRatios: number[];
  photoCount?: number;
  hasLowResPhotos?: boolean;
  includeTextFriendly?: boolean;
  limit?: number;
}): LayoutRecommendationItem[] {
  const {
    dimensions,
    albumStyle,
    photoAspectRatios,
    hasLowResPhotos = false,
    includeTextFriendly = false,
    limit = 6,
  } = params;

  const targetCount = Math.max(1, params.photoCount ?? photoAspectRatios.length);
  const styleRule = STYLE_PREFERENCE_RULES[albumStyle] ?? STYLE_PREFERENCE_RULES.Editorial;

  const scored: LayoutRecommendationItem[] = LAYOUT_PRESETS.filter(
    (preset) => preset.imageSlotCount > 0
  ).map((preset) => {
    const slots = getPresetImageSlotProfiles(preset, dimensions);
    const slotCount = preset.imageSlotCount;

    // 1. Image count match (heavily weighted to avoid empty frames or dropped photos)
    const countDiff = Math.abs(slotCount - targetCount);
    let countScore = countDiff === 0 ? 100 : countDiff === 1 ? 74 : Math.max(20, 65 - countDiff * 18);

    // 2. Aspect ratio fit (prevents portrait-in-wide-landscape awkward crops)
    const effectiveRatios =
      photoAspectRatios.length > 0
        ? photoAspectRatios
        : Array.from({ length: targetCount }, () =>
            dimensions.orientation === 'portrait' ? 0.75 : dimensions.orientation === 'square' ? 1 : 1.33
          );
    const aspectFitScore = computeAspectFitScore(effectiveRatios, slots);

    // 3. Resolution safety: low-res photos shouldn't be stretched into giant full-bleed single plates
    let resolutionScore = 90;
    if (hasLowResPhotos) {
      const maxSlotArea = Math.max(...preset.elements.filter((e) => e.type === 'image').map((e) => e.nw * e.nh));
      if (maxSlotArea > 0.7) {
        resolutionScore = 45;
      } else if (maxSlotArea <= 0.35) {
        resolutionScore = 98;
      }
    }

    // 4. Album style alignment
    let styleScore = 72;
    if (styleRule.preferredIds.includes(preset.id)) {
      styleScore = 98;
    } else if (styleRule.preferredGroups.includes(preset.group)) {
      styleScore = 86;
    }

    // 5. Text-caption balance if requested
    const hasTextEl = preset.elements.some((e) => e.type === 'text');
    const textBonus = includeTextFriendly && hasTextEl ? 6 : 0;

    // Penalize severe mismatch if single-image requested vs 5+ collage
    if (targetCount === 1 && slotCount > 2) countScore = 15;

    const deterministicScore = Math.min(
      100,
      Math.round(
        countScore * 0.4 +
          aspectFitScore * 0.32 +
          styleScore * 0.18 +
          resolutionScore * 0.1 +
          textBonus
      )
    );

    const orientationSummary =
      aspectFitScore >= 85
        ? 'Exact orientation match'
        : aspectFitScore >= 68
        ? 'Balanced crop fit'
        : 'Moderate crop adaptation';

    const rationale =
      countDiff === 0
        ? `Matches ${targetCount} ${targetCount === 1 ? 'photograph' : 'photographs'} with ${orientationSummary.toLowerCase()} (${aspectFitScore}% aspect fit). ${styleRule.bonusNote}.`
        : `${slotCount}-frame layout (${orientationSummary.toLowerCase()}, ${aspectFitScore}% aspect fit) suited for ${albumStyle.toLowerCase()} pacing.`;

    return {
      preset,
      deterministicScore,
      combinedScore: deterministicScore,
      aspectFitScore,
      orientationMatchLabel: orientationSummary,
      rationale,
      bestForTag:
        countDiff === 0 && aspectFitScore >= 82
          ? 'Best Fit'
          : styleRule.preferredIds.includes(preset.id)
          ? `${albumStyle} Pick`
          : `${slotCount} ${slotCount === 1 ? 'Frame' : 'Frames'}`,
      source: 'layout-engine',
    };
  });

  return scored
    .sort((a, b) => b.combinedScore - a.combinedScore || b.aspectFitScore - a.aspectFitScore)
    .slice(0, limit);
}

/**
 * Merges Gemini editorial rankings into deterministic Phase 3 recommendations.
 */
export function mergeGeminiLayoutRankings(
  deterministic: LayoutRecommendationItem[],
  aiRankings: Array<{
    presetId: string;
    editorialScore: number;
    rationale: string;
    bestForTag: string;
  }>
): LayoutRecommendationItem[] {
  const aiMap = new Map(aiRankings.map((r) => [r.presetId, r]));
  return deterministic
    .map((item) => {
      const ai = aiMap.get(item.preset.id);
      if (!ai) return item;
      return {
        ...item,
        aiScore: ai.editorialScore,
        combinedScore: Math.round(item.deterministicScore * 0.55 + ai.editorialScore * 0.45),
        rationale: ai.rationale || item.rationale,
        bestForTag: ai.bestForTag || item.bestForTag,
        source: 'gemini-enhanced' as const,
      };
    })
    .sort((a, b) => b.combinedScore - a.combinedScore);
}
