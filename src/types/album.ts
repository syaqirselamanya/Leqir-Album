export type AlbumCategory =
  | 'Wedding'
  | 'Engagement'
  | 'Family'
  | 'Travel'
  | 'Graduation'
  | 'Birthday'
  | 'Lifestyle'
  | 'Portfolio';

export const ALBUM_CATEGORIES: AlbumCategory[] = [
  'Wedding',
  'Engagement',
  'Family',
  'Travel',
  'Graduation',
  'Birthday',
  'Lifestyle',
  'Portfolio',
];

export type AlbumDimensionPreset =
  | 'square-12x12'
  | 'landscape-12x8'
  | 'portrait-8x12'
  | 'custom';

export type AlbumOrientation = 'square' | 'landscape' | 'portrait';
export type MeasurementUnit = 'in' | 'mm';
export type DesignMethod = 'blank' | 'template' | 'auto-arrange';
export type ProjectStatus = 'draft' | 'in-review' | 'ready' | 'archived';
export type UserPlan = 'personal' | 'studio' | 'atelier';
export type PageType = 'cover' | 'inside' | 'backCover';

export const BLUEPRINT_LIMITS = {
  ID_MAX_LENGTH: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  TITLE_MIN_LENGTH: 1,
  TITLE_MAX_LENGTH: 120,
  DISPLAY_NAME_MAX_LENGTH: 120,
  STUDIO_NAME_MAX_LENGTH: 120,
  EMAIL_MAX_LENGTH: 200,
  URL_MAX_LENGTH: 500,
  TEMPLATE_ID_MAX_LENGTH: 80,
  TEMPLATE_NAME_MAX_LENGTH: 100,
  TEMPLATE_DESC_MAX_LENGTH: 300,
  HEX_COLOR_PATTERN: /^#[0-9A-Fa-f]{6}$/,
  MIN_DIMENSION_IN: 4,
  MAX_DIMENSION_IN: 24,
  MIN_BLEED_IN: 0,
  MAX_BLEED_IN: 0.5,
  MIN_SAFE_MARGIN_IN: 0.125,
  MAX_SAFE_MARGIN_IN: 1.5,
  MIN_PAGE_COUNT: 2,
  MAX_PAGE_COUNT: 200,
  MIN_DPI: 150,
  MAX_DPI: 600,
  MAX_OBJECTS_PER_PAGE: 60,
  ANNOUNCEMENT_MAX_LENGTH: 240,
} as const;

export interface AlbumDimensions {
  preset: AlbumDimensionPreset;
  widthIn: number;
  heightIn: number;
  orientation: AlbumOrientation;
  unit: MeasurementUnit;
  bleedIn: number;
  safeMarginIn: number;
  targetDpi: number;
}

export type CanvasObjectType =
  | 'image'
  | 'text'
  | 'rectangle'
  | 'circle'
  | 'line'
  | 'decorative'
  | 'shape';

export type EditorialFontFamily =
  | 'Cormorant Garamond'
  | 'Playfair Display'
  | 'Plus Jakarta Sans'
  | 'IBM Plex Mono';

export type DecorativeKind =
  | 'monogram-frame'
  | 'editorial-divider'
  | 'arch-frame'
  | 'corner-ornament';

export interface BaseCanvasObject {
  id: string;
  type: CanvasObjectType;
  /** Physical coordinates in points (pt, 72 pt = 1 in) relative to top-left of trim page. Legacy Phase 1 docs without coordUnit='pt' are auto-normalized from inches on load. */
  coordUnit?: 'pt' | 'in';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  zIndex: number;
  locked: boolean;
  visible: boolean;
  label?: string;
}

export interface ImageCanvasObject extends BaseCanvasObject {
  type: 'image';
  assetId: string | null;
  src: string | null;
  originalWidthPx?: number;
  originalHeightPx?: number;
  fitMode: 'cover' | 'contain';
  /** Normalized pan offset inside frame: -1 (left/top) to 1 (right/bottom), 0 = centered */
  cropX: number;
  cropY: number;
  /** Zoom multiplier inside frame: 1 = default cover/contain, up to 3 */
  cropScale: number;
  borderWidthPt: number;
  borderColor: string;
  cornerRadiusIn: number;
  cornerRadiusPt?: number;
  placeholderCaption?: string;
}

export interface TextCanvasObject extends BaseCanvasObject {
  type: 'text';
  content: string;
  fontFamily: EditorialFontFamily;
  fontSizePt: number;
  fontWeight: 400 | 500 | 600 | 700;
  fontStyle: 'normal' | 'italic';
  color: string;
  align: 'left' | 'center' | 'right';
  letterSpacingEm: number;
  lineHeight: number;
}

export interface ShapeCanvasObject extends BaseCanvasObject {
  type: 'rectangle' | 'circle' | 'line' | 'decorative' | 'shape';
  shapeKind?: 'rectangle' | 'circle' | 'line' | 'decorative';
  decorativeKind?: DecorativeKind;
  monogramText?: string;
  fill: string;
  stroke: string;
  strokeWidthPt: number;
  cornerRadiusPt?: number;
}

