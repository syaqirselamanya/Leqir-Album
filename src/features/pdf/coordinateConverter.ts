import type { AlbumDimensions, AlbumPage, CanvasObject } from '../../types/album';
import type { PdfExportConfig, PdfOutputSheet, PdfSheetSlot } from '../../types/pdfExport';
import { getPageSizePt, mmToPt, round2 } from '../editor/coordinates';

export interface PdfAffineMatrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export interface PdfPoint {
  x: number;
  y: number;
}

export interface PdfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Resolves active bleed in millimetres and canonical PDF points (72 pt/in).
 */
export function resolveBleedMetrics(config: Pick<PdfExportConfig, 'bleedPreset' | 'customBleedMm'>): {
  bleedMm: number;
  bleedPt: number;
} {
  if (config.bleedPreset === 'none') {
    return { bleedMm: 0, bleedPt: 0 };
  }
  if (config.bleedPreset === '3mm') {
    return { bleedMm: 3, bleedPt: mmToPt(3) };
  }
  const safeMm = Math.max(0, Math.min(25, Number.isFinite(config.customBleedMm) ? config.customBleedMm : 0));
  return {
    bleedMm: round2(safeMm),
    bleedPt: mmToPt(safeMm),
  };
}

/**
 * Converts a single point from Konva page-local trim coordinates (top-left origin, Y downward)
 * into PDF sheet MediaBox coordinates (bottom-left origin, Y upward).
 */
export function canvasPointToPdfPoint(
  canvasXPt: number,
  canvasYPt: number,
  sheet: Pick<PdfOutputSheet, 'bleedPt' | 'mediaHeightPt'>,
  trimOffsetXPt: number
): PdfPoint {
  const trimOriginX = sheet.bleedPt + trimOffsetXPt;
  const trimTopY = sheet.mediaHeightPt - sheet.bleedPt;
  return {
    x: round2(trimOriginX + canvasXPt),
    y: round2(trimTopY - canvasYPt),
  };
}

/**
 * Converts an axis-aligned rectangle from Konva page-local trim coordinates (top-left origin)
 * into PDF sheet MediaBox rectangle (bottom-left origin).
 */
export function canvasRectToPdfRect(
  xPt: number,
  yPt: number,
  widthPt: number,
  heightPt: number,
  sheet: Pick<PdfOutputSheet, 'bleedPt' | 'mediaHeightPt'>,
  trimOffsetXPt: number
): PdfRect {
  const trimOriginX = sheet.bleedPt + trimOffsetXPt;
  const trimTopY = sheet.mediaHeightPt - sheet.bleedPt;
  return {
    x: round2(trimOriginX + xPt),
    y: round2(trimTopY - yPt - heightPt),
    width: round2(widthPt),
    height: round2(heightPt),
  };
}

/**
 * Computes the exact PDF CTM affine matrix [a, b, c, d, e, f] mapping an object's local
 * upright PDF box [0..width, 0..height] (bottom-left origin) onto the PDF sheet MediaBox,
 * matching Konva's clockwise rotation around the object's top-left pivot (x, y).
 */
