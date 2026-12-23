import type {
  AlbumDimensions,
  AlbumDimensionPreset,
  AlbumOrientation,
  AlbumPage,
  CanvasObject,
  ImageCanvasObject,
  ShapeCanvasObject,
  TextCanvasObject,
} from '../../types/album';
import type {
  EditorialTemplate,
  LayoutPresetDefinition,
  PersonalTemplatePayload,
  TemplateCollectionCategory,
  TemplateCompatibilityReport,
  TemplateDesignStyle,
  TemplateElementBlueprint,
  TemplatePageDefinition,
} from '../../types/template';
import { getPageSizePt, round2 } from '../editor/coordinates';
import { createObjectId } from '../editor/objectFactory';
import { inferOrientation } from '../../utils/albumGeometry';

// ============================================================================
// ASPECT RATIO COMPATIBILITY CHECKER
// ============================================================================

function orientationNominalRatio(orientation: AlbumOrientation): number {
  if (orientation === 'landscape') return 1.5;
  if (orientation === 'portrait') return 2 / 3;
  return 1.0;
}

export function assessTemplateCompatibility(
  sourceOrientation: AlbumOrientation,
  targetDimensions: AlbumDimensions
): TemplateCompatibilityReport {
  const targetOrientation = inferOrientation(targetDimensions.widthIn, targetDimensions.heightIn);
  const targetRatio = targetDimensions.widthIn / Math.max(1, targetDimensions.heightIn);
  const sourceRatio = orientationNominalRatio(sourceOrientation);
  const ratioDelta = Math.abs(targetRatio - sourceRatio) / sourceRatio;

  if (sourceOrientation === targetOrientation && ratioDelta < 0.16) {
    return {
      status: 'exact',
      sourceOrientation,
      targetOrientation,
      aspectRatioDelta: round2(ratioDelta),
      message: `Native ${targetOrientation} match — frame proportions and margins align cleanly.`,
    };
  }

  if (ratioDelta <= 0.42) {
    return {
      status: 'adapted',
      sourceOrientation,
      targetOrientation,
      aspectRatioDelta: round2(ratioDelta),
      message: `Smartly adapted from ${sourceOrientation} to ${targetOrientation}. Safe margins and typography scale are preserved automatically.`,
    };
  }

  return {
    status: 'review-recommended',
    sourceOrientation,
    targetOrientation,
    aspectRatioDelta: round2(ratioDelta),
    message: `Converted from ${sourceOrientation} to ${targetOrientation} (${targetDimensions.widthIn} × ${targetDimensions.heightIn} in). Frames and fonts are proportionally recalculated; review portrait/landscape crops after opening.`,
  };
}

// ============================================================================
// MATERIALIZE STRUCTURED ELEMENTS -> PHASE 2 CANONICAL POINT (PT) OBJECTS
// ============================================================================

export interface MaterializeElementOptions {
  pageNumber: number;
  albumTitle?: string;
  samplePhotos?: string[];
  includeSamplePhotos?: boolean;
  sourceOrientation?: AlbumOrientation;
}

