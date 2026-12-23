import type {
  AlbumPage,
  AlbumProject,
  ImageCanvasObject,
  TextCanvasObject,
} from '../../types/album';
import type { AssetRecord } from '../../types/asset';
import type {
  FontAuditItem,
  ImageResolutionAuditItem,
  PdfExportConfig,
  PreflightIssue,
  PreflightReport,
} from '../../types/pdfExport';
import { getPageSizePt } from '../editor/coordinates';
import { evaluateCroppedFrameResolution } from '../assets/resolutionEngine';
import { computeAssetUsageIndex } from '../assets/usageTracker';
import {
  buildPdfSheetPlan,
  resolveBleedMetrics,
  selectPagesForExport,
} from './coordinateConverter';
import { lookupFontDescriptor } from './fontManager';

const SUPPORTED_EXPORT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const SUPPORTED_OBJECT_TYPES = new Set([
  'image',
  'text',
  'rectangle',
  'circle',
  'line',
  'decorative',
  'shape',
]);

/**
 * Comprehensive Preflight Validation Engine (Phase 5 Section 12).
 * Audits Document, Images (missing/broken/trashed refs, cropped-area effective DPI, unsupported formats),
 * Typography (font embeddability & features), and Layout (trim boundaries, safe margins, cover, empty pages).
 * Separates Blocking Errors from Warnings and never falsely reports low-res images as 300 DPI.
 */
