import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  Eye,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { GeneratedPdfResult } from '../../types/pdfExport';
import { formatPdfFileSize, triggerPdfDownload } from '../../features/pdf/exportService';
import { ptToMm } from '../../features/editor/coordinates';

// Point PDF.js to local bundled Vite worker (zero external CDN dependency)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfDocumentViewerProps {
  result: GeneratedPdfResult;
  onDownload?: () => void;
}

export function PdfDocumentViewer({ result, onDownload }: PdfDocumentViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [pdfDocProxy, setPdfDocProxy] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [totalPages, setTotalPages] = useState(result.verifiedPageCount);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoomMode, setZoomMode] = useState<'fit' | 'manual'>('fit');
  const [zoomScale, setZoomScale] = useState(1);
  const [showBoundaries, setShowBoundaries] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [renderedSizePx, setRenderedSizePx] = useState<{ width: number; height: number } | null>(
    null
  );
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [renderingPage, setRenderingPage] = useState(false);

  // Load actual generated PDF binary into independent PDF.js engine
  useEffect(() => {
    let active = true;
    setViewerError(null);

    const loadingTask = pdfjsLib.getDocument({
      data: result.bytes.slice(),
      useSystemFonts: true,
    });

    loadingTask.promise
      .then((doc) => {
        if (!active) {
          void loadingTask.destroy();
          return;
        }
        setPdfDocProxy(doc);
        setTotalPages(doc.numPages);
        setPageNumber(1);
      })
      .catch((err) => {
        if (active) {
          setViewerError(
            err instanceof Error ? err.message : 'Unable to parse generated PDF in preview engine.'
          );
        }
      });

    return () => {
      active = false;
      void loadingTask.destroy();
    };
  }, [result.bytes]);

  // Render active page from PDF.js directly onto canvas
  useEffect(() => {
    if (!pdfDocProxy || !canvasRef.current || !stageRef.current) return;
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPage = async () => {
      setRenderingPage(true);
      try {
        const page = await pdfDocProxy.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const stageRect = stageRef.current?.getBoundingClientRect();
        const availW = Math.max(320, (stageRect?.width || 720) - 56);
        const availH = Math.max(280, (stageRect?.height || 480) - 56);

        let effectiveScale = zoomScale;
        if (zoomMode === 'fit') {
          effectiveScale = Math.min(availW / baseViewport.width, availH / baseViewport.height);
          effectiveScale = Math.max(0.2, Math.min(2.2, Math.round(effectiveScale * 100) / 100));
          setZoomScale(effectiveScale);
        }

        const cssViewport = page.getViewport({ scale: effectiveScale });
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const hiDpiViewport = page.getViewport({ scale: effectiveScale * dpr });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.max(1, Math.floor(hiDpiViewport.width));
        canvas.height = Math.max(1, Math.floor(hiDpiViewport.height));
        canvas.style.width = `${Math.floor(cssViewport.width)}px`;
        canvas.style.height = `${Math.floor(cssViewport.height)}px`;

        setRenderedSizePx({
          width: Math.floor(cssViewport.width),
          height: Math.floor(cssViewport.height),
        });

        renderTask = page.render({
          canvasContext: ctx,
          viewport: hiDpiViewport,
          canvas,
        });
        await renderTask.promise;
      } catch (err) {
        if (!cancelled && (err as { name?: string })?.name !== 'RenderingCancelledException') {
          setViewerError(err instanceof Error ? err.message : 'PDF page preview failed to render.');
        }
      } finally {
        if (!cancelled) setRenderingPage(false);
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignore cancel error
        }
      }
    };
  }, [pdfDocProxy, pageNumber, zoomMode, zoomScale, isFullscreen]);

  // Keyboard navigation inside preview
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setPageNumber((p) => Math.min(totalPages, p + 1));
      } else if (e.key === 'ArrowLeft') {
        setPageNumber((p) => Math.max(1, p - 1));
      } else if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [totalPages, isFullscreen]);

  const activeSheet = result.sheets[pageNumber - 1] ?? result.sheets[0];

  const handleToggleFullscreen = () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    setZoomMode('fit');
    if (next && containerRef.current?.requestFullscreen) {
      containerRef.current.requestFullscreen().catch(() => {
        // Fallback CSS fullscreen overlay still active
      });
    } else if (!next && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handleDownload = () => {
    triggerPdfDownload(result.bytes, result.fileName);
    onDownload?.();
  };

  // Overlay geometry ratios for TrimBox & BleedBox inspection
  const bleedLeftPct =
    activeSheet && activeSheet.mediaWidthPt > 0
      ? (activeSheet.trimBox.x / activeSheet.mediaWidthPt) * 100
      : 0;
  const bleedTopPct =
    activeSheet && activeSheet.mediaHeightPt > 0
      ? (activeSheet.bleedPt / activeSheet.mediaHeightPt) * 100
      : 0;
  const trimWidthPct =
    activeSheet && activeSheet.mediaWidthPt > 0
      ? (activeSheet.trimBox.width / activeSheet.mediaWidthPt) * 100
      : 100;
  const trimHeightPct =
    activeSheet && activeSheet.mediaHeightPt > 0
      ? (activeSheet.trimBox.height / activeSheet.mediaHeightPt) * 100
      : 100;

  return (
    <div
      ref={containerRef}
      data-testid="pdf-document-viewer"
      className={`flex flex-col bg-[#F7F4EF] border border-[#E8E0D6] ${
        isFullscreen ? 'fixed inset-0 z-[70]' : 'h-[540px]'
      }`}
    >
      {/* Top Preview Control Bar */}
      <div className="px-4 py-2.5 bg-white border-b border-[#E8E0D6] flex flex-wrap items-center justify-between gap-2 text-xs">
        {/* Page Navigation */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="First PDF page"
            onClick={() => setPageNumber(1)}
            disabled={pageNumber <= 1}
            className="p-1.5 border border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronsLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Previous PDF page"
            onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
            disabled={pageNumber <= 1}
            className="p-1.5 border border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <span
            data-testid="pdf-preview-page-counter"
            className="px-2.5 py-1 font-mono text-[11px] text-[#292826] tabular-nums"
          >
            Page {pageNumber} / {totalPages}
          </span>

          <button
            type="button"
            aria-label="Next PDF page"
            onClick={() => setPageNumber((p) => Math.min(totalPages, p + 1))}
            disabled={pageNumber >= totalPages}
            className="p-1.5 border border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Last PDF page"
            onClick={() => setPageNumber(totalPages)}
            disabled={pageNumber >= totalPages}
            className="p-1.5 border border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronsRight className="w-3.5 h-3.5" />
          </button>

          {activeSheet && (
            <span className="hidden sm:inline ml-2 text-[11px] text-[#66615A] truncate max-w-[180px]">
              {activeSheet.label}
            </span>
          )}
        </div>

        {/* Zoom & Boundary Guides */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Zoom out PDF preview"
            onClick={() => {
              setZoomMode('manual');
              setZoomScale((z) => Math.max(0.25, Math.round((z - 0.15) * 100) / 100));
            }}
            className="p-1.5 border border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] text-[#292826] w-11 text-center tabular-nums">
            {Math.round(zoomScale * 100)}%
          </span>
          <button
            type="button"
            aria-label="Zoom in PDF preview"
            onClick={() => {
              setZoomMode('manual');
              setZoomScale((z) => Math.min(2.5, Math.round((z + 0.15) * 100) / 100));
            }}
            className="p-1.5 border border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoomMode('fit')}
            className={`px-2 py-1 border text-[11px] cursor-pointer ${
              zoomMode === 'fit'
                ? 'border-[#292826] bg-[#292826] text-white'
                : 'border-[#E8E0D6] bg-white text-[#292826] hover:bg-[#F7F4EF]'
            }`}
          >
            Fit
          </button>

          <button
            type="button"
            onClick={() => setShowBoundaries((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 border text-[11px] cursor-pointer ${
              showBoundaries
                ? 'border-[#8B7355] bg-[#FAF7F2] text-[#292826]'
                : 'border-[#E8E0D6] bg-white text-[#66615A]'
            }`}
            title="Show Trim & Bleed Boundaries"
          >
            <Eye className="w-3 h-3" />
            <span>Trim / Bleed</span>
          </button>

          <button
            type="button"
            aria-label={isFullscreen ? 'Exit fullscreen PDF preview' : 'Fullscreen PDF preview'}
            onClick={handleToggleFullscreen}
            className="p-1.5 border border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          {isFullscreen && (
            <button
              type="button"
              data-testid="btn-download-pdf-fullscreen"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#292826] text-white text-[11px] font-medium hover:bg-[#3F3D3A] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Central PDF.js Canvas Stage */}
      <div
        ref={stageRef}
        className="flex-1 min-h-0 overflow-auto flex items-center justify-center p-6 bg-[#DFD8CE] relative"
      >
        {viewerError ? (
          <div role="alert" className="bg-white border border-[#8F352E]/40 p-5 max-w-md text-xs text-[#8F352E]">
            <p className="font-medium mb-1">PDF Preview Error</p>
            <p>{viewerError}</p>
          </div>
        ) : (
          <div className="relative inline-block shadow-xl bg-white">
            <canvas
              ref={canvasRef}
              data-testid="pdf-preview-canvas"
              className="block"
            />

            {/* Accurate Trim & Bleed Inspection Overlay */}
            {showBoundaries && renderedSizePx && activeSheet && (
              <div className="pointer-events-none absolute inset-0">
                {/* Outer Bleed Edge (if bleed > 0) */}
                {activeSheet.bleedPt > 0 && (
                  <div
                    className="absolute inset-0 border border-dashed border-[#8F352E]/80"
                    aria-hidden="true"
                  />
                )}
                {/* Inner Trim Box */}
                <div
                  style={{
                    left: `${bleedLeftPct}%`,
                    top: `${bleedTopPct}%`,
                    width: `${trimWidthPct}%`,
                    height: `${trimHeightPct}%`,
                  }}
                  className="absolute border border-[#292826]/75"
                  aria-hidden="true"
                >
                  {/* Spread Center Fold Line */}
                  {activeSheet.kind === 'spread' && (
                    <div className="absolute top-0 bottom-0 left-1/2 border-l border-dashed border-[#8B7355]/80" />
                  )}
                  {/* Cover Wrap Spine Lines */}
                  {activeSheet.kind === 'cover-wrap' && activeSheet.spine && (
                    <>
                      <div
                        style={{
                          left: `${(activeSheet.spine.trimOffsetXPt / activeSheet.trimWidthPt) * 100}%`,
                        }}
                        className="absolute top-0 bottom-0 border-l border-dashed border-[#8B7355]"
                      />
                      <div
                        style={{
                          left: `${
                            ((activeSheet.spine.trimOffsetXPt + activeSheet.spine.widthPt) /
                              activeSheet.trimWidthPt) *
                            100
                          }%`,
                        }}
                        className="absolute top-0 bottom-0 border-l border-dashed border-[#8B7355]"
                      />
                    </>
                  )}
                </div>
              </div>
            )}

            {renderingPage && (
              <div className="absolute inset-0 bg-white/40 flex items-center justify-center">
                <span className="px-3 py-1 bg-[#292826] text-white text-[11px]">
                  Rendering PDF sheet...
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Verified PDF Spec Bar */}
      <div className="px-4 py-2 bg-white border-t border-[#E8E0D6] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#66615A]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-mono text-[#292826]">{result.fileName}</span>
          <span>Size: {formatPdfFileSize(result.fileSizeBytes)}</span>
          {activeSheet && (
            <span className="font-mono">
              Media: {activeSheet.mediaWidthPt}×{activeSheet.mediaHeightPt} pt · Trim:{' '}
              {ptToMm(activeSheet.trimWidthPt)}×{ptToMm(activeSheet.trimHeightPt)} mm
              {activeSheet.bleedPt > 0 ? ` · Bleed: ${result.bleedMm} mm` : ' · No Bleed'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span>
            Fonts embedded:{' '}
            <strong className="text-[#292826] font-medium">
              {result.embeddedFonts.filter((f) => f.isCustomEmbedded).length}/
              {result.embeddedFonts.length || 0}
            </strong>
          </span>
          {showBoundaries && (
            <span className="text-[10px]">
              <span className="text-[#292826] font-medium">Solid</span> = Trim
              {result.bleedMm > 0 && (
                <>
                  {' · '}
                  <span className="text-[#8F352E] font-medium">Dashed</span> = Bleed
                </>
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
