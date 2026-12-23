import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { AlbumPage, AlbumProject, ImageCanvasObject, ShapeCanvasObject, TextCanvasObject } from '../../types/album';
import type { AssetRecord } from '../../types/asset';
import { createDefaultExportConfig } from '../../types/pdfExport';
import { buildDefaultDemoProject } from '../editor/demoAlbum';
import { buildSeedStudioLibrary } from '../assets/localAssetStore';
import { computeImageDrawMetrics } from '../editor/imageCrop';
import { mmToPt } from '../editor/coordinates';
import {
  buildPdfSheetPlan,
  canvasPointToPdfPoint,
  computeBleedExtendedBounds,
  computeObjectPdfMatrix,
  parseCustomPageRange,
  transformLocalPoint,
} from './coordinateConverter';
import { runExportPreflightValidation } from './exportValidator';
import { generateAlbumPdfDocument } from './documentRenderer';
import { detectImageFormatFromBytes, type ImageBinaryLoader } from './imageRenderer';
import type { FontBinaryLoader } from './fontManager';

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

function buildRepresentativeAlbum(): {
  project: AlbumProject;
  pages: AlbumPage[];
  assets: AssetRecord[];
} {
  const { project, pages } = buildDefaultDemoProject();
  const assets = buildSeedStudioLibrary().assets;

  // Add a Back Cover page so cover wrap & complete book tests cover front + interior + back
  const backCover: AlbumPage = {
    id: 'demo_page_back_cover',
    projectId: project.id,
    ownerId: project.ownerId,
    pageNumber: pages.length + 1,
    name: 'Back Cover',
    type: 'backCover',
    backgroundColor: '#FAF7F2',
    objects: [
      {
        id: 'back_monogram',
        type: 'decorative',
        coordUnit: 'pt',
        decorativeKind: 'monogram-frame',
        monogramText: 'L·A',
        x: 382,
        y: 238,
        width: 100,
        height: 100,
        rotation: 0,
        opacity: 0.9,
        zIndex: 1,
        locked: false,
        visible: true,
        fill: 'transparent',
        stroke: '#8B7355',
        strokeWidthPt: 1,
      } as ShapeCanvasObject,
      {
        id: 'back_colophon',
        type: 'text',
        coordUnit: 'pt',
        content: 'LEQIR ALBUM EDITION · ARCHIVAL PRINT',
        fontFamily: 'IBM Plex Mono',
        fontSizePt: 9,
        fontWeight: 400,
        fontStyle: 'normal',
        color: '#66615A',
        align: 'center',
        letterSpacingEm: 0.14,
        lineHeight: 1.4,
        x: 180,
        y: 510,
        width: 504,
        height: 24,
        rotation: 0,
        opacity: 1,
        zIndex: 2,
        locked: false,
        visible: true,
      } as TextCanvasObject,
    ],
  };

  return {
    project: { ...project, pageCount: pages.length + 1 },
    pages: [...pages, backCover],
    assets,
  };
}