export function computeObjectPdfMatrix(
  xPt: number,
  yPt: number,
  heightPt: number,
  rotationDeg: number,
  sheet: Pick<PdfOutputSheet, 'bleedPt' | 'mediaHeightPt'>,
  trimOffsetXPt: number
): PdfAffineMatrix {
  const trimOriginX = sheet.bleedPt + trimOffsetXPt;
  const trimTopY = sheet.mediaHeightPt - sheet.bleedPt;
  const rad = ((Number.isFinite(rotationDeg) ? rotationDeg : 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  return {
    a: cos,
    b: -sin,
    c: sin,
    d: cos,
    e: trimOriginX + xPt - heightPt * sin,
    f: trimTopY - yPt - heightPt * cos,
  };
}

/**
 * Applies a PDF affine matrix to a local point (ux, uy) for exact geometry verification.
 */
export function transformLocalPoint(matrix: PdfAffineMatrix, ux: number, uy: number): PdfPoint {
  return {
    x: round2(matrix.a * ux + matrix.c * uy + matrix.e),
    y: round2(matrix.b * ux + matrix.d * uy + matrix.f),
  };
}

/**
 * Computes bleed-extended object geometry for eligible full-bleed / edge-touching images and shapes.
 * Only extends edges that touch (within tolerancePt) an OUTER trim boundary of the sheet slot
 * (never extends across the center spine gutter of a double-page spread, and never extends text).
 */
export function computeBleedExtendedBounds(
  obj: Pick<CanvasObject, 'type' | 'x' | 'y' | 'width' | 'height' | 'rotation'>,
  pageWidthPt: number,
  pageHeightPt: number,
  bleedPt: number,
  bleedEdges: PdfSheetSlot['bleedEdges'],
  tolerancePt = 2.5
): { x: number; y: number; width: number; height: number; extended: boolean } {
  if (bleedPt <= 0 || obj.type === 'text' || Math.abs(obj.rotation || 0) > 0.01) {
    return { x: obj.x, y: obj.y, width: obj.width, height: obj.height, extended: false };
  }

  let leftExt = 0;
  let rightExt = 0;
  let topExt = 0;
  let bottomExt = 0;

  if (bleedEdges.left && obj.x <= tolerancePt) {
    leftExt = bleedPt;
  }
  if (bleedEdges.right && obj.x + obj.width >= pageWidthPt - tolerancePt) {
    rightExt = bleedPt;
  }
  if (bleedEdges.top && obj.y <= tolerancePt) {
    topExt = bleedPt;
  }
  if (bleedEdges.bottom && obj.y + obj.height >= pageHeightPt - tolerancePt) {
    bottomExt = bleedPt;
  }

  const extended = leftExt > 0 || rightExt > 0 || topExt > 0 || bottomExt > 0;
  if (!extended) {
    return { x: obj.x, y: obj.y, width: obj.width, height: obj.height, extended: false };
  }

  return {
    x: round2(obj.x - leftExt),
    y: round2(obj.y - topExt),
    width: round2(obj.width + leftExt + rightExt),
    height: round2(obj.height + topExt + bottomExt),
    extended: true,
  };
}

/**
 * Parses a human-friendly 1-based page range string such as "1, 3-5, 8".
 * Returns sorted unique 1-based page numbers, or an error message if malformed/out-of-bounds.
 */
export function parseCustomPageRange(
  rangeInput: string,
  maxPageNumber: number
): { pageNumbers: number[]; error: string | null } {
  const trimmed = rangeInput.trim();
  if (!trimmed) {
    return { pageNumbers: [], error: 'Enter at least one page number or range (for example: 1, 2-5).' };
  }
  const tokens = trimmed.split(',').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) {
    return { pageNumbers: [], error: 'Page range cannot be empty.' };
  }

  const selected = new Set<number>();
  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const n = Number(token);
      if (n < 1 || n > maxPageNumber) {
        return {
          pageNumbers: [],
          error: `Page ${n} is out of bounds (album has ${maxPageNumber} pages).`,
        };
      }
      selected.add(n);
      continue;
    }

    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end < 1 || start > maxPageNumber || end > maxPageNumber) {
        return {
          pageNumbers: [],
          error: `Range "${token}" exceeds album page bounds (1–${maxPageNumber}).`,
        };
      }
      if (start > end) {
        return {
          pageNumbers: [],
          error: `Range "${token}" has a start page greater than its end page.`,
        };
      }
      for (let p = start; p <= end; p++) {
        selected.add(p);
      }
      continue;
    }

    return {
      pageNumbers: [],
      error: `Invalid page range token "${token}". Use numbers and hyphens like "1, 3-6".`,
    };
  }

  return {
    pageNumbers: Array.from(selected).sort((a, b) => a - b),
    error: null,
  };
}

/**
 * Selects which album pages are included for a given export configuration, preserving sequence.
 */