export function materializeElementToCanvasObject(
  el: TemplateElementBlueprint,
  dimensions: AlbumDimensions,
  zIndex: number,
  options: MaterializeElementOptions
): CanvasObject {
  const { widthPt, heightPt } = getPageSizePt(dimensions);
  const minEdgePt = Math.min(widthPt, heightPt);
  // Reference scale relative to an 8-inch (576 pt) minor edge so typography stays legible & balanced across 4x4 .. 24x24 books
  const typoScale = Math.max(0.68, Math.min(1.45, minEdgePt / 576));

  const x = round2(el.nx * widthPt);
  const y = round2(el.ny * heightPt);
  let width = round2(Math.max(12, el.nw * widthPt));
  let height = round2(Math.max(el.type === 'line' ? 2 : 12, el.nh * heightPt));

  // Preserve square proportions for circular crests / monogram seals so they never distort into ovals across aspect ratios
  if (
    el.type === 'circle' ||
    (el.type === 'decorative' && el.decorativeKind === 'monogram-frame')
  ) {
    const side = round2(Math.min(width, height));
    const centerX = x + width / 2;
    const centerY = y + height / 2;
    width = side;
    height = side;
    return {
      id: createObjectId(el.type === 'circle' ? 'cir' : 'dec'),
      type: el.type,
      coordUnit: 'pt',
      x: round2(centerX - side / 2),
      y: round2(centerY - side / 2),
      width: side,
      height: side,
      rotation: el.rotation ?? 0,
      opacity: el.opacity ?? 0.92,
      zIndex,
      locked: el.locked ?? false,
      visible: el.visible ?? true,
      label: el.label ?? 'Monogram Seal',
      decorativeKind: el.decorativeKind,
      monogramText: el.monogramText,
      fill: el.fill ?? 'transparent',
      stroke: el.stroke ?? '#A9A39B',
      strokeWidthPt: el.strokeWidthPt ?? 1,
      cornerRadiusPt: el.cornerRadiusPt ?? 0,
    } as ShapeCanvasObject;
  }

  if (el.type === 'text') {
    const isCoverTitle =
      options.pageNumber === 1 &&
      (el.placeholderId === 'cover-title' || el.id === 'cover-title');
    const content =
      isCoverTitle && options.albumTitle?.trim()
        ? options.albumTitle.trim().toUpperCase()
        : el.defaultText ?? 'Editorial caption';
    const fontSizePt = Math.max(8, Math.round((el.fontSizePt ?? 16) * typoScale));
    const safeHeight = round2(Math.max(height, fontSizePt * (el.lineHeight ?? 1.35) * 1.15));

    const txt: TextCanvasObject = {
      id: createObjectId('txt'),
      type: 'text',
      coordUnit: 'pt',
      x,
      y,
      width,
      height: safeHeight,
      rotation: el.rotation ?? 0,
      opacity: el.opacity ?? 1,
      zIndex,
      locked: el.locked ?? false,
      visible: el.visible ?? true,
      label: el.label ?? 'Text Layer',
      content,
      fontFamily: el.fontFamily ?? 'Cormorant Garamond',
      fontSizePt,
      fontWeight: el.fontWeight ?? 400,
      fontStyle: el.fontStyle ?? 'normal',
      color: el.textColor ?? '#292826',
      align: el.alignment ?? 'left',
      letterSpacingEm: el.letterSpacingEm ?? 0.02,
      lineHeight: el.lineHeight ?? 1.35,
    };
    return txt;
  }

  if (el.type === 'image') {
    let src: string | null = null;
    if (options.includeSamplePhotos && options.samplePhotos && options.samplePhotos.length > 0) {
      const idx = (el.samplePhotoIndex ?? 0) % options.samplePhotos.length;
      src = options.samplePhotos[idx] ?? null;
    }

    const img: ImageCanvasObject = {
      id: createObjectId('img'),
      type: 'image',
      coordUnit: 'pt',
      x,
      y,
      width,
      height,
      rotation: el.rotation ?? 0,
      opacity: el.opacity ?? 1,
      zIndex,
      locked: el.locked ?? false,
      visible: el.visible ?? true,
      label: el.label ?? 'Photo Frame',
      assetId: null,
      src,
      fitMode: el.imageFit ?? 'cover',
      cropX: 0,
      cropY: 0,
      cropScale: 1,
      borderWidthPt: el.borderWidthPt ?? 0,
      borderColor: el.borderColor ?? '#E8E0D6',
      cornerRadiusIn: 0,
      cornerRadiusPt: el.cornerRadiusPt ?? 0,
      placeholderCaption: el.label ?? 'Drop photograph here',
    };
    return img;
  }

  const shape: ShapeCanvasObject = {
    id: createObjectId(el.type === 'line' ? 'line' : el.type === 'decorative' ? 'dec' : 'rect'),
    type: el.type,
    coordUnit: 'pt',
    x,
    y,
    width,
    height,
    rotation: el.rotation ?? 0,
    opacity: el.opacity ?? 1,
    zIndex,
    locked: el.locked ?? false,
    visible: el.visible ?? true,
    label: el.label ?? 'Design Element',
    decorativeKind: el.decorativeKind,
    monogramText: el.monogramText,
    fill: el.fill ?? (el.type === 'rectangle' ? '#E8E0D6' : 'transparent'),
    stroke: el.stroke ?? '#A9A39B',
    strokeWidthPt: el.strokeWidthPt ?? (el.type === 'rectangle' ? 0 : 1),
    cornerRadiusPt: el.cornerRadiusPt ?? 0,
  };
  return shape;
}

