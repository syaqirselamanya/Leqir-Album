import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateAssetAtPrintSize,
  evaluateCroppedFrameResolution,
} from './resolutionEngine';
import {
  computeDHashFromLumaGrid,
  detectDuplicateGroups,
  findExactDuplicateByChecksum,
  hammingDistanceHex,
} from './duplicateEngine';
import { computeAssetUsageIndex } from './usageTracker';
import { extractExifFromArrayBuffer } from './exifParser';
import { validateImageFileForUpload } from './imageProcessingPipeline';
import { filterAndSortAssets, paginateAssets } from './assetFilterEngine';
import type { AlbumPage } from '../../types/album';
import type { AssetLibraryFilterState, AssetRecord, MediaCollection, MediaFolder } from '../../types/asset';

function makeAsset(overrides: Partial<AssetRecord> & { id: string; fileName: string }): AssetRecord {
  return {
    ownerId: 'u1',
    storagePath: `users/u1/library/originals/${overrides.id}.jpg`,
    widthPx: 3600,
    heightPx: 2400,
    fileSizeBytes: 5_000_000,
    mimeType: 'image/jpeg',
    tags: [],
    folderId: null,
    collectionIds: [],
    isFavorite: false,
    isTrashed: false,
    uploadedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  };
}

test('Cropped-area DPI engine evaluates effective DPI dynamically across cropScale zoom, fitMode, and thresholds', () => {
  // 3600x2400 photo in an 8x6 inch frame (576x432 pt) at 1x cover zoom -> 400 DPI (Excellent)
  const baseReport = evaluateCroppedFrameResolution(
    {
      width: 8 * 72,
      height: 6 * 72,
      originalWidthPx: 3600,
      originalHeightPx: 2400,
      fitMode: 'cover',
      cropScale: 1,
    },
    { targetDpi: 300, minWarningDpi: 220 }
  );
  // Cover crop: 3600x2400 (aspect 1.5) into 8x6 (aspect 1.333) -> height is full 2400px -> 2400 / 6in = 400 DPI
  assert.equal(baseReport.effectiveDpi, 400);
  assert.equal(baseReport.tier, 'excellent');
  assert.equal(baseReport.isBelowWarningThreshold, false);

  // Increasing cropScale to 2.5x zooms into only 1280x960 source pixels -> 160 DPI (Low Resolution, triggers warning!)
  const zoomedReport = evaluateCroppedFrameResolution(
    {
      width: 8 * 72,
      height: 6 * 72,
      originalWidthPx: 3600,
      originalHeightPx: 2400,
      fitMode: 'cover',
      cropScale: 2.5,
    },
    { targetDpi: 300, minWarningDpi: 220 }
  );
  assert.equal(zoomedReport.effectiveDpi, 160);
  assert.equal(zoomedReport.tier, 'low');
  assert.equal(zoomedReport.isBelowWarningThreshold, true);
  assert.ok(zoomedReport.warningMessage?.includes('160 DPI'));

  // Very low resolution image at 10x8 inches -> Insufficient (< 150 DPI)
  const lowResAsset = evaluateAssetAtPrintSize(1000, 750, 8, 10, { minWarningDpi: 220 });
  assert.equal(lowResAsset.tier, 'insufficient');
  assert.equal(lowResAsset.isBelowWarningThreshold, true);

  // Contain mode computes DPI against actual fitted dimensions inside frame
  const containReport = evaluateCroppedFrameResolution({
    width: 10 * 72,
    height: 10 * 72,
    originalWidthPx: 3000,
    originalHeightPx: 1500,
    fitMode: 'contain',
    cropScale: 1,
  });
  // Fits as 10in x 5in -> 3000 / 10 = 300 DPI
  assert.equal(containReport.effectiveDpi, 300);
  assert.equal(containReport.tier, 'excellent');
});

