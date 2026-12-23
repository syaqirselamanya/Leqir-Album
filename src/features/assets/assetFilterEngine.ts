import type { AlbumOrientation } from '../../types/album';
import type {
  AssetLibraryFilterState,
  AssetRecord,
  AssetUsageIndex,
  DuplicateGroup,
  MediaCollection,
  MediaFolder,
} from '../../types/asset';
import { evaluateAssetAtPrintSize } from './resolutionEngine';

export function deriveAssetOrientation(widthPx: number, heightPx: number): AlbumOrientation {
  if (Math.abs(widthPx - heightPx) <= Math.max(widthPx, heightPx) * 0.04) {
    return 'square';
  }
  return widthPx > heightPx ? 'landscape' : 'portrait';
}

export function getAssetTimestampMs(asset: AssetRecord): number {
  if (asset.uploadedAt) {
    const parsed = Date.parse(asset.uploadedAt);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const created = asset.createdAt as { seconds?: number; toMillis?: () => number } | string | undefined;
  if (typeof created === 'string') {
    const parsed = Date.parse(created);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (created && typeof created === 'object') {
    if (typeof created.toMillis === 'function') return created.toMillis();
    if (typeof created.seconds === 'number') return created.seconds * 1000;
  }
  return 0;
}

function matchesFormat(mimeType: string, format: AssetLibraryFilterState['formatFilter']): boolean {
  if (format === 'all') return true;
  const lower = (mimeType || '').toLowerCase();
  if (format === 'jpeg') return lower.includes('jpeg') || lower.includes('jpg');
  if (format === 'png') return lower.includes('png');
  if (format === 'webp') return lower.includes('webp');
  if (format === 'tiff') return lower.includes('tiff') || lower.includes('tif');
  return true;
}

function matchesFileSize(bytes: number, tier: AssetLibraryFilterState['fileSizeFilter']): boolean {
  if (tier === 'all') return true;
  const mb = bytes / (1024 * 1024);
  if (tier === 'small') return mb < 2;
  if (tier === 'medium') return mb >= 2 && mb <= 10;
  if (tier === 'large') return mb > 10;
  return true;
}

export interface FilterEngineContext {
  folders: MediaFolder[];
  collections: MediaCollection[];
  usageIndex: AssetUsageIndex;
  duplicateGroups: DuplicateGroup[];
  minWarningDpi?: number;
  nowMs?: number;
}

export function filterAndSortAssets(
  assets: AssetRecord[],
  filter: AssetLibraryFilterState,
  ctx: FilterEngineContext
): AssetRecord[] {
  const nowMs = ctx.nowMs ?? Date.now();
  const folderNameById = new Map(ctx.folders.map((f) => [f.id, f.name.toLowerCase()]));
  const collectionNameById = new Map(ctx.collections.map((c) => [c.id, c.name.toLowerCase()]));
  const duplicateAssetIds = new Set<string>();
  ctx.duplicateGroups.forEach((g) => g.assetIds.forEach((id) => duplicateAssetIds.add(id)));

  const q = filter.searchQuery.trim().toLowerCase();

  const filtered = assets.filter((asset) => {
    // 1. Sidebar section partitioning (Trash isolated from active views)
    if (filter.section === 'trash') {
      if (!asset.isTrashed) return false;
    } else {
      if (asset.isTrashed) return false;
    }

    if (filter.section === 'recent') {
      const ts = getAssetTimestampMs(asset);
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
      if (ts > 0 && nowMs - ts > sevenDaysMs) return false;
    } else if (filter.section === 'folder' && filter.activeFolderId) {
      if (asset.folderId !== filter.activeFolderId) return false;
    } else if (filter.section === 'collection' && filter.activeCollectionId) {
      if (!(asset.collectionIds ?? []).includes(filter.activeCollectionId)) return false;
    } else if (filter.section === 'favorites') {
      if (!asset.isFavorite) return false;
    } else if (filter.section === 'used') {
      if (!ctx.usageIndex.usedAssetIds.has(asset.id)) return false;
    } else if (filter.section === 'unused') {
      if (!ctx.usageIndex.unusedAssetIds.has(asset.id)) return false;
    } else if (filter.section === 'duplicates') {
      if (!duplicateAssetIds.has(asset.id)) return false;
    }

    // 2. Attribute Filters
    if (filter.favoritesOnly && !asset.isFavorite) return false;
    if (!matchesFormat(asset.mimeType, filter.formatFilter)) return false;

    const orientation = asset.orientation ?? deriveAssetOrientation(asset.widthPx, asset.heightPx);
    if (filter.orientationFilter !== 'all' && orientation !== filter.orientationFilter) return false;

    if (filter.resolutionFilter !== 'all') {
      const report = evaluateAssetAtPrintSize(asset.widthPx, asset.heightPx, 8, 10, {
        minWarningDpi: ctx.minWarningDpi,
      });
      if (report.tier !== filter.resolutionFilter) return false;
    }

    if (!matchesFileSize(asset.fileSizeBytes, filter.fileSizeFilter)) return false;

    if (filter.usageFilter === 'used' && !ctx.usageIndex.usedAssetIds.has(asset.id)) return false;
    if (filter.usageFilter === 'unused' && !ctx.usageIndex.unusedAssetIds.has(asset.id)) return false;

    if (filter.dateRangeFilter !== 'all') {
      const ts = getAssetTimestampMs(asset);
      if (ts > 0) {
        const diffMs = nowMs - ts;
        if (filter.dateRangeFilter === '24h' && diffMs > 24 * 60 * 60 * 1000) return false;
        if (filter.dateRangeFilter === '7d' && diffMs > 7 * 24 * 60 * 60 * 1000) return false;
        if (filter.dateRangeFilter === '30d' && diffMs > 30 * 24 * 60 * 60 * 1000) return false;
      }
    }

    // 3. Search across file name, original file name, tags, folder name, collection names, camera model
    if (q) {
      const haystackParts: string[] = [
        asset.fileName.toLowerCase(),
        (asset.originalFileName ?? '').toLowerCase(),
        ...(asset.tags ?? []).map((t) => t.toLowerCase()),
        asset.exif?.cameraModel?.toLowerCase() ?? '',
        asset.exif?.cameraMake?.toLowerCase() ?? '',
      ];
      if (asset.folderId && folderNameById.has(asset.folderId)) {
        haystackParts.push(folderNameById.get(asset.folderId)!);
      }
      for (const cid of asset.collectionIds ?? []) {
        if (collectionNameById.has(cid)) {
          haystackParts.push(collectionNameById.get(cid)!);
        }
      }
      const matched = haystackParts.some((part) => part.includes(q));
      if (!matched) return false;
    }

    return true;
  });

  // 4. Sorting (7 modes)
  const sorted = [...filtered].sort((a, b) => {
    switch (filter.sortBy) {
      case 'newest':
        return getAssetTimestampMs(b) - getAssetTimestampMs(a);
      case 'oldest':
        return getAssetTimestampMs(a) - getAssetTimestampMs(b);
      case 'name-asc':
        return a.fileName.localeCompare(b.fileName, undefined, { numeric: true, sensitivity: 'base' });
      case 'size-desc':
        return b.fileSizeBytes - a.fileSizeBytes;
      case 'size-asc':
        return a.fileSizeBytes - b.fileSizeBytes;
      case 'resolution-desc':
        return b.widthPx * b.heightPx - a.widthPx * a.heightPx;
      case 'resolution-asc':
        return a.widthPx * a.heightPx - b.widthPx * b.heightPx;
      default:
        return 0;
    }
  });

  return sorted;
}

export function paginateAssets<T>(
  items: T[],
  page: number,
  pageSize: number
): {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
} {
  const safePageSize = Math.max(1, Math.min(200, Math.round(pageSize)));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const safePage = Math.max(1, Math.min(totalPages, Math.round(page)));
  const start = (safePage - 1) * safePageSize;
  return {
    items: items.slice(start, start + safePageSize),
    page: safePage,
    pageSize: safePageSize,
    totalItems,
    totalPages,
  };
}
