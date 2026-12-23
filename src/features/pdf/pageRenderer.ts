import {
  clip,
  degrees,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  type PDFDocument,
  type PDFPage,
} from 'pdf-lib';
import type {
  AlbumDimensions,
  ImageCanvasObject,
  ShapeCanvasObject,
  TextCanvasObject,
} from '../../types/album';
import type { AssetRecord } from '../../types/asset';
import type { PdfExportConfig, PdfOutputSheet } from '../../types/pdfExport';
import { getPageSizePt } from '../editor/coordinates';
import type { PdfFontManager } from './fontManager';
import {
  type PdfImageEmbedCache,
  renderImageObjectToPdf,
  renderPageBackgroundImageToPdf,
} from './imageRenderer';
import { parseHexToPdfRgb, renderShapeObjectToPdf, sanitizePdfTextForFont } from './shapeRenderer';
import { renderTextObjectToPdf } from './textRenderer';

/**
 * Draws standard print corner trim marks in the bleed zone (strictly outside the trim box).
 */
function drawCornerTrimMarks(pdfPage: PDFPage, sheet: PdfOutputSheet): void {
  if (sheet.bleedPt < 4) return;
  const { x: tx, y: ty, width: tw, height: th } = sheet.trimBox;
  const markLen = Math.min(sheet.bleedPt - 1.5, 10);
  const gap = 1.5;
  const markColor = rgb(0.15, 0.15, 0.15);

  const lines: Array<[{ x: number; y: number }, { x: number; y: number }]> = [
    // Bottom-left
    [{ x: tx - gap - markLen, y: ty }, { x: tx - gap, y: ty }],
    [{ x: tx, y: ty - gap - markLen }, { x: tx, y: ty - gap }],
    // Bottom-right
    [{ x: tx + tw + gap, y: ty }, { x: tx + tw + gap + markLen, y: ty }],
    [{ x: tx + tw, y: ty - gap - markLen }, { x: tx + tw, y: ty - gap }],
    // Top-left
    [{ x: tx - gap - markLen, y: ty + th }, { x: tx - gap, y: ty + th }],
    [{ x: tx, y: ty + th + gap }, { x: tx, y: ty + th + gap + markLen }],
    // Top-right
    [{ x: tx + tw + gap, y: ty + th }, { x: tx + tw + gap + markLen, y: ty + th }],
    [{ x: tx + tw, y: ty + th + gap }, { x: tx + tw, y: ty + th + gap + markLen }],
  ];

  for (const [start, end] of lines) {
    pdfPage.drawLine({ start, end, thickness: 0.4, color: markColor, opacity: 0.8 });
  }
}

/**
 * Draws subtle non-destructive proof safe margin guides when explicitly enabled by the user.
 */
function drawSafeMarginGuides(
  pdfPage: PDFPage,
  sheet: PdfOutputSheet,
  pageWidthPt: number,
  pageHeightPt: number
): void {
  const safe = sheet.safeMarginPt;
  const guideColor = rgb(0.55, 0.45, 0.33);
  for (const slot of sheet.slots) {
    const sx = sheet.bleedPt + slot.trimOffsetXPt + safe;
    const sy = sheet.bleedPt + safe;
    pdfPage.drawRectangle({
      x: sx,
      y: sy,
      width: Math.max(10, pageWidthPt - safe * 2),
      height: Math.max(10, pageHeightPt - safe * 2),
      borderColor: guideColor,
      borderWidth: 0.5,
      borderDashArray: [3, 3],
      borderOpacity: 0.65,
    });
  }
}

/**
 * Renders a complete PdfOutputSheet (single page, double-page spread, or cover wrap with spine)
 * onto a new PDFPage with exact MediaBox, TrimBox, BleedBox, and CropBox boundaries.
 */