/**
 * Materializes a layout preset or template page into editable Phase 2 CanvasObjects.
 * When `preserveFromObjects` is passed, carries existing user photographs and text content
 * cleanly into matching image/text slots without silently discarding user work.
 */
export function materializeLayoutToCanvasObjects(params: {
  elements: TemplateElementBlueprint[];
  dimensions: AlbumDimensions;
  pageNumber: number;
  albumTitle?: string;
  samplePhotos?: string[];
  includeSamplePhotos?: boolean;
  preserveFromObjects?: CanvasObject[];
}): CanvasObject[] {
  const {
    elements,
    dimensions,
    pageNumber,
    albumTitle,
    samplePhotos,
    includeSamplePhotos,
    preserveFromObjects,
  } = params;

  const existingImages = (preserveFromObjects ?? []).filter(
    (o): o is ImageCanvasObject => o.type === 'image' && Boolean(o.src)
  );
  const existingTexts = (preserveFromObjects ?? []).filter(
    (o): o is TextCanvasObject => o.type === 'text' && Boolean(o.content.trim())
  );

  let imgCursor = 0;
  let txtCursor = 0;

  return elements.map((el, index) => {
    const obj = materializeElementToCanvasObject(el, dimensions, el.zIndex ?? index + 1, {
      pageNumber,
      albumTitle,
      samplePhotos,
      includeSamplePhotos,
    });

    if (preserveFromObjects) {
      if (obj.type === 'image' && imgCursor < existingImages.length) {
        const prev = existingImages[imgCursor];
        imgCursor += 1;
        return {
          ...obj,
          src: prev.src,
          assetId: prev.assetId,
          originalWidthPx: prev.originalWidthPx,
          originalHeightPx: prev.originalHeightPx,
          label: prev.label || obj.label,
        };
      }
      if (obj.type === 'text' && txtCursor < existingTexts.length) {
        const prev = existingTexts[txtCursor];
        txtCursor += 1;
        return {
          ...obj,
          content: prev.content,
        };
      }
    }

    return obj;
  });
}

export function materializeTemplateToProjectPages(params: {
  template: EditorialTemplate;
  projectId: string;
  ownerId: string;
  dimensions: AlbumDimensions;
  pageCount: number;
  albumTitle: string;
  includeSamplePhotos?: boolean;
}): AlbumPage[] {
  const {
    template,
    projectId,
    ownerId,
    dimensions,
    pageCount,
    albumTitle,
    includeSamplePhotos = false,
  } = params;

  const interiorDefs = template.pages.filter((p) => p.pageType === 'inside');
  const closingDef =
    template.pages.find((p) => p.pageType === 'backCover') ??
    template.pages[template.pages.length - 1];

  const result: AlbumPage[] = [];

  for (let i = 1; i <= pageCount; i += 1) {
    const pageId = `page-${String(i).padStart(3, '0')}`;
    const pageType = i === 1 ? 'cover' : i === pageCount ? 'backCover' : 'inside';

    const sourceDef: TemplatePageDefinition =
      i === 1
        ? template.coverDesign
        : i === pageCount
        ? closingDef
        : interiorDefs[(i - 2) % Math.max(1, interiorDefs.length)];

    result.push({
      id: pageId,
      projectId,
      ownerId,
      pageNumber: i,
      name:
        i === 1
          ? 'Front Cover'
          : i === pageCount
          ? 'Back Cover'
          : sourceDef.name || `Page ${i}`,
      type: pageType,
      backgroundColor: sourceDef.backgroundColor || template.defaultBackgroundColor,
      layoutId: sourceDef.layoutId,
      objects: materializeLayoutToCanvasObjects({
        elements: sourceDef.elements,
        dimensions,
        pageNumber: i,
        albumTitle,
        samplePhotos: template.previewPhotos,
        includeSamplePhotos,
      }),
    });
  }

  return result;
}

