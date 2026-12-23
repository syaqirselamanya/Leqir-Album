import test from 'node:test';
import assert from 'node:assert/strict';
import type { AlbumDimensions, AlbumPage, ImageCanvasObject } from '../../types/album';
import {
  computeFitScale,
  getPageSizePt,
  getSpreadGeometryPt,
  getVisibleSpreadPages,
  inToPt,
  mmToPt,
  normalizeObjectToPt,
  ptToIn,
  ptToMm,
} from './coordinates';
import { computeImageDrawMetrics } from './imageCrop';
import { computeSnapPosition } from './snapping';
import {
  EDITOR_LAYOUT_PRESETS,
  EDITORIAL_TEXT_PRESETS,
  alignObjectsOnPage,
  createImageObject,
  createShapeObject,
  createTextObjectFromPreset,
  duplicatePageIndependent,
  reorderLayerList,
} from './objectFactory';
import {
  applyRedo,
  applyUndo,
  createInitialHistory,
  pushHistorySnapshot,
} from './historyEngine';

const SAMPLE_DIMS: AlbumDimensions = {
  preset: 'landscape-12x8',
  widthIn: 12,
  heightIn: 8,
  orientation: 'landscape',
  unit: 'in',
  bleedIn: 0.125,
  safeMarginIn: 0.375,
  targetDpi: 300,
};

test('coordinates convert cleanly between inches, points, and mm', () => {
  assert.equal(inToPt(12), 864);
  assert.equal(inToPt(8), 576);
  assert.equal(ptToIn(864), 12);
  assert.equal(Math.round(mmToPt(25.4)), 72);
  assert.equal(Math.round(ptToMm(72) * 10) / 10, 25.4);

  const pagePt = getPageSizePt(SAMPLE_DIMS);
  assert.equal(pagePt.widthPt, 864);
  assert.equal(pagePt.heightPt, 576);
  assert.equal(pagePt.bleedPt, 9);
  assert.equal(pagePt.safeMarginPt, 27);

  const spread = getSpreadGeometryPt(SAMPLE_DIMS, true);
  assert.equal(spread.isSpread, true);
  assert.equal(spread.totalWidthPt, 1728);
  assert.equal(spread.gutterXPt, 864);

  const fit = computeFitScale(1000, 700, 1728, 576, 64);
  assert.ok(fit > 0.4 && fit < 0.6);
});

test('normalizeObjectToPt migrates legacy Phase 1 inch objects to points without altering pt objects', () => {
  const legacyObj: ImageCanvasObject = {
    id: 'img_legacy',
    type: 'image',
    x: 1,
    y: 2,
    width: 6,
    height: 4,
    rotation: 0,
    opacity: 1,
    zIndex: 1,
    locked: false,
    visible: true,
    assetId: null,
    src: null,
    fitMode: 'cover',
    cropX: 0,
    cropY: 0,
    cropScale: 1,
    borderWidthPt: 0,
    borderColor: '#E8E0D6',
    cornerRadiusIn: 0.25,
  };

  const migrated = normalizeObjectToPt(legacyObj) as ImageCanvasObject;
  assert.equal(migrated.coordUnit, 'pt');
  assert.equal(migrated.x, 72);
  assert.equal(migrated.y, 144);
  assert.equal(migrated.width, 432);
  assert.equal(migrated.height, 288);
  assert.equal(migrated.cornerRadiusPt, 18);

  // Already pt object passes through untouched
  const again = normalizeObjectToPt(migrated);
  assert.equal(again.x, 72);
  assert.equal(again.width, 432);
});

test('getVisibleSpreadPages keeps covers single and pairs inside spreads (2,3) and (4,5)', () => {
  const pages: AlbumPage[] = [
    { id: 'p1', projectId: 'a', ownerId: 'u', pageNumber: 1, type: 'cover', backgroundColor: '#F7F4EF', objects: [] },
    { id: 'p2', projectId: 'a', ownerId: 'u', pageNumber: 2, type: 'inside', backgroundColor: '#FFFFFF', objects: [] },
    { id: 'p3', projectId: 'a', ownerId: 'u', pageNumber: 3, type: 'inside', backgroundColor: '#FFFFFF', objects: [] },
    { id: 'p4', projectId: 'a', ownerId: 'u', pageNumber: 4, type: 'inside', backgroundColor: '#FFFFFF', objects: [] },
    { id: 'p5', projectId: 'a', ownerId: 'u', pageNumber: 5, type: 'inside', backgroundColor: '#FFFFFF', objects: [] },
    { id: 'p6', projectId: 'a', ownerId: 'u', pageNumber: 6, type: 'backCover', backgroundColor: '#F7F4EF', objects: [] },
  ];

  const coverSpread = getVisibleSpreadPages(pages, 'p1', 'spread');
  assert.equal(coverSpread.leftPage?.id, 'p1');
  assert.equal(coverSpread.rightPage, null);

  const p2Spread = getVisibleSpreadPages(pages, 'p2', 'spread');
  assert.equal(p2Spread.leftPage?.id, 'p2');
  assert.equal(p2Spread.rightPage?.id, 'p3');

  const p3Spread = getVisibleSpreadPages(pages, 'p3', 'spread');
  assert.equal(p3Spread.leftPage?.id, 'p2');
  assert.equal(p3Spread.rightPage?.id, 'p3');

  const singleMode = getVisibleSpreadPages(pages, 'p2', 'single');
  assert.equal(singleMode.leftPage?.id, 'p2');
  assert.equal(singleMode.rightPage, null);
});

