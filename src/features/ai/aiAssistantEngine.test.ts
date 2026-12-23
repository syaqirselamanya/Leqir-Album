import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import type { AlbumPage, TextCanvasObject } from '../../types/album';
import { createDefaultExportConfig } from '../../types/pdfExport';
import { buildDefaultDemoProject } from '../editor/demoAlbum';
import { buildSeedStudioLibrary } from '../assets/localAssetStore';
import { createTextObjectFromPreset, EDITORIAL_TEXT_PRESETS } from '../editor/objectFactory';
import { getPageSizePt } from '../editor/coordinates';
import { generateAlbumPdfDocument } from '../pdf/documentRenderer';
import { runExportPreflightValidation } from '../pdf/exportValidator';
import { detectImageFormatFromBytes, type ImageBinaryLoader } from '../pdf/imageRenderer';
import type { FontBinaryLoader } from '../pdf/fontManager';
import { buildAlbumContextSnapshot } from './albumContextBuilder';
import {
  computeAspectFitScore,
  mergeGeminiLayoutRankings,
  recommendLayoutsForPhotos,
} from './layoutRecommender';
import {
  buildAutoArrangeProposalFromAiPages,
  buildDeterministicAutoArrangeProposal,
  materializeAutoArrangeProposalToPages,
} from './autoArrangeEngine';
import {
  buildManualChaptersFromPhotos,
  computeChapterDateRangeLabel,
  parseReliableCaptureTimestamp,
  sortPhotosChronologically,
} from './storytellingEngine';

const ROOT = process.cwd();

const nodeFontLoader: FontBinaryLoader = async (publicUrl: string) => {
  const rel = publicUrl.startsWith('/') ? publicUrl.slice(1) : publicUrl;
  const fullPath = path.resolve(ROOT, 'public', rel);
  if (!fs.existsSync(fullPath)) return null;
  return new Uint8Array(fs.readFileSync(fullPath));
};

const nodeImageLoader: ImageBinaryLoader = async (url: string) => {
  if (!url) return null;
  let fullPath = '';
  if (url.startsWith('/src/')) {
    fullPath = path.resolve(ROOT, url.slice(1));
  } else if (url.startsWith('/assets/')) {
    fullPath = path.resolve(ROOT, 'public', url.slice(1));
  } else {
    fullPath = path.resolve(ROOT, url);
  }
  if (!fs.existsSync(fullPath)) return null;
  const bytes = new Uint8Array(fs.readFileSync(fullPath));
  const fmt = detectImageFormatFromBytes(bytes);
  if (fmt !== 'jpeg' && fmt !== 'png') return null;
  return {
    bytes,
    mimeType: fmt === 'png' ? 'image/png' : 'image/jpeg',
    widthPx: 0,
    heightPx: 0,
    sourceKind: 'original',
  };
};

test('buildAlbumContextSnapshot accurately reads live album metadata, orientations, EXIF dates, and text selection', () => {
  const { project, pages } = buildDefaultDemoProject();
  const assets = buildSeedStudioLibrary().assets;

  // Give two assets verified EXIF timestamps and mark one as low resolution
  const enrichedAssets = assets.map((a, idx) => ({
    ...a,
    widthPx: idx === 0 ? 400 : a.widthPx,
    heightPx: idx === 0 ? 300 : a.heightPx,
    exif:
      idx < 2
        ? {
            ...a.exif,
            captureDate: idx === 0 ? '2026-05-14T09:15:00.000Z' : '2026-05-14T11:30:00.000Z',
          }
        : a.exif,
  }));

  const firstPage = pages[0];
  const textObj = firstPage.objects.find((o): o is TextCanvasObject => o.type === 'text');

  const snapshot = buildAlbumContextSnapshot({
    project,
    pages,
    assets: enrichedAssets,
    activePageId: firstPage.id,
    selectedObjectIds: textObj ? [textObj.id] : [],
  });

  assert.equal(snapshot.projectId, project.id);
  assert.equal(snapshot.pageCount, pages.length);
  assert.equal(snapshot.libraryPhotos.length, enrichedAssets.length);
  assert.equal(snapshot.reliableDateCount >= 2, true);
  assert.equal(snapshot.lowResCount >= 1, true);
  assert.equal(
    snapshot.portraitCount + snapshot.landscapeCount + snapshot.squareCount,
    enrichedAssets.length
  );
  if (textObj) {
    assert.equal(snapshot.selectedTextObjectId, textObj.id);
    assert.equal(snapshot.selectedTextContent, textObj.content);
  }
});