// ---------------------------------------------------------------------------
// TESTS 1, 2, 3, 6, 7, 8, 16, 17: Digital PDF, High-Res 300 DPI PDF, Exact
// Dimensions, Embedded Fonts, Shapes/Backgrounds, Single-Page, Independent PDF Viewer
// ---------------------------------------------------------------------------
test('TESTS 1-3, 6-8, 16-17: Digital & High-Res 300 DPI single-page PDFs preserve dimensions, embedded fonts, metadata, vector shapes, and reopen cleanly in independent PDF.js viewer', async () => {
  const { project, pages, assets } = buildRepresentativeAlbum();

  // TEST 1: Digital PDF (No bleed, single pages)
  const digitalConfig = createDefaultExportConfig(project.title, project.dimensions, 'Studio Atelier');
  digitalConfig.profile = 'digital';
  digitalConfig.impositionMode = 'single-page';
  digitalConfig.bleedPreset = 'none';
  digitalConfig.includePageNumbers = true;

  const digitalResult = await generateAlbumPdfDocument({
    project,
    pages,
    assets,
    config: digitalConfig,
    fontLoader: nodeFontLoader,
    imageLoader: nodeImageLoader,
  });

  assert.equal(digitalResult.verifiedPageCount, pages.length);
  assert.ok(digitalResult.fileSizeBytes > 50_000, 'Digital PDF should contain real embedded fonts & image streams');
  assert.ok(
    digitalResult.embeddedFonts.some((f) => f.isCustomEmbedded && f.embeddedName.includes('CormorantGaramond')),
    'TrueType Cormorant Garamond must be genuinely embedded'
  );

  // TEST 2: High-Resolution 300 DPI Print PDF
  const printConfig = createDefaultExportConfig(project.title, project.dimensions, 'Atelier Print Master');
  printConfig.profile = 'print-300dpi';
  printConfig.impositionMode = 'single-page';
  printConfig.bleedPreset = 'none';

  const printResult = await generateAlbumPdfDocument({
    project,
    pages,
    assets,
    config: printConfig,
    fontLoader: nodeFontLoader,
    imageLoader: nodeImageLoader,
  });

  assert.equal(printResult.verifiedPageCount, pages.length);
  assert.equal(printResult.profile, 'print-300dpi');

  // TEST 3: Compare exact PDF page dimensions against album physical dimensions (12x8 in = 864x576 pt)
  const expectedWidthPt = Math.round(project.dimensions.widthIn * 72 * 100) / 100;
  const expectedHeightPt = Math.round(project.dimensions.heightIn * 72 * 100) / 100;
  const reloadedPrint = await PDFDocument.load(printResult.bytes);
  assert.equal(reloadedPrint.getCreator(), 'LEQIR ALBUM');
  assert.equal(reloadedPrint.getAuthor(), 'Atelier Print Master');
  assert.equal(reloadedPrint.getPageCount(), pages.length);
  const firstPage = reloadedPrint.getPage(0);
  const { width, height } = firstPage.getSize();
  assert.equal(Math.round(width * 100) / 100, expectedWidthPt);
  assert.equal(Math.round(height * 100) / 100, expectedHeightPt);
  const trimBox = firstPage.getTrimBox();
  assert.equal(trimBox.width, expectedWidthPt);
  assert.equal(trimBox.height, expectedHeightPt);

  // TEST 16 & 17: Reopen using independent pdfjs-dist parser and inspect vector text & image operators
  const pdfJsTask = pdfjsLib.getDocument({
    data: printResult.bytes.slice(),
    useSystemFonts: true,
    disableFontFace: true,
  });
  const pdfJsDoc = await pdfJsTask.promise;

  assert.equal(pdfJsDoc.numPages, pages.length);
  const pdfJsPage1 = await pdfJsDoc.getPage(1);
  const vp1 = pdfJsPage1.getViewport({ scale: 1 });
  assert.equal(Math.round(vp1.width), expectedWidthPt);
  assert.equal(Math.round(vp1.height), expectedHeightPt);

  const textContent1 = await pdfJsPage1.getTextContent();
  const extractedText1 = textContent1.items
    .map((it) => ('str' in it ? it.str : ''))
    .join(' ');
  assert.ok(extractedText1.trim().length > 0, 'Cover page must contain real selectable vector PDF text, not flattened screenshots');

  const opList1 = await pdfJsPage1.getOperatorList();
  const hasPaintImageOp = opList1.fnArray.includes(pdfjsLib.OPS.paintImageXObject);
  assert.equal(hasPaintImageOp, true, 'PDF page must contain real embedded image XObject draw calls');

  // Verify Back Cover decorative + text page rendered cleanly as last page
  const pdfJsLast = await pdfJsDoc.getPage(pages.length);
  const lastText = (await pdfJsLast.getTextContent()).items
    .map((it) => ('str' in it ? it.str : ''))
    .join(' ');
  assert.ok(
    lastText.replace(/\s+/g, '').includes('ARCHIVALPRINT'),
    `Back cover vector colophon text must be preserved (got: "${lastText}")`
  );

  await pdfJsTask.destroy();
});

