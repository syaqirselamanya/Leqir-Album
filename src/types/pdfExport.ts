import type { AlbumDimensions, AlbumPage, EditorialFontFamily } from './album';

export type PdfExportProfile = 'digital' | 'print-300dpi';

export type PdfImpositionMode = 'single-page' | 'double-spread';

export type PdfPageScope = 'all' | 'custom-range' | 'cover-only' | 'interior-only';

export type PdfBleedPreset = 'none' | '3mm' | 'custom';

export type PdfCoverExportMode = 'included' | 'cover-separate' | 'interior-only';

export interface PdfMetadataConfig {
  title: string;
  author: string;
  subject: string;
  keywords: string;
}

export interface PdfExportConfig {
  profile: PdfExportProfile;
  impositionMode: PdfImpositionMode;
  pageScope: PdfPageScope;
  /** Used when pageScope === 'custom-range', e.g. "1, 2-5, 8" (1-based album page numbers) */
  customPageRange: string;
  pageOrder: 'normal' | 'reverse';
  coverMode: PdfCoverExportMode;
  includeFrontCover: boolean;
  includeBackCover: boolean;
  /** Optional configurable spine width in mm (0 or null = unconfigured; never invented) */
  spineWidthMm: number | null;
  spineBackgroundColor: string;
  spineTitleText: string;
  bleedPreset: PdfBleedPreset;
  /** Custom bleed in mm when bleedPreset === 'custom' */
  customBleedMm: number;
  /** Whether to draw non-destructive safe margin reference guides on proof exports */
  showSafeMarginGuides: boolean;
  /** Whether to include subtle corner trim marks in the bleed zone when bleed > 0 */
  showTrimMarks: boolean;
  includePageNumbers: boolean;
  /** JPEG quality 0.6..1.0 for digital optimization / format conversion */
  imageQuality: number;
  /** Warning DPI threshold (default 240 for print-300dpi, 120 for digital) */
  minWarningDpi: number;
  metadata: PdfMetadataConfig;
  /** Applied automatically on Free-plan proof exports unless unlocked via subscription or Pay-per-Export pass */
  commercialWatermark?: {
    enabled: boolean;
    text: string;
  };
  /** Optional custom Studio PDF branding colophon (Creator & Studio plans, server-verified) */
  studioBranding?: {
    studioName: string;
    footerText: string;
    accentColor: string;
    showColophon: boolean;
  };
}

export type PreflightSeverity = 'blocking' | 'warning';

export type PreflightCategory = 'document' | 'images' | 'typography' | 'layout';

export interface PreflightIssue {
  id: string;
  severity: PreflightSeverity;
  category: PreflightCategory;
  code: string;
  title: string;
  message: string;
  pageId?: string;
  pageNumber?: number;
  objectId?: string;
  objectLabel?: string;
  effectiveDpi?: number;
  requiredDpi?: number;
  suggestedFix?: string;
}

export interface ImageResolutionAuditItem {
  pageId: string;
  pageNumber: number;
  objectId: string;
  objectLabel: string;
  assetId: string | null;
  originalWidthPx: number;
  originalHeightPx: number;
  croppedWidthPx: number;
  croppedHeightPx: number;
  frameWidthIn: number;
  frameHeightIn: number;
  effectiveDpi: number;
  targetDpi: number;
  meetsTarget: boolean;
  meetsWarningThreshold: boolean;
}

export interface FontAuditItem {
  fontFamily: string;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  embeddable: boolean;
  embeddedFontName: string;
  fallbackFontName?: string;
  warningMessage?: string;
  usageCount: number;
}

export interface PreflightReport {
  canExport: boolean;
  blockingErrors: PreflightIssue[];
  warnings: PreflightIssue[];
  imageAudits: ImageResolutionAuditItem[];
  fontAudits: FontAuditItem[];
  selectedPageCount: number;
  outputSheetCount: number;
  bleedMm: number;
  bleedPt: number;
  minEffectiveDpi: number | null;
  avgEffectiveDpi: number | null;
  checkedAt: string;
}