export async function renderSheetToPdfPage(params: {
  pdfDoc: PDFDocument;
  sheet: PdfOutputSheet;
  dimensions: AlbumDimensions;
  config: PdfExportConfig;
  assetsById: Map<string, AssetRecord>;
  assetsByUrl: Map<string, AssetRecord>;
  fontManager: PdfFontManager;
  imageCache: PdfImageEmbedCache;
}): Promise<{ pdfPage: PDFPage; warnings: string[] }> {
  const {
    pdfDoc,
    sheet,
    dimensions,
    config,
    assetsById,
    assetsByUrl,
    fontManager,
    imageCache,
  } = params;

  const warnings: string[] = [];
  const pageGeom = getPageSizePt(dimensions);
  const pageW = pageGeom.widthPt;
  const pageH = pageGeom.heightPt;

  const pdfPage = pdfDoc.addPage([sheet.mediaWidthPt, sheet.mediaHeightPt]);

  // Set authoritative PDF print boundary boxes (ISO 32000 / PDF/X box semantics)
  pdfPage.setMediaBox(0, 0, sheet.mediaWidthPt, sheet.mediaHeightPt);
  pdfPage.setCropBox(0, 0, sheet.mediaWidthPt, sheet.mediaHeightPt);
  pdfPage.setBleedBox(
    sheet.bleedBox.x,
    sheet.bleedBox.y,
    sheet.bleedBox.width,
    sheet.bleedBox.height
  );
  pdfPage.setTrimBox(
    sheet.trimBox.x,
    sheet.trimBox.y,
    sheet.trimBox.width,
    sheet.trimBox.height
  );

  // 1. Optional Spine Background & Vertical Spine Typography (Cover Wrap mode)
  if (sheet.spine && sheet.spine.widthPt > 0) {
    const spineBg = parseHexToPdfRgb(sheet.spine.backgroundColor) ?? rgb(0.98, 0.969, 0.949);
    const spineX = sheet.bleedPt + sheet.spine.trimOffsetXPt;
    pdfPage.drawRectangle({
      x: spineX,
      y: 0,
      width: sheet.spine.widthPt,
      height: sheet.mediaHeightPt,
      color: spineBg,
    });

    // Subtle fold crease guides inside bleed zone only
    if (sheet.bleedPt >= 4) {
      const markLen = Math.min(sheet.bleedPt - 1.5, 8);
      for (const foldX of [spineX, spineX + sheet.spine.widthPt]) {
        pdfPage.drawLine({
          start: { x: foldX, y: 1.5 },
          end: { x: foldX, y: 1.5 + markLen },
          thickness: 0.4,
          color: rgb(0.3, 0.3, 0.3),
        });
        pdfPage.drawLine({
          start: { x: foldX, y: sheet.mediaHeightPt - 1.5 - markLen },
          end: { x: foldX, y: sheet.mediaHeightPt - 1.5 },
          thickness: 0.4,
          color: rgb(0.3, 0.3, 0.3),
        });
      }
    }

    if (sheet.spine.titleText.trim() && sheet.spine.widthPt >= 10) {
      const { font } = await fontManager.resolveFont('Cormorant Garamond', 400, 'normal');
      const safeTitle = sanitizePdfTextForFont(sheet.spine.titleText.trim(), font);
      const spineFontSize = Math.max(7, Math.min(13, sheet.spine.widthPt * 0.42));
      const textWidth = font.widthOfTextAtSize(safeTitle, spineFontSize);
      pdfPage.drawText(safeTitle, {
        x: spineX + sheet.spine.widthPt / 2 - spineFontSize * 0.32,
        y: sheet.bleedPt + (pageH + textWidth) / 2,
        size: spineFontSize,
        font,
        color: rgb(0.16, 0.157, 0.149),
        rotate: degrees(-90),
      });
    }
  }

  // 2. Render each page slot in exact layer order
  for (const slot of sheet.slots) {
    const leftExt = slot.bleedEdges.left ? sheet.bleedPt : 0;
    const rightExt = slot.bleedEdges.right ? sheet.bleedPt : 0;
    const topExt = slot.bleedEdges.top ? sheet.bleedPt : 0;
    const bottomExt = slot.bleedEdges.bottom ? sheet.bleedPt : 0;

    const slotClipX = sheet.bleedPt + slot.trimOffsetXPt - leftExt;
    const slotClipY = sheet.bleedPt - bottomExt;
    const slotClipW = pageW + leftExt + rightExt;
    const slotClipH = pageH + topExt + bottomExt;

    // Clip every slot strictly to its trim + outer bleed bounds (never bleeds across center spread gutter!)
    pdfPage.pushOperators(
      pushGraphicsState(),
      rectangle(slotClipX, slotClipY, slotClipW, slotClipH),
      clip(),
      endPath()
    );

    try {
      // 2a. Page Background Fill (extended to bleed automatically)
      const bgRgb = parseHexToPdfRgb(slot.page.backgroundColor) ?? rgb(1, 1, 1);
      pdfPage.drawRectangle({
        x: slotClipX,
        y: slotClipY,
        width: slotClipW,
        height: slotClipH,
        color: bgRgb,
      });

      // 2b. Full-Bleed Page Background Photograph (if assigned)
      if (slot.page.backgroundImageUrl) {
        await renderPageBackgroundImageToPdf({
          pdfPage,
          imageUrl: slot.page.backgroundImageUrl,
          sheet,
          slot,
          pageWidthPt: pageW,
          pageHeightPt: pageH,
          config,
          imageCache,
        });
      }

      // 2c. Sorted Visible Editable Objects (preserving exact zIndex order)
      const sortedObjects = [...(slot.page.objects || [])]
        .filter((o) => o.visible)
        .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

      for (const obj of sortedObjects) {
        if (obj.type === 'image') {
          const res = await renderImageObjectToPdf({
            pdfPage,
            obj: obj as ImageCanvasObject,
            sheet,
            slot,
            pageWidthPt: pageW,
            pageHeightPt: pageH,
            config,
            assetsById,
            assetsByUrl,
            imageCache,
          });
          if (res.warning) warnings.push(res.warning);
        } else if (obj.type === 'text') {
          await renderTextObjectToPdf({
            pdfPage,
            obj: obj as TextCanvasObject,
            sheet,
            slot,
            fontManager,
          });
        } else {
          await renderShapeObjectToPdf({
            pdfPage,
            obj: obj as ShapeCanvasObject,
            sheet,
            slot,
            pageWidthPt: pageW,
            pageHeightPt: pageH,
            fontManager,
          });
        }
      }

      // 2d. Optional Editorial Page Numbers (inside pages only)
      if (config.includePageNumbers && slot.page.type === 'inside') {
        const { font } = await fontManager.resolveFont('IBM Plex Mono', 400, 'normal');
        const label = String(slot.page.pageNumber).padStart(2, '0');
        const size = 8.5;
        const labelW = font.widthOfTextAtSize(label, size);
        const isRightSpreadSide = sheet.kind === 'spread' && slot.trimOffsetXPt > 0;
        const numX =
          sheet.kind === 'spread'
            ? isRightSpreadSide
              ? sheet.bleedPt + slot.trimOffsetXPt + pageW - sheet.safeMarginPt - labelW
              : sheet.bleedPt + slot.trimOffsetXPt + sheet.safeMarginPt
            : sheet.bleedPt + slot.trimOffsetXPt + (pageW - labelW) / 2;

        pdfPage.drawText(label, {
          x: numX,
          y: sheet.bleedPt + Math.max(14, sheet.safeMarginPt * 0.45),
          size,
          font,
          color: rgb(0.4, 0.38, 0.35),
          opacity: 0.85,
        });
      }
    } finally {
      pdfPage.pushOperators(popGraphicsState());
    }
  }

  // 3. Optional Proof Safe Margin Guides & Bleed Corner Trim Marks
  if (config.showSafeMarginGuides) {
    drawSafeMarginGuides(pdfPage, sheet, pageW, pageH);
  }
  if (config.showTrimMarks && sheet.bleedPt > 0) {
    drawCornerTrimMarks(pdfPage, sheet);
  }

  // 4. Server-Enforced Commercial Watermark (Free Plan Proofs) OR Studio Branding Colophon (Creator/Studio)
  if (config.commercialWatermark?.enabled) {
    const { font } = await fontManager.resolveFont('Plus Jakarta Sans', 600, 'normal');
    const watermarkLabel = sanitizePdfTextForFont(
      config.commercialWatermark.text || 'LEQIR ALBUM · FREE PROOF EDITION',
      font
    );
    const fontSize = Math.max(14, Math.min(28, sheet.trimBox.width * 0.032));
    const textW = font.widthOfTextAtSize(watermarkLabel, fontSize);
    const cx = sheet.trimBox.x + sheet.trimBox.width / 2;
    const cy = sheet.trimBox.y + sheet.trimBox.height / 2;

    pdfPage.drawText(watermarkLabel, {
      x: cx - textW * 0.36,
      y: cy - textW * 0.2,
      size: fontSize,
      font,
      color: rgb(0.35, 0.32, 0.28),
      opacity: 0.22,
      rotate: degrees(32),
    });

    // Subtle bottom-center edition notice inside safe trim zone
    const footerNotice = sanitizePdfTextForFont('LEQIR ALBUM — Free Edition Proof', font);
    const footerSize = 7.5;
    const footerW = font.widthOfTextAtSize(footerNotice, footerSize);
    pdfPage.drawText(footerNotice, {
      x: sheet.trimBox.x + (sheet.trimBox.width - footerW) / 2,
      y: sheet.trimBox.y + 10,
      size: footerSize,
      font,
      color: rgb(0.45, 0.42, 0.38),
      opacity: 0.6,
    });
  } else if (config.studioBranding?.showColophon && config.studioBranding.footerText.trim()) {
    const { font } = await fontManager.resolveFont('Cormorant Garamond', 400, 'italic');
    const colophon = sanitizePdfTextForFont(config.studioBranding.footerText.trim(), font);
    const colophonSize = 8.5;
    const colophonW = font.widthOfTextAtSize(colophon, colophonSize);
    const accentRgb = parseHexToPdfRgb(config.studioBranding.accentColor) ?? rgb(0.545, 0.451, 0.333);

    pdfPage.drawLine({
      start: {
        x: sheet.trimBox.x + (sheet.trimBox.width - Math.min(colophonW + 24, 160)) / 2,
        y: sheet.trimBox.y + 22,
      },
      end: {
        x: sheet.trimBox.x + (sheet.trimBox.width + Math.min(colophonW + 24, 160)) / 2,
        y: sheet.trimBox.y + 22,
      },
      thickness: 0.4,
      color: accentRgb,
      opacity: 0.55,
    });

    pdfPage.drawText(colophon, {
      x: sheet.trimBox.x + (sheet.trimBox.width - colophonW) / 2,
      y: sheet.trimBox.y + 10,
      size: colophonSize,
      font,
      color: accentRgb,
      opacity: 0.85,
    });
  }

  return { pdfPage, warnings };
}
