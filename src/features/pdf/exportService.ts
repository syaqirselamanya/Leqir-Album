import type { AlbumPage, AlbumProject } from '../../types/album';
import type { AssetRecord } from '../../types/asset';
import type {
  ExportHistoryRecord,
  GeneratedPdfResult,
  PdfExportConfig,
  PdfGenerationProgress,
} from '../../types/pdfExport';
import {
  createExportJobRecord,
  deleteExportJobRecord,
  listUserExportJobs,
  updateExportJobRecord,
  uploadExportedPdfToStorage,
} from '../../services/firestoreService';
import { generateAlbumPdfDocument } from './documentRenderer';
import { resolveBleedMetrics, selectPagesForExport } from './coordinateConverter';

export const LOCAL_EXPORT_HISTORY_KEY = 'leqir_album_phase5_export_history_v1';

/** In-memory cache of generated PDF binaries keyed by export job ID for instant preview/re-download */
const sessionPdfBlobStore = new Map<string, { bytes: Uint8Array; fileName: string }>();

export function storeSessionPdfBinary(jobId: string, bytes: Uint8Array, fileName: string): void {
  // Keep at most 8 full PDF binaries in RAM to prevent browser memory bloat
  if (sessionPdfBlobStore.size >= 8) {
    const oldestKey = sessionPdfBlobStore.keys().next().value;
    if (oldestKey) sessionPdfBlobStore.delete(oldestKey);
  }
  sessionPdfBlobStore.set(jobId, { bytes, fileName });
}

export function getSessionPdfBinary(jobId: string): { bytes: Uint8Array; fileName: string } | null {
  return sessionPdfBlobStore.get(jobId) ?? null;
}

