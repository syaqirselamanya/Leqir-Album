import {
  concatTransformationMatrix,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFDocument,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import type { ImageCanvasObject } from '../../types/album';
import type { AssetRecord } from '../../types/asset';
import type { PdfExportConfig, PdfOutputSheet, PdfSheetSlot } from '../../types/pdfExport';
import { computeImageDrawMetrics } from '../editor/imageCrop';
import {
  computeBleedExtendedBounds,
  computeObjectPdfMatrix,
} from './coordinateConverter';
import {
  buildRoundedRectPathOperators,
  parseHexToPdfRgb,
  pushRoundedRectClip,
} from './shapeRenderer';

export interface LoadedImageBinary {
  bytes: Uint8Array;
  mimeType: 'image/jpeg' | 'image/png';
  widthPx: number;
  heightPx: number;
  sourceKind: 'original' | 'converted' | 'digital-optimized';
}

export type ImageBinaryLoader = (
  url: string,
  options: {
    profile: PdfExportConfig['profile'];
    imageQuality: number;
    targetMaxPx?: number;
  }
) => Promise<LoadedImageBinary | null>;

/**
 * Detects image format cleanly from magic bytes.
 */
export function detectImageFormatFromBytes(bytes: Uint8Array): 'jpeg' | 'png' | 'webp' | 'unknown' {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  return 'unknown';
}

/**
 * Decodes a data:image/...;base64,... URL into raw Uint8Array bytes without fetch overhead.
 */
function decodeDataUrl(dataUrl: string): Uint8Array | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  if (header.includes(';base64')) {
    if (typeof atob === 'function') {
      const bin = atob(body);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return arr;
    }
    return new Uint8Array(Buffer.from(body, 'base64'));
  }
  return null;
}

/**
 * Browser Canvas preprocessing pipeline:
 * - Converts non-JPEG/PNG formats (WebP, TIFF when browser-decodable) cleanly to JPEG/PNG for pdf-lib
 * - Optionally downsamples oversized images ONLY for the Digital PDF profile to keep shareable PDF size reasonable
 * - NEVER mutates original uploaded assets and NEVER downsamples native JPEG/PNG in High-Resolution Print 300 DPI mode
 */
