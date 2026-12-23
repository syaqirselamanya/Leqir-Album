import type { AlbumPage, ImageCanvasObject } from '../../types/album';
import type {
  AssetPagePlacement,
  AssetRecord,
  AssetUsageIndex,
  AssetUsageSummary,
  MissingAssetReference,
} from '../../types/asset';

export interface ProjectPagesInput {
  projectId: string;
  projectTitle: string;
  pages: AlbumPage[];
}

/**
 * Source-of-truth image usage indexer.
 * Derives usage counts, page references, used/unused partitions, and missing/trashed
 * asset references directly from actual album page objects (no fragile manual counters).
 */
export function computeAssetUsageIndex(
  assets: AssetRecord[],
  projects: ProjectPagesInput[]
): AssetUsageIndex {
  const assetById = new Map<string, AssetRecord>();
  const assetByUrl = new Map<string, AssetRecord>();

  for (const asset of assets) {
    assetById.set(asset.id, asset);
    if (!asset.isTrashed) {
      if (asset.originalUrl && !assetByUrl.has(asset.originalUrl)) {
        assetByUrl.set(asset.originalUrl, asset);
      }
      if (asset.previewUrl && !assetByUrl.has(asset.previewUrl)) {
        assetByUrl.set(asset.previewUrl, asset);
      }
      if (asset.thumbnailUrl && !assetByUrl.has(asset.thumbnailUrl)) {
        assetByUrl.set(asset.thumbnailUrl, asset);
      }
    }
  }

  const placementsByAssetId = new Map<string, AssetPagePlacement[]>();
  const missingReferences: MissingAssetReference[] = [];

  for (const project of projects) {
    for (const page of project.pages) {
      for (const obj of page.objects) {
        if (obj.type !== 'image') continue;
        const imgObj = obj as ImageCanvasObject;

        // Pure empty placeholder (no assetId and no src): not a missing asset
        if (!imgObj.assetId && !imgObj.src) continue;

        let matchedAsset: AssetRecord | undefined;
        if (imgObj.assetId) {
          matchedAsset = assetById.get(imgObj.assetId);
        }
        if (!matchedAsset && imgObj.src) {
          matchedAsset = assetByUrl.get(imgObj.src);
        }

        if (imgObj.assetId && !matchedAsset) {
          // Explicit assetId references an image deleted from the library
          missingReferences.push({
            projectId: project.projectId,
            projectTitle: project.projectTitle,
            pageId: page.id,
            pageNumber: page.pageNumber,
            objectId: imgObj.id,
            objectLabel: imgObj.label || 'Image Frame',
            assetId: imgObj.assetId,
            reason: 'missing',
          });
          continue;
        }

        if (matchedAsset && matchedAsset.isTrashed) {
          missingReferences.push({
            projectId: project.projectId,
            projectTitle: project.projectTitle,
            pageId: page.id,
            pageNumber: page.pageNumber,
            objectId: imgObj.id,
            objectLabel: imgObj.label || matchedAsset.fileName,
            assetId: matchedAsset.id,
            reason: 'trashed',
          });
          continue;
        }

        if (!matchedAsset && imgObj.src && imgObj.src.startsWith('missing://')) {
          missingReferences.push({
            projectId: project.projectId,
            projectTitle: project.projectTitle,
            pageId: page.id,
            pageNumber: page.pageNumber,
            objectId: imgObj.id,
            objectLabel: imgObj.label || 'Image Frame',
            assetId: imgObj.assetId,
            reason: 'broken-src',
          });
          continue;
        }

        if (matchedAsset) {
          const list = placementsByAssetId.get(matchedAsset.id) ?? [];
          list.push({
            projectId: project.projectId,
            projectTitle: project.projectTitle,
            pageId: page.id,
            pageNumber: page.pageNumber,
            objectId: imgObj.id,
          });
          placementsByAssetId.set(matchedAsset.id, list);
        }
      }
    }
  }

  const byAssetId: Record<string, AssetUsageSummary> = {};
  const usedAssetIds = new Set<string>();
  const unusedAssetIds = new Set<string>();

  for (const asset of assets) {
    const placements = placementsByAssetId.get(asset.id) ?? [];
    const projectIds = Array.from(new Set(placements.map((p) => p.projectId)));
    const isUsed = placements.length > 0;
    byAssetId[asset.id] = {
      assetId: asset.id,
      usageCount: placements.length,
      isUsed,
      placements,
      projectIds,
    };
    if (!asset.isTrashed) {
      if (isUsed) {
        usedAssetIds.add(asset.id);
      } else {
        unusedAssetIds.add(asset.id);
      }
    }
  }

  return {
    byAssetId,
    usedAssetIds,
    unusedAssetIds,
    missingReferences,
    totalActiveAssets: usedAssetIds.size + unusedAssetIds.size,
    totalUsedAssets: usedAssetIds.size,
    totalUnusedAssets: unusedAssetIds.size,
  };
}
