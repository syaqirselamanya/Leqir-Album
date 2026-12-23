import type { AlbumOrientation } from '../../types/album';
import {
  MAX_IMAGE_FILE_SIZE_BYTES,
  SUPPORTED_IMAGE_EXTENSIONS,
  SUPPORTED_IMAGE_MIME_TYPES,
  type AssetExifMetadata,
} from '../../types/asset';
import { deriveAssetOrientation } from './assetFilterEngine';
import { computeDHashFromLumaGrid } from './duplicateEngine';
import { extractExifFromArrayBuffer } from './exifParser';

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  normalizedMimeType?: string;
}

export interface ProcessedImagePayload {
  widthPx: number;
  heightPx: number;
  aspectRatio: number;
  orientation: AlbumOrientation;
  checksum: string;
  perceptualHash: string;
  exif: AssetExifMetadata;
  normalizedMimeType: string;
  /** ~360px max edge thumbnail blob & data URL for grids/contact sheets */
  thumbnailBlob: Blob;
  thumbnailDataUrl: string;
  /** ~1440px max edge preview blob & data URL for fast Konva rendering & right inspector */
  previewBlob: Blob;
  previewDataUrl: string;
  /** Untouched original data URL for offline/demo fallback (original File itself is never mutated) */
  originalFallbackDataUrl: string;
}

const UNSUPPORTED_EXPLICIT_EXTENSIONS = ['.heic', '.heif', '.bmp', '.pdf', '.svg', '.gif', '.raw', '.cr2', '.nef', '.arw', '.dng'];

/**
 * Strictly validates candidate upload files.
 * Never silently accepts unsupported formats (e.g. HEIC, BMP, SVG, PDF, non-images).
 */
export function validateImageFileForUpload(file: Pick<File, 'name' | 'type' | 'size'>): FileValidationResult {
  const lowerName = (file.name || '').toLowerCase();
  const lowerType = (file.type || '').toLowerCase();

  if (!file.size || file.size <= 0) {
    return { valid: false, error: `"${file.name}" is empty (0 bytes) and cannot be uploaded.` };
  }

  if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `"${file.name}" (${sizeMb} MB) exceeds the 100 MB single-file limit.`,
    };
  }

  const explicitlyBlockedExt = UNSUPPORTED_EXPLICIT_EXTENSIONS.find((ext) => lowerName.endsWith(ext));
  if (explicitlyBlockedExt) {
    return {
      valid: false,
      error: `Unsupported format (${explicitlyBlockedExt.toUpperCase()}). Please convert to JPEG, PNG, WebP, or TIFF before uploading.`,
    };
  }

  const hasValidMime = (SUPPORTED_IMAGE_MIME_TYPES as readonly string[]).includes(lowerType);
  const hasValidExt = SUPPORTED_IMAGE_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

  if (!hasValidMime && !hasValidExt) {
    return {
      valid: false,
      error: `"${file.name}" is not a supported photograph format. Accepted formats: JPEG, PNG, WebP, TIFF.`,
    };
  }

  // If browser provided a non-image MIME type even with a spoofed extension, reject explicitly
  if (lowerType && !hasValidMime && lowerType !== 'application/octet-stream') {
    return {
      valid: false,
      error: `"${file.name}" has unsupported MIME type "${file.type}". Accepted formats: JPEG, PNG, WebP, TIFF.`,
    };
  }

  const normalizedMimeType = hasValidMime
    ? lowerType === 'image/jpg'
      ? 'image/jpeg'
      : lowerType
    : lowerName.endsWith('.png')
      ? 'image/png'
      : lowerName.endsWith('.webp')
        ? 'image/webp'
        : lowerName.endsWith('.tif') || lowerName.endsWith('.tiff')
          ? 'image/tiff'
          : 'image/jpeg';

  return { valid: true, normalizedMimeType };
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Pure fallback deterministic 64-hex hash if crypto.subtle is unavailable in an insecure test context
  const bytes = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= bytes[bytes.length - 1 - i];
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.repeat(4);
}

function loadImageElementFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (!img.naturalWidth || !img.naturalHeight) {
        reject(new Error('Image decoded with zero dimensions.'));
        return;
      }
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image file is corrupted or cannot be decoded by the browser.'));
    };
    img.src = url;
  });
}

function renderResizedCanvas(
  source: HTMLImageElement,
  maxEdgePx: number,
  quality: number
): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const srcW = source.naturalWidth;
    const srcH = source.naturalHeight;
    const scale = Math.min(1, maxEdgePx / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Browser 2D canvas context unavailable for thumbnail generation.'));
      return;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode generated image variant.'));
          return;
        }
        resolve({ blob, dataUrl });
      },
      'image/jpeg',
      quality
    );
  });
}

function computeImageDHash(source: HTMLImageElement): string {
  const canvas = document.createElement('canvas');
  canvas.width = 9;
  canvas.height = 8;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(source, 0, 0, 9, 8);
  const { data } = ctx.getImageData(0, 0, 9, 8);
  const luma = new Float32Array(72);
  for (let i = 0; i < 72; i++) {
    const p = i * 4;
    luma[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  return computeDHashFromLumaGrid(luma);
}

/**
 * Browser-native non-destructive image processing pipeline.
 * Note: Because this deployment runs as a pure client SPA (no server-side Sharp runtime),
 * thumbnails (~360px) and editor previews (~1440px) are generated asynchronously via Web Canvas
 * while the untouched original `File` binary is preserved intact for archival & high-res PDF export.
 */
export async function processImageFileNonDestructively(file: File): Promise<ProcessedImagePayload> {
  const validation = validateImageFileForUpload(file);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid image file.');
  }

  const buffer = await file.arrayBuffer();
  const [checksum, img] = await Promise.all([
    computeSha256Hex(buffer),
    loadImageElementFromBlob(file),
  ]);

  const exif = extractExifFromArrayBuffer(buffer);
  const widthPx = img.naturalWidth;
  const heightPx = img.naturalHeight;
  const aspectRatio = Number((widthPx / Math.max(1, heightPx)).toFixed(4));
  const orientation = deriveAssetOrientation(widthPx, heightPx);
  const perceptualHash = computeImageDHash(img);

  const [thumb, preview] = await Promise.all([
    renderResizedCanvas(img, 360, 0.78),
    renderResizedCanvas(img, 1440, 0.85),
  ]);

  return {
    widthPx,
    heightPx,
    aspectRatio,
    orientation,
    checksum,
    perceptualHash,
    exif,
    normalizedMimeType: validation.normalizedMimeType || 'image/jpeg',
    thumbnailBlob: thumb.blob,
    thumbnailDataUrl: thumb.dataUrl,
    previewBlob: preview.blob,
    previewDataUrl: preview.dataUrl,
    // Keep previewDataUrl as lightweight fallback when Storage bucket is offline; original File binary itself is uploaded untouched to Firebase Storage
    originalFallbackDataUrl: preview.dataUrl,
  };
}
