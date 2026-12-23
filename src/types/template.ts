import type {
  AlbumCategory,
  AlbumDimensionPreset,
  AlbumOrientation,
  DecorativeKind,
  EditorialFontFamily,
} from './album';

export type TemplateCollectionCategory =
  | 'Wedding'
  | 'Family'
  | 'Travel'
  | 'Graduation'
  | 'Portfolio';

export type TemplateDesignStyle =
  | 'Minimalist'
  | 'Fine Art'
  | 'Classic'
  | 'Modern Editorial'
  | 'Cinematic'
  | 'Luxury'
  | 'Warm Personal'
  | 'Documentary';

export type TemplateLayoutGroup =
  | 'single-image'
  | 'two-image'
  | 'three-image'
  | 'four-image'
  | 'multi-image'
  | 'special';

export type TemplatePageRole =
  | 'cover'
  | 'opening'
  | 'single-image'
  | 'two-image'
  | 'three-image'
  | 'collage'
  | 'full-bleed'
  | 'closing';

export interface TemplateElementBlueprint {
  id: string;
  type: 'image' | 'text' | 'rectangle' | 'circle' | 'line' | 'decorative';
  /** Normalized 0..1 coordinates relative to trim page */
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  rotation?: number;
  opacity?: number;
  zIndex?: number;
  locked?: boolean;
  visible?: boolean;
  label?: string;

  // Image placeholder fields
  frameId?: string;
  placeholderType?: 'cover' | 'hero' | 'portrait' | 'landscape' | 'detail' | 'full-bleed';
  imageFit?: 'cover' | 'contain';
  borderWidthPt?: number;
  borderColor?: string;
  cornerRadiusPt?: number;
  samplePhotoIndex?: number;

  // Text placeholder fields
  placeholderId?: string;
  defaultText?: string;
  fontFamily?: EditorialFontFamily;
  fontSizePt?: number;
  fontWeight?: 400 | 500 | 600 | 700;
  fontStyle?: 'normal' | 'italic';
  textColor?: string;
  alignment?: 'left' | 'center' | 'right';
  letterSpacingEm?: number;
  lineHeight?: number;

  // Shape / decorative fields
  fill?: string;
  stroke?: string;
  strokeWidthPt?: number;
  decorativeKind?: DecorativeKind;
  monogramText?: string;
}

export interface LayoutPresetDefinition {
  id: string;
  name: string;
  group: TemplateLayoutGroup;
  description: string;
  backgroundColor: string;
  imageSlotCount: number;
  elements: TemplateElementBlueprint[];
}

export interface TemplatePageDefinition {
  pageId: string;
  pageType: 'cover' | 'inside' | 'backCover';
  pageNumber: number;
  role: TemplatePageRole;
  name: string;
  backgroundColor: string;
  layoutId: string;
  elements: TemplateElementBlueprint[];
}

export interface EditorialTemplate {
  id: string;
  slug: string;
  name: string;
  collection: TemplateCollectionCategory;
  category: AlbumCategory;
  subCategory: string;
  style: TemplateDesignStyle;
  tagline: string;
  description: string;
  supportedDimensions: AlbumDimensionPreset[];
  orientation: AlbumOrientation;
  recommendedPreset: AlbumDimensionPreset;
  defaultPageCount: number;
  defaultBackgroundColor: string;
  accentColor: string;
  tags: string[];
  isActive: boolean;
  isFeatured: boolean;
  popularity: number;
  createdAt: string;
  previewImageUrl: string;
  previewPhotos: string[];
  coverDesign: TemplatePageDefinition;
  pages: TemplatePageDefinition[];
}

export interface PersonalTemplatePayload {
  scope: 'page' | 'spread' | 'album';
  sourceOrientation: AlbumOrientation;
  sourceWidthIn: number;
  sourceHeightIn: number;
  pages: TemplatePageDefinition[];
}

export interface TemplateCompatibilityReport {
  status: 'exact' | 'adapted' | 'review-recommended';
  sourceOrientation: AlbumOrientation;
  targetOrientation: AlbumOrientation;
  aspectRatioDelta: number;
  message: string;
}
