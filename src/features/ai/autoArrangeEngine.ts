import type { AlbumDimensions, AlbumPage, AlbumProject } from '../../types/album';
import type {
  AiAlbumStyle,
  AlbumPhotoSummary,
  AutoArrangeProposal,
  AutoArrangeProposedPage,
  PhotoAnalysisResult,
} from '../../types/aiAssistant';
import { getLayoutPresetById, LAYOUT_PRESETS } from '../templates/layoutPresets';
import {
  layoutPresetToTemplatePage,
  materializeLayoutToCanvasObjects,
} from '../templates/templateEngine';
import {
  computeAspectFitScore,
  getPresetImageSlotProfiles,
  recommendLayoutsForPhotos,
} from './layoutRecommender';

/**
 * Builds a structured, print-safe Auto-Arrange proposal from either Gemini's page sequencing
 * response or deterministic visual-rhythm grouping (when manual/offline fallback is requested).
 * Always uses real Phase 3 LAYOUT_PRESETS and validates aspect fit and bleed/safe compliance.
 */
export function buildAutoArrangeProposalFromAiPages(params: {
  style: AiAlbumStyle;
  imagesPerPage: 'auto' | 1 | 2 | 3 | 4;
  dimensions: AlbumDimensions;
  photos: AlbumPhotoSummary[];
  aiResponse: {
    model?: string;
    editorialSummary: string;
    pacingNotes: string;
    pages: Array<{
      pageTitle: string;
      chapterLabel: string;
      presetId: string;
      assetIds: string[];
      rationale: string;
    }>;
  };
}): AutoArrangeProposal {
  const { style, imagesPerPage, dimensions, photos, aiResponse } = params;
  const photoMap = new Map(photos.map((p) => [p.assetId, p]));
  const placedIds = new Set<string>();
  const proposedPages: AutoArrangeProposedPage[] = [];

  for (let idx = 0; idx < aiResponse.pages.length; idx++) {
    const rawPage = aiResponse.pages[idx];
    const uniqueAssets = rawPage.assetIds
      .filter((id) => photoMap.has(id) && !placedIds.has(id))
      .map((id) => photoMap.get(id)!);

    if (uniqueAssets.length === 0) continue;

    // Pick requested Phase 3 preset if valid and slot count fits; otherwise select best Phase 3 preset
    let preset = getLayoutPresetById(rawPage.presetId);
    if (!preset || preset.imageSlotCount === 0 || Math.abs(preset.imageSlotCount - uniqueAssets.length) > 1) {
      const best = recommendLayoutsForPhotos({
        dimensions,
        albumStyle: style,
        photoAspectRatios: uniqueAssets.map((a) => a.aspectRatio),
        photoCount: uniqueAssets.length,
        hasLowResPhotos: uniqueAssets.some((a) => a.resolutionTier === 'low'),
        limit: 1,
      })[0];
      preset = best?.preset ?? LAYOUT_PRESETS[0];
    }

    const cappedAssets = uniqueAssets.slice(0, Math.max(1, preset.imageSlotCount));
    cappedAssets.forEach((a) => placedIds.add(a.assetId));

    const slots = getPresetImageSlotProfiles(preset, dimensions);
    const aspectFitScore = computeAspectFitScore(
      cappedAssets.map((a) => a.aspectRatio),
      slots
    );

    const warnings: string[] = [];
    if (cappedAssets.some((a) => a.resolutionTier === 'low')) {
      warnings.push('Contains a lower-resolution photo — check print DPI before 300 DPI PDF export.');
    }
    if (aspectFitScore < 65) {
      warnings.push('Moderate crop adaptation needed; review framing in editor.');
    }

    proposedPages.push({
      id: `ai_prop_page_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
      pageTitle: rawPage.pageTitle || `Page ${proposedPages.length + 1}`,
      chapterLabel: rawPage.chapterLabel || '',
      presetId: preset.id,
      presetName: preset.name,
      assetIds: cappedAssets.map((a) => a.assetId),
      aspectFitScore,
      rationale: rawPage.rationale || preset.description,
      warnings,
    });
  }

  // Place any remaining selected photos so zero user-selected photos are silently dropped
  const unplaced = photos.filter((p) => !placedIds.has(p.assetId));
  if (unplaced.length > 0) {
    const fallbackTail = buildDeterministicAutoArrangeProposal({
      style,
      imagesPerPage,
      dimensions,
      photos: unplaced,
      analysisByAssetId: {},
    });
    for (const p of fallbackTail.pages) {
      proposedPages.push({
        ...p,
        id: `ai_prop_tail_${proposedPages.length + 1}_${Math.random().toString(36).slice(2, 6)}`,
      });
    }
  }

  const totalImagesPlaced = proposedPages.reduce((sum, p) => sum + p.assetIds.length, 0);

  return {
    id: `arrange_${Date.now().toString(36)}`,
    style,
    imagesPerPage,
    createdAt: new Date().toISOString(),
    source: 'gemini',
    model: aiResponse.model,
    editorialSummary:
      aiResponse.editorialSummary ||
      `Arranged ${totalImagesPlaced} photographs across ${proposedPages.length} ${style.toLowerCase()} pages.`,
    pacingNotes:
      aiResponse.pacingNotes ||
      'Alternates focal plates with balanced multi-image compositions respecting album margins.',
    pages: proposedPages,
    totalImagesPlaced,
  };
}

/**
 * Deterministic manual/offline Auto-Arrange engine (no AI required) — ensures users can
 * still arrange albums cleanly without sending photos to an external AI service.
 */
export function buildDeterministicAutoArrangeProposal(params: {
  style: AiAlbumStyle;
  imagesPerPage: 'auto' | 1 | 2 | 3 | 4;
  dimensions: AlbumDimensions;
  photos: AlbumPhotoSummary[];
  analysisByAssetId: Record<string, PhotoAnalysisResult>;
}): AutoArrangeProposal {
  const { style, imagesPerPage, dimensions, photos, analysisByAssetId } = params;

  // Order chronologically if reliable dates exist, otherwise preserve user library order
  const ordered = [...photos].sort((a, b) => {
    if (a.capturedAt && b.capturedAt) {
      return a.capturedAt.localeCompare(b.capturedAt);
    }
    return 0;
  });

  const proposedPages: AutoArrangeProposedPage[] = [];
  let cursor = 0;
  let pageIndex = 0;

  while (cursor < ordered.length) {
    const remaining = ordered.length - cursor;
    const currentPhoto = ordered[cursor];
    const analysis = analysisByAssetId[currentPhoto.assetId];

    let takeCount: number;
    if (imagesPerPage !== 'auto') {
      takeCount = Math.min(remaining, imagesPerPage);
    } else if (analysis?.isHeroCandidate || pageIndex === 0) {
      // Hero / opening visual breath
      takeCount = 1;
    } else if (style === 'Minimalist' || style === 'Luxury') {
      takeCount = pageIndex % 2 === 0 ? 1 : Math.min(2, remaining);
    } else if (style === 'Documentary' || style === 'Creative') {
      takeCount = Math.min(remaining, pageIndex % 3 === 0 ? 1 : pageIndex % 2 === 0 ? 3 : 2);
    } else {
      takeCount = Math.min(remaining, pageIndex % 3 === 0 ? 1 : 2);
    }

    const batch = ordered.slice(cursor, cursor + takeCount);
    cursor += batch.length;
    pageIndex += 1;

    const bestRec = recommendLayoutsForPhotos({
      dimensions,
      albumStyle: style,
      photoAspectRatios: batch.map((p) => p.aspectRatio),
      photoCount: batch.length,
      hasLowResPhotos: batch.some((p) => p.resolutionTier === 'low'),
      limit: 1,
    })[0];

    const preset = bestRec?.preset ?? LAYOUT_PRESETS[0];
    const aspectFitScore = bestRec?.aspectFitScore ?? 85;
    const warnings: string[] = [];
    if (batch.some((p) => p.resolutionTier === 'low')) {
      warnings.push('Contains a lower-resolution photo — verify print DPI before export.');
    }

    proposedPages.push({
      id: `det_page_${pageIndex}_${Math.random().toString(36).slice(2, 6)}`,
      pageTitle:
        analysis?.suggestedChapter
          ? `${analysis.suggestedChapter} · ${preset.name}`
          : `${style} Plate ${pageIndex}`,
      chapterLabel: analysis?.suggestedChapter || '',
      presetId: preset.id,
      presetName: preset.name,
      assetIds: batch.map((b) => b.assetId),
      aspectFitScore,
      rationale: bestRec?.rationale ?? preset.description,
      warnings,
    });
  }

  return {
    id: `arrange_manual_${Date.now().toString(36)}`,
    style,
    imagesPerPage,
    createdAt: new Date().toISOString(),
    source: 'deterministic-fallback',
    editorialSummary: `Structured ${ordered.length} photographs into ${proposedPages.length} ${style.toLowerCase()} pages using LEQIR ALBUM layout presets.`,
    pacingNotes:
      'Preserves aspect ratios, safe print margins, and visual breathing room without overwriting your existing pages until confirmed.',
    pages: proposedPages,
    totalImagesPlaced: ordered.length,
  };
}

/**
 * Converts a confirmed AutoArrangeProposal into real, fully editable Konva AlbumPage[]
 * documents using the existing Phase 3 materializeLayoutToCanvasObjects engine.
 * Preserves canonical `pt` coordinates, assetId links, original pixel dimensions, and safe margins.
 */
export function materializeAutoArrangeProposalToPages(params: {
  proposal: AutoArrangeProposal;
  project: AlbumProject;
  photosById: Map<string, AlbumPhotoSummary>;
  startingPageNumber: number;
}): AlbumPage[] {
  const { proposal, project, photosById, startingPageNumber } = params;

  return proposal.pages.map((propPage, idx) => {
    const preset = getLayoutPresetById(propPage.presetId) ?? LAYOUT_PRESETS[0];
    const templatePage = layoutPresetToTemplatePage(preset);
    const pageNumber = startingPageNumber + idx;

    // Build real objects using Phase 3 template engine, then bind exact selected library photos
    const baseObjects = materializeLayoutToCanvasObjects({
      elements: templatePage.elements,
      dimensions: project.dimensions,
      pageNumber,
      albumTitle: project.title,
      includeSamplePhotos: false,
    });

    let imgSlotIdx = 0;
    const boundObjects = baseObjects.map((obj) => {
      if (obj.type !== 'image') return obj;
      const assetId = propPage.assetIds[imgSlotIdx];
      imgSlotIdx += 1;
      const photo = assetId ? photosById.get(assetId) : undefined;
      if (!photo) return obj;
      return {
        ...obj,
        assetId: photo.assetId,
        src: photo.src,
        originalWidthPx: photo.widthPx,
        originalHeightPx: photo.heightPx,
        label: photo.fileName,
        fitMode: 'cover' as const,
        cropX: 0,
        cropY: 0,
        cropScale: 1,
      };
    });

    return {
      id: `page-ai-${Date.now().toString(36)}-${idx + 1}-${Math.random().toString(36).slice(2, 5)}`,
      projectId: project.id,
      ownerId: project.ownerId,
      pageNumber,
      name: propPage.pageTitle || preset.name,
      type: 'inside',
      backgroundColor: templatePage.backgroundColor || '#FFFFFF',
      layoutId: preset.id,
      objects: boundObjects,
    };
  });
}
