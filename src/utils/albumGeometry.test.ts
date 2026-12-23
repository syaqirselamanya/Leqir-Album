import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkImageResolution,
  computeSpreadGeometry,
  createDimensionsFromPreset,
  formatPhysicalDimensions,
  inchesToMm,
  inchesToPixels,
  inchesToPoints,
  inferOrientation,
  mmToInches,
} from './albumGeometry';

test('physical unit conversions preserve accuracy for print workflows', () => {
  assert.equal(inchesToMm(12), 304.8);
  assert.equal(inchesToPoints(12), 864);
  assert.equal(inchesToPixels(12, 300), 3600);
  assert.ok(Math.abs(mmToInches(304.8) - 12) < 0.005);
});

test('inferOrientation identifies square, landscape, and portrait accurately', () => {
  assert.equal(inferOrientation(12, 12), 'square');
  assert.equal(inferOrientation(12, 8), 'landscape');
  assert.equal(inferOrientation(8, 12), 'portrait');
});

test('computeSpreadGeometry calculates trim, bleed, safe margins, and 300 DPI pixels', () => {
  const dims = createDimensionsFromPreset('square-12x12', 'in', 0.125, 0.375, 300);
  const geom = computeSpreadGeometry(dims);

  assert.equal(geom.trimWidthIn, 12);
  assert.equal(geom.bleedWidthIn, 12.25);
  assert.equal(geom.spreadTrimWidthIn, 24);
  assert.equal(geom.spreadBleedWidthIn, 24.25);
  assert.equal(geom.safeWidthIn, 11.25);
  assert.equal(geom.pdfWidthPt, 882);
  assert.equal(geom.printWidthPx, 3675);
});

test('formatPhysicalDimensions respects user measurement unit', () => {
  const dimsIn = createDimensionsFromPreset('landscape-12x8', 'in');
  const dimsMm = createDimensionsFromPreset('landscape-12x8', 'mm');
  assert.equal(formatPhysicalDimensions(dimsIn), '12 × 8 in');
  assert.equal(formatPhysicalDimensions(dimsMm), '305 × 203 mm');
});

test('checkImageResolution warns on insufficient DPI and passes 300+ DPI images', () => {
  const optimal = checkImageResolution(3600, 3600, 10, 10, 300);
  assert.equal(optimal.status, 'optimal');
  assert.equal(optimal.warningMessage, null);

  const acceptable = checkImageResolution(2400, 2400, 10, 10, 300);
  assert.equal(acceptable.status, 'acceptable');
  assert.ok(acceptable.warningMessage?.includes('240 DPI'));

  const low = checkImageResolution(1200, 900, 10, 8, 300);
  assert.equal(low.status, 'low');
  assert.ok(low.warningMessage?.includes('Insufficient resolution'));
});