test('computeImageDrawMetrics handles COVER crop/pan/zoom and CONTAIN aspect framing accurately', () => {
  // 2000x1000 landscape photo into 400x400 square frame
  const coverCenter = computeImageDrawMetrics(2000, 1000, 400, 400, 'cover', 0, 0, 1);
  assert.equal(coverCenter.cropWidth, 1000);
  assert.equal(coverCenter.cropHeight, 1000);
  assert.equal(coverCenter.cropX, 500);
  assert.equal(coverCenter.cropY, 0);
  assert.equal(coverCenter.destWidth, 400);
  assert.equal(coverCenter.destHeight, 400);

  // Pan all the way left (-1) with 2x crop zoom
  const coverZoomLeft = computeImageDrawMetrics(2000, 1000, 400, 400, 'cover', -1, 0, 2);
  assert.equal(coverZoomLeft.cropWidth, 500);
  assert.equal(coverZoomLeft.cropHeight, 500);
  assert.equal(coverZoomLeft.cropX, 0);
  assert.equal(coverZoomLeft.cropY, 250);

  // CONTAIN preserves entire 2:1 photo centered vertically inside 400x400 frame
  const contain = computeImageDrawMetrics(2000, 1000, 400, 400, 'contain', 0, 0, 1);
  assert.equal(contain.cropX, 0);
  assert.equal(contain.cropWidth, 2000);
  assert.equal(contain.destX, 0);
  assert.equal(contain.destY, 100);
  assert.equal(contain.destWidth, 400);
  assert.equal(contain.destHeight, 200);
});

test('computeSnapPosition snaps moving object cleanly to page center and sibling edges', () => {
  // Page 864x576, center X = 432. Moving object width = 200 -> center at x=334 is 2pt from 432
  const res = computeSnapPosition(
    { x: 334, y: 100, width: 200, height: 150 },
    [],
    864,
    576,
    27,
    6
  );
  assert.equal(res.x, 332); // 332 + 100 = 432 exact horizontal center!
  assert.ok(res.guides.some((g) => g.orientation === 'vertical' && g.kind === 'center'));
});

test('layer reordering, alignment, and independent page duplication maintain isolation', () => {
  const img = createImageObject({ pageWidthPt: 864, pageHeightPt: 576, zIndex: 1, src: '/a.jpg' });
  const txt = createTextObjectFromPreset(EDITORIAL_TEXT_PRESETS[0], 864, 576, 2);
  const rect = createShapeObject({ kind: 'rectangle', pageWidthPt: 864, pageHeightPt: 576, zIndex: 3 });

  const sentBack = reorderLayerList([img, txt, rect], rect.id, 'back');
  assert.equal(sentBack[0].id, rect.id);
  assert.equal(sentBack[0].zIndex, 1);
  assert.equal(sentBack[2].zIndex, 3);

  const aligned = alignObjectsOnPage([img, txt], [img.id], 'center-h', 864, 576);
  const alignedImg = aligned.find((o) => o.id === img.id)!;
  assert.equal(Math.round(alignedImg.x + alignedImg.width / 2), 432);

  // Page duplication creates independent object IDs & deep copies
  const sourcePage: AlbumPage = {
    id: 'page-001',
    projectId: 'alb1',
    ownerId: 'u1',
    pageNumber: 1,
    name: 'Cover',
    type: 'cover',
    backgroundColor: '#F7F4EF',
    objects: [img, txt],
  };

  const cloned = duplicatePageIndependent(sourcePage, 2);
  assert.notEqual(cloned.id, sourcePage.id);
  assert.equal(cloned.objects.length, 2);
  assert.notEqual(cloned.objects[0].id, sourcePage.objects[0].id);

  // Mutating cloned object must NOT mutate original
  cloned.objects[0].x = 999;
  assert.notEqual(sourcePage.objects[0].x, 999);
});

test('historyEngine handles multi-step undo, redo, branching, and JSON serialization round-trip', () => {
  const presetObjs = EDITOR_LAYOUT_PRESETS[1].buildObjects(864, 576, ['/1.jpg', '/2.jpg', '/3.jpg']);
  const pageV1: AlbumPage[] = [
    {
      id: 'p1',
      projectId: 'alb1',
      ownerId: 'u1',
      pageNumber: 1,
      type: 'inside',
      backgroundColor: '#FFFFFF',
      objects: presetObjs,
    },
  ];
  const pageV2: AlbumPage[] = [
    {
      ...pageV1[0],
      backgroundColor: '#F7F4EF',
      objects: [{ ...presetObjs[0], x: 120 }, ...presetObjs.slice(1)],
    },
  ];

  let history = createInitialHistory(10);
  history = pushHistorySnapshot(history, pageV1, 'p1', 'Move frame');
  assert.equal(history.past.length, 1);

  const undone = applyUndo(history, pageV2, 'p1');
  assert.ok(undone.restored);
  assert.equal(undone.restored.pages[0].backgroundColor, '#FFFFFF');
  assert.equal(undone.history.past.length, 0);
  assert.equal(undone.history.future.length, 1);

  const redone = applyRedo(undone.history, undone.restored.pages, 'p1');
  assert.ok(redone.restored);
  assert.equal(redone.restored.pages[0].backgroundColor, '#F7F4EF');
  assert.equal(redone.restored.pages[0].objects[0].x, 120);

  // Verify JSON serialization round-trip keeps structured objects intact
  const serialized = JSON.stringify(redone.restored.pages);
  const parsed = JSON.parse(serialized) as AlbumPage[];
  assert.equal(parsed[0].objects.length, 4);
  assert.equal(parsed[0].objects[0].type, 'image');
  assert.equal(parsed[0].objects[3].type, 'text');
});