async function transcodeViaBrowserCanvas(
  blob: Blob,
  options: { maxDimensionPx?: number; jpegQuality: number; preserveAlpha?: boolean }
): Promise<LoadedImageBinary | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });

    const natW = Math.max(1, img.naturalWidth);
    const natH = Math.max(1, img.naturalHeight);
    let outW = natW;
    let outH = natH;

    if (options.maxDimensionPx && Math.max(natW, natH) > options.maxDimensionPx) {
      const scale = options.maxDimensionPx / Math.max(natW, natH);
      outW = Math.max(1, Math.round(natW * scale));
      outH = Math.max(1, Math.round(natH * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (!options.preserveAlpha) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);

    const outMime: 'image/jpeg' | 'image/png' = options.preserveAlpha ? 'image/png' : 'image/jpeg';
    const outBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outMime, options.preserveAlpha ? undefined : options.jpegQuality)
    );
    // Release canvas backing store immediately to keep memory bounded on 40–80 page albums
    canvas.width = 0;
    canvas.height = 0;

    if (!outBlob) return null;
    const buf = new Uint8Array(await outBlob.arrayBuffer());
    return {
      bytes: buf,
      mimeType: outMime,
      widthPx: outW,
      heightPx: outH,
      sourceKind: options.maxDimensionPx ? 'digital-optimized' : 'converted',
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Default browser image loader preserving originals untouched for Print 300 DPI
 * and optionally optimizing file size for Digital PDF.
 */
export async function defaultBrowserImageLoader(
  url: string,
  options: {
    profile: PdfExportConfig['profile'];
    imageQuality: number;
    targetMaxPx?: number;
  }
): Promise<LoadedImageBinary | null> {
  let rawBytes: Uint8Array | null = null;
  let contentType = '';

  if (url.startsWith('data:')) {
    rawBytes = decodeDataUrl(url);
  } else {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    contentType = res.headers.get('content-type') || '';
    rawBytes = new Uint8Array(await res.arrayBuffer());
  }

  if (!rawBytes || rawBytes.byteLength < 16) return null;

  const format = detectImageFormatFromBytes(rawBytes);

  // HIGH-RESOLUTION PRINT PROFILE: embed original JPEG/PNG untouched (zero re-compression loss!)
  if (options.profile === 'print-300dpi' && (format === 'jpeg' || format === 'png')) {
    return {
      bytes: rawBytes,
      mimeType: format === 'png' ? 'image/png' : 'image/jpeg',
      widthPx: 0, // read directly from embedded PDFImage dimensions
      heightPx: 0,
      sourceKind: 'original',
    };
  }

  // DIGITAL PROFILE: optimize large images cleanly via canvas when in browser
  if (options.profile === 'digital' && typeof document !== 'undefined') {
    const blob = new Blob([rawBytes.slice().buffer], {
      type: contentType || (format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg'),
    });
    const maxPx = options.targetMaxPx ?? 1600;
    const optimized = await transcodeViaBrowserCanvas(blob, {
      maxDimensionPx: maxPx,
      jpegQuality: Math.max(0.65, Math.min(0.92, options.imageQuality || 0.82)),
      preserveAlpha: format === 'png',
    });
    if (optimized) return optimized;
  }

  // Non-native formats (WebP / TIFF) in Print mode -> high-quality conversion to JPEG/PNG
  if (format !== 'jpeg' && format !== 'png') {
    if (typeof document !== 'undefined') {
      const blob = new Blob([rawBytes.slice().buffer], { type: contentType || 'image/webp' });
      const converted = await transcodeViaBrowserCanvas(blob, {
        jpegQuality: 0.95,
        preserveAlpha: false,
      });
      if (converted) return converted;
    }
    return null;
  }

  return {
    bytes: rawBytes,
    mimeType: format === 'png' ? 'image/png' : 'image/jpeg',
    widthPx: 0,
    heightPx: 0,
    sourceKind: 'original',
  };
}

/**
 * Resolves the highest-fidelity source URL for an ImageCanvasObject.
 * CRITICAL (Section 6): Always prioritizes untouched `asset.originalUrl` for High-Resolution PDF,
 * never falling back to thumbnail files when an original is available.
 */
export function resolveOriginalAssetUrl(
  imgObj: Pick<ImageCanvasObject, 'assetId' | 'src'>,
  assetsById: Map<string, AssetRecord>,
  assetsByUrl: Map<string, AssetRecord>,
  profile: PdfExportConfig['profile']
): { url: string | null; asset: AssetRecord | null; usedOriginal: boolean } {
  const asset =
    (imgObj.assetId ? assetsById.get(imgObj.assetId) : undefined) ??
    (imgObj.src ? assetsByUrl.get(imgObj.src) : undefined) ??
    null;

  if (asset) {
    if (asset.isTrashed) {
      return { url: null, asset, usedOriginal: false };
    }
    if (profile === 'print-300dpi') {
      const orig = asset.originalUrl || asset.previewUrl || imgObj.src || null;
      return { url: orig, asset, usedOriginal: Boolean(asset.originalUrl) };
    }
    const digitalUrl = asset.originalUrl || asset.previewUrl || imgObj.src || null;
    return { url: digitalUrl, asset, usedOriginal: Boolean(asset.originalUrl) };
  }

  if (imgObj.src && !imgObj.src.startsWith('missing://')) {
    return { url: imgObj.src, asset: null, usedOriginal: true };
  }

  return { url: null, asset: null, usedOriginal: false };
}

/**
 * Bounded-memory per-document PDFImage cache.
 * Deduplicates repeated photographs across pages so the same image is embedded only once in the PDF XObject table.
 */
export class PdfImageEmbedCache {
  private readonly cache = new Map<string, PDFImage>();
  private readonly pdfDoc: PDFDocument;
  private readonly loader: ImageBinaryLoader;
  private readonly warnings: string[] = [];

  constructor(pdfDoc: PDFDocument, customLoader?: ImageBinaryLoader) {
    this.pdfDoc = pdfDoc;
    this.loader = customLoader ?? defaultBrowserImageLoader;
  }

  async embedUrl(
    url: string,
    options: {
      profile: PdfExportConfig['profile'];
      imageQuality: number;
      targetMaxPx?: number;
    }
  ): Promise<PDFImage | null> {
    const cacheKey = `${options.profile}::${options.profile === 'digital' ? options.targetMaxPx ?? 1600 : 'orig'}::${url}`;
    const existing = this.cache.get(cacheKey);
    if (existing) return existing;

    const loaded = await this.loader(url, options);
    if (!loaded) {
      this.warnings.push(`Unable to load image asset "${url.slice(0, 80)}".`);
      return null;
    }

    const pdfImg =
      loaded.mimeType === 'image/png'
        ? await this.pdfDoc.embedPng(loaded.bytes)
        : await this.pdfDoc.embedJpg(loaded.bytes);

    this.cache.set(cacheKey, pdfImg);
    return pdfImg;
  }

  getWarnings(): string[] {
    return [...this.warnings];
  }

  getEmbeddedCount(): number {
    return this.cache.size;
  }
}

/**
 * Renders a full-bleed page background image into a PDF sheet slot.
 */
export async function renderPageBackgroundImageToPdf(params: {
  pdfPage: PDFPage;
  imageUrl: string;
  sheet: PdfOutputSheet;
  slot: PdfSheetSlot;
  pageWidthPt: number;
  pageHeightPt: number;
  config: PdfExportConfig;
  imageCache: PdfImageEmbedCache;
}): Promise<void> {
  const { pdfPage, imageUrl, sheet, slot, pageWidthPt, pageHeightPt, config, imageCache } = params;
  const pdfImg = await imageCache.embedUrl(imageUrl, {
    profile: config.profile,
    imageQuality: config.imageQuality,
    targetMaxPx: config.profile === 'digital' ? 1800 : undefined,
  });
  if (!pdfImg) return;

  const leftExt = slot.bleedEdges.left ? sheet.bleedPt : 0;
  const rightExt = slot.bleedEdges.right ? sheet.bleedPt : 0;
  const topExt = slot.bleedEdges.top ? sheet.bleedPt : 0;
  const bottomExt = slot.bleedEdges.bottom ? sheet.bleedPt : 0;

  const boxW = pageWidthPt + leftExt + rightExt;
  const boxH = pageHeightPt + topExt + bottomExt;

  const matrix = computeObjectPdfMatrix(
    -leftExt,
    -topExt,
    boxH,
    0,
    sheet,
    slot.trimOffsetXPt
  );

  const metrics = computeImageDrawMetrics(
    pdfImg.width,
    pdfImg.height,
    boxW,
    boxH,
    'cover',
    0,
    0,
    1
  );

  const scaleX = metrics.destWidth / Math.max(1, metrics.cropWidth);
  const scaleY = metrics.destHeight / Math.max(1, metrics.cropHeight);
  const drawW = pdfImg.width * scaleX;
  const drawH = pdfImg.height * scaleY;
  const drawX = metrics.destX - metrics.cropX * scaleX;
  const drawYTop = metrics.destY - metrics.cropY * scaleY;
  const drawYPdf = boxH - drawYTop - drawH;

  pdfPage.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f)
  );
  try {
    pushRoundedRectClip(pdfPage, 0, 0, boxW, boxH, 0);
    pdfPage.drawImage(pdfImg, {
      x: drawX,
      y: drawYPdf,
      width: drawW,
      height: drawH,
      opacity: 1,
    });
  } finally {
    pdfPage.pushOperators(popGraphicsState());
  }
}