export function selectPagesForExport(
  pages: AlbumPage[],
  config: Pick<
    PdfExportConfig,
    'pageScope' | 'customPageRange' | 'pageOrder' | 'coverMode' | 'includeFrontCover' | 'includeBackCover'
  >
): { pages: AlbumPage[]; error: string | null } {
  const ordered = [...pages].sort((a, b) => a.pageNumber - b.pageNumber);
  if (ordered.length === 0) {
    return { pages: [], error: 'Album contains no pages to export.' };
  }

  let effectiveScope = config.pageScope;
  if (config.coverMode === 'cover-separate') {
    effectiveScope = 'cover-only';
  } else if (config.coverMode === 'interior-only') {
    effectiveScope = 'interior-only';
  }

  let filtered: AlbumPage[] = [];

  if (effectiveScope === 'cover-only') {
    filtered = ordered.filter((p) => {
      if (p.type === 'cover') return config.includeFrontCover;
      if (p.type === 'backCover') return config.includeBackCover;
      return false;
    });
    if (filtered.length === 0) {
      return { pages: [], error: 'No cover pages are configured or enabled for cover export.' };
    }
  } else if (effectiveScope === 'interior-only') {
    filtered = ordered.filter((p) => p.type === 'inside');
    if (filtered.length === 0) {
      return { pages: [], error: 'Album has no interior pages to export.' };
    }
  } else if (effectiveScope === 'custom-range') {
    const maxNum = ordered[ordered.length - 1].pageNumber;
    const parsed = parseCustomPageRange(config.customPageRange, maxNum);
    if (parsed.error) {
      return { pages: [], error: parsed.error };
    }
    const set = new Set(parsed.pageNumbers);
    filtered = ordered.filter((p) => set.has(p.pageNumber));
    if (filtered.length === 0) {
      return { pages: [], error: 'No album pages matched the specified custom range.' };
    }
  } else {
    // All pages, respecting cover toggles
    filtered = ordered.filter((p) => {
      if (p.type === 'cover' && !config.includeFrontCover) return false;
      if (p.type === 'backCover' && !config.includeBackCover) return false;
      return true;
    });
  }

  if (config.pageOrder === 'reverse') {
    filtered = [...filtered].reverse();
  }

  return { pages: filtered, error: null };
}

/**
 * Builds the physical PDF output sheet plan (single pages, double-page spreads, or cover wrap with spine).
 */
