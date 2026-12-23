export interface ImageDrawMetrics {
  /** Source rectangle inside natural image pixels */
  cropX: number;
  cropY: number;
  cropWidth: number;
  cropHeight: number;
  /** Destination rectangle inside frame (in local frame pt coordinates) */
  destX: number;
  destY: number;
  destWidth: number;
  destHeight: number;
}

/**
 * Pure image crop and fit calculation for COVER and CONTAIN modes.
 * Never mutates the source image; all crop parameters are non-destructive metadata.
 *
 * - COVER: Fills the entire frame, cropping excess image area. `cropScale` (1..3) zooms further in,
 *   and `cropX`/`cropY` (-1..1) pan smoothly across the available cropped margin.
 * - CONTAIN: Preserves the entire image inside the frame with centered aspect-ratio framing.
 */
export function computeImageDrawMetrics(
  imgWidthPx: number,
  imgHeightPx: number,
  frameWidthPt: number,
  frameHeightPt: number,
  fitMode: 'cover' | 'contain',
  panX: number = 0,
  panY: number = 0,
  zoomScale: number = 1
): ImageDrawMetrics {
  const safeImgW = Math.max(1, imgWidthPx);
  const safeImgH = Math.max(1, imgHeightPx);
  const safeFrameW = Math.max(1, frameWidthPt);
  const safeFrameH = Math.max(1, frameHeightPt);
  const clampedScale = Math.max(1, Math.min(3, Number.isFinite(zoomScale) ? zoomScale : 1));
  const clampedPanX = Math.max(-1, Math.min(1, Number.isFinite(panX) ? panX : 0));
  const clampedPanY = Math.max(-1, Math.min(1, Number.isFinite(panY) ? panY : 0));

  const imgAspect = safeImgW / safeImgH;
  const frameAspect = safeFrameW / safeFrameH;

  if (fitMode === 'contain') {
    let destWidth = safeFrameW;
    let destHeight = safeFrameH;
    if (imgAspect > frameAspect) {
      destWidth = safeFrameW;
      destHeight = safeFrameW / imgAspect;
    } else {
      destHeight = safeFrameH;
      destWidth = safeFrameH * imgAspect;
    }

    return {
      cropX: 0,
      cropY: 0,
      cropWidth: safeImgW,
      cropHeight: safeImgH,
      destX: Math.round(((safeFrameW - destWidth) / 2) * 100) / 100,
      destY: Math.round(((safeFrameH - destHeight) / 2) * 100) / 100,
      destWidth: Math.round(destWidth * 100) / 100,
      destHeight: Math.round(destHeight * 100) / 100,
    };
  }

  // COVER mode: compute largest crop box with frameAspect inside image, divided by zoomScale
  let baseCropW: number;
  let baseCropH: number;
  if (imgAspect > frameAspect) {
    baseCropH = safeImgH;
    baseCropW = safeImgH * frameAspect;
  } else {
    baseCropW = safeImgW;
    baseCropH = safeImgW / frameAspect;
  }

  const cropWidth = baseCropW / clampedScale;
  const cropHeight = baseCropH / clampedScale;
  const maxOffsetX = Math.max(0, safeImgW - cropWidth);
  const maxOffsetY = Math.max(0, safeImgH - cropHeight);

  // panX = -1 -> left edge (0), 0 -> centered, 1 -> right edge (maxOffsetX)
  const cropX = ((clampedPanX + 1) / 2) * maxOffsetX;
  const cropY = ((clampedPanY + 1) / 2) * maxOffsetY;

  return {
    cropX: Math.round(cropX * 100) / 100,
    cropY: Math.round(cropY * 100) / 100,
    cropWidth: Math.round(cropWidth * 100) / 100,
    cropHeight: Math.round(cropHeight * 100) / 100,
    destX: 0,
    destY: 0,
    destWidth: safeFrameW,
    destHeight: safeFrameH,
  };
}
