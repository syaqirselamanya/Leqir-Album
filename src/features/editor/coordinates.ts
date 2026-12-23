import type { AlbumDimensions, AlbumPage, CanvasObject } from '../../types/album';

export const PT_PER_INCH = 72;
export const MM_PER_INCH = 25.4;
export const PT_PER_MM = PT_PER_INCH / MM_PER_INCH;
/** Standard CSS reference DPI (96 px/in) / 72 pt/in = 1.3333 px per pt at 100% actual print size */
export const CSS_PX_PER_PT = 96 / 72;

export type DisplayUnit = 'pt' | 'in' | 'mm';

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function inToPt(inches: number): number {
  return round2(inches * PT_PER_INCH);
}

export function ptToIn(pt: number): number {
  return round2(pt / PT_PER_INCH);
}

export function mmToPt(mm: number): number {
  return round2(mm * PT_PER_MM);
}

export function ptToMm(pt: number): number {
  return round2(pt / PT_PER_MM);
}

export function ptToDisplayUnit(pt: number, unit: DisplayUnit): number {
  if (unit === 'in') return ptToIn(pt);
  if (unit === 'mm') return ptToMm(pt);
  return round2(pt);
}

export function displayUnitToPt(value: number, unit: DisplayUnit): number {
  if (unit === 'in') return inToPt(value);
  if (unit === 'mm') return mmToPt(value);
  return round2(value);
}

export interface PageGeometryPt {
  widthPt: number;
  heightPt: number;
  bleedPt: number;
  safeMarginPt: number;
}

export function getPageSizePt(dimensions: AlbumDimensions): PageGeometryPt {
  return {
    widthPt: inToPt(dimensions.widthIn),
    heightPt: inToPt(dimensions.heightIn),
    bleedPt: inToPt(dimensions.bleedIn),
    safeMarginPt: inToPt(dimensions.safeMarginIn),
  };
}

export interface SpreadGeometryPt extends PageGeometryPt {
  isSpread: boolean;
  totalWidthPt: number;
  totalHeightPt: number;
  gutterXPt: number | null;
}

export function getSpreadGeometryPt(
  dimensions: AlbumDimensions,
  hasPartnerPage: boolean
): SpreadGeometryPt {
  const single = getPageSizePt(dimensions);
  return {
    ...single,
    isSpread: hasPartnerPage,
    totalWidthPt: hasPartnerPage ? round2(single.widthPt * 2) : single.widthPt,
    totalHeightPt: single.heightPt,
    gutterXPt: hasPartnerPage ? single.widthPt : null,
  };
}

/**
 * Computes canvas scale (screen CSS px per document point) to fit document neatly inside viewport.
 */
export function computeFitScale(
  viewportWidthPx: number,
  viewportHeightPx: number,
  docWidthPt: number,
  docHeightPt: number,
  paddingPx: number = 96
): number {
  if (viewportWidthPx <= 0 || viewportHeightPx <= 0 || docWidthPt <= 0 || docHeightPt <= 0) {
    return 0.5;
  }
  const availW = Math.max(200, viewportWidthPx - paddingPx * 2);
  const availH = Math.max(200, viewportHeightPx - paddingPx * 2);
  const scale = Math.min(availW / docWidthPt, availH / docHeightPt);
  return Math.max(0.15, Math.min(2.5, Math.round(scale * 1000) / 1000));
}

/**
 * Normalizes any Phase 1 object (stored in inches without coordUnit: 'pt') into canonical points (pt).
 * Objects already marked coordUnit: 'pt' pass through untouched.
 */
export function normalizeObjectToPt(obj: CanvasObject): CanvasObject {
  const normalizedType =
    obj.type === 'shape'
      ? obj.shapeKind === 'line'
        ? 'line'
        : obj.shapeKind === 'circle'
        ? 'circle'
        : obj.shapeKind === 'decorative'
        ? 'decorative'
        : 'rectangle'
      : obj.type;

  if (obj.coordUnit === 'pt') {
    if (obj.type === 'shape') {
      return {
        ...obj,
        type: normalizedType,
      } as CanvasObject;
    }
    return obj;
  }

  const base = {
    ...obj,
    type: normalizedType,
    coordUnit: 'pt' as const,
    x: inToPt(obj.x),
    y: inToPt(obj.y),
    width: Math.max(12, inToPt(obj.width)),
    height: Math.max(8, inToPt(obj.height)),
  };

  if (base.type === 'image') {
    const img = obj as Extract<CanvasObject, { type: 'image' }>;
    return {
      ...base,
      cornerRadiusPt:
        typeof img.cornerRadiusPt === 'number'
          ? img.cornerRadiusPt
          : inToPt(img.cornerRadiusIn || 0),
    } as CanvasObject;
  }

  return base as CanvasObject;
}

export function normalizePageObjectsToPt(page: AlbumPage): AlbumPage {
  return {
    ...page,
    objects: (page.objects || []).map((obj, index) => ({
      ...normalizeObjectToPt(obj),
      zIndex: typeof obj.zIndex === 'number' ? obj.zIndex : index + 1,
    })),
  };
}

/**
 * Resolves which pages are visible in the current single or double-page spread view.
 * Cover (page 1) and Back Cover (last page) always render as single pages even in spread mode;
 * inside pages pair cleanly as (2,3), (4,5), (6,7), etc.
 */
export function getVisibleSpreadPages(
  pages: AlbumPage[],
  activePageId: string | null,
  viewMode: 'single' | 'spread'
): { leftPage: AlbumPage | null; rightPage: AlbumPage | null } {
  if (pages.length === 0) return { leftPage: null, rightPage: null };
  const idx = Math.max(
    0,
    pages.findIndex((p) => p.id === activePageId)
  );
  const active = pages[idx];
  if (!active) return { leftPage: pages[0], rightPage: null };

  if (viewMode === 'single' || active.type === 'cover' || active.type === 'backCover') {
    return { leftPage: active, rightPage: null };
  }

  // Pair inside pages naturally: even pageNumber (2,4,6...) is Left, odd pageNumber (3,5,7...) is Right
  const isEvenNumber = active.pageNumber % 2 === 0;
  if (isEvenNumber) {
    const next = pages[idx + 1];
    if (next && next.type === 'inside') {
      return { leftPage: active, rightPage: next };
    }
    return { leftPage: active, rightPage: null };
  } else {
    const prev = pages[idx - 1];
    if (prev && prev.type === 'inside') {
      return { leftPage: prev, rightPage: active };
    }
    return { leftPage: active, rightPage: null };
  }
}
