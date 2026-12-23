import type {
  AlbumOrientation,
  AlbumPage,
  AlbumProject,
  ImageCanvasObject,
  TextCanvasObject,
} from '../../types/album';
import type { AssetRecord } from '../../types/asset';
import type { AlbumContextSnapshot, AlbumPhotoSummary } from '../../types/aiAssistant';
import { detectDuplicateGroups } from '../assets/duplicateEngine';
import { computeAssetUsageIndex } from '../assets/usageTracker';
import { getPageSizePt } from '../editor/coordinates';
import { formatPhysicalDimensions } from '../../utils/albumGeometry';

export function classifyPhotoOrientation(widthPx: number, heightPx: number): AlbumOrientation {
  const safeW = Math.max(1, widthPx);
  const safeH = Math.max(1, heightPx);
  const ratio = safeW / safeH;
  if (Math.abs(ratio - 1) <= 0.12) return 'square';
  return ratio > 1 ? 'landscape' : 'portrait';
}

export function assessPhotoResolutionTier(
  widthPx: number,
  heightPx: number,
  pageWidthIn: number,
  pageHeightIn: number
): 'excellent' | 'good' | 'low' {
  const minPrintPxW = pageWidthIn * 150;
  const minPrintPxH = pageHeightIn * 150;
  const fullPrintPxW = pageWidthIn * 260;
  const fullPrintPxH = pageHeightIn * 260;

  if (widthPx >= fullPrintPxW * 0.7 || heightPx >= fullPrintPxH * 0.7) {
    return 'excellent';
  }
  if (widthPx >= minPrintPxW * 0.65 || heightPx >= minPrintPxH * 0.65) {
    return 'good';
  }
  return 'low';
}

export function buildPhotoCacheKey(asset: {
  id: string;
  checksum?: string;
  widthPx: number;
  heightPx: number;
}): string {
  const hashPart = asset.checksum ? asset.checksum.slice(0, 16) : `${asset.widthPx}x${asset.heightPx}`;
  return `${asset.id}:${hashPart}`;
}

/**
 * Extracts a complete, real-time AlbumContextSnapshot directly from the existing
 * LEQIR ALBUM project, pages, selection state, and Phase 4 Asset Library.
 * Never duplicates or alters the underlying document model.
 */
export function buildAlbumContextSnapshot(params: {
  project: AlbumProject;
  pages: AlbumPage[];
  assets: AssetRecord[];
  activePageId: string | null;
  selectedObjectIds: string[];
}): AlbumContextSnapshot {
  const { project, pages, assets, activePageId, selectedObjectIds } = params;
  const { widthPt, heightPt } = getPageSizePt(project.dimensions);

  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0] ?? null;
  const activeImages = (activePage?.objects ?? []).filter(
    (o): o is ImageCanvasObject => o.type === 'image' && o.visible && Boolean(o.src)
  );

  const selectedTextObj = (activePage?.objects ?? []).find(
    (o): o is TextCanvasObject =>
      o.type === 'text' && selectedObjectIds.includes(o.id) && o.visible
  );

  const activeAssets = assets.filter((a) => !a.isTrashed);
  const dupGroups = detectDuplicateGroups(activeAssets);
  const dupLookup = new Map<string, { groupId: string; kind: 'exact' | 'similar' }>();
  for (const g of dupGroups) {
    for (const id of g.assetIds) {
      if (!dupLookup.has(id)) {
        dupLookup.set(id, { groupId: g.id, kind: g.matchType === 'exact' ? 'exact' : 'similar' });
      }
    }
  }

  const usageIndex = computeAssetUsageIndex(activeAssets, [
    { projectId: project.id, projectTitle: project.title, pages },
  ]);

  let portraitCount = 0;
  let landscapeCount = 0;
  let squareCount = 0;
  let lowResCount = 0;
  let reliableDateCount = 0;

  const libraryPhotos: AlbumPhotoSummary[] = activeAssets.map((asset) => {
    const orientation =
      asset.orientation || classifyPhotoOrientation(asset.widthPx, asset.heightPx);
    if (orientation === 'portrait') portraitCount += 1;
    else if (orientation === 'landscape') landscapeCount += 1;
    else squareCount += 1;

    const resolutionTier = assessPhotoResolutionTier(
      asset.widthPx,
      asset.heightPx,
      project.dimensions.widthIn,
      project.dimensions.heightIn
    );
    if (resolutionTier === 'low') lowResCount += 1;

    const capturedAt = asset.exif?.captureDate ?? null;
    if (capturedAt) reliableDateCount += 1;

    const dupInfo = dupLookup.get(asset.id);
    const usage = usageIndex.byAssetId[asset.id];

    return {
      assetId: asset.id,
      fileName: asset.fileName,
      src: asset.previewUrl || asset.originalUrl || asset.thumbnailUrl || '',
      thumbnailUrl: asset.thumbnailUrl || asset.previewUrl || asset.originalUrl || '',
      widthPx: asset.widthPx,
      heightPx: asset.heightPx,
      aspectRatio:
        asset.aspectRatio && asset.aspectRatio > 0
          ? asset.aspectRatio
          : Math.round((Math.max(1, asset.widthPx) / Math.max(1, asset.heightPx)) * 1000) / 1000,
      orientation,
      capturedAt,
      tags: asset.tags ?? [],
      isFavorite: Boolean(asset.isFavorite),
      isUsedInAlbum: Boolean(usage?.isUsed),
      duplicateGroupId: dupInfo?.groupId ?? null,
      duplicateKind: dupInfo?.kind ?? null,
      resolutionTier,
      cacheKey: buildPhotoCacheKey(asset),
    };
  });

  const activeImageOrientations: AlbumOrientation[] = activeImages.map((img) => {
    const w = img.originalWidthPx ?? img.width;
    const h = img.originalHeightPx ?? img.height;
    return classifyPhotoOrientation(w, h);
  });

  const activeImageAspectRatios: number[] = activeImages.map((img) => {
    const w = Math.max(1, img.originalWidthPx ?? img.width);
    const h = Math.max(1, img.originalHeightPx ?? img.height);
    return Math.round((w / h) * 1000) / 1000;
  });

  return {
    projectId: project.id,
    title: project.title,
    category: project.category,
    dimensionsLabel: formatPhysicalDimensions(project.dimensions),
    orientation: project.dimensions.orientation,
    widthPt,
    heightPt,
    bleedIn: project.dimensions.bleedIn,
    safeMarginIn: project.dimensions.safeMarginIn,
    targetDpi: project.dimensions.targetDpi,
    pageCount: pages.length,
    templateId: project.templateId ?? null,
    activePageId: activePage?.id ?? null,
    activePageName: activePage?.name || (activePage ? `Page ${activePage.pageNumber}` : 'None'),
    activePageNumber: activePage?.pageNumber ?? 1,
    activePageImageCount: activeImages.length,
    activePageImageOrientations: activeImageOrientations,
    activePageImageAspectRatios: activeImageAspectRatios,
    selectedTextObjectId: selectedTextObj?.id ?? null,
    selectedTextContent: selectedTextObj?.content ?? '',
    libraryPhotos,
    portraitCount,
    landscapeCount,
    squareCount,
    duplicateClusterCount: dupGroups.length,
    lowResCount,
    reliableDateCount,
  };
}