// ============================================================================
// PERSONAL TEMPLATE EXTRACTION (PAGE / SPREAD / ALBUM -> NORMALIZED BLUEPRINT)
// ============================================================================

export function extractPersonalTemplateFromPages(
  pages: AlbumPage[],
  dimensions: AlbumDimensions,
  scope: 'page' | 'spread' | 'album',
  options?: { keepImages?: boolean }
): PersonalTemplatePayload {
  const { widthPt, heightPt } = getPageSizePt(dimensions);
  const safeW = Math.max(1, widthPt);
  const safeH = Math.max(1, heightPt);
  const keepImages = options?.keepImages ?? false;

  const normalizedPages: TemplatePageDefinition[] = pages.map((page, idx) => ({
    pageId: `custom-p${idx + 1}`,
    pageType: page.type,
    pageNumber: idx + 1,
    role:
      page.type === 'cover'
        ? 'cover'
        : page.type === 'backCover'
        ? 'closing'
        : 'single-image',
    name: page.name || `Saved Page ${idx + 1}`,
    backgroundColor: page.backgroundColor || '#FFFFFF',
    layoutId: page.layoutId || 'personal-custom',
    elements: page.objects.map((obj, elIdx): TemplateElementBlueprint => {
      const base: TemplateElementBlueprint = {
        id: `el_${elIdx + 1}`,
        type: obj.type === 'shape' ? obj.shapeKind ?? 'rectangle' : obj.type,
        nx: Math.round((obj.x / safeW) * 10000) / 10000,
        ny: Math.round((obj.y / safeH) * 10000) / 10000,
        nw: Math.round((obj.width / safeW) * 10000) / 10000,
        nh: Math.round((obj.height / safeH) * 10000) / 10000,
        rotation: obj.rotation,
        opacity: obj.opacity,
        zIndex: obj.zIndex,
        locked: obj.locked,
        visible: obj.visible,
        label: obj.label,
      };

      if (obj.type === 'image') {
        return {
          ...base,
          type: 'image',
          frameId: `frame_${elIdx + 1}`,
          imageFit: obj.fitMode,
          borderWidthPt: obj.borderWidthPt,
          borderColor: obj.borderColor,
          cornerRadiusPt: obj.cornerRadiusPt ?? 0,
          samplePhotoIndex: keepImages ? elIdx % 6 : undefined,
        };
      }

      if (obj.type === 'text') {
        return {
          ...base,
          type: 'text',
          placeholderId: `txt_${elIdx + 1}`,
          defaultText: obj.content,
          fontFamily: obj.fontFamily,
          fontSizePt: obj.fontSizePt,
          fontWeight: obj.fontWeight,
          fontStyle: obj.fontStyle,
          textColor: obj.color,
          alignment: obj.align,
          letterSpacingEm: obj.letterSpacingEm,
          lineHeight: obj.lineHeight,
        };
      }

      const sh = obj as ShapeCanvasObject;
      return {
        ...base,
        fill: sh.fill,
        stroke: sh.stroke,
        strokeWidthPt: sh.strokeWidthPt,
        cornerRadiusPt: sh.cornerRadiusPt,
        decorativeKind: sh.decorativeKind,
        monogramText: sh.monogramText,
      };
    }),
  }));

  return {
    scope,
    sourceOrientation: inferOrientation(dimensions.widthIn, dimensions.heightIn),
    sourceWidthIn: dimensions.widthIn,
    sourceHeightIn: dimensions.heightIn,
    pages: normalizedPages,
  };
}

