import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, ExternalLink, FileText, RefreshCw, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { ExportHistoryRecord } from '../../types/pdfExport';
import {
  fetchExportHistory,
  formatPdfFileSize,
  getSessionPdfBinary,
  removeExportHistoryRecord,
  triggerPdfDownload,
} from '../../features/pdf/exportService';

function formatExportDate(iso?: string): string {
  if (!iso) return 'Just now';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ExportHistoryPage() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<ExportHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadJobs = async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchExportHistory(user?.uid);
      setJobs(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load export history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadJobs();
  }, [user?.uid]);

  const handleDownload = (job: ExportHistoryRecord) => {
    const cached = getSessionPdfBinary(job.id);
    if (cached) {
      triggerPdfDownload(cached.bytes, cached.fileName);
      setNotice(`Downloaded "${cached.fileName}".`);
      return;
    }
    if (job.downloadUrl) {
      const link = document.createElement('a');
      link.href = job.downloadUrl;
      link.download = job.fileName || `${job.projectTitle}.pdf`;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setNotice(`Downloading "${job.fileName || job.projectTitle}"...`);
    }
  };

  const handleDelete = async (jobId: string) => {
    await removeExportHistoryRecord(jobId, user?.uid);
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
  };

  return (
    <div>
      <div className="pb-8 mb-10 border-b border-[#E8E0D6] flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">PDF Publishing Log</p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">Export Manager</h1>
          <p className="text-sm text-[#66615A] mt-2 max-w-2xl">
            Manage Digital PDFs and High-Resolution 300 DPI print masters generated from your
            editable LEQIR ALBUM projects.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadJobs()}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#E8E0D6] text-xs text-[#292826] hover:border-[#292826] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Log</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-6 p-4 bg-white border border-[#8F352E]/40 text-sm text-[#8F352E]">
          {error}
        </div>
      )}

      {notice && (
        <div className="mb-6 p-3.5 bg-[#F4F8F4] border border-[#2E6B47]/40 text-xs text-[#2E6B47] flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-[#E8E0D6] p-10 text-center text-sm text-[#66615A]">
          Loading export history...
        </div>
      ) : jobs.length === 0 ? (
        <div className="bg-white border border-[#E8E0D6] p-12 text-center">
          <FileText className="w-8 h-8 text-[#8B7355] mx-auto mb-3" strokeWidth={1.3} />
          <p className="font-serif text-2xl text-[#292826] mb-2">No PDF exports recorded yet</p>
          <p className="text-sm text-[#66615A] max-w-lg mx-auto leading-relaxed mb-6">
            Open any album in the editor and choose <strong>Export PDF</strong> to run preflight
            validation, configure Digital or 300 DPI print settings, preview the generated PDF, and
            download your finished book.
          </p>
          <Link
            to="/dashboard/albums"
            className="inline-block px-6 py-2.5 bg-[#292826] text-white text-xs hover:bg-[#3F3D3A]"
          >
            Open My Albums
          </Link>
        </div>
      ) : (
        <div className="bg-white border border-[#E8E0D6] overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E8E0D6] text-xs text-[#66615A] bg-[#FAF7F2]">
                <th className="py-3.5 px-6 font-medium">Project & Output File</th>
                <th className="py-3.5 px-4 font-medium">Export Date</th>
                <th className="py-3.5 px-4 font-medium">Profile & Layout</th>
                <th className="py-3.5 px-4 font-medium">Sheets</th>
                <th className="py-3.5 px-4 font-medium">File Size</th>
                <th className="py-3.5 px-4 font-medium">Status</th>
                <th className="py-3.5 px-6 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D6]">
              {jobs.map((job) => {
                const canDownload = Boolean(
                  job.status === 'completed' && (getSessionPdfBinary(job.id) || job.downloadUrl)
                );
                return (
                  <tr key={job.id}>
                    <td className="py-4 px-6">
                      <p className="font-serif text-lg text-[#292826]">{job.projectTitle}</p>
                      <p className="font-mono text-[11px] text-[#66615A]">
                        {job.fileName || `${job.projectId}.pdf`}
                      </p>
                    </td>
                    <td className="py-4 px-4 text-xs text-[#66615A] whitespace-nowrap">
                      {formatExportDate(job.createdAtIso)}
                    </td>
                    <td className="py-4 px-4 text-xs">
                      <p className="font-mono text-[#292826]">
                        {job.quality === 'print-300dpi' ? 'High-Res 300 DPI' : 'Digital PDF'}
                      </p>
                      <p className="text-[11px] text-[#66615A] capitalize">
                        {job.layoutMode.replace('-', ' ')}
                        {job.includeBleed ? ` · ${job.bleedMm ?? 3} mm bleed` : ' · No bleed'}
                      </p>
                    </td>
                    <td className="py-4 px-4 font-mono tabular-nums text-xs text-[#292826]">
                      {job.pageCount}
                    </td>
                    <td className="py-4 px-4 font-mono tabular-nums text-xs text-[#292826]">
                      {formatPdfFileSize(job.fileSizeBytes)}
                    </td>
                    <td className="py-4 px-4">
                      <span
                        className={`font-mono text-[11px] uppercase ${
                          job.status === 'completed'
                            ? 'text-[#2E6B47]'
                            : job.status === 'failed'
                            ? 'text-[#8F352E]'
                            : 'text-[#8B7355]'
                        }`}
                      >
                        {job.status}
                      </span>
                      {job.errorMessage && (
                        <p className="text-[11px] text-[#8F352E] max-w-[180px] truncate mt-0.5">
                          {job.errorMessage}
                        </p>
                      )}
                    </td>
                    <td className="py-4 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {canDownload ? (
                          <button
                            type="button"
                            onClick={() => handleDownload(job)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#292826] text-white text-xs hover:bg-[#3F3D3A] cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </button>
                        ) : (
                          <Link
                            to={job.projectId === 'demo' ? '/editor/demo' : `/editor/${job.projectId}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#E8E0D6] text-xs text-[#292826] hover:border-[#292826]"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Re-export</span>
                          </Link>
                        )}
                        <button
                          type="button"
                          aria-label={`Remove export history entry for ${job.projectTitle}`}
                          onClick={() => void handleDelete(job.id)}
                          className="p-1.5 text-[#66615A] hover:text-[#8F352E] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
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
  );
}