export function buildPdfSheetPlan(
  selectedPages: AlbumPage[],
  dimensions: AlbumDimensions,
  config: Pick<
    PdfExportConfig,
    | 'impositionMode'
    | 'pageScope'
    | 'coverMode'
    | 'bleedPreset'
    | 'customBleedMm'
    | 'spineWidthMm'
    | 'spineBackgroundColor'
    | 'spineTitleText'
  >
): PdfOutputSheet[] {
  const pageGeom = getPageSizePt(dimensions);
  const { bleedPt } = resolveBleedMetrics(config);
  const W = pageGeom.widthPt;
  const H = pageGeom.heightPt;
  const safeMarginPt = pageGeom.safeMarginPt;

  const isCoverExport = config.pageScope === 'cover-only' || config.coverMode === 'cover-separate';
  const spineMm = typeof config.spineWidthMm === 'number' && config.spineWidthMm > 0 ? config.spineWidthMm : 0;

  // Print-ready flat cover wrap (Back Cover | Spine | Front Cover) when exporting cover with configured spine
  if (isCoverExport && spineMm > 0) {
    const frontCover = selectedPages.find((p) => p.type === 'cover') ?? selectedPages[0];
    const backCover = selectedPages.find((p) => p.type === 'backCover');
    if (frontCover && backCover) {
      const spinePt = mmToPt(spineMm);
      const trimW = round2(W * 2 + spinePt);
      const trimH = H;
      const mediaW = round2(trimW + bleedPt * 2);
      const mediaH = round2(trimH + bleedPt * 2);

      return [
        {
          sheetIndex: 0,
          label: `Full Cover Wrap (Back + ${round2(spineMm)} mm Spine + Front)`,
          kind: 'cover-wrap',
          trimWidthPt: trimW,
          trimHeightPt: trimH,
          bleedPt,
          mediaWidthPt: mediaW,
          mediaHeightPt: mediaH,
          trimBox: { x: bleedPt, y: bleedPt, width: trimW, height: trimH },
          bleedBox: { x: 0, y: 0, width: mediaW, height: mediaH },
          safeMarginPt,
          slots: [
            {
              page: backCover,
              trimOffsetXPt: 0,
              bleedEdges: { top: true, right: false, bottom: true, left: true },
            },
            {
              page: frontCover,
              trimOffsetXPt: round2(W + spinePt),
              bleedEdges: { top: true, right: true, bottom: true, left: false },
            },
          ],
          spine: {
            trimOffsetXPt: W,
            widthPt: spinePt,
            backgroundColor: config.spineBackgroundColor || frontCover.backgroundColor || '#FAF7F2',
            titleText: config.spineTitleText || '',
          },
        },
      ];
    }
  }

  const sheets: PdfOutputSheet[] = [];

  if (config.impositionMode === 'single-page') {
    const mediaW = round2(W + bleedPt * 2);
    const mediaH = round2(H + bleedPt * 2);

    selectedPages.forEach((page, index) => {
      const label =
        page.type === 'cover'
          ? 'Front Cover'
          : page.type === 'backCover'
          ? 'Back Cover'
          : `Page ${page.pageNumber}`;

      sheets.push({
        sheetIndex: index,
        label,
        kind: 'single',
        trimWidthPt: W,
        trimHeightPt: H,
        bleedPt,
        mediaWidthPt: mediaW,
        mediaHeightPt: mediaH,
        trimBox: { x: bleedPt, y: bleedPt, width: W, height: H },
        bleedBox: { x: 0, y: 0, width: mediaW, height: mediaH },
        safeMarginPt,
        slots: [
          {
            page,
            trimOffsetXPt: 0,
            bleedEdges: { top: true, right: true, bottom: true, left: true },
          },
        ],
      });
    });

    return sheets;
  }

  // Double-page spread imposition: Front/Back covers remain single; consecutive inside pages pair left/right
  let i = 0;
  while (i < selectedPages.length) {
    const current = selectedPages[i];
    const next = selectedPages[i + 1];

    if (current.type === 'inside' && next && next.type === 'inside') {
      const trimW = round2(W * 2);
      const mediaW = round2(trimW + bleedPt * 2);
      const mediaH = round2(H + bleedPt * 2);

      sheets.push({
        sheetIndex: sheets.length,
        label: `Spread ${current.pageNumber}–${next.pageNumber}`,
        kind: 'spread',
        trimWidthPt: trimW,
        trimHeightPt: H,
        bleedPt,
        mediaWidthPt: mediaW,
        mediaHeightPt: mediaH,
        trimBox: { x: bleedPt, y: bleedPt, width: trimW, height: H },
        bleedBox: { x: 0, y: 0, width: mediaW, height: mediaH },
        safeMarginPt,
        slots: [
          {
            page: current,
            trimOffsetXPt: 0,
            bleedEdges: { top: true, right: false, bottom: true, left: true },
          },
          {
            page: next,
            trimOffsetXPt: W,
            bleedEdges: { top: true, right: true, bottom: true, left: false },
          },
        ],
      });
      i += 2;
    } else {
      const mediaW = round2(W + bleedPt * 2);
      const mediaH = round2(H + bleedPt * 2);
      const label =
        current.type === 'cover'
          ? 'Front Cover'
          : current.type === 'backCover'
          ? 'Back Cover'
          : `Page ${current.pageNumber}`;

      sheets.push({
        sheetIndex: sheets.length,
        label,
        kind: 'single',
        trimWidthPt: W,
        trimHeightPt: H,
        bleedPt,
        mediaWidthPt: mediaW,
        mediaHeightPt: mediaH,
        trimBox: { x: bleedPt, y: bleedPt, width: W, height: H },
        bleedBox: { x: 0, y: 0, width: mediaW, height: mediaH },
        safeMarginPt,
        slots: [
          {
            page: current,
            trimOffsetXPt: 0,
            bleedEdges: { top: true, right: true, bottom: true, left: true },
          },
        ],
      });
      i += 1;
    }
  }

  return sheets;
}