export interface PdfSheetSlot {
  page: AlbumPage;
  /** Horizontal offset of this page's trim left edge inside the sheet trim box (pt) */
  trimOffsetXPt: number;
  /** Whether bleed extends on each side of this slot */
  bleedEdges: {
    top: boolean;
    right: boolean;
    bottom: boolean;
    left: boolean;
  };
}

export interface PdfSpineSlot {
  trimOffsetXPt: number;
  widthPt: number;
  backgroundColor: string;
  titleText: string;
}

export interface PdfOutputSheet {
  sheetIndex: number;
  label: string;
  kind: 'single' | 'spread' | 'cover-wrap';
  trimWidthPt: number;
  trimHeightPt: number;
  bleedPt: number;
  mediaWidthPt: number;
  mediaHeightPt: number;
  /** PDF TrimBox [x, y, width, height] in bottom-left PDF coordinates */
  trimBox: { x: number; y: number; width: number; height: number };
  /** PDF BleedBox [x, y, width, height] in bottom-left PDF coordinates */
  bleedBox: { x: number; y: number; width: number; height: number };
  safeMarginPt: number;
  slots: PdfSheetSlot[];
  spine?: PdfSpineSlot;
}

export interface PdfGenerationProgress {
  stage: 'validating' | 'loading-fonts' | 'rendering-pages' | 'finalizing' | 'verifying' | 'completed' | 'failed';
  currentSheet: number;
  totalSheets: number;
  percent: number;
  message: string;
}

export interface EmbeddedFontSummary {
  requestedFamily: EditorialFontFamily | string;
  weight: number;
  style: 'normal' | 'italic';
  embeddedName: string;
  isCustomEmbedded: boolean;
  isFallback: boolean;
  warning?: string;
}

export interface GeneratedPdfResult {
  bytes: Uint8Array;
  fileName: string;
  fileSizeBytes: number;
  sheetCount: number;
  sourcePageCount: number;
  dimensions: AlbumDimensions;
  sheets: PdfOutputSheet[];
  profile: PdfExportProfile;
  impositionMode: PdfImpositionMode;
  bleedMm: number;
  embeddedFonts: EmbeddedFontSummary[];
  warnings: string[];
  verifiedPageCount: number;
  generatedAt: string;
  durationMs: number;
}

export interface ExportHistoryRecord {
  id: string;
  ownerId: string;
  projectId: string;
  projectTitle: string;
  layoutMode: PdfImpositionMode;
  quality: PdfExportProfile;
  includeCover: boolean;
  includeBleed: boolean;
  includePageNumbers: boolean;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  pageCount: number;
  fileName?: string;
  fileSizeBytes?: number;
  bleedMm?: number;
  pageScope?: PdfPageScope;
  storagePath?: string;
  downloadUrl?: string;
  errorMessage?: string;
  createdAt?: unknown;
  createdAtIso?: string;
}

export function createDefaultExportConfig(
  projectTitle: string,
  dimensions: AlbumDimensions,
  defaultAuthor = ''
): PdfExportConfig {
  const defaultBleedMm = Math.round(dimensions.bleedIn * 25.4 * 10) / 10;
  return {
    profile: 'print-300dpi',
    impositionMode: 'single-page',
    pageScope: 'all',
    customPageRange: '',
    pageOrder: 'normal',
    coverMode: 'included',
    includeFrontCover: true,
    includeBackCover: true,
    spineWidthMm: null,
    spineBackgroundColor: '#FAF7F2',
    spineTitleText: projectTitle,
    bleedPreset: defaultBleedMm > 0 ? '3mm' : 'none',
    customBleedMm: defaultBleedMm > 0 ? defaultBleedMm : 3,
    showSafeMarginGuides: false,
    showTrimMarks: false,
    includePageNumbers: false,
    imageQuality: 0.92,
    minWarningDpi: 240,
    metadata: {
      title: projectTitle || 'Untitled Album',
      author: defaultAuthor,
      subject: 'Digital Photobook Edition',
      keywords: 'LEQIR ALBUM, photobook, editorial',
    },
  };
}
