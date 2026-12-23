import type { AssetExifMetadata } from '../../types/asset';

const TAG_MAKE = 0x010f;
const TAG_MODEL = 0x0110;
const TAG_EXIF_IFD_POINTER = 0x8769;
const TAG_GPS_IFD_POINTER = 0x8825;
const TAG_EXPOSURE_TIME = 0x829a;
const TAG_FNUMBER = 0x829d;
const TAG_ISO_SPEED = 0x8827;
const TAG_DATE_TIME_ORIGINAL = 0x9003;
const TAG_FOCAL_LENGTH = 0x920a;
const TAG_LENS_MODEL = 0xa434;

function readAsciiString(view: DataView, start: number, count: number): string {
  const safeEnd = Math.min(view.byteLength, start + count);
  let out = '';
  for (let i = start; i < safeEnd; i++) {
    const code = view.getUint8(i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number | null {
  if (offset < 0 || offset + 8 > view.byteLength) return null;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (!den) return null;
  return num / den;
}

function formatShutterSpeed(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  if (seconds >= 1) {
    return `${Number(seconds.toFixed(1))}s`;
  }
  const reciprocal = Math.round(1 / seconds);
  return reciprocal > 0 ? `1/${reciprocal}s` : `${seconds.toFixed(3)}s`;
}

function formatExifDate(raw: string): string {
  // Standard EXIF date format: "YYYY:MM:DD HH:MM:SS"
  const match = raw.match(/^(\d{4}):(\d{2}):(\d{2})(?:\s+(\d{2}:\d{2}:\d{2}))?/);
  if (!match) return raw;
  return match[4] ? `${match[1]}-${match[2]}-${match[3]} ${match[4]}` : `${match[1]}-${match[2]}-${match[3]}`;
}

function parseIfdEntries(
  view: DataView,
  tiffStart: number,
  ifdOffset: number,
  littleEndian: boolean,
  result: AssetExifMetadata
): { exifIfdOffset?: number } {
  const absIfd = tiffStart + ifdOffset;
  if (absIfd < tiffStart || absIfd + 2 > view.byteLength) return {};

  const entryCount = view.getUint16(absIfd, littleEndian);
  let exifIfdOffset: number | undefined;

  for (let i = 0; i < entryCount; i++) {
    const entryOffset = absIfd + 2 + i * 12;
    if (entryOffset + 12 > view.byteLength) break;

    const tag = view.getUint16(entryOffset, littleEndian);
    const type = view.getUint16(entryOffset + 2, littleEndian);
    const count = view.getUint32(entryOffset + 4, littleEndian);
    const valueOffsetField = entryOffset + 8;

    // Privacy guard: explicitly ignore GPS IFD pointer so GPS coordinates are never surfaced
    if (tag === TAG_GPS_IFD_POINTER) {
      result.gpsStripped = true;
      continue;
    }

    if (tag === TAG_EXIF_IFD_POINTER) {
      exifIfdOffset = view.getUint32(valueOffsetField, littleEndian);
      continue;
    }

    const resolveString = (): string => {
      if (type !== 2 || count === 0) return '';
      if (count <= 4) {
        return readAsciiString(view, valueOffsetField, count);
      }
      const relOffset = view.getUint32(valueOffsetField, littleEndian);
      return readAsciiString(view, tiffStart + relOffset, count);
    };

    const resolveRational = (): number | null => {
      if (type !== 5) return null;
      const relOffset = view.getUint32(valueOffsetField, littleEndian);
      return readRational(view, tiffStart + relOffset, littleEndian);
    };

    if (tag === TAG_MAKE) {
      const val = resolveString();
      if (val) result.cameraMake = val;
    } else if (tag === TAG_MODEL) {
      const val = resolveString();
      if (val) result.cameraModel = val;
    } else if (tag === TAG_LENS_MODEL) {
      const val = resolveString();
      if (val) result.lensModel = val;
    } else if (tag === TAG_DATE_TIME_ORIGINAL) {
      const val = resolveString();
      if (val) result.captureDate = formatExifDate(val);
    } else if (tag === TAG_ISO_SPEED) {
      if (type === 3) {
        const iso = view.getUint16(valueOffsetField, littleEndian);
        if (iso > 0) result.iso = iso;
      } else if (type === 4) {
        const iso = view.getUint32(valueOffsetField, littleEndian);
        if (iso > 0) result.iso = iso;
      }
    } else if (tag === TAG_EXPOSURE_TIME) {
      const exp = resolveRational();
      if (exp !== null) {
        const formatted = formatShutterSpeed(exp);
        if (formatted) result.shutterSpeed = formatted;
      }
    } else if (tag === TAG_FNUMBER) {
      const fNum = resolveRational();
      if (fNum !== null && fNum > 0) {
        result.aperture = `f/${Number(fNum.toFixed(1))}`;
      }
    } else if (tag === TAG_FOCAL_LENGTH) {
      const fl = resolveRational();
      if (fl !== null && fl > 0) {
        result.focalLengthMm = Math.round(fl);
      }
    }
  }

  return { exifIfdOffset };
}

function parseTiffHeader(view: DataView, tiffStart: number): AssetExifMetadata {
  const result: AssetExifMetadata = { gpsStripped: true };
  if (tiffStart + 8 > view.byteLength) return {};

  const byteOrder = view.getUint16(tiffStart, false);
  let littleEndian: boolean;
  if (byteOrder === 0x4949) {
    littleEndian = true; // II (Intel)
  } else if (byteOrder === 0x4d4d) {
    littleEndian = false; // MM (Motorola)
  } else {
    return {};
  }

  const magic = view.getUint16(tiffStart + 2, littleEndian);
  if (magic !== 42) return {};

  const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
  const { exifIfdOffset } = parseIfdEntries(view, tiffStart, firstIfdOffset, littleEndian, result);
  if (typeof exifIfdOffset === 'number' && exifIfdOffset > 0) {
    parseIfdEntries(view, tiffStart, exifIfdOffset, littleEndian, result);
  }

  // Return empty object if no camera metadata was found
  const hasMetadata = Boolean(
    result.cameraMake ||
      result.cameraModel ||
      result.lensModel ||
      result.focalLengthMm ||
      result.iso ||
      result.shutterSpeed ||
      result.aperture ||
      result.captureDate
  );
  return hasMetadata ? result : {};
}

/**
 * Pure, non-destructive EXIF extractor for JPEG and TIFF binary buffers.
 * - Never mutates original image bytes.
 * - Never throws if EXIF is absent or malformed.
 * - Explicitly ignores GPS IFD tags so sensitive location coordinates are not displayed.
 */
export function extractExifFromArrayBuffer(buffer: ArrayBuffer): AssetExifMetadata {
  try {
    if (!buffer || buffer.byteLength < 12) return {};
    const view = new DataView(buffer);

    // Case 1: Raw TIFF container (starts with II\x2a\x00 or MM\x00\x2a)
    const head = view.getUint16(0, false);
    if (head === 0x4949 || head === 0x4d4d) {
      return parseTiffHeader(view, 0);
    }

    // Case 2: JPEG container (starts with 0xFFD8)
    if (head !== 0xffd8) {
      return {};
    }

    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;

      // Start of Scan (0xFFDA) or End of Image (0xFFD9): stop scanning metadata segments
      if (marker === 0xffda || marker === 0xffd9) break;
      if ((marker & 0xff00) !== 0xff00) break;

      const segmentLength = view.getUint16(offset, false);
      if (segmentLength < 2 || offset + segmentLength > view.byteLength) break;

      // APP1 segment (0xFFE1) carrying "Exif\0\0"
      if (marker === 0xffe1 && segmentLength >= 14) {
        const sig0 = view.getUint32(offset + 2, false);
        const sig1 = view.getUint16(offset + 6, false);
        if (sig0 === 0x45786966 && sig1 === 0x0000) {
          return parseTiffHeader(view, offset + 8);
        }
      }

      offset += segmentLength;
    }

    return {};
  } catch {
    return {};
  }
}
