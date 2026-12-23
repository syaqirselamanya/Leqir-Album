import type { AlbumOrientation } from './album';

export type AssetProcessingStatus = 'pending' | 'processing' | 'completed' | 'failed';

export type AssetResolutionTier = 'excellent' | 'good' | 'low' | 'insufficient';

export type AssetSidebarSection =
  | 'all'
  | 'recent'
  | 'folder'
  | 'collection'
  | 'favorites'
  | 'used'
  | 'unused'
  | 'duplicates'
  | 'trash';

export type AssetSortKey =
  | 'newest'
  | 'oldest'
  | 'name-asc'
  | 'size-desc'
  | 'size-asc'
  | 'resolution-desc'
  | 'resolution-asc';

export type AssetFileSizeFilter = 'all' | 'small' | 'medium' | 'large';
export type AssetDateRangeFilter = 'all' | '24h' | '7d' | '30d';

export interface AssetExifMetadata {
  cameraMake?: string;
  cameraModel?: string;
  lensModel?: string;
  focalLengthMm?: number;
  iso?: number;
  shutterSpeed?: string;
  aperture?: string;
  captureDate?: string;
  /** Intentionally stripped/omitted by default for photographer & client privacy */
  gpsStripped?: boolean;
}

export interface MediaFolder {
  id: string;
  ownerId: string;
  name: string;
  parentId?: string | null;
  projectId?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MediaCollection {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  projectId?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AssetRecord {
  id: string;
  ownerId: string;
  projectId?: string;
  fileName: string;
  originalFileName?: string;
  /** Firebase Storage path to untouched original image (or local:// in preview mode) */
  storagePath: string;
  /** Download URL or data URL for full-resolution original (used for high-res export & zoom) */
  originalUrl?: string;
  /** Firebase Storage path for ~360px grid thumbnail */
  thumbnailPath?: string;
  /** Fast-loading thumbnail URL for grids/contact sheets */
  thumbnailUrl?: string;
  /** Firebase Storage path for ~1440px editor/inspector preview */
  previewPath?: string;
  /** Fast-loading preview URL for Konva editor & right inspector */
  previewUrl?: string;
  widthPx: number;
  heightPx: number;
  aspectRatio?: number;
  orientation?: AlbumOrientation;
  fileSizeBytes: number;
  mimeType: string;
  /** Hex SHA-256 digest of untouched original file bytes (Level 1 exact duplicate detection) */
  checksum?: string;
  /** 16-char hex 64-bit dHash perceptual fingerprint (Level 2 visual similarity detection) */
  perceptualHash?: string;
  tags?: string[];
  folderId?: string | null;
  collectionIds?: string[];
  isFavorite?: boolean;
  isTrashed?: boolean;
  trashedAt?: string | null;
  processingStatus?: AssetProcessingStatus;
  processingError?: string;
  exif?: AssetExifMetadata;
  uploadedAt?: string;
  lastModifiedAt?: string;
  createdAt?: unknown;
}

export interface CroppedResolutionReport {
  effectiveDpi: number;
  tier: AssetResolutionTier;
  label: 'Excellent' | 'Good' | 'Low Resolution' | 'Insufficient';
  warningMessage: string | null;
  isBelowWarningThreshold: boolean;
  minWarningDpi: number;
  targetDpi: number;
  frameWidthIn: number;
  frameHeightIn: number;
  croppedSourceWidthPx: number;
  croppedSourceHeightPx: number;
  originalWidthPx: number;
  originalHeightPx: number;
}

export interface DuplicateGroup {
  id: string;
  matchType: 'exact' | 'visual';
  similarityPercent: number;
  hammingDistance: number;
  checksum?: string;
  assetIds: string[];
}

export interface AssetPagePlacement {
  projectId: string;
  projectTitle: string;
  pageId: string;
  pageNumber: number;
  objectId: string;
}

export interface AssetUsageSummary {
  assetId: string;
  usageCount: number;
  isUsed: boolean;
  placements: AssetPagePlacement[];
  projectIds: string[];
}

export interface MissingAssetReference {
  projectId: string;
  projectTitle: string;
  pageId: string;
  pageNumber: number;
  objectId: string;
  objectLabel: string;
  assetId: string | null;
  reason: 'missing' | 'trashed' | 'broken-src';
}

export interface AssetUsageIndex {
  byAssetId: Record<string, AssetUsageSummary>;
  usedAssetIds: Set<string>;
  unusedAssetIds: Set<string>;
  missingReferences: MissingAssetReference[];
  totalActiveAssets: number;
  totalUsedAssets: number;
  totalUnusedAssets: number;
}

export type UploadItemStatus =
  | 'queued'
  | 'validating'
  | 'processing'
  | 'uploading'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'duplicate-skipped';

export interface UploadQueueItem {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  status: UploadItemStatus;
  progress: number;
  error?: string;
  duplicateOfAssetId?: string;
  duplicateOfFileName?: string;
  resultAssetId?: string;
  previewThumbUrl?: string;
  /** Retained in memory for single-click retry of failed uploads */
  file?: File;
}

export interface AssetLibraryFilterState {
  section: AssetSidebarSection;
  activeFolderId: string | null;
  activeCollectionId: string | null;
  searchQuery: string;
  sortBy: AssetSortKey;
  formatFilter: 'all' | 'jpeg' | 'png' | 'webp' | 'tiff';
  orientationFilter: 'all' | AlbumOrientation;
  resolutionFilter: 'all' | AssetResolutionTier;
  fileSizeFilter: AssetFileSizeFilter;
  usageFilter: 'all' | 'used' | 'unused';
  favoritesOnly: boolean;
  dateRangeFilter: AssetDateRangeFilter;
  page: number;
  pageSize: number;
}

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/tiff',
] as const;

export const SUPPORTED_IMAGE_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.tif',
  '.tiff',
] as const;

export const MAX_IMAGE_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB
export const DEFAULT_MIN_WARNING_DPI = 220;
export const DEFAULT_TARGET_PRINT_DPI = 300;