export type CanvasObject = ImageCanvasObject | TextCanvasObject | ShapeCanvasObject;

export interface AlbumPage {
  id: string;
  projectId: string;
  ownerId: string;
  pageNumber: number;
  name?: string;
  type: PageType;
  backgroundColor: string;
  backgroundImageUrl?: string;
  layoutId?: string;
  objects: CanvasObject[];
  updatedAt?: unknown;
}

export interface AlbumProject {
  id: string;
  ownerId: string;
  title: string;
  category: AlbumCategory;
  dimensions: AlbumDimensions;
  designMethod: DesignMethod;
  templateId?: string;
  pageCount: number;
  status: ProjectStatus;
  coverBackgroundColor: string;
  coverThumbnailUrl?: string;
  isSample: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TemplateSlotBlueprint {
  id: string;
  type: 'image' | 'text' | 'shape';
  /** Normalized 0..1 coordinates so any template adapts cleanly to any physical album format */
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  placeholderText?: string;
  fontFamily?: 'Cormorant Garamond' | 'Plus Jakarta Sans' | 'IBM Plex Mono';
  fontSizePt?: number;
  fontStyle?: 'normal' | 'italic';
  align?: 'left' | 'center' | 'right';
  color?: string;
  fill?: string;
  label?: string;
}

export interface TemplatePageBlueprint {
  layoutId: string;
  name: string;
  backgroundColor: string;
  slots: TemplateSlotBlueprint[];
}

export interface TemplateBlueprint {
  id: string;
  name: string;
  collection: 'Wedding' | 'Family' | 'Travel' | 'Portfolio';
  category: AlbumCategory;
  tagline: string;
  description: string;
  recommendedOrientation: AlbumOrientation;
  recommendedPreset: AlbumDimensionPreset;
  recommendedPages: number;
  defaultBackgroundColor: string;
  accentColor: string;
  previewImageUrl: string;
  coverLayout: TemplatePageBlueprint;
  spreadLayouts: TemplatePageBlueprint[];
}

export interface CustomTemplateRecord {
  id: string;
  ownerId: string;
  name: string;
  category: AlbumCategory;
  description: string;
  orientation: AlbumOrientation;
  isPublic: boolean;
  isActive: boolean;
  defaultBackgroundColor: string;
  templateScope?: 'page' | 'spread' | 'album';
  style?: string;
  isFeatured?: boolean;
  thumbnailUrl?: string;
  tags?: string[];
  /** Serialized PersonalTemplatePayload JSON storing normalized editable pages & objects */
  pagesJson?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  studioName?: string;
  defaultUnit: MeasurementUnit;
  defaultBleedIn: number;
  plan: UserPlan;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MediaAsset {
  id: string;
  ownerId: string;
  projectId?: string;
  fileName: string;
  originalFileName?: string;
  storagePath: string;
  originalUrl?: string;
  thumbnailPath?: string;
  thumbnailUrl?: string;
  previewPath?: string;
  previewUrl?: string;
  widthPx: number;
  heightPx: number;
  aspectRatio?: number;
  orientation?: AlbumOrientation;
  fileSizeBytes: number;
  mimeType: string;
  checksum?: string;
  perceptualHash?: string;
  tags?: string[];
  folderId?: string | null;
  collectionIds?: string[];
  isFavorite?: boolean;
  isTrashed?: boolean;
  trashedAt?: string | null;
  processingStatus?: 'pending' | 'processing' | 'completed' | 'failed';
  processingError?: string;
  exif?: {
    cameraMake?: string;
    cameraModel?: string;
    lensModel?: string;
    focalLengthMm?: number;
    iso?: number;
    shutterSpeed?: string;
    aperture?: string;
    captureDate?: string;
    gpsStripped?: boolean;
  };
  uploadedAt?: string;
  lastModifiedAt?: string;
  createdAt?: unknown;
}

export interface ExportJob {
  id: string;
  ownerId: string;
  projectId: string;
  projectTitle: string;
  layoutMode: 'single-page' | 'double-spread';
  quality: 'digital' | 'print-300dpi';
  includeCover: boolean;
  includeBleed: boolean;
  includePageNumbers: boolean;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  pageCount: number;
  fileName?: string;
  fileSizeBytes?: number;
  bleedMm?: number;
  pageScope?: 'all' | 'custom-range' | 'cover-only' | 'interior-only';
  storagePath?: string;
  downloadUrl?: string;
  errorMessage?: string;
  createdAt?: unknown;
}

export interface AppSettings {
  defaultDpi: number;
  maxPageCount: number;
  defaultBleedIn: number;
  defaultSafeMarginIn: number;
  announcement: string;
  updatedAt?: unknown;
  updatedBy: string;
}