export function loadLocalExportHistory(): ExportHistoryRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_EXPORT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExportHistoryRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalExportHistory(records: ExportHistoryRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_EXPORT_HISTORY_KEY, JSON.stringify(records.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertLocalExportHistoryRecord(record: ExportHistoryRecord): ExportHistoryRecord[] {
  const existing = loadLocalExportHistory();
  const next = [record, ...existing.filter((r) => r.id !== record.id)].slice(0, 50);
  saveLocalExportHistory(next);
  return next;
}

export function removeLocalExportHistoryRecord(jobId: string): ExportHistoryRecord[] {
  const next = loadLocalExportHistory().filter((r) => r.id !== jobId);
  saveLocalExportHistory(next);
  sessionPdfBlobStore.delete(jobId);
  return next;
}

/**
 * Triggers a genuine browser PDF file download using an object URL (never uses window.open).
 */
export function triggerPdfDownload(bytes: Uint8Array, fileName: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([bytes.slice().buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Formats byte count cleanly for Export Manager & Preview specs.
 */
export function formatPdfFileSize(bytes?: number | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Loads merged export history for authenticated users (Firestore + local session cache) or local demo mode.
 */
export async function fetchExportHistory(uid?: string | null): Promise<ExportHistoryRecord[]> {
  const localRecords = loadLocalExportHistory();
  if (!uid) {
    return localRecords;
  }
  try {
    const cloudJobs = await listUserExportJobs(uid);
    const mappedCloud: ExportHistoryRecord[] = cloudJobs.map((job) => ({
      ...job,
      createdAtIso:
        typeof (job.createdAt as { toDate?: () => Date } | undefined)?.toDate === 'function'
          ? (job.createdAt as { toDate: () => Date }).toDate().toISOString()
          : typeof job.createdAt === 'string'
          ? job.createdAt
          : undefined,
    }));

    // Merge local records not yet present in cloud (e.g., demo exports), sorted newest first
    const byId = new Map<string, ExportHistoryRecord>();
    for (const r of [...mappedCloud, ...localRecords]) {
      if (!byId.has(r.id)) byId.set(r.id, r);
    }
    return Array.from(byId.values()).sort((a, b) =>
      (b.createdAtIso || '').localeCompare(a.createdAtIso || '')
    );
  } catch {
    return localRecords;
  }
}

export async function removeExportHistoryRecord(jobId: string, uid?: string | null): Promise<void> {
  removeLocalExportHistoryRecord(jobId);
  if (uid && !jobId.startsWith('local_exp_')) {
    try {
      await deleteExportJobRecord(jobId);
    } catch {
      // Ignore if local-only record
    }
  }
}

/**
 * High-level end-to-end PDF Export orchestrator:
 * 1. Creates queued export record (Firestore for signed-in real projects; local for demo)
 * 2. Runs real pdf-lib vector document renderer + structural PDF verification
 * 3. Stores generated binary in session cache & optionally uploads to Firebase Storage under users/{uid}/exports/
 * 4. Marks export record completed ONLY after actual PDF verification succeeds (or marks failed with clear error)
 */
export async function executeAlbumPdfExport(params: {
  project: AlbumProject;
  pages: AlbumPage[];
  assets: AssetRecord[];
  config: PdfExportConfig;
  uid?: string | null;
  isDemoMode?: boolean;
  onProgress?: (progress: PdfGenerationProgress) => void;
  signal?: AbortSignal;
}): Promise<{ result: GeneratedPdfResult; record: ExportHistoryRecord }> {
  const { project, pages, assets, config, uid, isDemoMode, onProgress, signal } = params;
  const { bleedMm } = resolveBleedMetrics(config);
  const selected = selectPagesForExport(pages, config);
  const estimatedPageCount = Math.max(1, selected.pages.length);

  const shouldPersistToCloud = Boolean(
    uid && !isDemoMode && project.id !== 'demo' && project.ownerId === uid
  );
  const nowIso = new Date().toISOString();
  let jobId = `local_exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  let cloudJobCreated = false;

  let record: ExportHistoryRecord = {
    id: jobId,
    ownerId: uid || 'local_preview',
    projectId: project.id,
    projectTitle: config.metadata.title || project.title,
    layoutMode: config.impositionMode,
    quality: config.profile,
    includeCover: config.coverMode !== 'interior-only' && (config.includeFrontCover || config.includeBackCover),
    includeBleed: bleedMm > 0,
    includePageNumbers: config.includePageNumbers,
    status: 'processing',
    pageCount: estimatedPageCount,
    bleedMm,
    pageScope: config.pageScope,
    createdAtIso: nowIso,
  };

  if (shouldPersistToCloud && uid) {
    try {
      const created = await createExportJobRecord({
        uid,
        projectId: project.id,
        projectTitle: record.projectTitle,
        layoutMode: config.impositionMode,
        quality: config.profile,
        includeCover: record.includeCover,
        includeBleed: record.includeBleed,
        includePageNumbers: config.includePageNumbers,
        pageCount: estimatedPageCount,
        bleedMm,
        pageScope: config.pageScope,
      });
      jobId = created.id;
      record.id = jobId;
      cloudJobCreated = true;
      await updateExportJobRecord(jobId, { status: 'processing' });
    } catch {
      // Continue generating PDF cleanly even if cloud log creation is unavailable
    }
  }

  upsertLocalExportHistoryRecord(record);

  try {
    const result = await generateAlbumPdfDocument({
      project,
      pages,
      assets,
      config,
      onProgress,
      signal,
    });

    // Keep verified PDF bytes in session cache for immediate preview & download
    storeSessionPdfBinary(jobId, result.bytes, result.fileName);

    let storagePath: string | undefined;
    let downloadUrl: string | undefined;

    if (shouldPersistToCloud && uid && cloudJobCreated && !jobId.startsWith('local_exp_')) {
      const uploaded = await uploadExportedPdfToStorage({
        uid,
        projectId: project.id,
        jobId,
        fileName: result.fileName,
        bytes: result.bytes,
      });
      if (uploaded) {
        storagePath = uploaded.storagePath;
        downloadUrl = uploaded.downloadUrl;
      }

      try {
        await updateExportJobRecord(jobId, {
          status: 'completed',
          fileName: result.fileName,
          fileSizeBytes: result.fileSizeBytes,
          storagePath,
          downloadUrl,
        });
      } catch {
        // Non-blocking: local history still captures completed state
      }
    }

    record = {
      ...record,
      status: 'completed',
      pageCount: result.sheetCount,
      fileName: result.fileName,
      fileSizeBytes: result.fileSizeBytes,
      storagePath,
      downloadUrl,
    };
    upsertLocalExportHistoryRecord(record);

    return { result, record };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'PDF generation failed.';
    if (shouldPersistToCloud && cloudJobCreated && !jobId.startsWith('local_exp_')) {
      try {
        await updateExportJobRecord(jobId, {
          status: 'failed',
          errorMessage: message.slice(0, 300),
        });
      } catch {
        // Ignore
      }
    }
    record = {
      ...record,
      status: 'failed',
      errorMessage: message,
    };
    upsertLocalExportHistoryRecord(record);
    throw err;
  }
}