export function parsePersonalTemplatePayload(
  pagesJson: string | undefined
): PersonalTemplatePayload | null {
  if (!pagesJson) return null;
  try {
    const parsed = JSON.parse(pagesJson) as PersonalTemplatePayload;
    if (parsed && Array.isArray(parsed.pages) && parsed.pages.length > 0) {
      return parsed;
    }
  } catch {
    // ignore malformed json
  }
  return null;
}

// ============================================================================
// TEMPLATE LIBRARY FILTERING, SEARCH & SORTING ENGINE
// ============================================================================

export interface TemplateLibraryFilters {
  category: 'All' | TemplateCollectionCategory;
  subCategory: string;
  style: 'All' | TemplateDesignStyle;
  orientation: 'all' | AlbumOrientation;
  dimensionPreset: 'all' | AlbumDimensionPreset;
  pageRange: 'all' | 'short' | 'medium' | 'long';
  searchQuery: string;
  favouritesOnly: boolean;
  favouriteIds: string[];
  sortBy: 'popular' | 'recent' | 'alphabetical';
}

export function filterAndSortTemplates(
  templates: EditorialTemplate[],
  filters: TemplateLibraryFilters
): EditorialTemplate[] {
  const q = filters.searchQuery.trim().toLowerCase();
  const favSet = new Set(filters.favouriteIds);

  const filtered = templates.filter((tpl) => {
    if (!tpl.isActive) return false;
    if (filters.category !== 'All' && tpl.collection !== filters.category) return false;
    if (filters.subCategory && filters.subCategory !== 'All' && tpl.subCategory !== filters.subCategory)
      return false;
    if (filters.style !== 'All' && tpl.style !== filters.style) return false;
    if (filters.orientation !== 'all' && tpl.orientation !== filters.orientation) return false;
    if (
      filters.dimensionPreset !== 'all' &&
      !tpl.supportedDimensions.includes(filters.dimensionPreset)
    )
      return false;
    if (filters.pageRange === 'short' && tpl.defaultPageCount > 28) return false;
    if (
      filters.pageRange === 'medium' &&
      (tpl.defaultPageCount < 30 || tpl.defaultPageCount > 40)
    )
      return false;
    if (filters.pageRange === 'long' && tpl.defaultPageCount < 42) return false;
    if (filters.favouritesOnly && !favSet.has(tpl.id)) return false;

    if (q) {
      const hay = [
        tpl.name,
        tpl.collection,
        tpl.subCategory,
        tpl.style,
        tpl.tagline,
        tpl.description,
        ...tpl.tags,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (filters.sortBy === 'alphabetical') {
      return a.name.localeCompare(b.name);
    }
    if (filters.sortBy === 'recent') {
      return b.createdAt.localeCompare(a.createdAt);
    }
    // popular
    return b.popularity - a.popularity;
  });
}

export function layoutPresetToTemplatePage(
  preset: LayoutPresetDefinition,
  pageNumber: number = 2
): TemplatePageDefinition {
  return {
    pageId: `preset-${preset.id}`,
    pageType: 'inside',
    pageNumber,
    role:
      preset.group === 'single-image'
        ? 'single-image'
        : preset.group === 'two-image'
        ? 'two-image'
        : preset.group === 'three-image'
        ? 'three-image'
        : preset.group === 'special' && preset.id === 'special-full-bleed'
        ? 'full-bleed'
        : 'collage',
    name: preset.name,
    backgroundColor: preset.backgroundColor,
    layoutId: preset.id,
    elements: preset.elements,
  };
}
