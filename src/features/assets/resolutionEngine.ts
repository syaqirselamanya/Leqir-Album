import type { ImageCanvasObject } from '../../types/album';
import {
  DEFAULT_MIN_WARNING_DPI,
  DEFAULT_TARGET_PRINT_DPI,
  type AssetResolutionTier,
  type CroppedResolutionReport,
} from '../../types/asset';

const POINTS_PER_INCH = 72;

export interface ResolutionThresholdOptions {
  targetDpi?: number;
  minWarningDpi?: number;
}

export function classifyResolutionTier(
  effectiveDpi: number,
  options: ResolutionThresholdOptions = {}
): {
  tier: AssetResolutionTier;
  label: CroppedResolutionReport['label'];
  warningMessage: string | null;
  isBelowWarningThreshold: boolean;
} {
  const targetDpi = Math.max(150, Math.round(options.targetDpi ?? DEFAULT_TARGET_PRINT_DPI));
  const minWarningDpi = Math.max(
    120,
    Math.min(targetDpi, Math.round(options.minWarningDpi ?? DEFAULT_MIN_WARNING_DPI))
  );

  if (effectiveDpi >= targetDpi) {
    return {
      tier: 'excellent',
      label: 'Excellent',
      warningMessage: null,
      isBelowWarningThreshold: false,
    };
  }

  if (effectiveDpi >= minWarningDpi) {
    return {
      tier: 'good',
      label: 'Good',
      warningMessage: null,
      isBelowWarningThreshold: false,
    };
  }

  if (effectiveDpi >= 150) {
    return {
      tier: 'low',
      label: 'Low Resolution',
      warningMessage: `Effective resolution is ${effectiveDpi} DPI (below ${minWarningDpi} DPI studio threshold). Consider reducing frame size or crop zoom.`,
      isBelowWarningThreshold: true,
    };
  }

  return {
    tier: 'insufficient',
    label: 'Insufficient',
    warningMessage: `Effective resolution is only ${effectiveDpi} DPI. Fine print details may appear soft or pixelated at this print size.`,
    isBelowWarningThreshold: true,
  };
}

/**
 * Evaluates effective print DPI for an ImageCanvasObject using the ACTUAL cropped
 * source pixel area inside the frame (accounting for fitMode and cropScale zoom),
 * rather than naively using raw full-file dimensions.
 *
 * Formula:
 *   Effective DPI = Cropped Source Image Pixels / Printed Frame Size in Inches
 */
export function evaluateCroppedFrameResolution(
  imageObject: Pick<
    ImageCanvasObject,
    'width' | 'height' | 'originalWidthPx' | 'originalHeightPx' | 'fitMode' | 'cropScale'
  >,
  options: ResolutionThresholdOptions = {}
): CroppedResolutionReport {
  const targetDpi = Math.max(150, Math.round(options.targetDpi ?? DEFAULT_TARGET_PRINT_DPI));
  const minWarningDpi = Math.max(
    120,
    Math.min(targetDpi, Math.round(options.minWarningDpi ?? DEFAULT_MIN_WARNING_DPI))
  );

  const frameWidthIn = Math.max(0.1, imageObject.width / POINTS_PER_INCH);
  const frameHeightIn = Math.max(0.1, imageObject.height / POINTS_PER_INCH);
  const origW = Math.max(1, Math.round(imageObject.originalWidthPx || 1600));
  const origH = Math.max(1, Math.round(imageObject.originalHeightPx || 1200));
  const cropScale = Math.max(1, Number.isFinite(imageObject.cropScale) ? imageObject.cropScale : 1);

  const imgAspect = origW / origH;
  const frameAspect = frameWidthIn / frameHeightIn;

  let croppedSourceWidthPx: number;
  let croppedSourceHeightPx: number;
  let printedWidthIn = frameWidthIn;
  let printedHeightIn = frameHeightIn;

  if (imageObject.fitMode === 'contain') {
    // Entire image fits inside the frame preserving aspect ratio; cropScale zooms into the fitted image
    if (imgAspect > frameAspect) {
      printedWidthIn = frameWidthIn;
      printedHeightIn = frameWidthIn / imgAspect;
    } else {
      printedHeightIn = frameHeightIn;
      printedWidthIn = frameHeightIn * imgAspect;
    }
    croppedSourceWidthPx = origW / cropScale;
    croppedSourceHeightPx = origH / cropScale;
  } else {
    // Cover mode: frame fills 100% of frameWidthIn x frameHeightIn; excess axis is cropped away
    if (imgAspect > frameAspect) {
      // Source is wider than frame -> height matches full source, width is cropped to frameAspect
      const baseVisibleW = origH * frameAspect;
      croppedSourceWidthPx = baseVisibleW / cropScale;
      croppedSourceHeightPx = origH / cropScale;
    } else {
      // Source is taller than frame -> width matches full source, height is cropped to frameAspect
      const baseVisibleH = origW / frameAspect;
      croppedSourceWidthPx = origW / cropScale;
      croppedSourceHeightPx = baseVisibleH / cropScale;
    }
  }

  const dpiX = croppedSourceWidthPx / Math.max(0.1, printedWidthIn);
  const dpiY = croppedSourceHeightPx / Math.max(0.1, printedHeightIn);
  const effectiveDpi = Math.max(1, Math.floor(Math.min(dpiX, dpiY)));

  const classification = classifyResolutionTier(effectiveDpi, { targetDpi, minWarningDpi });

  return {
    effectiveDpi,
    tier: classification.tier,
    label: classification.label,
    warningMessage: classification.warningMessage,
    isBelowWarningThreshold: classification.isBelowWarningThreshold,
    minWarningDpi,
    targetDpi,
    frameWidthIn: Number(frameWidthIn.toFixed(2)),
    frameHeightIn: Number(frameHeightIn.toFixed(2)),
    croppedSourceWidthPx: Math.round(croppedSourceWidthPx),
    croppedSourceHeightPx: Math.round(croppedSourceHeightPx),
    originalWidthPx: origW,
    originalHeightPx: origH,
  };
}

/**
 * Evaluates a library asset's print readiness at a reference physical frame size (default 8x10 in).
 */
export function evaluateAssetAtPrintSize(
  widthPx: number,
  heightPx: number,
  printWidthIn = 8,
  printHeightIn = 10,
  options: ResolutionThresholdOptions = {}
): CroppedResolutionReport {
  // Orient the reference print frame to match the photograph's natural orientation
  const isLandscape = widthPx > heightPx;
  const maxSide = Math.max(printWidthIn, printHeightIn);
  const minSide = Math.min(printWidthIn, printHeightIn);
  const targetWIn = widthPx === heightPx ? maxSide : isLandscape ? maxSide : minSide;
  const targetHIn = widthPx === heightPx ? maxSide : isLandscape ? minSide : maxSide;

  return evaluateCroppedFrameResolution(
    {
      width: targetWIn * POINTS_PER_INCH,
      height: targetHIn * POINTS_PER_INCH,
      originalWidthPx: widthPx,
      originalHeightPx: heightPx,
      fitMode: 'cover',
      cropScale: 1,
    },
    options
  );
}