test('2-Level duplicate detection catches exact SHA-256 duplicates across renamed files and visual dHash similarity', () => {
  // Compute a deterministic dHash from a horizontal gradient 9x8 grid
  const gradient = new Array<number>(72);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 9; c++) {
      gradient[r * 9 + c] = 200 - c * 20;
    }
  }
  const hashAllOnes = computeDHashFromLumaGrid(gradient);
  assert.equal(hashAllOnes, 'ffffffffffffffff');
  assert.equal(hammingDistanceHex('ffffffffffffffff', 'fffffffffffffffe'), 1);
  assert.equal(hammingDistanceHex('ffffffffffffffff', '0000000000000000'), 64);

  const a1 = makeAsset({
    id: 'img_1',
    fileName: 'Ceremony_Original.jpg',
    checksum: 'abcd1234',
    perceptualHash: 'e8c4a2b6d1f09876',
  });
  const a2 = makeAsset({
    id: 'img_2',
    fileName: 'Renamed_Copy_From_Client.jpg',
    checksum: 'abcd1234', // Same SHA-256 despite totally different name
    perceptualHash: 'e8c4a2b6d1f09876',
  });
  const a3 = makeAsset({
    id: 'img_3',
    fileName: 'Ceremony_ColorGraded.jpg',
    checksum: '99998888', // Different bytes
    perceptualHash: 'e8c4a2b6d1f09875', // 2-bit Hamming difference -> ~97% visual match
  });
  const a4 = makeAsset({
    id: 'img_4',
    fileName: 'Completely_Different_Scene.jpg',
    checksum: '77776666',
    perceptualHash: '1020304050607080',
  });
  const aTrashed = makeAsset({
    id: 'img_5',
    fileName: 'Deleted_Duplicate.jpg',
    checksum: 'abcd1234',
    isTrashed: true,
  });

  assert.equal(findExactDuplicateByChecksum([a1, a4, aTrashed], 'abcd1234')?.id, 'img_1');

  const groups = detectDuplicateGroups([a1, a2, a3, a4, aTrashed]);
  const exact = groups.find((g) => g.matchType === 'exact');
  const visual = groups.find((g) => g.matchType === 'visual');

  assert.ok(exact, 'Should detect Level 1 exact SHA-256 duplicate group');
  assert.deepEqual(exact.assetIds, ['img_1', 'img_2']);
  assert.equal(exact.similarityPercent, 100);

  assert.ok(visual, 'Should detect Level 2 visual similarity group via dHash');
  assert.ok(visual.assetIds.includes('img_3'));
  assert.ok(visual.similarityPercent >= 90);
});

test('Truth-derived usage tracker indexes multi-page placements, unused assets, and missing/trashed references', () => {
  const assets = [
    makeAsset({ id: 'a_used', fileName: 'Used.jpg', originalUrl: 'https://cdn/used.jpg' }),
    makeAsset({ id: 'a_unused', fileName: 'Unused.jpg', originalUrl: 'https://cdn/unused.jpg' }),
    makeAsset({
      id: 'a_trashed',
      fileName: 'Trashed.jpg',
      originalUrl: 'https://cdn/trashed.jpg',
      isTrashed: true,
    }),
  ];

  const pages: AlbumPage[] = [
    {
      id: 'p1',
      projectId: 'proj1',
      ownerId: 'u1',
      pageNumber: 1,
      type: 'cover',
      backgroundColor: '#FFFFFF',
      objects: [
        {
          id: 'obj1',
          type: 'image',
          coordUnit: 'pt',
          x: 0,
          y: 0,
          width: 300,
          height: 300,
          rotation: 0,
          opacity: 1,
          zIndex: 1,
          locked: false,
          visible: true,
          assetId: 'a_used',
          src: 'https://cdn/used.jpg',
          fitMode: 'cover',
          cropX: 0,
          cropY: 0,
          cropScale: 1,
          borderWidthPt: 0,
          borderColor: '#E8E0D6',
          cornerRadiusIn: 0,
        },
        {
          id: 'obj_trashed',
          type: 'image',
          coordUnit: 'pt',
          x: 0,
          y: 0,
          width: 200,
          height: 200,
          rotation: 0,
          opacity: 1,
          zIndex: 2,
          locked: false,
          visible: true,
          assetId: 'a_trashed',
          src: 'https://cdn/trashed.jpg',
          fitMode: 'cover',
          cropX: 0,
          cropY: 0,
          cropScale: 1,
          borderWidthPt: 0,
          borderColor: '#E8E0D6',
          cornerRadiusIn: 0,
        },
      ],
    },
    {
      id: 'p2',
      projectId: 'proj1',
      ownerId: 'u1',
      pageNumber: 2,
      type: 'inside',
      backgroundColor: '#FFFFFF',
      objects: [
        {
          id: 'obj2',
          type: 'image',
          coordUnit: 'pt',
          x: 0,
          y: 0,
          width: 300,
          height: 300,
          rotation: 0,
          opacity: 1,
          zIndex: 1,
          locked: false,
          visible: true,
          assetId: 'a_used',
          src: 'https://cdn/used.jpg',
          fitMode: 'cover',
          cropX: 0,
          cropY: 0,
          cropScale: 1,
          borderWidthPt: 0,
          borderColor: '#E8E0D6',
          cornerRadiusIn: 0,
        },
        {
          id: 'obj_missing',
          type: 'image',
          coordUnit: 'pt',
          x: 0,
          y: 0,
          width: 200,
          height: 200,
          rotation: 0,
          opacity: 1,
          zIndex: 2,
          locked: false,
          visible: true,
          assetId: 'deleted_forever_id',
          src: 'https://cdn/deleted.jpg',
          fitMode: 'cover',
          cropX: 0,
          cropY: 0,
          cropScale: 1,
          borderWidthPt: 0,
          borderColor: '#E8E0D6',
          cornerRadiusIn: 0,
        },
      ],
    },
  ];

  const index = computeAssetUsageIndex(assets, [
    { projectId: 'proj1', projectTitle: 'Autumn Wedding', pages },
  ]);

  assert.equal(index.byAssetId['a_used'].usageCount, 2);
  assert.equal(index.byAssetId['a_unused'].usageCount, 0);
  assert.equal(index.totalUsedAssets, 1);
  assert.equal(index.totalUnusedAssets, 1);
  assert.equal(index.missingReferences.length, 2);
  assert.ok(index.missingReferences.some((m) => m.reason === 'trashed' && m.assetId === 'a_trashed'));
  assert.ok(
    index.missingReferences.some((m) => m.reason === 'missing' && m.assetId === 'deleted_forever_id')
  );
});