/**
 * Renders an ImageCanvasObject to PDF with pixel-exact cropping (cover/contain, cropX/cropY/cropScale),
 * vector clipping (including rounded corners), rotation, opacity, border stroke, and bleed extension.
 */
export async function renderImageObjectToPdf(params: {
  pdfPage: PDFPage;
  obj: ImageCanvasObject;
  sheet: PdfOutputSheet;
  slot: PdfSheetSlot;
  pageWidthPt: number;
  pageHeightPt: number;
  config: PdfExportConfig;
  assetsById: Map<string, AssetRecord>;
  assetsByUrl: Map<string, AssetRecord>;
  imageCache: PdfImageEmbedCache;
}): Promise<{ rendered: boolean; warning?: string }> {
  const {
    pdfPage,
    obj,
    sheet,
    slot,
    pageWidthPt,
    pageHeightPt,
    config,
    assetsById,
    assetsByUrl,
    imageCache,
  } = params;

  const opacity = Math.max(0, Math.min(1, Number.isFinite(obj.opacity) ? obj.opacity : 1));
  if (opacity <= 0) return { rendered: false };

  const bounds = computeBleedExtendedBounds(
    obj,
    pageWidthPt,
    pageHeightPt,
    sheet.bleedPt,
    slot.bleedEdges
  );
  const w = Math.max(2, bounds.width);
  const h = Math.max(2, bounds.height);
  const radius = bounds.extended ? 0 : Math.max(0, obj.cornerRadiusPt ?? 0);

  const matrix = computeObjectPdfMatrix(
    bounds.x,
    bounds.y,
    h,
    obj.rotation || 0,
    sheet,
    slot.trimOffsetXPt
  );

  const resolved = resolveOriginalAssetUrl(obj, assetsById, assetsByUrl, config.profile);

  // Target pixel cap for Digital PDF only (150 DPI for physical frame size, capped cleanly)
  const digitalMaxPx =
    config.profile === 'digital'
      ? Math.max(600, Math.min(1800, Math.round((Math.max(w, h) / 72) * 150 * (obj.cropScale || 1))))
      : undefined;

  const pdfImg = resolved.url
    ? await imageCache.embedUrl(resolved.url, {
        profile: config.profile,
        imageQuality: config.imageQuality,
        targetMaxPx: digitalMaxPx,
      })
    : null;

  pdfPage.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f)
  );

  try {
    // 1. Clipped interior
    pdfPage.pushOperators(pushGraphicsState());
    try {
      pushRoundedRectClip(pdfPage, 0, 0, w, h, radius);

      if (pdfImg) {
        // Subtle warm paper backdrop behind contain-mode letterbox margins
        if (obj.fitMode === 'contain') {
          pdfPage.drawRectangle({
            x: 0,
            y: 0,
            width: w,
            height: h,
            color: rgb(0.969, 0.957, 0.937),
            opacity,
          });
        }

        const metrics = computeImageDrawMetrics(
          pdfImg.width,
          pdfImg.height,
          w,
          h,
          obj.fitMode || 'cover',
          obj.cropX ?? 0,
          obj.cropY ?? 0,
          obj.cropScale ?? 1
        );

        const scaleX = metrics.destWidth / Math.max(1, metrics.cropWidth);
        const scaleY = metrics.destHeight / Math.max(1, metrics.cropHeight);
        const drawW = pdfImg.width * scaleX;
        const drawH = pdfImg.height * scaleY;
        const drawX = metrics.destX - metrics.cropX * scaleX;
        const drawYTop = metrics.destY - metrics.cropY * scaleY;
        const drawYPdf = h - drawYTop - drawH;

        pdfPage.drawImage(pdfImg, {
          x: drawX,
          y: drawYPdf,
          width: drawW,
          height: drawH,
          opacity,
        });
      } else {
        // Unfilled placeholder frame rendered cleanly (never crashes or produces corrupt PDF)
        pdfPage.drawRectangle({
          x: 0,
          y: 0,
          width: w,
          height: h,
          color: rgb(0.929, 0.902, 0.863),
          opacity,
        });
        pdfPage.drawLine({
          start: { x: 0, y: 0 },
          end: { x: w, y: h },
          thickness: 0.75,
          color: rgb(0.788, 0.749, 0.702),
          opacity,
        });
        pdfPage.drawLine({
          start: { x: 0, y: h },
          end: { x: w, y: 0 },
          thickness: 0.75,
          color: rgb(0.788, 0.749, 0.702),
          opacity,
        });
      }
    } finally {
      pdfPage.pushOperators(popGraphicsState());
    }

    // 2. Frame border stroke (if configured)
    if (obj.borderWidthPt > 0) {
      const borderColor = parseHexToPdfRgb(obj.borderColor) ?? rgb(0.91, 0.878, 0.839);
      if (radius > 0.2) {
        const pathOps = buildRoundedRectPathOperators(0, 0, w, h, {
          tl: radius,
          tr: radius,
          br: radius,
          bl: radius,
        });
        pdfPage.pushOperators(pushGraphicsState(), ...pathOps);
        // Stroke rounded path using pdf-lib rectangle border fallback if simple, or explicit stroke
        pdfPage.pushOperators(popGraphicsState());
        pdfPage.drawRectangle({
          x: 0,
          y: 0,
          width: w,
          height: h,
          borderColor,
          borderWidth: obj.borderWidthPt,
          borderOpacity: opacity,
        });
      } else {
        pdfPage.drawRectangle({
          x: 0,
          y: 0,
          width: w,
          height: h,
          borderColor,
          borderWidth: obj.borderWidthPt,
          borderOpacity: opacity,
        });
      }
    }
  } finally {
    pdfPage.pushOperators(popGraphicsState());
  }

  return {
    rendered: Boolean(pdfImg),
    warning:
      !pdfImg && (obj.src || obj.assetId)
        ? `Image "${obj.label || obj.id}" could not be loaded during PDF rendering.`
        : undefined,
  };
}