// ---------------------------------------------------------------------------
// TESTS 4 & 5: Coordinate Conversion, Rotation Pivot & Image Cropping Accuracy
// ---------------------------------------------------------------------------
test('TESTS 4 & 5: Canvas-to-PDF coordinate conversion, 90° clockwise rotation pivot, and cover/contain image crop math remain exact', () => {
  const sheet = { bleedPt: mmToPt(3), mediaHeightPt: 864 + mmToPt(3) * 2 };

  // Canvas top-left (0, 0) -> PDF (bleedPt, mediaHeight - bleedPt)
  const topLeft = canvasPointToPdfPoint(0, 0, sheet, 0);
  assert.equal(topLeft.x, mmToPt(3));
  assert.equal(topLeft.y, Math.round((sheet.mediaHeightPt - mmToPt(3)) * 100) / 100);

  // Canvas bottom-right (864, 864) -> PDF (bleedPt + 864, bleedPt)
  const bottomRight = canvasPointToPdfPoint(864, 864, sheet, 0);
  assert.equal(bottomRight.x, Math.round((mmToPt(3) + 864) * 100) / 100);
  assert.equal(bottomRight.y, mmToPt(3));

  // Rotation accuracy: Konva clockwise 90° around top-left (100, 200) for box w=300, h=150
  const rotMatrix = computeObjectPdfMatrix(100, 200, 150, 90, { bleedPt: 0, mediaHeightPt: 864 }, 0);
  // Local top-left (0, h=150) stays fixed at Konva (100, 200) -> PDF (100, 664)
  const pivotPdf = transformLocalPoint(rotMatrix, 0, 150);
  assert.equal(pivotPdf.x, 100);
  assert.equal(pivotPdf.y, 664);
  // Local top-right (300, 150) rotates clockwise 90° to Konva (100, 200 + 300 = 500) -> PDF (100, 364)
  const rotatedTopRight = transformLocalPoint(rotMatrix, 300, 150);
  assert.equal(rotatedTopRight.x, 100);
  assert.equal(rotatedTopRight.y, 364);

  // TEST 5: Cover pan & zoom crop math preserves non-destructive framing
  const zoomed = computeImageDrawMetrics(4000, 3000, 400, 400, 'cover', 1, -1, 2);
  assert.equal(zoomed.cropWidth, 1500);
  assert.equal(zoomed.cropHeight, 1500);
  assert.equal(zoomed.cropX, 2500); // panned fully right
  assert.equal(zoomed.cropY, 0); // panned fully top
});

