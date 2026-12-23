import {
  clip,
  concatTransformationMatrix,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  setCharacterSpacing,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import type { TextCanvasObject } from '../../types/album';
import type { PdfOutputSheet, PdfSheetSlot } from '../../types/pdfExport';
import { computeObjectPdfMatrix } from './coordinateConverter';
import type { PdfFontManager } from './fontManager';
import { parseHexToPdfRgb, sanitizePdfTextForFont } from './shapeRenderer';

/**
 * Measures string width at a given font size including custom character letter spacing (pt).
 */
export function measureTrackedTextWidth(
  text: string,
  font: PDFFont,
  fontSizePt: number,
  letterSpacingPt: number
): number {
  if (!text) return 0;
  const baseWidth = font.widthOfTextAtSize(text, fontSizePt);
  const trackingExtra = Math.max(0, text.length - 1) * letterSpacingPt;
  return baseWidth + trackingExtra;
}

/**
 * Word-wraps multi-paragraph text to match Konva's `wrap="word"` behavior while preserving explicit newlines.
 */
export function wrapTextLines(
  text: string,
  maxWidthPt: number,
  font: PDFFont,
  fontSizePt: number,
  letterSpacingPt: number
): string[] {
  const safeMaxWidth = Math.max(fontSizePt, maxWidthPt);
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (para.length === 0) {
      lines.push('');
      continue;
    }

    const words = para.split(/(\s+)/);
    let currentLine = '';

    for (const token of words) {
      if (token.length === 0) continue;
      const candidate = currentLine + token;
      const candidateTrimmed = candidate.trimEnd();
      const width = measureTrackedTextWidth(candidateTrimmed, font, fontSizePt, letterSpacingPt);

      if (width <= safeMaxWidth || currentLine.trim().length === 0) {
        currentLine = candidate;
      } else {
        lines.push(currentLine.trimEnd());
        currentLine = token.trimStart();
      }
    }

    if (currentLine.length > 0) {
      lines.push(currentLine.trimEnd());
    }
  }

  return lines;
}

/**
 * Renders a TextCanvasObject into crisp vector PDF text preserving:
 * - Embedded TrueType font family, weight, and italic style
 * - Exact fontSizePt, lineHeight, letterSpacingEm, color, opacity
 * - Text alignment (left / center / right)
 * - Word wrapping and explicit line breaks
 * - Text box dimensions (clipped cleanly to [0..width, 0..height])
 * - Exact clockwise Konva rotation and trim-relative coordinates
 */
export async function renderTextObjectToPdf(params: {
  pdfPage: PDFPage;
  obj: TextCanvasObject;
  sheet: PdfOutputSheet;
  slot: PdfSheetSlot;
  fontManager: PdfFontManager;
}): Promise<void> {
  const { pdfPage, obj, sheet, slot, fontManager } = params;
  const opacity = Math.max(0, Math.min(1, Number.isFinite(obj.opacity) ? obj.opacity : 1));
  if (opacity <= 0 || !obj.content) return;

  const w = Math.max(4, obj.width);
  const h = Math.max(4, obj.height);
  const fontSizePt = Math.max(4, Number.isFinite(obj.fontSizePt) ? obj.fontSizePt : 14);
  const lineHeightMultiplier = Math.max(0.8, Number.isFinite(obj.lineHeight) ? obj.lineHeight : 1.3);
  const lineHeightPt = fontSizePt * lineHeightMultiplier;
  const letterSpacingPt = (Number.isFinite(obj.letterSpacingEm) ? obj.letterSpacingEm : 0) * fontSizePt;

  const { font } = await fontManager.resolveFont(
    obj.fontFamily || 'Cormorant Garamond',
    obj.fontWeight || 400,
    obj.fontStyle || 'normal'
  );

  const safeContent = sanitizePdfTextForFont(obj.content, font);
  const lines = wrapTextLines(safeContent, w, font, fontSizePt, letterSpacingPt);
  const color = parseHexToPdfRgb(obj.color) ?? rgb(0.16, 0.157, 0.149);

  const matrix = computeObjectPdfMatrix(
    obj.x,
    obj.y,
    h,
    obj.rotation || 0,
    sheet,
    slot.trimOffsetXPt
  );

  // Align baseline vertically to match Konva's top-aligned text layout inside [0..h]
  const ascentPt = font.heightAtSize(fontSizePt, { descender: false });
  const halfLeadingPt = Math.max(0, (lineHeightPt - ascentPt) / 2);

  pdfPage.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f),
    // Clip cleanly to text box with a generous vertical safety pad for descenders
    rectangle(-2, -fontSizePt * 0.35, w + 4, h + fontSizePt * 0.7),
    clip(),
    endPath()
  );

  if (Math.abs(letterSpacingPt) > 0.001) {
    pdfPage.pushOperators(setCharacterSpacing(letterSpacingPt));
  }

  try {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;

      const baselineY = h - (halfLeadingPt + ascentPt) - i * lineHeightPt;
      // Stop drawing lines that fall completely below the text box
      if (baselineY < -fontSizePt * 0.4) break;

      const lineWidth = measureTrackedTextWidth(line, font, fontSizePt, letterSpacingPt);
      let drawX = 0;
      if (obj.align === 'center') {
        drawX = (w - lineWidth) / 2;
      } else if (obj.align === 'right') {
        drawX = w - lineWidth;
      }

      pdfPage.drawText(line, {
        x: drawX,
        y: baselineY,
        size: fontSizePt,
        font,
        color,
        opacity,
      });
    }
  } finally {
    pdfPage.pushOperators(popGraphicsState());
  }
}
