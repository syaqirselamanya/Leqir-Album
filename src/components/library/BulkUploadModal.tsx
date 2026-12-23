import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { useAssetLibraryStore } from '../../store/assetLibraryStore';
import { MAX_IMAGE_FILE_SIZE_BYTES } from '../../types/asset';

interface BulkUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BulkUploadModal({ isOpen, onClose, projectId }: BulkUploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [initialTagsInput, setInitialTagsInput] = useState('');

  const folders = useAssetLibraryStore((s) => s.folders);
  const uploadQueue = useAssetLibraryStore((s) => s.uploadQueue);
  const skipExactDuplicates = useAssetLibraryStore((s) => s.skipExactDuplicates);
  const setSkipExactDuplicates = useAssetLibraryStore((s) => s.setSkipExactDuplicates);
  const enqueueFilesForUpload = useAssetLibraryStore((s) => s.enqueueFilesForUpload);
  const cancelUploadItem = useAssetLibraryStore((s) => s.cancelUploadItem);
  const retryUploadItem = useAssetLibraryStore((s) => s.retryUploadItem);
  const clearUploadQueue = useAssetLibraryStore((s) => s.clearUploadQueue);

  if (!isOpen) return null;

  const parseInitialTags = () =>
    initialTagsInput
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

  const handleFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (!arr.length) return;
    await enqueueFilesForUpload(arr, {
      projectId,
      folderId: targetFolderId || null,
      tags: parseInitialTags(),
    });
  };

  const totalCount = uploadQueue.length;
  const completedCount = uploadQueue.filter((q) => q.status === 'completed').length;
  const failedCount = uploadQueue.filter((q) => q.status === 'failed').length;
  const dupSkippedCount = uploadQueue.filter((q) => q.status === 'duplicate-skipped').length;
  const activeCount = uploadQueue.filter((q) =>
    ['queued', 'validating', 'processing', 'uploading'].includes(q.status)
  ).length;

  const overallProgress =
    totalCount === 0
      ? 0
      : Math.round(
          uploadQueue.reduce((acc, item) => {
            if (item.status === 'completed' || item.status === 'duplicate-skipped') return acc + 100;
            if (item.status === 'failed' || item.status === 'cancelled') return acc + 100;
            return acc + item.progress;
          }, 0) / totalCount
        );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bulk Photograph Upload"
      className="fixed inset-0 z-50 bg-[#292826]/60 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#E8E0D6] w-full max-w-3xl max-h-[88vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E8E0D6] flex items-center justify-between bg-[#F7F4EF]">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#66615A]">
              Archival Asset Ingestion
            </p>
            <h2 className="font-serif text-2xl font-normal text-[#292826]">
              Bulk Upload Photographs
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bulk upload dialog"
            className="p-2 text-[#66615A] hover:text-[#292826] border border-transparent hover:border-[#E8E0D6]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls & Dropzone */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="bulk-upload-folder"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-1.5"
              >
                Destination Folder (Optional)
              </label>
              <select
                id="bulk-upload-folder"
                value={targetFolderId}
                onChange={(e) => setTargetFolderId(e.target.value)}
                className="w-full h-9 px-3 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
              >
                <option value="">All Images (Root Library)</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="bulk-upload-tags"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-1.5"
              >
                Initial Tags (Comma Separated)
              </label>
              <input
                id="bulk-upload-tags"
                type="text"
                value={initialTagsInput}
                onChange={(e) => setInitialTagsInput(e.target.value)}
                placeholder="e.g. ceremony, bridal, golden-hour"
                className="w-full h-9 px-3 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[#292826] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={skipExactDuplicates}
              onChange={(e) => setSkipExactDuplicates(e.target.checked)}
              className="accent-[#292826]"
            />
            <span>
              Skip exact binary duplicates automatically via SHA-256 checksum (originals are never
              overwritten)
            </span>
          </label>

          {/* Drag & Drop Target */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                void handleFiles(e.dataTransfer.files);
              }
            }}
            className={`border border-dashed p-8 text-center transition-colors ${
              isDragging
                ? 'border-[#292826] bg-[#F7F4EF]'
                : 'border-[#A9A39B] bg-[#F7F4EF]/50 hover:bg-[#F7F4EF]'
            }`}
          >
            <Upload className="w-7 h-7 mx-auto mb-3 text-[#292826]" />
            <p className="font-serif text-xl text-[#292826] mb-1">
              Drop photographs here to begin batch ingestion
            </p>
            <p className="text-xs text-[#66615A] mb-4 max-w-md mx-auto">
              Accepted formats: JPEG, PNG, WebP, TIFF (up to{' '}
              {Math.round(MAX_IMAGE_FILE_SIZE_BYTES / (1024 * 1024))} MB each). Thumbnails and
              editor previews are generated non-destructively while originals remain intact.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              aria-label="Select photographs to upload"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-5 py-2.5 bg-[#292826] text-white text-xs tracking-[0.12em] uppercase hover:bg-[#3f3d3a]"
            >
              Select Photographs
            </button>
          </div>

          {/* Overall Progress Bar & Queue */}
          {totalCount > 0 && (
            <div className="border border-[#E8E0D6] bg-white">
              <div className="px-4 py-3 border-b border-[#E8E0D6] bg-[#F7F4EF] flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#292826]">
                    Upload Queue — {completedCount} uploaded
                    {dupSkippedCount > 0 ? `, ${dupSkippedCount} duplicate skipped` : ''}
                    {failedCount > 0 ? `, ${failedCount} failed` : ''}
                    {activeCount > 0 ? `, ${activeCount} in progress` : ''}
                  </p>
                  <div className="w-64 h-1.5 bg-[#E8E0D6] overflow-hidden">
                    <div
                      className="h-full bg-[#292826] transition-all duration-200"
                      style={{ width: `${overallProgress}%` }}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-[#66615A]">{overallProgress}%</span>
                  <button
                    type="button"
                    onClick={() => clearUploadQueue(true)}
                    className="px-2.5 py-1 text-[11px] border border-[#E8E0D6] bg-white text-[#292826] hover:bg-[#F7F4EF]"
                  >
                    Clear Completed
                  </button>
                  <button
                    type="button"
                    onClick={() => clearUploadQueue(false)}
                    className="px-2.5 py-1 text-[11px] border border-[#E8E0D6] bg-white text-[#66615A] hover:text-[#292826]"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[#E8E0D6] max-h-64 overflow-y-auto">
                {uploadQueue.map((item) => {
                  const isRunning = ['queued', 'validating', 'processing', 'uploading'].includes(
                    item.status
                  );
                  return (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex items-center gap-3 text-xs"
                    >
                      <div className="w-10 h-10 bg-[#F7F4EF] border border-[#E8E0D6] shrink-0 overflow-hidden flex items-center justify-center">
                        {item.previewThumbUrl ? (
                          <img
                            src={item.previewThumbUrl}
                            alt={item.fileName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="font-mono text-[10px] text-[#66615A]">IMG</span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-medium text-[#292826] truncate">{item.fileName}</p>
                          <span className="font-mono text-[11px] text-[#66615A] shrink-0">
                            {formatBytes(item.fileSizeBytes)}
                          </span>
                        </div>

                        {isRunning && (
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="flex-1 h-1 bg-[#E8E0D6] overflow-hidden">
                              <div
                                className="h-full bg-[#292826] transition-all"
                                style={{ width: `${item.progress}%` }}
                              />
                            </div>
                            <span className="font-mono text-[10px] text-[#66615A] uppercase">
                              {item.status} {item.progress}%
                            </span>
                          </div>
                        )}

                        {item.status === 'completed' && (
                          <p className="mt-1 text-[11px] text-[#2F5E45] flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            <span>Original preserved, thumbnail &amp; preview ready</span>
                          </p>
                        )}

                        {item.status === 'duplicate-skipped' && (
                          <p className="mt-1 text-[11px] text-[#7A541C] flex items-center gap-1">
                            <Copy className="w-3 h-3 shrink-0" />
                            <span>{item.error}</span>
                          </p>
                        )}

                        {item.status === 'failed' && (
                          <p
                            role="alert"
                            className="mt-1 text-[11px] text-[#8F352E] flex items-center gap-1"
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>{item.error || 'Upload failed.'}</span>
                          </p>
                        )}

                        {item.status === 'cancelled' && (
                          <p className="mt-1 text-[11px] text-[#66615A]">Upload cancelled.</p>
                        )}
                      </div>

                      <div className="shrink-0 flex items-center gap-1.5">
                        {isRunning && (
                          <button
                            type="button"
                            onClick={() => cancelUploadItem(item.id)}
                            aria-label={`Cancel upload of ${item.fileName}`}
                            className="px-2 py-1 border border-[#E8E0D6] text-[11px] text-[#8F352E] hover:bg-[#F7F4EF]"
                          >
                            Cancel
                          </button>
                        )}
                        {(item.status === 'failed' || item.status === 'cancelled') && item.file && (
                          <button
                            type="button"
                            onClick={() =>
                              void retryUploadItem(item.id, {
                                projectId,
                                folderId: targetFolderId || null,
                              })
                            }
                            aria-label={`Retry upload of ${item.fileName}`}
                            className="px-2 py-1 border border-[#E8E0D6] text-[11px] text-[#292826] hover:bg-[#F7F4EF] flex items-center gap-1"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Retry
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#E8E0D6] bg-[#F7F4EF] flex items-center justify-between">
          <p className="text-xs text-[#66615A]">
            {activeCount > 0
              ? `Processing ${activeCount} ${activeCount === 1 ? 'file' : 'files'}...`
              : completedCount > 0
                ? `${completedCount} ${completedCount === 1 ? 'photograph' : 'photographs'} added to your library.`
                : 'Ready to ingest studio photographs.'}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-[#292826] text-white text-xs tracking-[0.12em] uppercase hover:bg-[#3f3d3a]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