test('Binary EXIF parser extracts camera Make/Model cleanly, strips GPS, and never throws on non-EXIF files', () => {
  // Build a minimal valid JPEG containing APP1 Exif\0\0 + Little-Endian TIFF with Make="Leica", Model="Q3", and a GPS IFD pointer
  const buf = new ArrayBuffer(128);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // SOI (0xFFD8) + APP1 (0xFFE1) + length (100 bytes)
  view.setUint16(0, 0xffd8, false);
  view.setUint16(2, 0xffe1, false);
  view.setUint16(4, 100, false);

  // "Exif\0\0" at offset 6..11
  bytes.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6);

  // TIFF header starts at offset 12: "II" + 42 + IFD0 offset 8
  const tiff = 12;
  view.setUint16(tiff, 0x4949, false);
  view.setUint16(tiff + 2, 42, true);
  view.setUint32(tiff + 4, 8, true);

  // IFD0 at tiff + 8 = 20: 3 entries
  const ifd0 = tiff + 8;
  view.setUint16(ifd0, 3, true);

  // Entry 0: Make (0x010F), ASCII (2), count 6 ("Leica\0") at relative offset 52
  view.setUint16(ifd0 + 2, 0x010f, true);
  view.setUint16(ifd0 + 4, 2, true);
  view.setUint32(ifd0 + 6, 6, true);
  view.setUint32(ifd0 + 10, 52, true);

  // Entry 1: Model (0x0110), ASCII (2), count 3 ("Q3\0") inline!
  view.setUint16(ifd0 + 14, 0x0110, true);
  view.setUint16(ifd0 + 16, 2, true);
  view.setUint32(ifd0 + 18, 3, true);
  bytes.set([0x51, 0x33, 0x00, 0x00], ifd0 + 22);

  // Entry 2: GPS IFD pointer (0x8825) — must be ignored/stripped
  view.setUint16(ifd0 + 26, 0x8825, true);
  view.setUint16(ifd0 + 28, 4, true);
  view.setUint32(ifd0 + 30, 1, true);
  view.setUint32(ifd0 + 34, 80, true);

  // Write "Leica\0" at tiff + 52 = 64
  bytes.set([0x4c, 0x65, 0x69, 0x63, 0x61, 0x00], tiff + 52);

  const parsed = extractExifFromArrayBuffer(buf);
  assert.equal(parsed.cameraMake, 'Leica');
  assert.equal(parsed.cameraModel, 'Q3');
  assert.equal(parsed.gpsStripped, true);
  assert.equal('gpsLatitude' in parsed, false);

  // Graceful fallback on empty / garbage buffers
  assert.deepEqual(extractExifFromArrayBuffer(new ArrayBuffer(0)), {});
  assert.deepEqual(extractExifFromArrayBuffer(new Uint8Array([1, 2, 3, 4]).buffer), {});
});

