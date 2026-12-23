import {
  appendBezierCurve,
  clip,
  closePath,
  concatTransformationMatrix,
  endPath,
  fill,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setFillingColor,
  setLineWidth,
  setStrokingColor,
  stroke,
  type PDFPage,
  type RGB,
} from 'pdf-lib';
import type { ShapeCanvasObject } from '../../types/album';
import type { PdfOutputSheet, PdfSheetSlot } from '../../types/pdfExport';
import {
  computeBleedExtendedBounds,
  computeObjectPdfMatrix,
} from './coordinateConverter';
import type { PdfFontManager } from './fontManager';

/**
 * Parses a #RRGGBB or #RGB hex string into a pdf-lib RGB color.
 * Returns null for 'transparent' or empty strings.
 */
export function parseHexToPdfRgb(hex: string | undefined | null): RGB | null {
  if (!hex) return null;
  const trimmed = hex.trim();
  if (!trimmed || trimmed.toLowerCase() === 'transparent' || trimmed.toLowerCase() === 'none') {
    return null;
  }
  const clean = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  if (clean.length === 3 && /^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return rgb(r, g, b);
  }
  if (clean.length === 6 && /^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return rgb(r, g, b);
  }
  return rgb(0.16, 0.157, 0.149); // fallback LEQIR charcoal #292826
}

/**
 * Builds PDF path operators for a rectangle with per-corner radii in local bottom-left PDF space [0..w, 0..h].
 * Corner order matches CSS/Konva: topLeft, topRight, bottomRight, bottomLeft.
 */
export function buildRoundedRectPathOperators(
  x: number,
  y: number,
  w: number,
  h: number,
  radii: { tl: number; tr: number; br: number; bl: number }
) {
  const maxR = Math.min(w / 2, h / 2);
  const tl = Math.max(0, Math.min(radii.tl, maxR));
  const tr = Math.max(0, Math.min(radii.tr, maxR));
  const br = Math.max(0, Math.min(radii.br, maxR));
  const bl = Math.max(0, Math.min(radii.bl, maxR));
  const k = 0.5522847498; // cubic Bezier circle constant

  const ops = [moveTo(x + bl, y)];

  // Bottom edge -> bottom-right corner
  ops.push(lineTo(x + w - br, y));
  if (br > 0) {
    ops.push(
      appendBezierCurve(
        x + w - br + br * k,
        y,
        x + w,
        y + br - br * k,
        x + w,
        y + br
      )
    );
  }

  // Right edge -> top-right corner
  ops.push(lineTo(x + w, y + h - tr));
  if (tr > 0) {
    ops.push(
      appendBezierCurve(
        x + w,
        y + h - tr + tr * k,
        x + w - tr + tr * k,
        y + h,
        x + w - tr,
        y + h
      )
    );
  }

  // Top edge -> top-left corner
  ops.push(lineTo(x + tl, y + h));
  if (tl > 0) {
    ops.push(
      appendBezierCurve(
        x + tl - tl * k,
        y + h,
        x,
        y + h - tl + tl * k,
        x,
        y + h - tl
      )
    );
  }

  // Left edge -> bottom-left corner
  ops.push(lineTo(x, y + bl));
  if (bl > 0) {
    ops.push(
      appendBezierCurve(
        x,
        y + bl - bl * k,
        x + bl - bl * k,
        y,
        x + bl,
        y
      )
    );
  }

  ops.push(closePath());
  return ops;
}

/**
 * Pushes a rounded-rectangle or standard rectangular clipping path onto the PDF graphics state.
 */
export function pushRoundedRectClip(
  pdfPage: PDFPage,
  x: number,
  y: number,
  w: number,
  h: number,
  cornerRadiusPt: number
): void {
  const r = Math.max(0, Math.min(cornerRadiusPt, w / 2, h / 2));
  const pathOps = buildRoundedRectPathOperators(x, y, w, h, {
    tl: r,
    tr: r,
    br: r,
    bl: r,
  });
  pdfPage.pushOperators(...pathOps, clip(), endPath());
}

/**
 * Renders any ShapeCanvasObject (rectangle, circle/ellipse, line, or decorative vector element)
 * with exact Konva-compatible position, rotation, opacity, fill, stroke, and bleed extension.
 */