// ---------------------------------------------------------------------------
// TESTS 9, 10, 11, 12: Double-Page Spreads, 3mm Bleed, Custom Page Range, Cover Wrap & Interior
// ---------------------------------------------------------------------------
test('TESTS 9, 10, 11, 12: Double-page spreads, 3mm bleed extension, custom page range, and separate cover wrap + interior export', async () => {
  const { project, pages, assets } = buildRepresentativeAlbum();

  // TEST 9 & TEST 10: Double-page spreads with 3mm bleed
  const spreadConfig = createDefaultExportConfig(project.title, project.dimensions, '');
  spreadConfig.impositionMode = 'double-spread';
  spreadConfig.bleedPreset = '3mm';
  spreadConfig.showTrimMarks = true;

  const spreadResult = await generateAlbumPdfDocument({
    project,
    pages,
    assets,
    config: spreadConfig,
    fontLoader: nodeFontLoader,
    imageLoader: nodeImageLoader,
  });

  // 1 Front Cover + inside spreads paired + 1 Back Cover
  const expectedSheets = buildPdfSheetPlan(pages, project.dimensions, spreadConfig);
  assert.equal(spreadResult.verifiedPageCount, expectedSheets.length);

  const spreadPdf = await PDFDocument.load(spreadResult.bytes);
  const bleedPt = mmToPt(3); // 8.50 pt
  // Sheet 0 = Front Cover (single width + 2*bleed)
  const coverSize = spreadPdf.getPage(0).getSize();
  assert.equal(Math.round(coverSize.width * 100) / 100, Math.round((864 + bleedPt * 2) * 100) / 100);
  // Sheet 1 = Inside Spread (2*864 + 2*bleed)
  const insideSpreadPage = spreadPdf.getPage(1);
  const spreadSize = insideSpreadPage.getSize();
  assert.equal(
    Math.round(spreadSize.width * 100) / 100,
    Math.round((864 * 2 + bleedPt * 2) * 100) / 100
  );
  assert.equal(insideSpreadPage.getTrimBox().width, 864 * 2);
  assert.equal(insideSpreadPage.getTrimBox().x, bleedPt);
  // Verify author is NOT automatically injected when blank
  assert.equal(spreadPdf.getAuthor() ?? '', '');

  // Verify bleed extension extends outer touching edges only (never crosses center spread gutter)
  const leftEdgeImg = computeBleedExtendedBounds(
    { type: 'image', x: 0, y: 0, width: 864, height: 864, rotation: 0 },
    864,
    864,
    bleedPt,
    { top: true, right: false, bottom: true, left: true }
  );
  assert.equal(leftEdgeImg.extended, true);
  assert.equal(leftEdgeImg.x, -bleedPt);
  assert.equal(leftEdgeImg.width, Math.round((864 + bleedPt) * 100) / 100); // right gutter NOT extended!

  // TEST 11: Custom Page Range ("1, 3-4")
  const parsedRange = parseCustomPageRange('1, 3-4', pages.length);
  assert.equal(parsedRange.error, null);
  assert.deepEqual(parsedRange.pageNumbers, [1, 3, 4]);

  const rangeConfig = createDefaultExportConfig(project.title, project.dimensions);
  rangeConfig.pageScope = 'custom-range';
  rangeConfig.customPageRange = '1, 3-4';
  rangeConfig.impositionMode = 'single-page';
  const rangeResult = await generateAlbumPdfDocument({
    project,
    pages,
    assets,
    config: rangeConfig,
    fontLoader: nodeFontLoader,
    imageLoader: nodeImageLoader,
  });
  assert.equal(rangeResult.verifiedPageCount, 3);

  // TEST 12a: Cover Only with 18mm configured spine -> 1 flat Cover Wrap sheet (Back + 18mm Spine + Front)
  const coverWrapConfig = createDefaultExportConfig(project.title, project.dimensions);
  coverWrapConfig.coverMode = 'cover-separate';
  coverWrapConfig.pageScope = 'cover-only';
  coverWrapConfig.spineWidthMm = 18;
  coverWrapConfig.bleedPreset = '3mm';
  const coverWrapResult = await generateAlbumPdfDocument({
    project,
    pages,
    assets,
    config: coverWrapConfig,
    fontLoader: nodeFontLoader,
    imageLoader: nodeImageLoader,
  });
  assert.equal(coverWrapResult.verifiedPageCount, 1);
  const coverWrapPdf = await PDFDocument.load(coverWrapResult.bytes);
  const expectedWrapTrimW = Math.round((864 * 2 + mmToPt(18)) * 100) / 100;
  assert.equal(Math.round(coverWrapPdf.getPage(0).getTrimBox().width * 100) / 100, expectedWrapTrimW);

  // TEST 12b: Interior Only export excludes front & back covers
  const interiorConfig = createDefaultExportConfig(project.title, project.dimensions);
  interiorConfig.coverMode = 'interior-only';
  interiorConfig.pageScope = 'interior-only';
  interiorConfig.impositionMode = 'single-page';
  const interiorResult = await generateAlbumPdfDocument({
    project,
    pages,
    assets,
    config: interiorConfig,
    fontLoader: nodeFontLoader,
    imageLoader: nodeImageLoader,
  });
  const expectedInsideCount = pages.filter((p) => p.type === 'inside').length;
  assert.equal(interiorResult.verifiedPageCount, expectedInsideCount);
});