test('recommendLayoutsForPhotos reuses Phase 3 LAYOUT_PRESETS and matches image count & orientation', () => {
  const { project } = buildDefaultDemoProject();

  const singlePortrait = recommendLayoutsForPhotos({
    dimensions: project.dimensions,
    albumStyle: 'Luxury',
    photoAspectRatios: [0.72],
    photoCount: 1,
    limit: 5,
  });

  assert.equal(singlePortrait.length, 5);
  assert.equal(singlePortrait[0].preset.imageSlotCount, 1);
  assert.ok(singlePortrait[0].combinedScore >= 70);

  const threeEditorial = recommendLayoutsForPhotos({
    dimensions: project.dimensions,
    albumStyle: 'Editorial',
    photoAspectRatios: [0.75, 1.33, 1.33],
    photoCount: 3,
    limit: 5,
  });

  assert.equal(threeEditorial.length, 5);
  assert.equal(threeEditorial[0].preset.imageSlotCount, 3);

  // Low-res penalty should avoid stretching low-res photos to 100% full-bleed first
  const lowResRecs = recommendLayoutsForPhotos({
    dimensions: project.dimensions,
    albumStyle: 'Modern',
    photoAspectRatios: [1.33],
    photoCount: 1,
    hasLowResPhotos: true,
    limit: 6,
  });
  const fullBleed = lowResRecs.find((r) => r.preset.id === 'single-full-page');
  const centered = lowResRecs.find((r) => r.preset.id === 'single-centered');
  if (fullBleed && centered) {
    assert.ok(centered.deterministicScore >= fullBleed.deterministicScore);
  }

  // Merge Gemini rankings preserves source badge and blends scores cleanly
  const merged = mergeGeminiLayoutRankings(threeEditorial, [
    {
      presetId: threeEditorial[1].preset.id,
      editorialScore: 99,
      rationale: 'Strong editorial visual cadence.',
      bestForTag: 'Gemini Pick',
    },
  ]);
  const boosted = merged.find((m) => m.preset.id === threeEditorial[1].preset.id);
  assert.ok(boosted);
  assert.equal(boosted.source, 'gemini-enhanced');
  assert.equal(boosted.bestForTag, 'Gemini Pick');

  // Direct aspect fit sanity
  const perfectFit = computeAspectFitScore(
    [1.5],
    [{ aspectRatio: 1.5, orientation: 'landscape', slotWidthPt: 450, slotHeightPt: 300 }]
  );
  const mismatchFit = computeAspectFitScore(
    [0.5],
    [{ aspectRatio: 1.8, orientation: 'landscape', slotWidthPt: 540, slotHeightPt: 300 }]
  );
  assert.ok(perfectFit > mismatchFit + 30);
});