export async function renderShapeObjectToPdf(params: {
  pdfPage: PDFPage;
  obj: ShapeCanvasObject;
  sheet: PdfOutputSheet;
  slot: PdfSheetSlot;
  pageWidthPt: number;
  pageHeightPt: number;
  fontManager: PdfFontManager;
}): Promise<void> {
  const { pdfPage, obj, sheet, slot, pageWidthPt, pageHeightPt, fontManager } = params;
  const kind = obj.type === 'shape' ? obj.shapeKind ?? 'rectangle' : obj.type;
  const opacity = Math.max(0, Math.min(1, Number.isFinite(obj.opacity) ? obj.opacity : 1));
  if (opacity <= 0) return;

  // Eligible edge-touching rectangles extend cleanly into outer bleed area
  const bounds =
    kind === 'rectangle'
      ? computeBleedExtendedBounds(obj, pageWidthPt, pageHeightPt, sheet.bleedPt, slot.bleedEdges)
      : { x: obj.x, y: obj.y, width: obj.width, height: obj.height, extended: false };

  const w = Math.max(1, bounds.width);
  const h = Math.max(1, bounds.height);

  const matrix = computeObjectPdfMatrix(
    bounds.x,
    bounds.y,
    h,
    obj.rotation || 0,
    sheet,
    slot.trimOffsetXPt
  );

  const fillColor = parseHexToPdfRgb(obj.fill);
  const strokeColor = parseHexToPdfRgb(obj.stroke) ?? rgb(0.663, 0.639, 0.608);
  const strokeW = Math.max(0, obj.strokeWidthPt ?? 0);

  pdfPage.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f)
  );

  try {
    if (kind === 'rectangle') {
      const radius = Math.max(0, obj.cornerRadiusPt ?? 0);
      if (radius > 0.2) {
        const pathOps = buildRoundedRectPathOperators(0, 0, w, h, {
          tl: radius,
          tr: radius,
          br: radius,
          bl: radius,
        });
        if (fillColor) {
          pdfPage.pushOperators(
            pushGraphicsState(),
            setFillingColor(fillColor),
            ...pathOps,
            fill(),
            popGraphicsState()
          );
        }
        if (strokeW > 0) {
          pdfPage.pushOperators(
            pushGraphicsState(),
            setStrokingColor(strokeColor),
            setLineWidth(strokeW),
            ...pathOps,
            stroke(),
            popGraphicsState()
          );
        }
      } else {
        pdfPage.drawRectangle({
          x: 0,
          y: 0,
          width: w,
          height: h,
          color: fillColor ?? undefined,
          opacity,
          borderColor: strokeW > 0 ? strokeColor : undefined,
          borderWidth: strokeW > 0 ? strokeW : undefined,
          borderOpacity: strokeW > 0 ? opacity : undefined,
        });
      }
      return;
    }

    if (kind === 'circle') {
      pdfPage.drawEllipse({
        x: w / 2,
        y: h / 2,
        xScale: Math.max(2, w / 2),
        yScale: Math.max(2, h / 2),
        color: fillColor ?? undefined,
        opacity,
        borderColor: strokeW > 0 ? strokeColor : undefined,
        borderWidth: strokeW > 0 ? strokeW : undefined,
        borderOpacity: strokeW > 0 ? opacity : undefined,
      });
      return;
    }

    if (kind === 'line') {
      pdfPage.drawLine({
        start: { x: 0, y: h / 2 },
        end: { x: w, y: h / 2 },
        thickness: Math.max(0.75, strokeW || 1),
        color: strokeColor,
        opacity,
      });
      return;
    }

    // DECORATIVE VECTOR ELEMENTS (matching EditorCanvas.tsx)
    if (kind === 'decorative') {
      const decKind = obj.decorativeKind || 'monogram-frame';
      if (decKind === 'editorial-divider') {
        const lw = Math.max(0.8, strokeW);
        pdfPage.drawLine({
          start: { x: 0, y: h / 2 },
          end: { x: w * 0.43, y: h / 2 },
          thickness: lw,
          color: strokeColor,
          opacity,
        });
        pdfPage.drawLine({
          start: { x: w * 0.57, y: h / 2 },
          end: { x: w, y: h / 2 },
          thickness: lw,
          color: strokeColor,
          opacity,
        });
        // Center rotated diamond
        const cx = w / 2;
        const cy = h / 2;
        const halfDiag = 4.24;
        pdfPage.pushOperators(
          pushGraphicsState(),
          setStrokingColor(strokeColor),
          setLineWidth(lw),
          moveTo(cx, cy + halfDiag),
          lineTo(cx + halfDiag, cy),
          lineTo(cx, cy - halfDiag),
          lineTo(cx - halfDiag, cy),
          closePath(),
          stroke(),
          popGraphicsState()
        );
      } else if (decKind === 'arch-frame') {
        const archR = Math.min((w - 2) / 2, h - 2);
        const pathOps = buildRoundedRectPathOperators(1, 1, Math.max(4, w - 2), Math.max(4, h - 2), {
          tl: archR,
          tr: archR,
          br: 0,
          bl: 0,
        });
        pdfPage.pushOperators(
          pushGraphicsState(),
          setStrokingColor(strokeColor),
          setLineWidth(Math.max(1, strokeW)),
          ...pathOps,
          stroke(),
          popGraphicsState()
        );
      } else if (decKind === 'corner-ornament') {
        const lw = Math.max(1, strokeW);
        // Top-left L corner (in local bottom-left PDF coordinates: top is y = h)
        pdfPage.pushOperators(
          pushGraphicsState(),
          setStrokingColor(strokeColor),
          setLineWidth(lw),
          moveTo(0, h * 0.65),
          lineTo(0, h),
          lineTo(w * 0.35, h),
          stroke(),
          // Bottom-right L corner
          moveTo(w * 0.65, 0),
          lineTo(w, 0),
          lineTo(w, h * 0.35),
          stroke(),
          popGraphicsState()
        );
      } else {
        // monogram-frame: double concentric vector rings + centered italic serif monogram
        const outerR = Math.max(6, Math.min(w, h) / 2 - 1);
        const innerR = Math.max(4, Math.min(w, h) / 2 - 4.5);
        pdfPage.drawCircle({
          x: w / 2,
          y: h / 2,
          size: outerR,
          borderColor: strokeColor,
          borderWidth: Math.max(0.9, strokeW),
          borderOpacity: opacity,
        });
        pdfPage.drawCircle({
          x: w / 2,
          y: h / 2,
          size: innerR,
          borderColor: strokeColor,
          borderWidth: 0.5,
          borderOpacity: opacity,
        });

        const monogramText = obj.monogramText || 'L·A';
        const fontSize = Math.max(11, Math.min(w, h) * 0.28);
        const { font } = await fontManager.resolveFont('Cormorant Garamond', 400, 'italic');
        const safeText = sanitizePdfTextForFont(monogramText, font);
        const textWidth = font.widthOfTextAtSize(safeText, fontSize);
        pdfPage.drawText(safeText, {
          x: (w - textWidth) / 2,
          y: h / 2 - fontSize * 0.32,
          size: fontSize,
          font,
          color: rgb(0.16, 0.157, 0.149),
          opacity,
        });
      }
    }
  } finally {
    pdfPage.pushOperators(popGraphicsState());
  }
}

/**
 * Replaces characters unencodable by a PDF font (e.g. when falling back to WinAnsi standard fonts)
 * so text rendering never crashes PDF generation.
 */
export function sanitizePdfTextForFont(text: string, font: { encodeText: (s: string) => unknown }): string {
  try {
    font.encodeText(text);
    return text;
  } catch {
    let safe = '';
    for (const ch of text) {
      try {
        font.encodeText(ch);
        safe += ch;
      } catch {
        // Replace common typographic punctuation with ASCII equivalents if unsupported by fallback font
        if (ch === '—' || ch === '–') safe += '-';
        else if (ch === '“' || ch === '”') safe += '"';
        else if (ch === '‘' || ch === '’') safe += "'";
        else if (ch === '·' || ch === '•') safe += '.';
        else if (ch === '…') safe += '...';
        else safe += ' ';
      }
    }
    return safe;
  }
}