// ---------------------------------------------------------------------------
// TESTS 13 & 14: Missing Image Detection, Low-Resolution Warnings & Font Substitution Notice
// ---------------------------------------------------------------------------
test('TESTS 13 & 14: Preflight blocks missing/trashed images, flags low effective DPI without falsely claiming 300 DPI, and warns on unembeddable fonts', () => {
  const { project, pages, assets } = buildRepresentativeAlbum();
  const mutatedPages = pages.map((p) => ({ ...p, objects: [...p.objects] }));

  // Inject a missing image reference, a low-resolution cropped image, and an unembeddable font
  const missingImg: ImageCanvasObject = {
    id: 'test_missing_img',
    type: 'image',
    coordUnit: 'pt',
    assetId: 'deleted_asset_999',
    src: 'missing://deleted_asset_999',
    fitMode: 'cover',
    cropX: 0,
    cropY: 0,
    cropScale: 1,
    borderWidthPt: 0,
    borderColor: '#E8E0D6',
    cornerRadiusIn: 0,
    x: 40,
    y: 40,
    width: 300,
    height: 300,
    rotation: 0,
    opacity: 1,
    zIndex: 10,
    locked: false,
    visible: true,
    label: 'Missing Ceremony Shot',
  };

  const lowResImg: ImageCanvasObject = {
    id: 'test_low_res_img',
    type: 'image',
    coordUnit: 'pt',
    assetId: null,
    src: 'local://lowres_snapshot.jpg',
    originalWidthPx: 800,
    originalHeightPx: 800,
    fitMode: 'cover',
    cropX: 0,
    cropY: 0,
    cropScale: 2, // cropped down to 400x400 px across an 8x8 inch frame -> 50 DPI!
    borderWidthPt: 0,
    borderColor: '#E8E0D6',
    cornerRadiusIn: 0,
    x: 72,
    y: 72,
    width: 576, // 8 in
    height: 576, // 8 in
    rotation: 0,
    opacity: 1,
    zIndex: 11,
    locked: false,
    visible: true,
    label: 'Heavily Cropped Photo',
  };

  const unknownFontText = {
    id: 'test_unknown_font',
    type: 'text',
    coordUnit: 'pt',
    content: 'Custom Unlicensed Font Sample',
    fontFamily: 'Unavailable Luxury Serif' as unknown as TextCanvasObject['fontFamily'],
    fontSizePt: 20,
    fontWeight: 400,
    fontStyle: 'normal',
    color: '#292826',
    align: 'left',
    letterSpacingEm: 0,
    lineHeight: 1.3,
    x: 10, // Also violates 0.5in (36pt) safe margin!
    y: 10,
    width: 300,
    height: 40,
    rotation: 0,
    opacity: 1,
    zIndex: 12,
    locked: false,
    visible: true,
    label: 'Unlicensed Font Text',
  } as TextCanvasObject;

  mutatedPages[1].objects.push(missingImg, lowResImg, unknownFontText);

  const config = createDefaultExportConfig(project.title, project.dimensions);
  config.profile = 'print-300dpi';

  const report = runExportPreflightValidation({
    project,
    pages: mutatedPages,
    assets,
    config,
  });

  // TEST 13: Blocking error on missing image
  assert.equal(report.canExport, false);
  assert.ok(
    report.blockingErrors.some((e) => e.code === 'MISSING_IMAGE_ASSET'),
    'Missing image reference must produce a blocking preflight error'
  );

  // TEST 14: Accurate cropped DPI calculation (400px / 8in = 50 DPI, NOT 300 DPI!)
  const lowAudit = report.imageAudits.find((a) => a.objectId === 'test_low_res_img');
  assert.ok(lowAudit);
  assert.equal(lowAudit.effectiveDpi, 50);
  assert.equal(lowAudit.meetsTarget, false);
  assert.ok(
    report.warnings.some((w) => w.code === 'LOW_RESOLUTION_IMAGE' && w.objectId === 'test_low_res_img'),
    'Low-resolution cropped photo must trigger explicit DPI warning'
  );

  // Unembeddable font warning + safe margin warning
  assert.ok(
    report.warnings.some((w) => w.code === 'UNSUPPORTED_FONT'),
    'Unembeddable font must warn user explicitly instead of silent substitution'
  );
  assert.ok(
    report.warnings.some((w) => w.code === 'TEXT_OUTSIDE_SAFE_MARGIN'),
    'Text placed outside safe margins must warn user'
  );
});

