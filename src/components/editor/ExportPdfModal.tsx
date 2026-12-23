import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useEditorStore } from '../../store/editorStore';
import { useAssetLibraryStore } from '../../store/assetLibraryStore';
import {
  createDefaultExportConfig,
  type ExportHistoryRecord,
  type GeneratedPdfResult,
  type PdfExportConfig,
  type PdfGenerationProgress,
  type PreflightIssue,
} from '../../types/pdfExport';
import { runExportPreflightValidation } from '../../features/pdf/exportValidator';
import {
  executeAlbumPdfExport,
  fetchExportHistory,
  formatPdfFileSize,
  getSessionPdfBinary,
  removeExportHistoryRecord,
  triggerPdfDownload,
} from '../../features/pdf/exportService';
import { Link } from 'react-router-dom';
import { PreflightPanel } from '../pdf/PreflightPanel';
import { ExportConfigPanel } from '../pdf/ExportConfigPanel';
import { PdfDocumentViewer } from '../pdf/PdfDocumentViewer';
import {
  authorizePdfExportOnServer,
  CommerceApiError,
} from '../../services/commerceApiClient';
import { useCommerceStore } from '../../store/commerceStore';

type ExportModalTab = 'preflight' | 'configure' | 'preview' | 'history';

export function ExportPdfModal() {
  const { user } = useAuth();
  const commerceMe = useCommerceStore((s) => s.me);
  const fetchCommerceMe = useCommerceStore((s) => s.fetchCommerceMe);
  const {
    project,
    pages,
    isDemoMode,
    exportModalOpen,
    setExportModalOpen,
    setActivePageId,
    selectObject,
  } = useEditorStore();
  const assets = useAssetLibraryStore((s) => s.assets);

  const [activeTab, setActiveTab] = useState<ExportModalTab>('preflight');
  const [config, setConfig] = useState<PdfExportConfig | null>(null);
  const [warningsAcknowledged, setWarningsAcknowledged] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<PdfGenerationProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<string | null>(null);
  const [generatedResult, setGeneratedResult] = useState<GeneratedPdfResult | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  const [historyRecords, setHistoryRecords] = useState<ExportHistoryRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  // Initialize export config & load export history when modal opens
  useEffect(() => {
    if (!exportModalOpen || !project) return;
    setConfig((prev) => {
      if (prev && prev.metadata.title === project.title) return prev;
      return createDefaultExportConfig(project.title, project.dimensions, '');
    });
    setActiveTab('preflight');
    setExportError(null);
    setDownloadNotice(null);

    setLoadingHistory(true);
    void fetchExportHistory(user?.uid)
      .then((rows) => setHistoryRecords(rows))
      .finally(() => setLoadingHistory(false));
  }, [exportModalOpen, project, user?.uid]);

  // Reset warning acknowledgment whenever config or pages change
  useEffect(() => {
    setWarningsAcknowledged(false);
  }, [config, pages]);

  // Real-time Preflight Validation Report
  const preflightReport = useMemo(() => {
    if (!project || !config) return null;
    return runExportPreflightValidation({
      project,
      pages,
      assets,
      config,
    });
  }, [project, pages, assets, config]);

  if (!exportModalOpen || !project || !config || !preflightReport) return null;

  const canStartGeneration =
    !isGenerating &&
    preflightReport.canExport &&
    (preflightReport.warnings.length === 0 || warningsAcknowledged);

  const handleJumpToIssue = (issue: PreflightIssue) => {
    if (issue.pageId) {
      setActivePageId(issue.pageId);
      if (issue.objectId) {
        selectObject(issue.objectId, issue.pageId, false);
      }
      setExportModalOpen(false);
    }
  };

  const handleGeneratePdf = async () => {
    if (!canStartGeneration) return;
    setExportError(null);
    setUpgradePrompt(null);
    setDownloadNotice(null);
    setIsGenerating(true);
    setActiveTab('preview');

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      let effectiveConfig: PdfExportConfig = {
        ...config,
        commercialWatermark: undefined,
        studioBranding: undefined,
      };

      // Server-side entitlement verification for signed-in real projects
      if (user && !isDemoMode && project.id !== 'demo') {
        const exportKey = `exp_${project.id}_${config.profile}_${Date.now().toString(36)}`;
        const authRes = await authorizePdfExportOnServer({
          profile: config.profile,
          exportKey,
        });

        if (authRes.decision.requiresWatermark) {
          effectiveConfig = {
            ...effectiveConfig,
            commercialWatermark: {
              enabled: true,
              text: 'LEQIR ALBUM · FREE PROOF EDITION',
            },
          };
        } else if (authRes.studioBranding?.showColophonInPdf) {
          effectiveConfig = {
            ...effectiveConfig,
            studioBranding: {
              studioName: authRes.studioBranding.studioName,
              footerText: authRes.studioBranding.pdfFooterText,
              accentColor: authRes.studioBranding.accentColor,
              showColophon: authRes.studioBranding.showColophonInPdf,
            },
          };
        }

        void fetchCommerceMe();
      }

      const { result } = await executeAlbumPdfExport({
        project,
        pages,
        assets,
        config: effectiveConfig,
        uid: user?.uid,
        isDemoMode,
        onProgress: (p) => setProgress(p),
        signal: controller.signal,
      });

      setGeneratedResult(result);
      const updatedHistory = await fetchExportHistory(user?.uid);
      setHistoryRecords(updatedHistory);
    } catch (err) {
      if (err instanceof CommerceApiError) {
        setUpgradePrompt(err.message);
        setExportError(err.message);
      } else if (err instanceof DOMException && err.name === 'AbortError') {
        setExportError('PDF generation was cancelled.');
      } else {
        setExportError(
          err instanceof Error ? err.message : 'PDF generation failed unexpectedly.'
        );
      }
      const updatedHistory = await fetchExportHistory(user?.uid);
      setHistoryRecords(updatedHistory);
    } finally {
      setIsGenerating(false);
      abortControllerRef.current = null;
    }
  };

  const handleCancelGeneration = () => {
    abortControllerRef.current?.abort();
  };

  const handleDownloadHistoryRecord = (record: ExportHistoryRecord) => {
    const cached = getSessionPdfBinary(record.id);
    if (cached) {
      triggerPdfDownload(cached.bytes, cached.fileName);
      setDownloadNotice(`Downloaded "${cached.fileName}".`);
      return;
    }
    if (record.downloadUrl) {
      const link = document.createElement('a');
      link.href = record.downloadUrl;
      link.download = record.fileName || `${record.projectTitle}.pdf`;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setDownloadNotice(`Downloading "${record.fileName || record.projectTitle}"...`);
    }
  };

  const handleDeleteHistoryRecord = async (jobId: string) => {
    await removeExportHistoryRecord(jobId, user?.uid);
    setHistoryRecords((prev) => prev.filter((r) => r.id !== jobId));
  };

  return (
    <div
      data-testid="export-pdf-modal"
      className="fixed inset-0 bg-[#292826]/65 z-50 flex items-center justify-center p-3 sm:p-5"
      onClick={() => {
        if (!isGenerating) setExportModalOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Export Professional PDF"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92vh] bg-[#FAF7F2] border border-[#E8E0D6] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-white border-b border-[#E8E0D6] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <FileText className="w-5 h-5 text-[#8B7355] shrink-0" strokeWidth={1.5} />
            <div className="min-w-0">
              <h2 className="font-serif text-xl text-[#292826] truncate">
                Professional PDF Publishing Engine
              </h2>
              <p className="text-[11px] text-[#66615A] truncate">
                {project.title} · Direct Vector Document Renderer (Not Canvas Screenshots)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!isGenerating) setExportModalOpen(false);
            }}
            disabled={isGenerating}
            aria-label="Close PDF export studio"
            className="p-1.5 text-[#66615A] hover:text-[#292826] disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Workflow Step Navigation Tabs */}
        <nav
          aria-label="PDF export steps"
          className="px-6 bg-white border-b border-[#E8E0D6] flex items-center gap-1 overflow-x-auto shrink-0"
        >
          <button
            type="button"
            data-testid="tab-export-preflight"
            onClick={() => setActiveTab('preflight')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs border-b-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'preflight'
                ? 'border-[#292826] text-[#292826] font-medium'
                : 'border-transparent text-[#66615A] hover:text-[#292826]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>1. Preflight Validation</span>
            {preflightReport.blockingErrors.length > 0 ? (
              <span className="font-mono text-[10px] text-[#8F352E]">
                ({preflightReport.blockingErrors.length} err)
              </span>
            ) : preflightReport.warnings.length > 0 ? (
              <span className="font-mono text-[10px] text-[#8B7355]">
                ({preflightReport.warnings.length} warn)
              </span>
            ) : (
              <span className="font-mono text-[10px] text-[#2E6B47]">OK</span>
            )}
          </button>

          <button
            type="button"
            data-testid="tab-export-configure"
            onClick={() => setActiveTab('configure')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs border-b-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'configure'
                ? 'border-[#292826] text-[#292826] font-medium'
                : 'border-transparent text-[#66615A] hover:text-[#292826]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>2. Export Configuration</span>
          </button>

          <button
            type="button"
            data-testid="tab-export-preview"
            onClick={() => setActiveTab('preview')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs border-b-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'preview'
                ? 'border-[#292826] text-[#292826] font-medium'
                : 'border-transparent text-[#66615A] hover:text-[#292826]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>3. Generate, Preview & Download</span>
            {generatedResult && (
              <span className="font-mono text-[10px] text-[#2E6B47]">READY</span>
            )}
          </button>

          <button
            type="button"
            data-testid="tab-export-history"
            onClick={() => setActiveTab('history')}
            className={`ml-auto inline-flex items-center gap-1.5 px-4 py-3 text-xs border-b-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'history'
                ? 'border-[#292826] text-[#292826] font-medium'
                : 'border-transparent text-[#66615A] hover:text-[#292826]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Export History ({historyRecords.length})</span>
          </button>
        </nav>

        {/* Scrollable Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-6">
          {downloadNotice && (
            <div className="mb-4 px-3.5 py-2 bg-[#F4F8F4] border border-[#2E6B47]/40 text-xs text-[#2E6B47] flex items-center justify-between">
              <span>{downloadNotice}</span>
              <button
                type="button"
                onClick={() => setDownloadNotice(null)}
                className="text-[11px] underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'preflight' && (
            <PreflightPanel
              report={preflightReport}
              warningsAcknowledged={warningsAcknowledged}
              onToggleAcknowledge={setWarningsAcknowledged}
              onJumpToIssue={handleJumpToIssue}
            />
          )}

          {activeTab === 'configure' && (
            <ExportConfigPanel
              config={config}
              dimensions={project.dimensions}
              totalAlbumPages={pages.length}
              selectedSheetCount={preflightReport.outputSheetCount}
              onChange={(updater) => setConfig((prev) => (prev ? updater(prev) : prev))}
            />
          )}

          {activeTab === 'preview' && (
            <div className="space-y-4">
              {isGenerating && progress ? (
                <div
                  data-testid="pdf-generation-progress"
                  className="bg-white border border-[#E8E0D6] p-8 text-center space-y-4"
                >
                  <Loader2 className="w-7 h-7 text-[#292826] animate-spin mx-auto" />
                  <div>
                    <p className="font-serif text-xl text-[#292826]">
                      Building Vector PDF Document...
                    </p>
                    <p className="text-xs text-[#66615A] mt-1">{progress.message}</p>
                  </div>
                  <div className="max-w-md mx-auto">
                    <div className="h-2 bg-[#E8E0D6] overflow-hidden">
                      <div
                        className="h-full bg-[#292826] transition-all duration-200"
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>
                    <p className="font-mono text-[11px] text-[#66615A] mt-1.5">
                      {progress.percent}%
                      {progress.totalSheets > 0
                        ? ` · Sheet ${progress.currentSheet} of ${progress.totalSheets}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelGeneration}
                    className="px-4 py-1.5 border border-[#E8E0D6] text-xs text-[#66615A] hover:text-[#292826] cursor-pointer"
                  >
                    Cancel Export
                  </button>
                </div>
              ) : exportError ? (
                <div
                  role="alert"
                  className="bg-[#FDF4F3] border border-[#8F352E]/50 p-6 space-y-3 text-xs"
                >
                  <div className="flex items-start gap-2.5 text-[#8F352E]">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium">
                        {upgradePrompt ? 'Plan Upgrade or Export Pass Required' : 'PDF Generation Failed'}
                      </p>
                      <p className="mt-0.5">{exportError}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {upgradePrompt ? (
                      <Link
                        to="/dashboard/billing"
                        onClick={() => setExportModalOpen(false)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#292826] text-white text-xs hover:bg-[#3F3D3A]"
                      >
                        Upgrade Plan or Buy Export Pass
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleGeneratePdf()}
                        disabled={!canStartGeneration}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#292826] text-white text-xs hover:bg-[#3F3D3A] disabled:opacity-40 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry Export</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setExportError(null);
                        setUpgradePrompt(null);
                        setActiveTab('configure');
                      }}
                      className="px-3.5 py-2 border border-[#E8E0D6] bg-white text-[#292826] text-xs hover:bg-[#F7F4EF] cursor-pointer"
                    >
                      Change Export Profile
                    </button>
                  </div>
                </div>
              ) : generatedResult ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E8E0D6] px-4 py-2.5 text-xs">
                    <div className="flex items-center gap-2 text-[#2E6B47]">
                      <CheckCircle2 className="w-4 h-4" />
                      <span className="font-medium">
                        PDF Verified ({generatedResult.verifiedPageCount}{' '}
                        {generatedResult.verifiedPageCount === 1 ? 'sheet' : 'sheets'} ·{' '}
                        {formatPdfFileSize(generatedResult.fileSizeBytes)} ·{' '}
                        {(generatedResult.durationMs / 1000).toFixed(2)}s)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('configure')}
                        className="px-3 py-1 border border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
                      >
                        Adjust Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleGeneratePdf()}
                        disabled={!canStartGeneration}
                        className="inline-flex items-center gap-1 px-3 py-1 border border-[#292826] text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Regenerate</span>
                      </button>
                    </div>
                  </div>

                  {generatedResult.warnings.length > 0 && (
                    <div className="px-4 py-2.5 bg-[#FAF6EE] border border-[#8B7355]/40 text-xs text-[#66615A] space-y-1">
                      <p className="font-medium text-[#292826]">Render Notices</p>
                      {generatedResult.warnings.map((w, idx) => (
                        <p key={idx}>• {w}</p>
                      ))}
                    </div>
                  )}

                  <PdfDocumentViewer
                    result={generatedResult}
                    onDownload={() =>
                      setDownloadNotice(`Downloaded "${generatedResult.fileName}".`)
                    }
                  />
                </>
              ) : (
                <div className="bg-white border border-[#E8E0D6] p-10 text-center space-y-4">
                  <FileText className="w-8 h-8 text-[#8B7355] mx-auto" strokeWidth={1.3} />
                  <div>
                    <p className="font-serif text-2xl text-[#292826]">
                      Ready to Generate Vector PDF
                    </p>
                    <p className="text-xs text-[#66615A] mt-1 max-w-md mx-auto leading-relaxed">
                      Profile:{' '}
                      <strong className="text-[#292826]">
                        {config.profile === 'print-300dpi'
                          ? 'High Resolution Print (300 DPI)'
                          : 'Digital PDF (150 DPI)'}
                      </strong>{' '}
                      · {config.impositionMode === 'double-spread' ? 'Double-Page Spreads' : 'Single Pages'}{' '}
                      · {preflightReport.outputSheetCount}{' '}
                      {preflightReport.outputSheetCount === 1 ? 'sheet' : 'sheets'} · Bleed:{' '}
                      {preflightReport.bleedMm} mm.
                    </p>
                    {user && !isDemoMode && commerceMe && !commerceMe.entitlements.features.watermarkFreeDigitalPdf && config.profile === 'digital' && commerceMe.entitlements.availableDigitalExportPasses === 0 && (
                      <p className="text-[11px] text-[#8B7355] mt-2">
                        Free Plan Notice: A subtle LEQIR ALBUM proof watermark will be applied.{' '}
                        <Link
                          to="/dashboard/billing"
                          onClick={() => setExportModalOpen(false)}
                          className="underline text-[#292826]"
                        >
                          Upgrade or use a RM 9 Digital Export Pass
                        </Link>{' '}
                        for watermark-free publishing.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleGeneratePdf()}
                    disabled={!canStartGeneration}
                    className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#292826] text-white text-xs hover:bg-[#3F3D3A] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Generate & Preview PDF</span>
                  </button>
                  {!canStartGeneration && (
                    <p className="text-[11px] text-[#8F352E]">
                      {preflightReport.blockingErrors.length > 0
                        ? 'Resolve blocking errors in Step 1 (Preflight) first.'
                        : 'Acknowledge warnings in Step 1 (Preflight) to enable export.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div data-testid="modal-export-history" className="space-y-3">
              {loadingHistory ? (
                <div className="bg-white border border-[#E8E0D6] p-8 text-center text-xs text-[#66615A]">
                  Loading export history...
                </div>
              ) : historyRecords.length === 0 ? (
                <div className="bg-white border border-[#E8E0D6] p-8 text-center text-xs text-[#66615A]">
                  No PDF exports recorded yet. Generate your first PDF to track versions and
                  re-download files here.
                </div>
              ) : (
                <div className="bg-white border border-[#E8E0D6] overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#E8E0D6] text-[11px] text-[#66615A] bg-[#FAF7F2]">
                        <th className="py-2.5 px-4 font-medium">Project / File</th>
                        <th className="py-2.5 px-3 font-medium">Profile</th>
                        <th className="py-2.5 px-3 font-medium">Sheets</th>
                        <th className="py-2.5 px-3 font-medium">Size</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E0D6]">
                      {historyRecords.map((rec) => {
                        const hasDownload = Boolean(getSessionPdfBinary(rec.id) || rec.downloadUrl);
                        return (
                          <tr key={rec.id}>
                            <td className="py-3 px-4">
                              <p className="font-medium text-[#292826] truncate max-w-[340px]">
                                {rec.projectTitle}
                              </p>
                              <p className="font-mono text-[10px] text-[#66615A] truncate max-w-[340px]">
                                {rec.fileName || rec.layoutMode}
                              </p>
                            </td>
                            <td className="py-3 px-3 font-mono text-[11px]">
                              {rec.quality === 'print-300dpi' ? 'Print 300 DPI' : 'Digital PDF'}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums">{rec.pageCount}</td>
                            <td className="py-3 px-3 font-mono tabular-nums">
                              {formatPdfFileSize(rec.fileSizeBytes)}
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`font-mono text-[10px] uppercase ${
                                  rec.status === 'completed'
                                    ? 'text-[#2E6B47]'
                                    : rec.status === 'failed'
                                    ? 'text-[#8F352E]'
                                    : 'text-[#8B7355]'
                                }`}
                              >
                                {rec.status}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {hasDownload && rec.status === 'completed' && (
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadHistoryRecord(rec)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#292826] text-white text-[11px] hover:bg-[#3F3D3A] cursor-pointer"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>Download</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label={`Delete export record ${rec.projectTitle}`}
                                  onClick={() => void handleDeleteHistoryRecord(rec.id)}
                                  className="p-1 text-[#66615A] hover:text-[#8F352E] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="px-6 py-3.5 bg-white border-t border-[#E8E0D6] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-[#66615A]">
            {preflightReport.blockingErrors.length > 0 ? (
              <span className="text-[#8F352E] font-medium">
                Resolve {preflightReport.blockingErrors.length} blocking preflight{' '}
                {preflightReport.blockingErrors.length === 1 ? 'error' : 'errors'} to export.
              </span>
            ) : preflightReport.warnings.length > 0 && !warningsAcknowledged ? (
              <span className="text-[#8B7355]">
                Acknowledge preflight warnings in Step 1 before generating PDF.
              </span>
            ) : (
              <span>
                {config.profile === 'print-300dpi' ? 'High Resolution Print (300 DPI)' : 'Digital PDF'}{' '}
                · {preflightReport.outputSheetCount}{' '}
                {preflightReport.outputSheetCount === 1 ? 'sheet' : 'sheets'} ·{' '}
                {preflightReport.bleedMm} mm bleed
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeTab === 'preflight' && (
              <button
                type="button"
                data-testid="btn-next-to-configure"
                onClick={() => setActiveTab('configure')}
                className="px-4 py-2 border border-[#292826] text-[#292826] text-xs hover:bg-[#F7F4EF] cursor-pointer"
              >
                Configure Options →
              </button>
            )}

            {activeTab === 'history' && (
              <button
                type="button"
                onClick={() => setActiveTab('configure')}
                className="px-4 py-2 border border-[#292826] text-[#292826] text-xs hover:bg-[#F7F4EF] cursor-pointer"
              >
                Configure New Export
              </button>
            )}

            {(activeTab === 'preflight' || activeTab === 'configure') && (
              <button
                type="button"
                data-testid="btn-generate-pdf"
                onClick={() => void handleGeneratePdf()}
                disabled={!canStartGeneration}
                className="inline-flex items-center gap-2 px-5 py-2 bg-[#292826] text-white text-xs font-medium hover:bg-[#3F3D3A] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Generating...</span>
                  </>
                ) : (
                  <>
                    <FileText className="w-3.5 h-3.5" />
                    <span>Generate PDF</span>
                  </>
                )}
              </button>
            )}

            {activeTab === 'preview' && generatedResult && !isGenerating && (
              <button
                type="button"
                data-testid="btn-download-pdf"
                onClick={() => {
                  triggerPdfDownload(generatedResult.bytes, generatedResult.fileName);
                  setDownloadNotice(`Downloaded "${generatedResult.fileName}".`);
                }}
                className="inline-flex items-center gap-2 px-5 py-2 bg-[#292826] text-white text-xs font-medium hover:bg-[#3F3D3A] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF ({formatPdfFileSize(generatedResult.fileSizeBytes)})</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
