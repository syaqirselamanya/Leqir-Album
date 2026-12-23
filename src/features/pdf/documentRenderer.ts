import { PDFDocument } from 'pdf-lib';
import type { AlbumPage, AlbumProject } from '../../types/album';
import type { AssetRecord } from '../../types/asset';
import type {
  GeneratedPdfResult,
  PdfExportConfig,
  PdfGenerationProgress,
} from '../../types/pdfExport';
import { normalizePageObjectsToPt } from '../editor/coordinates';
import {
  buildPdfSheetPlan,
  resolveBleedMetrics,
  selectPagesForExport,
} from './coordinateConverter';
import { createPdfFontManager, type FontBinaryLoader } from './fontManager';
import { type ImageBinaryLoader, PdfImageEmbedCache } from './imageRenderer';
import { renderSheetToPdfPage } from './pageRenderer';
import { applyPdfMetadata, buildExportFileName } from './pdfMetadata';

export interface GenerateAlbumPdfParams {
  project: AlbumProject;
  pages: AlbumPage[];
  assets: AssetRecord[];
  config: PdfExportConfig;
  onProgress?: (progress: PdfGenerationProgress) => void;
  signal?: AbortSignal;
  /** Optional custom loaders for deterministic Node.js unit tests */
  fontLoader?: FontBinaryLoader;
  imageLoader?: ImageBinaryLoader;
}

/**
 * Generates a real vector PDF document directly from the editable LEQIR ALBUM document model.
 * - Renders sheets sequentially with bounded memory and explicit event-loop yields for 20/40/80-page books.
 * - Embeds TrueType editorial fonts via @pdf-lib/fontkit.
 * - Preserves original photograph resolution for High-Resolution 300 DPI export.
 * - Independently verifies the generated PDF binary via PDFDocument.load() before reporting completion.
 */
export async function generateAlbumPdfDocument(
  params: GenerateAlbumPdfParams
): Promise<GeneratedPdfResult> {
  const startedAt = Date.now();
  const { project, pages, assets, config, onProgress, signal, fontLoader, imageLoader } = params;

  const checkCancelled = () => {
    if (signal?.aborted) {
      throw new DOMException('PDF export cancelled by user.', 'AbortError');
    }
  };

  onProgress?.({
    stage: 'validating',
    currentSheet: 0,
    totalSheets: 0,
    percent: 4,
    message: 'Preparing document geometry & page sequence...',
  });
  checkCancelled();

  // Normalize all pages to canonical points (72 pt = 1 in) without mutating editor state
  const normalizedPages = pages.map((p) => normalizePageObjectsToPt(p));

  const selection = selectPagesForExport(normalizedPages, config);
  if (selection.error || selection.pages.length === 0) {
    throw new Error(selection.error || 'No pages selected for PDF export.');
  }

  const sheets = buildPdfSheetPlan(selection.pages, project.dimensions, config);
  if (sheets.length === 0) {
    throw new Error('Unable to build PDF output sheets from the selected pages.');
  }

  const { bleedMm } = resolveBleedMetrics(config);

  onProgress?.({
    stage: 'loading-fonts',
    currentSheet: 0,
    totalSheets: sheets.length,
    percent: 10,
    message: 'Initializing PDF document & font embedding registry...',
  });
  checkCancelled();

  const pdfDoc = await PDFDocument.create({ updateMetadata: false });
  applyPdfMetadata(pdfDoc, config, project.title);

  const fontManager = createPdfFontManager(pdfDoc, fontLoader);
  const imageCache = new PdfImageEmbedCache(pdfDoc, imageLoader);

  // Build fast lookup maps for original asset resolution
  const assetsById = new Map<string, AssetRecord>();
  const assetsByUrl = new Map<string, AssetRecord>();
  for (const asset of assets) {
    assetsById.set(asset.id, asset);
    if (!asset.isTrashed) {
      if (asset.originalUrl && !assetsByUrl.has(asset.originalUrl)) {
        assetsByUrl.set(asset.originalUrl, asset);
      }
      if (asset.previewUrl && !assetsByUrl.has(asset.previewUrl)) {
        assetsByUrl.set(asset.previewUrl, asset);
      }
      if (asset.thumbnailUrl && !assetsByUrl.has(asset.thumbnailUrl)) {
        assetsByUrl.set(asset.thumbnailUrl, asset);
      }
    }
  }

  const renderWarnings: string[] = [];

  // Sequential sheet-by-sheet rendering (Section 15: controlled memory + responsive UI)
  for (let i = 0; i < sheets.length; i++) {
    checkCancelled();
    const sheet = sheets[i];
    const progressPct = 14 + Math.round(((i + 0.5) / sheets.length) * 72);

    onProgress?.({
      stage: 'rendering-pages',
      currentSheet: i + 1,
      totalSheets: sheets.length,
      percent: progressPct,
      message: `Rendering sheet ${i + 1} of ${sheets.length} (${sheet.label})...`,
    });

    const { warnings } = await renderSheetToPdfPage({
      pdfDoc,
      sheet,
      dimensions: project.dimensions,
      config,
      assetsById,
      assetsByUrl,
      fontManager,
      imageCache,
    });
    renderWarnings.push(...warnings);

    // Yield briefly to browser event loop between sheets so large 40-80 page exports stay responsive
    if (typeof window !== 'undefined' && i % 2 === 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  checkCancelled();
  onProgress?.({
    stage: 'finalizing',
    currentSheet: sheets.length,
    totalSheets: sheets.length,
    percent: 90,
    message: 'Serializing vector PDF streams & embedded fonts...',
  });

  const pdfBytes = await pdfDoc.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });

  checkCancelled();
  onProgress?.({
    stage: 'verifying',
    currentSheet: sheets.length,
    totalSheets: sheets.length,
    percent: 96,
    message: 'Verifying generated PDF structure & page count...',
  });

  // Never report completion until the generated binary is reloaded and verified (Section 13)
  const verifiedDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: false });
  const verifiedPageCount = verifiedDoc.getPageCount();
  if (verifiedPageCount !== sheets.length) {
    throw new Error(
      `PDF verification mismatch: expected ${sheets.length} output sheets, got ${verifiedPageCount}.`
    );
  }

  const allWarnings = Array.from(
    new Set([...fontManager.getWarnings(), ...imageCache.getWarnings(), ...renderWarnings])
  );

  const fileName = buildExportFileName(
    config.metadata.title || project.title,
    config.profile,
    config.impositionMode,
    config.coverMode
  );

  const durationMs = Date.now() - startedAt;

  onProgress?.({
    stage: 'completed',
    currentSheet: sheets.length,
    totalSheets: sheets.length,
    percent: 100,
    message: `PDF verified (${verifiedPageCount} ${verifiedPageCount === 1 ? 'sheet' : 'sheets'}).`,
  });

  return {
    bytes: pdfBytes,
    fileName,
    fileSizeBytes: pdfBytes.byteLength,
    sheetCount: verifiedPageCount,
    sourcePageCount: selection.pages.length,
    dimensions: project.dimensions,
    sheets,
    profile: config.profile,
    impositionMode: config.impositionMode,
    bleedMm,
    embeddedFonts: fontManager.getEmbeddedSummaries(),
    warnings: allWarnings,
    verifiedPageCount,
    generatedAt: new Date().toISOString(),
    durationMs,
  };
}
