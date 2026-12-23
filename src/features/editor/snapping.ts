export interface SnapGuide {
  orientation: 'vertical' | 'horizontal';
  positionPt: number;
  kind: 'center' | 'margin' | 'edge';
}

export interface RectBoxPt {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapResult {
  x: number;
  y: number;
  guides: SnapGuide[];
}

/**
 * Computes snapped (x, y) in page-local pt coordinates against page center, safe margins,
 * page edges, and sibling objects.
 */
export function computeSnapPosition(
  moving: RectBoxPt,
  siblings: RectBoxPt[],
  pageWidthPt: number,
  pageHeightPt: number,
  safeMarginPt: number,
  thresholdPt: number = 6
): SnapResult {
  const verticalTargets: { pos: number; kind: SnapGuide['kind'] }[] = [
    { pos: 0, kind: 'edge' },
    { pos: safeMarginPt, kind: 'margin' },
    { pos: pageWidthPt / 2, kind: 'center' },
    { pos: pageWidthPt - safeMarginPt, kind: 'margin' },
    { pos: pageWidthPt, kind: 'edge' },
  ];

  const horizontalTargets: { pos: number; kind: SnapGuide['kind'] }[] = [
    { pos: 0, kind: 'edge' },
    { pos: safeMarginPt, kind: 'margin' },
    { pos: pageHeightPt / 2, kind: 'center' },
    { pos: pageHeightPt - safeMarginPt, kind: 'margin' },
    { pos: pageHeightPt, kind: 'edge' },
  ];

  for (const s of siblings) {
    verticalTargets.push(
      { pos: s.x, kind: 'edge' },
      { pos: s.x + s.width / 2, kind: 'center' },
      { pos: s.x + s.width, kind: 'edge' }
    );
    horizontalTargets.push(
      { pos: s.y, kind: 'edge' },
      { pos: s.y + s.height / 2, kind: 'center' },
      { pos: s.y + s.height, kind: 'edge' }
    );
  }

  let bestDx = thresholdPt + 1;
  let snappedX = moving.x;
  let bestVGuide: SnapGuide | null = null;

  const movingXs = [
    { anchor: moving.x, offset: 0 },
    { anchor: moving.x + moving.width / 2, offset: moving.width / 2 },
    { anchor: moving.x + moving.width, offset: moving.width },
  ];

  for (const target of verticalTargets) {
    for (const edge of movingXs) {
      const diff = Math.abs(target.pos - edge.anchor);
      if (diff < bestDx) {
        bestDx = diff;
        snappedX = Math.round((target.pos - edge.offset) * 100) / 100;
        bestVGuide = { orientation: 'vertical', positionPt: target.pos, kind: target.kind };
      }
    }
  }

  let bestDy = thresholdPt + 1;
  let snappedY = moving.y;
  let bestHGuide: SnapGuide | null = null;

  const movingYs = [
    { anchor: moving.y, offset: 0 },
    { anchor: moving.y + moving.height / 2, offset: moving.height / 2 },
    { anchor: moving.y + moving.height, offset: moving.height },
  ];

  for (const target of horizontalTargets) {
    for (const edge of movingYs) {
      const diff = Math.abs(target.pos - edge.anchor);
      if (diff < bestDy) {
        bestDy = diff;
        snappedY = Math.round((target.pos - edge.offset) * 100) / 100;
        bestHGuide = { orientation: 'horizontal', positionPt: target.pos, kind: target.kind };
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (bestVGuide) guides.push(bestVGuide);
  if (bestHGuide) guides.push(bestHGuide);

  return { x: snappedX, y: snappedY, guides };
}