test('Upload validation rejects unsupported formats and oversized files explicitly while allowing supported formats', () => {
  assert.equal(
    validateImageFileForUpload({ name: 'bride.jpg', type: 'image/jpeg', size: 2_000_000 }).valid,
    true
  );
  assert.equal(
    validateImageFileForUpload({ name: 'plate.png', type: 'image/png', size: 4_000_000 }).valid,
    true
  );
  assert.equal(
    validateImageFileForUpload({ name: 'scan.tiff', type: 'image/tiff', size: 12_000_000 }).valid,
    true
  );

  const heic = validateImageFileForUpload({ name: 'IMG_1022.HEIC', type: 'image/heic', size: 3_000_000 });
  assert.equal(heic.valid, false);
  assert.ok(heic.error?.includes('HEIC'));

  const txt = validateImageFileForUpload({ name: 'notes.txt', type: 'text/plain', size: 512 });
  assert.equal(txt.valid, false);

  const huge = validateImageFileForUpload({
    name: 'huge.jpg',
    type: 'image/jpeg',
    size: 120 * 1024 * 1024,
  });
  assert.equal(huge.valid, false);
  assert.ok(huge.error?.includes('100 MB'));
});

test('Search, multi-filter, 7-mode sorting, and pagination operate accurately on library assets', () => {
  const folders: MediaFolder[] = [{ id: 'f1', ownerId: 'u1', name: 'Ceremony' }];
  const collections: MediaCollection[] = [{ id: 'c1', ownerId: 'u1', name: 'Cover Selects' }];
  const assets = [
    makeAsset({
      id: 'a1',
      fileName: 'Beta_Wide.jpg',
      widthPx: 4800,
      heightPx: 3200,
      fileSizeBytes: 12_000_000,
      folderId: 'f1',
      collectionIds: ['c1'],
      tags: ['sunset'],
      isFavorite: true,
      uploadedAt: '2026-10-03T10:00:00.000Z',
    }),
    makeAsset({
      id: 'a2',
      fileName: 'Alpha_Portrait.png',
      mimeType: 'image/png',
      widthPx: 2400,
      heightPx: 3600,
      fileSizeBytes: 1_500_000,
      tags: ['bridal'],
      uploadedAt: '2026-10-01T10:00:00.000Z',
    }),
    makeAsset({
      id: 'a3',
      fileName: 'Gamma_Small.webp',
      mimeType: 'image/webp',
      widthPx: 1200,
      heightPx: 1200,
      fileSizeBytes: 500_000,
      uploadedAt: '2026-10-02T10:00:00.000Z',
    }),
  ];

  const usageIndex = computeAssetUsageIndex(assets, []);
  const ctx = {
    folders,
    collections,
    usageIndex,
    duplicateGroups: [],
    nowMs: Date.parse('2026-10-04T10:00:00.000Z'),
  };

  const baseFilter: AssetLibraryFilterState = {
    section: 'all',
    activeFolderId: null,
    activeCollectionId: null,
    searchQuery: '',
    sortBy: 'name-asc',
    formatFilter: 'all',
    orientationFilter: 'all',
    resolutionFilter: 'all',
    fileSizeFilter: 'all',
    usageFilter: 'all',
    favoritesOnly: false,
    dateRangeFilter: 'all',
    page: 1,
    pageSize: 2,
  };

  const byName = filterAndSortAssets(assets, baseFilter, ctx);
  assert.deepEqual(
    byName.map((a) => a.id),
    ['a2', 'a1', 'a3']
  );

  // Search by folder name & collection name
  const byFolderSearch = filterAndSortAssets(assets, { ...baseFilter, searchQuery: 'ceremony' }, ctx);
  assert.deepEqual(
    byFolderSearch.map((a) => a.id),
    ['a1']
  );

  // Resolution descending sort
  const byResDesc = filterAndSortAssets(assets, { ...baseFilter, sortBy: 'resolution-desc' }, ctx);
  assert.deepEqual(
    byResDesc.map((a) => a.id),
    ['a1', 'a2', 'a3']
  );

  // Pagination page 2
  const page2 = paginateAssets(byName, 2, 2);
  assert.equal(page2.totalPages, 2);
  assert.deepEqual(
    page2.items.map((a) => a.id),
    ['a3']
  );
});