test('Auto-Arrange never drops selected photos and materializes editable Konva AlbumPage objects', () => {
  const { project, pages } = buildDefaultDemoProject();
  const assets = buildSeedStudioLibrary().assets;
  const snapshot = buildAlbumContextSnapshot({
    project,
    pages,
    assets,
    activePageId: pages[0].id,
    selectedObjectIds: [],
  });

  const selectedPhotos = snapshot.libraryPhotos.slice(0, 6);
  const photosById = new Map(selectedPhotos.map((p) => [p.assetId, p]));

  // Simulate a Gemini response that only placed 4 of 6 photos and used an invalid preset ID on page 2
  const proposal = buildAutoArrangeProposalFromAiPages({
    style: 'Luxury',
    imagesPerPage: 'auto',
    dimensions: project.dimensions,
    photos: selectedPhotos,
    aiResponse: {
      model: 'gemini-4-hydrogen',
      editorialSummary: 'Luxury editorial sequence.',
      pacingNotes: 'Opens with hero portrait.',
      pages: [
        {
          pageTitle: 'Opening Plate',
          chapterLabel: 'Opening',
          presetId: 'single-centered',
          assetIds: [selectedPhotos[0].assetId],
          rationale: 'Calm opening.',
        },
        {
          pageTitle: 'Invalid Preset Guard',
          chapterLabel: 'Portraits',
          presetId: 'nonexistent-preset-id',
          assetIds: [selectedPhotos[1].assetId, selectedPhotos[2].assetId, selectedPhotos[3].assetId],
          rationale: 'Fallback should select valid Phase 3 preset.',
        },
      ],
    },
  });

  // Zero selected photos silently dropped
  assert.equal(proposal.totalImagesPlaced, selectedPhotos.length);
  const placedSet = new Set(proposal.pages.flatMap((p) => p.assetIds));
  assert.equal(placedSet.size, selectedPhotos.length);

  // Materialize into real canonical pt Konva AlbumPages
  const materializedPages = materializeAutoArrangeProposalToPages({
    proposal,
    project,
    photosById,
    startingPageNumber: 2,
  });

  assert.equal(materializedPages.length, proposal.pages.length);
  for (const mp of materializedPages) {
    assert.equal(mp.type, 'inside');
    assert.ok(mp.layoutId);
    const imgObjs = mp.objects.filter((o) => o.type === 'image');
    assert.ok(imgObjs.length >= 1);
    for (const img of imgObjs) {
      if (img.type === 'image' && img.assetId) {
        assert.ok(photosById.has(img.assetId));
        assert.ok(img.width > 0 && img.height > 0);
      }
    }
  }

  // Deterministic fallback also places all photos cleanly
  const deterministic = buildDeterministicAutoArrangeProposal({
    style: 'Minimalist',
    imagesPerPage: 2,
    dimensions: project.dimensions,
    photos: selectedPhotos,
    analysisByAssetId: {},
  });
  assert.equal(deterministic.totalImagesPlaced, selectedPhotos.length);
  assert.equal(deterministic.pages.length, 3);
});

test('Storytelling engine sorts chronologically only with verified EXIF dates and never invents dates', () => {
  const { project, pages } = buildDefaultDemoProject();
  const assets = buildSeedStudioLibrary().assets;
  const snapshot = buildAlbumContextSnapshot({
    project,
    pages,
    assets,
    activePageId: pages[0].id,
    selectedObjectIds: [],
  });

  // Strip dates completely from a set of photos
  const undatedPhotos = snapshot.libraryPhotos.slice(0, 4).map((p) => ({
    ...p,
    capturedAt: null,
  }));
  const undatedMap = new Map(undatedPhotos.map((p) => [p.assetId, p]));

  assert.equal(parseReliableCaptureTimestamp(null), null);
  assert.equal(parseReliableCaptureTimestamp('not-a-date'), null);
  assert.equal(
    computeChapterDateRangeLabel(
      undatedPhotos.map((p) => p.assetId),
      undatedMap
    ),
    null
  );

  const manualUndated = buildManualChaptersFromPhotos({
    photos: undatedPhotos,
    chapterNames: ['Opening', 'Closing'],
    analysisByAssetId: {},
    useChronologicalOrder: true,
  });
  assert.equal(manualUndated.length, 2);
  // Strictly null dateRangeLabel when EXIF timestamps are missing
  assert.equal(manualUndated[0].dateRangeLabel, null);
  assert.equal(manualUndated[1].dateRangeLabel, null);

  // Now verify real EXIF chronological ordering
  const datedPhotos = [
    { ...undatedPhotos[0], capturedAt: '2026-08-22T18:00:00.000Z' },
    { ...undatedPhotos[1], capturedAt: '2026-08-22T09:00:00.000Z' },
    { ...undatedPhotos[2], capturedAt: null },
    { ...undatedPhotos[3], capturedAt: '2026-08-22T14:30:00.000Z' },
  ];
  const { sorted, datedCount, undatedCount } = sortPhotosChronologically(datedPhotos);
  assert.equal(datedCount, 3);
  assert.equal(undatedCount, 1);
  assert.equal(sorted[0].assetId, undatedPhotos[1].assetId);
  assert.equal(sorted[1].assetId, undatedPhotos[3].assetId);
  assert.equal(sorted[2].assetId, undatedPhotos[0].assetId);
  assert.equal(sorted[3].assetId, undatedPhotos[2].assetId);

  const datedMap = new Map(datedPhotos.map((p) => [p.assetId, p]));
  const rangeLabel = computeChapterDateRangeLabel(
    [datedPhotos[0].assetId, datedPhotos[1].assetId],
    datedMap
  );
  assert.ok(rangeLabel && rangeLabel.includes('2026'));
});