export function runExportPreflightValidation(params: {
  project: AlbumProject;
  pages: AlbumPage[];
  assets: AssetRecord[];
  config: PdfExportConfig;
}): PreflightReport {
  const { project, pages, assets, config } = params;
  const blockingErrors: PreflightIssue[] = [];
  const warnings: PreflightIssue[] = [];
  const imageAudits: ImageResolutionAuditItem[] = [];

  const { bleedMm, bleedPt } = resolveBleedMetrics(config);
  const pageGeom = getPageSizePt(project.dimensions);

  // -------------------------------------------------------------------------
  // 1. DOCUMENT CHECKS
  // -------------------------------------------------------------------------
  if (
    !Number.isFinite(project.dimensions.widthIn) ||
    !Number.isFinite(project.dimensions.heightIn) ||
    project.dimensions.widthIn < 4 ||
    project.dimensions.widthIn > 24 ||
    project.dimensions.heightIn < 4 ||
    project.dimensions.heightIn > 24
  ) {
    blockingErrors.push({
      id: 'doc-invalid-dimensions',
      severity: 'blocking',
      category: 'document',
      code: 'INVALID_DIMENSIONS',
      title: 'Invalid Physical Album Dimensions',
      message: `Album dimensions (${project.dimensions.widthIn}" × ${project.dimensions.heightIn}") are outside supported print limits (4"–24").`,
      suggestedFix: 'Update the album dimensions before exporting.',
    });
  }

  if (pages.length === 0) {
    blockingErrors.push({
      id: 'doc-no-pages',
      severity: 'blocking',
      category: 'document',
      code: 'NO_PAGES',
      title: 'Album Contains No Pages',
      message: 'Add at least one page to the album before exporting to PDF.',
    });
  }

  // Check page ordering / duplicates / missing page numbers
  const seenPageNumbers = new Set<number>();
  const duplicateNumbers: number[] = [];
  for (const p of pages) {
    if (seenPageNumbers.has(p.pageNumber)) {
      duplicateNumbers.push(p.pageNumber);
    }
    seenPageNumbers.add(p.pageNumber);
  }
  if (duplicateNumbers.length > 0) {
    warnings.push({
      id: 'doc-duplicate-page-numbers',
      severity: 'warning',
      category: 'document',
      code: 'DUPLICATE_PAGE_NUMBERS',
      title: 'Duplicate Page Numbers Detected',
      message: `Duplicate page numbers (${duplicateNumbers.join(', ')}) were found. Pages will export in sequence.`,
    });
  }

  // Check page selection / custom page range
  const selection = selectPagesForExport(pages, config);
  if (selection.error) {
    blockingErrors.push({
      id: 'doc-page-selection-error',
      severity: 'blocking',
      category: 'document',
      code: 'INVALID_PAGE_SELECTION',
      title: 'Invalid Page Selection',
      message: selection.error,
      suggestedFix: 'Adjust the page range or cover/interior scope.',
    });
  }

  // Spine validation
  if (
    config.spineWidthMm !== null &&
    (!Number.isFinite(config.spineWidthMm) || config.spineWidthMm < 0 || config.spineWidthMm > 120)
  ) {
    blockingErrors.push({
      id: 'doc-invalid-spine',
      severity: 'blocking',
      category: 'document',
      code: 'INVALID_SPINE_WIDTH',
      title: 'Invalid Spine Width',
      message: 'Spine width must be between 0 mm and 120 mm, or left unconfigured.',
    });
  }

  // Cover presence check
  const hasFrontCover = pages.some((p) => p.type === 'cover');
  const hasBackCover = pages.some((p) => p.type === 'backCover');
  if (!hasFrontCover && (config.includeFrontCover || config.coverMode === 'cover-separate')) {
    warnings.push({
      id: 'layout-missing-front-cover',
      severity: 'warning',
      category: 'layout',
      code: 'MISSING_FRONT_COVER',
      title: 'Missing Front Cover Configuration',
      message: 'This album does not have a dedicated Front Cover page configured.',
      suggestedFix: 'Ensure Page 1 is assigned as the Front Cover if you need a cover layout.',
    });
  }
  if (
    config.spineWidthMm &&
    config.spineWidthMm > 0 &&
    (config.coverMode === 'cover-separate' || config.pageScope === 'cover-only') &&
    (!hasFrontCover || !hasBackCover)
  ) {
    warnings.push({
      id: 'layout-spine-needs-both-covers',
      severity: 'warning',
      category: 'layout',
      code: 'SPINE_REQUIRES_FRONT_AND_BACK',
      title: 'Cover Wrap Requires Both Front & Back Cover',
      message:
        'A spine width was configured, but the album is missing either a Front Cover or Back Cover page. Individual cover sheets will be exported instead of a wrap.',
    });
  }

  const selectedPages = selection.pages;
  const sheets =
    selectedPages.length > 0 ? buildPdfSheetPlan(selectedPages, project.dimensions, config) : [];

  // Asset lookup map + truth-derived usage index for missing/trashed checks
  const assetById = new Map<string, AssetRecord>();
  const assetByUrl = new Map<string, AssetRecord>();
  for (const asset of assets) {
    assetById.set(asset.id, asset);
    if (asset.originalUrl && !assetByUrl.has(asset.originalUrl)) assetByUrl.set(asset.originalUrl, asset);
    if (asset.previewUrl && !assetByUrl.has(asset.previewUrl)) assetByUrl.set(asset.previewUrl, asset);
    if (asset.thumbnailUrl && !assetByUrl.has(asset.thumbnailUrl)) assetByUrl.set(asset.thumbnailUrl, asset);
  }

  const usageIndex = computeAssetUsageIndex(assets, [
    { projectId: project.id, projectTitle: project.title, pages: selectedPages },
  ]);

  for (const missingRef of usageIndex.missingReferences) {
    blockingErrors.push({
      id: `img-missing-${missingRef.pageId}-${missingRef.objectId}`,
      severity: 'blocking',
      category: 'images',
      code: missingRef.reason === 'trashed' ? 'TRASHED_IMAGE_ASSET' : 'MISSING_IMAGE_ASSET',
      title:
        missingRef.reason === 'trashed'
          ? `Trashed Photograph on Page ${missingRef.pageNumber}`
          : `Missing Photograph on Page ${missingRef.pageNumber}`,
      message: `"${missingRef.objectLabel}" references an asset that is ${
        missingRef.reason === 'trashed'
          ? 'currently in Trash'
          : 'missing or broken'
      }. Export cannot silently omit photographs.`,
      pageId: missingRef.pageId,
      pageNumber: missingRef.pageNumber,
      objectId: missingRef.objectId,
      objectLabel: missingRef.objectLabel,
      suggestedFix:
        missingRef.reason === 'trashed'
          ? 'Restore the image from Trash or replace it in the editor.'
          : 'Replace the broken image frame with a valid photograph.',
    });
  }

  const targetDpi = config.profile === 'print-300dpi' ? 300 : 150;
  const minWarnDpi =
    config.profile === 'print-300dpi'
      ? Math.max(150, Math.min(300, config.minWarningDpi || 240))
      : Math.max(96, Math.min(150, config.minWarningDpi || 120));

  const fontUsageMap = new Map<string, FontAuditItem>();

  // -------------------------------------------------------------------------
  // 2. PER-PAGE OBJECT AUDITS (IMAGES, TYPOGRAPHY, LAYOUT)
  // -------------------------------------------------------------------------
  for (const page of selectedPages) {
    const visibleObjects = (page.objects || []).filter((o) => o.visible);
    if (visibleObjects.length === 0 && !page.backgroundImageUrl) {
      warnings.push({
        id: `layout-empty-page-${page.id}`,
        severity: 'warning',
        category: 'layout',
        code: 'EMPTY_PAGE',
        title: `Empty Page (Page ${page.pageNumber})`,
        message: `Page ${page.pageNumber} (${page.name || page.type}) has no visible photographs, typography, or shapes.`,
        pageId: page.id,
        pageNumber: page.pageNumber,
        suggestedFix: 'Add content or exclude this page via Custom Page Range.',
      });
    }

    for (const obj of visibleObjects) {
      if (!SUPPORTED_OBJECT_TYPES.has(obj.type)) {
        warnings.push({
          id: `doc-unsupported-obj-${page.id}-${obj.id}`,
          severity: 'warning',
          category: 'document',
          code: 'UNSUPPORTED_ELEMENT',
          title: `Unsupported Element on Page ${page.pageNumber}`,
          message: `Object "${obj.label || obj.id}" has unrecognized type "${obj.type}".`,
          pageId: page.id,
          pageNumber: page.pageNumber,
          objectId: obj.id,
        });
        continue;
      }

      // Check objects entirely outside trim bounds
      const outsideTrim =
        obj.x + obj.width <= 0 ||
        obj.y + obj.height <= 0 ||
        obj.x >= pageGeom.widthPt ||
        obj.y >= pageGeom.heightPt;
      if (outsideTrim) {
        warnings.push({
          id: `layout-outside-trim-${page.id}-${obj.id}`,
          severity: 'warning',
          category: 'layout',
          code: 'OUTSIDE_TRIM',
          title: `Element Outside Trim Area (Page ${page.pageNumber})`,
          message: `"${obj.label || obj.type}" sits completely outside the trim page boundary and will be clipped.`,
          pageId: page.id,
          pageNumber: page.pageNumber,
          objectId: obj.id,
          objectLabel: obj.label,
        });
      }

      // IMAGE AUDITS
      if (obj.type === 'image') {
        const imgObj = obj as ImageCanvasObject;
        if (!imgObj.src && !imgObj.assetId) {
          warnings.push({
            id: `img-empty-placeholder-${page.id}-${imgObj.id}`,
            severity: 'warning',
            category: 'images',
            code: 'EMPTY_IMAGE_PLACEHOLDER',
            title: `Unfilled Image Placeholder (Page ${page.pageNumber})`,
            message: `Placeholder "${imgObj.label || 'Image Frame'}" on Page ${page.pageNumber} has no photograph assigned.`,
            pageId: page.id,
            pageNumber: page.pageNumber,
            objectId: imgObj.id,
            objectLabel: imgObj.label,
            suggestedFix: 'Place a photograph into this frame or remove the placeholder.',
          });
          continue;
        }

        const matchedAsset =
          (imgObj.assetId ? assetById.get(imgObj.assetId) : undefined) ??
          (imgObj.src ? assetByUrl.get(imgObj.src) : undefined);

        // Format compatibility check
        if (matchedAsset && matchedAsset.mimeType && !SUPPORTED_EXPORT_MIMES.has(matchedAsset.mimeType.toLowerCase())) {
          if (matchedAsset.mimeType.toLowerCase() === 'image/tiff') {
            warnings.push({
              id: `img-tiff-preprocess-${page.id}-${imgObj.id}`,
              severity: 'warning',
              category: 'images',
              code: 'FORMAT_REQUIRES_CONVERSION',
              title: `TIFF Preprocessing Required (Page ${page.pageNumber})`,
              message: `"${matchedAsset.fileName}" is a TIFF file and will be converted through the lossless/high-quality canvas pipeline for PDF embedding.`,
              pageId: page.id,
              pageNumber: page.pageNumber,
              objectId: imgObj.id,
            });
          } else {
            blockingErrors.push({
              id: `img-unsupported-format-${page.id}-${imgObj.id}`,
              severity: 'blocking',
              category: 'images',
              code: 'UNSUPPORTED_IMAGE_FORMAT',
              title: `Unsupported Image Format (Page ${page.pageNumber})`,
              message: `"${matchedAsset.fileName}" (${matchedAsset.mimeType}) cannot be embedded directly into PDF.`,
              pageId: page.id,
              pageNumber: page.pageNumber,
              objectId: imgObj.id,
              suggestedFix: 'Convert to JPEG or PNG and replace this image.',
            });
          }
        }

        // Real Cropped-Area Effective DPI Check (never falsely claims 300 DPI!)
        const origW = matchedAsset?.widthPx ?? imgObj.originalWidthPx ?? 1600;
        const origH = matchedAsset?.heightPx ?? imgObj.originalHeightPx ?? 1200;
        const report = evaluateCroppedFrameResolution(
          {
            width: imgObj.width,
            height: imgObj.height,
            originalWidthPx: origW,
            originalHeightPx: origH,
            fitMode: imgObj.fitMode || 'cover',
            cropScale: imgObj.cropScale ?? 1,
          },
          { targetDpi, minWarningDpi: minWarnDpi }
        );

        imageAudits.push({
          pageId: page.id,
          pageNumber: page.pageNumber,
          objectId: imgObj.id,
          objectLabel: imgObj.label || matchedAsset?.fileName || 'Photograph',
          assetId: matchedAsset?.id ?? imgObj.assetId,
          originalWidthPx: origW,
          originalHeightPx: origH,
          croppedWidthPx: report.croppedSourceWidthPx,
          croppedHeightPx: report.croppedSourceHeightPx,
          frameWidthIn: report.frameWidthIn,
          frameHeightIn: report.frameHeightIn,
          effectiveDpi: report.effectiveDpi,
          targetDpi,
          meetsTarget: report.effectiveDpi >= targetDpi,
          meetsWarningThreshold: report.effectiveDpi >= minWarnDpi,
        });

        if (report.effectiveDpi < minWarnDpi) {
          warnings.push({
            id: `img-low-dpi-${page.id}-${imgObj.id}`,
            severity: 'warning',
            category: 'images',
            code: 'LOW_RESOLUTION_IMAGE',
            title: `Low Effective Resolution (${report.effectiveDpi} DPI) on Page ${page.pageNumber}`,
            message: `"${imgObj.label || matchedAsset?.fileName || 'Photograph'}" measures ${report.croppedSourceWidthPx}×${report.croppedSourceHeightPx} px cropped across ${report.frameWidthIn}"×${report.frameHeightIn}" (${report.effectiveDpi} DPI effective vs ${targetDpi} DPI target).`,
            pageId: page.id,
            pageNumber: page.pageNumber,
            objectId: imgObj.id,
            objectLabel: imgObj.label || matchedAsset?.fileName,
            effectiveDpi: report.effectiveDpi,
            requiredDpi: targetDpi,
            suggestedFix: 'Upload a higher-resolution original, reduce crop zoom, or decrease frame size.',
          });
        }
      }

      // TYPOGRAPHY & SAFE MARGIN AUDITS
      if (obj.type === 'text') {
        const textObj = obj as TextCanvasObject;
        const lookup = lookupFontDescriptor(
          textObj.fontFamily,
          textObj.fontWeight || 400,
          textObj.fontStyle || 'normal'
        );
        const fontKey = `${textObj.fontFamily}__${textObj.fontWeight || 400}__${textObj.fontStyle || 'normal'}`;
        const existingFont = fontUsageMap.get(fontKey);
        if (existingFont) {
          existingFont.usageCount += 1;
        } else {
          fontUsageMap.set(fontKey, {
            fontFamily: textObj.fontFamily,
            fontWeight: textObj.fontWeight || 400,
            fontStyle: textObj.fontStyle || 'normal',
            embeddable: lookup.descriptor !== null,
            embeddedFontName: (lookup.descriptor ?? lookup.compatibleReplacement).postScriptLabel,
            fallbackFontName:
              lookup.descriptor === null ? lookup.compatibleReplacement.family : undefined,
            warningMessage: lookup.warning ?? undefined,
            usageCount: 1,
          });
        }

        if (lookup.warning) {
          const warnId = `font-warn-${fontKey}`;
          if (!warnings.some((w) => w.id === warnId)) {
            warnings.push({
              id: warnId,
              severity: 'warning',
              category: 'typography',
              code: lookup.descriptor === null ? 'UNSUPPORTED_FONT' : 'FONT_STYLE_FALLBACK',
              title:
                lookup.descriptor === null
                  ? `Font Not Embeddable: ${textObj.fontFamily}`
                  : `Font Style Notice: ${textObj.fontFamily}`,
              message: lookup.warning,
              pageId: page.id,
              pageNumber: page.pageNumber,
              objectId: textObj.id,
              suggestedFix: `Switch to ${lookup.compatibleReplacement.family} or acknowledge replacement before export.`,
            });
          }
        }

        // Safe margin check for text objects
        const safeMargin = pageGeom.safeMarginPt;
        const violatesSafe =
          textObj.x < safeMargin - 1 ||
          textObj.y < safeMargin - 1 ||
          textObj.x + textObj.width > pageGeom.widthPt - safeMargin + 1 ||
          textObj.y + textObj.height > pageGeom.heightPt - safeMargin + 1;

        if (violatesSafe && !outsideTrim) {
          warnings.push({
            id: `layout-safe-margin-${page.id}-${textObj.id}`,
            severity: 'warning',
            category: 'layout',
            code: 'TEXT_OUTSIDE_SAFE_MARGIN',
            title: `Text Near Trim Edge (Page ${page.pageNumber})`,
            message: `Text "${(textObj.content || '').slice(0, 28) || textObj.label || 'Caption'}" extends outside the ${project.dimensions.safeMarginIn}" safe margin and risks clipping during trimming.`,
            pageId: page.id,
            pageNumber: page.pageNumber,
            objectId: textObj.id,
            objectLabel: textObj.label,
            suggestedFix: 'Move text inside the safe margin guides.',
          });
        }
      }
    }
  }

  const dpiValues = imageAudits.map((a) => a.effectiveDpi);
  const minEffectiveDpi = dpiValues.length > 0 ? Math.min(...dpiValues) : null;
  const avgEffectiveDpi =
    dpiValues.length > 0
      ? Math.round(dpiValues.reduce((sum, v) => sum + v, 0) / dpiValues.length)
      : null;

  return {
    canExport: blockingErrors.length === 0 && sheets.length > 0,
    blockingErrors,
    warnings,
    imageAudits,
    fontAudits: Array.from(fontUsageMap.values()),
    selectedPageCount: selectedPages.length,
    outputSheetCount: sheets.length,
    bleedMm,
    bleedPt,
    minEffectiveDpi,
    avgEffectiveDpi,
    checkedAt: new Date().toISOString(),
  };
}
