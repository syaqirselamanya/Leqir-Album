import type {
  AlbumDimensionPreset,
  AlbumDimensions,
  AlbumOrientation,
  MeasurementUnit,
} from '../types/album';

export interface DimensionPresetConfig {
  id: Exclude<AlbumDimensionPreset, 'custom'>;
  name: string;
  subtitle: string;
  widthIn: number;
  heightIn: number;
  orientation: AlbumOrientation;
}

export const DIMENSION_PRESETS: DimensionPresetConfig[] = [
  {
    id: 'square-12x12',
    name: 'Square Monograph',
    subtitle: 'Signature wedding & fine-art format',
    widthIn: 12,
    heightIn: 12,
    orientation: 'square',
  },
  {
    id: 'landscape-12x8',
    name: 'Landscape Editorial',
    subtitle: 'Panoramic storytelling & travel spreads',
    widthIn: 12,
    heightIn: 8,
    orientation: 'landscape',
  },
  {
    id: 'portrait-8x12',
    name: 'Portrait Magazine',
    subtitle: 'Contemporary gallery & lookbook proportions',
    widthIn: 8,
    heightIn: 12,
    orientation: 'portrait',
  },
];

const MM_PER_INCH = 25.4;
const POINTS_PER_INCH = 72;

export function inchesToMm(inches: number): number {
  return Math.round(inches * MM_PER_INCH * 10) / 10;
}

export function mmToInches(mm: number): number {
  return Math.round((mm / MM_PER_INCH) * 1000) / 1000;
}

export function inchesToPoints(inches: number): number {
  return Math.round(inches * POINTS_PER_INCH * 100) / 100;
}

export function inchesToPixels(inches: number, dpi: number = 300): number {
  return Math.round(inches * dpi);
}

export function inferOrientation(widthIn: number, heightIn: number): AlbumOrientation {
  const diff = Math.abs(widthIn - heightIn);
  if (diff < 0.05) return 'square';
  return widthIn > heightIn ? 'landscape' : 'portrait';
}

export function createDimensionsFromPreset(
  preset: Exclude<AlbumDimensionPreset, 'custom'>,
  unit: MeasurementUnit = 'in',
  bleedIn: number = 0.125,
  safeMarginIn: number = 0.375,
  targetDpi: number = 300
): AlbumDimensions {
  const found = DIMENSION_PRESETS.find((p) => p.id === preset) ?? DIMENSION_PRESETS[0];
  return {
    preset: found.id,
    widthIn: found.widthIn,
    heightIn: found.heightIn,
    orientation: found.orientation,
    unit,
    bleedIn,
    safeMarginIn,
    targetDpi,
  };
}

export function formatPhysicalDimensions(dimensions: AlbumDimensions): string {
  if (dimensions.unit === 'mm') {
    const w = Math.round(inchesToMm(dimensions.widthIn));
    const h = Math.round(inchesToMm(dimensions.heightIn));
    return `${w} × ${h} mm`;
  }
  const w = Number(dimensions.widthIn.toFixed(2));
  const h = Number(dimensions.heightIn.toFixed(2));
  return `${w} × ${h} in`;
}

export interface SpreadGeometry {
  trimWidthIn: number;
  trimHeightIn: number;
  bleedWidthIn: number;
  bleedHeightIn: number;
  spreadTrimWidthIn: number;
  spreadBleedWidthIn: number;
  safeWidthIn: number;
  safeHeightIn: number;
  pdfWidthPt: number;
  pdfHeightPt: number;
  printWidthPx: number;
  printHeightPx: number;
}

export function computeSpreadGeometry(dimensions: AlbumDimensions): SpreadGeometry {
  const trimWidthIn = dimensions.widthIn;
  const trimHeightIn = dimensions.heightIn;
  const bleedWidthIn = trimWidthIn + dimensions.bleedIn * 2;
  const bleedHeightIn = trimHeightIn + dimensions.bleedIn * 2;
  const spreadTrimWidthIn = trimWidthIn * 2;
  const spreadBleedWidthIn = spreadTrimWidthIn + dimensions.bleedIn * 2;
  const safeWidthIn = Math.max(0.5, trimWidthIn - dimensions.safeMarginIn * 2);
  const safeHeightIn = Math.max(0.5, trimHeightIn - dimensions.safeMarginIn * 2);

  return {
    trimWidthIn,
    trimHeightIn,
    bleedWidthIn,
    bleedHeightIn,
    spreadTrimWidthIn,
    spreadBleedWidthIn,
    safeWidthIn,
    safeHeightIn,
    pdfWidthPt: inchesToPoints(bleedWidthIn),
    pdfHeightPt: inchesToPoints(bleedHeightIn),
    printWidthPx: inchesToPixels(bleedWidthIn, dimensions.targetDpi),
    printHeightPx: inchesToPixels(bleedHeightIn, dimensions.targetDpi),
  };
}

export interface ResolutionCheckResult {
  effectiveDpi: number;
  status: 'optimal' | 'acceptable' | 'low';
  warningMessage: string | null;
}

export function checkImageResolution(
  imageWidthPx: number,
  imageHeightPx: number,
  frameWidthIn: number,
  frameHeightIn: number,
  targetDpi: number = 300
): ResolutionCheckResult {
  if (frameWidthIn <= 0 || frameHeightIn <= 0 || imageWidthPx <= 0 || imageHeightPx <= 0) {
    return {
      effectiveDpi: 0,
      status: 'low',
      warningMessage: 'Invalid image or frame dimensions.',
    };
  }
  const dpiX = imageWidthPx / frameWidthIn;
  const dpiY = imageHeightPx / frameHeightIn;
  const effectiveDpi = Math.floor(Math.min(dpiX, dpiY));

  if (effectiveDpi >= targetDpi) {
    return { effectiveDpi, status: 'optimal', warningMessage: null };
  }
  if (effectiveDpi >= Math.round(targetDpi * 0.7)) {
    return {
      effectiveDpi,
      status: 'acceptable',
      warningMessage: `Effective resolution is ${effectiveDpi} DPI (recommended ${targetDpi} DPI for crisp print reproduction).`,
    };
  }
  return {
    effectiveDpi,
    status: 'low',
    warningMessage: `Insufficient resolution (${effectiveDpi} DPI). Upload a higher-resolution photograph or reduce frame size.`,
  };
}