test('Phase 5 PDF export succeeds cleanly after AI Auto-Arrange and bilingual EN + Bahasa Melayu captions', async () => {
  const { project, pages } = buildDefaultDemoProject();
  const assets = buildSeedStudioLibrary().assets;
  const snapshot = buildAlbumContextSnapshot({
    project,
    pages,
    assets,
    activePageId: pages[0].id,
    selectedObjectIds: [],
  });

  const selected = snapshot.libraryPhotos.slice(0, 4);
  const photosById = new Map(selected.map((p) => [p.assetId, p]));
  const proposal = buildDeterministicAutoArrangeProposal({
    style: 'Editorial',
    imagesPerPage: 2,
    dimensions: project.dimensions,
    photos: selected,
    analysisByAssetId: {},
  });

  const aiPages = materializeAutoArrangeProposalToPages({
    proposal,
    project,
    photosById,
    startingPageNumber: 2,
  });

  // Insert both an English title and a Bahasa Melayu caption onto the AI-arranged pages
  const { widthPt, heightPt } = getPageSizePt(project.dimensions);
  const enTitle = createTextObjectFromPreset(EDITORIAL_TEXT_PRESETS[2], widthPt, heightPt, 50);
  enTitle.content = 'Quiet Light Along the Colonnade';
  const bmCaption = createTextObjectFromPreset(EDITORIAL_TEXT_PRESETS[4], widthPt, heightPt, 51);
  bmCaption.content = 'Kenangan indah bersama insan tersayang di bawah cahaya petang.';
  bmCaption.y = heightPt * 0.85;

  aiPages[0].objects.push(enTitle, bmCaption);

  const combinedPages: AlbumPage[] = [pages[0], ...aiPages, pages[pages.length - 1]].map(
    (p, idx) => ({
      ...p,
      pageNumber: idx + 1,
    })
  );

  const config = createDefaultExportConfig(project.title, project.dimensions);
  config.profile = 'digital';
  const preflight = runExportPreflightValidation({
    project: { ...project, pageCount: combinedPages.length },
    pages: combinedPages,
    assets,
    config,
  });

  assert.equal(preflight.canExport, true);
  assert.equal(preflight.blockingErrors.length, 0);

  const rendered = await generateAlbumPdfDocument({
    project: { ...project, pageCount: combinedPages.length },
    pages: combinedPages,
    assets,
    config,
    fontLoader: nodeFontLoader,
    imageLoader: nodeImageLoader,
  });

  assert.ok(rendered.bytes.length > 5000);
  const pdfDoc = await PDFDocument.load(rendered.bytes);
  assert.equal(pdfDoc.getPageCount(), combinedPages.length);
});