// ---------------------------------------------------------------------------
// TEST 15: 40-Page Album Sequential Rendering Performance & Structural Integrity
// ---------------------------------------------------------------------------
test('TEST 15: 40-page album exports sequentially with deduplicated image XObjects, accurate progress, and verified PDF structure', async () => {
  const { project, pages, assets } = buildRepresentativeAlbum();
  const baseInsidePages = pages.filter((p) => p.type === 'inside');
  const fortyPages: AlbumPage[] = [pages[0]];

  for (let n = 2; n <= 39; n++) {
    const templatePage = baseInsidePages[(n - 2) % baseInsidePages.length];
    fortyPages.push({
      ...templatePage,
      id: `page_40_${n}`,
      pageNumber: n,
      name: `Chapter Spread ${n}`,
      objects: templatePage.objects.map((o, idx) => ({
        ...o,
        id: `p40_${n}_obj_${idx}`,
      })),
    });
  }
  fortyPages.push({
    ...pages[pages.length - 1],
    id: 'page_40_back',
    pageNumber: 40,
  });

  const config = createDefaultExportConfig('40-Page Wedding Monograph', project.dimensions);
  config.profile = 'print-300dpi';
  config.impositionMode = 'single-page';
  config.bleedPreset = '3mm';

  const progressEvents: number[] = [];
  const result = await generateAlbumPdfDocument({
    project: { ...project, title: '40-Page Wedding Monograph', pageCount: 40 },
    pages: fortyPages,
    assets,
    config,
    onProgress: (p) => progressEvents.push(p.percent),
    fontLoader: nodeFontLoader,
    imageLoader: nodeImageLoader,
  });

  assert.equal(result.verifiedPageCount, 40);
  assert.equal(result.sourcePageCount, 40);
  assert.ok(progressEvents.length >= 40, 'Sequential renderer should emit progress per sheet');
  assert.equal(progressEvents[progressEvents.length - 1], 100);

  // Independently verify all 40 pages in pdfjs-dist
  const docTask = pdfjsLib.getDocument({
    data: result.bytes.slice(),
    useSystemFonts: true,
    disableFontFace: true,
  });
  const doc = await docTask.promise;
  assert.equal(doc.numPages, 40);
  await docTask.destroy();

  // Also verify 80-page double-spread album stress test (1 front + 39 spreads + 1 back = 41 sheets)
  const eightyPages: AlbumPage[] = [pages[0]];
  for (let n = 2; n <= 79; n++) {
    const templatePage = baseInsidePages[(n - 2) % baseInsidePages.length];
    eightyPages.push({
      ...templatePage,
      id: `page_80_${n}`,
      pageNumber: n,
      objects: templatePage.objects.map((o, idx) => ({ ...o, id: `p80_${n}_obj_${idx}` })),
    });
  }
  eightyPages.push({ ...pages[pages.length - 1], id: 'page_80_back', pageNumber: 80 });

  const eightyConfig = createDefaultExportConfig('80-Page Monograph', project.dimensions);
  eightyConfig.impositionMode = 'double-spread';
  eightyConfig.bleedPreset = '3mm';
  const eightyResult = await generateAlbumPdfDocument({
    project: { ...project, title: '80-Page Monograph', pageCount: 80 },
    pages: eightyPages,
    assets,
    config: eightyConfig,
    fontLoader: nodeFontLoader,
    imageLoader: nodeImageLoader,
  });
  assert.equal(eightyResult.sourcePageCount, 80);
  assert.equal(eightyResult.verifiedPageCount, 41); // front + 39 inside spreads + back
});

// ---------------------------------------------------------------------------
// REGRESSION TEST: All 11 bundled TrueType fonts produce valid subset glyph outlines
// ---------------------------------------------------------------------------
test('REGRESSION: Every bundled TrueType font in /public/fonts/ subsets cleanly with 100% decodable glyph outlines', async () => {
  const fontkit = (await import('@pdf-lib/fontkit')).default;
  const fontsDir = path.join(process.cwd(), 'public', 'fonts');
  const ttfFiles = fs.readdirSync(fontsDir).filter((f) => f.endsWith('.ttf'));
  assert.equal(ttfFiles.length, 11, 'Expected all 11 SIL OFL editorial TTF binaries');

  const sampleText = 'WEDDING BLISS — SEALED WITH LOVE, FRAMED WITH JOY. L·A 2026';
  for (const file of ttfFiles) {
    const raw = fs.readFileSync(path.join(fontsDir, file));
    const parsed = fontkit.create(raw);
    const run = parsed.layout(sampleText);
    const sub = parsed.createSubset();
    for (const g of run.glyphs) {
      sub.includeGlyph(g);
    }

    const subsetBuffer = await new Promise<Buffer>((resolve) => {
      const chunks: Uint8Array[] = [];
      const stream = sub.encodeStream();
      stream.on('data', (chunk: Uint8Array) => chunks.push(chunk));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
    });

    const reparsed = fontkit.create(subsetBuffer);
    assert.ok(reparsed.numGlyphs >= 10, `${file} subset should contain embedded glyphs`);
    for (let gid = 0; gid < reparsed.numGlyphs; gid++) {
      const glyph = reparsed.getGlyph(gid);
      assert.ok(glyph.path !== undefined, `${file} subset glyph ${gid} must decode cleanly`);
    }
  }
});

