import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  FolderOpen,
  Heart,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { deriveAssetOrientation } from '../../features/assets/assetFilterEngine';
import { evaluateAssetAtPrintSize } from '../../features/assets/resolutionEngine';
import { useAssetLibraryStore } from '../../store/assetLibraryStore';
import type { AssetRecord, AssetUsageSummary } from '../../types/asset';

interface AssetInspectorPanelProps {
  asset: AssetRecord | null;
  usage: AssetUsageSummary | undefined;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(raw?: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatAspectRatio(w: number, h: number): string {
  if (!w || !h) return '—';
  const ratio = w / h;
  if (Math.abs(ratio - 1) < 0.03) return '1 : 1';
  if (Math.abs(ratio - 1.5) < 0.04) return '3 : 2';
  if (Math.abs(ratio - 0.6667) < 0.04) return '2 : 3';
  if (Math.abs(ratio - 1.3333) < 0.04) return '4 : 3';
  if (Math.abs(ratio - 0.75) < 0.04) return '3 : 4';
  if (Math.abs(ratio - 1.7778) < 0.04) return '16 : 9';
  return `${ratio.toFixed(2)} : 1`;
}

export function AssetInspectorPanel({ asset, usage }: AssetInspectorPanelProps) {
  const folders = useAssetLibraryStore((s) => s.folders);
  const collections = useAssetLibraryStore((s) => s.collections);
  const minWarningDpi = useAssetLibraryStore((s) => s.minWarningDpi);
  const setMinWarningDpi = useAssetLibraryStore((s) => s.setMinWarningDpi);
  const renameAsset = useAssetLibraryStore((s) => s.renameAsset);
  const toggleFavorite = useAssetLibraryStore((s) => s.toggleFavorite);
  const moveAssetsToFolder = useAssetLibraryStore((s) => s.moveAssetsToFolder);
  const assignAssetsToCollection = useAssetLibraryStore((s) => s.assignAssetsToCollection);
  const addTagsToAssets = useAssetLibraryStore((s) => s.addTagsToAssets);
  const removeTagFromAsset = useAssetLibraryStore((s) => s.removeTagFromAsset);
  const softDeleteAssets = useAssetLibraryStore((s) => s.softDeleteAssets);
  const restoreAssets = useAssetLibraryStore((s) => s.restoreAssets);
  const permanentlyDeleteAssets = useAssetLibraryStore((s) => s.permanentlyDeleteAssets);
  const retryAssetProcessing = useAssetLibraryStore((s) => s.retryAssetProcessing);

  const [nameDraft, setNameDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');

  useEffect(() => {
    setNameDraft(asset?.fileName ?? '');
    setTagDraft('');
  }, [asset?.id, asset?.fileName]);

  if (!asset) {
    return (
      <aside
        aria-label="Asset Inspector"
        className="w-80 shrink-0 bg-white border-l border-[#E8E0D6] p-6 flex flex-col justify-center text-center"
      >
        <p className="font-serif text-xl text-[#292826] mb-1">Photograph Inspector</p>
        <p className="text-xs text-[#66615A] leading-relaxed">
          Select any photograph from the library to inspect archival dimensions, print DPI
          readiness, camera EXIF metadata, album usage, and organization tags.
        </p>
      </aside>
    );
  }

  const orientation = asset.orientation ?? deriveAssetOrientation(asset.widthPx, asset.heightPx);
  const res8x10 = evaluateAssetAtPrintSize(asset.widthPx, asset.heightPx, 8, 10, {
    minWarningDpi,
  });
  const res12x12 = evaluateAssetAtPrintSize(asset.widthPx, asset.heightPx, 12, 12, {
    minWarningDpi,
  });

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameDraft.trim() && nameDraft.trim() !== asset.fileName) {
      void renameAsset(asset.id, nameDraft.trim());
    }
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const parts = tagDraft
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      void addTagsToAssets([asset.id], parts);
      setTagDraft('');
    }
  };

  const tierTone =
    res8x10.tier === 'excellent'
      ? 'text-[#2F5E45] border-[#2F5E45]/30 bg-[#F2F7F4]'
      : res8x10.tier === 'good'
        ? 'text-[#292826] border-[#E8E0D6] bg-[#F7F4EF]'
        : res8x10.tier === 'low'
          ? 'text-[#7A541C] border-[#C99B52]/50 bg-[#FDF8EE]'
          : 'text-[#8F352E] border-[#8F352E]/40 bg-[#FDF4F3]';

  const hasExif = Boolean(
    asset.exif &&
      (asset.exif.cameraMake ||
        asset.exif.cameraModel ||
        asset.exif.lensModel ||
        asset.exif.focalLengthMm ||
        asset.exif.iso ||
        asset.exif.shutterSpeed ||
        asset.exif.aperture ||
        asset.exif.captureDate)
  );

  return (
    <aside
      aria-label="Asset Inspector"
      className="w-80 xl:w-[340px] shrink-0 bg-white border-l border-[#E8E0D6] overflow-y-auto flex flex-col"
    >
      {/* Preview Frame */}
      <div className="p-4 border-b border-[#E8E0D6] bg-[#F7F4EF]">
        <div className="aspect-[4/3] bg-[#EAE3DA] border border-[#E8E0D6] overflow-hidden flex items-center justify-center mb-3">
          <img
            src={asset.previewUrl || asset.originalUrl || asset.thumbnailUrl}
            alt={asset.fileName}
            className="w-full h-full object-contain"
          />
        </div>

        <form onSubmit={handleRenameSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            aria-label="Photograph file name"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => {
              if (nameDraft.trim() && nameDraft.trim() !== asset.fileName) {
                void renameAsset(asset.id, nameDraft.trim());
              }
            }}
            className="flex-1 min-w-0 h-8 px-2 bg-white border border-[#E8E0D6] text-xs font-medium text-[#292826]"
          />
          <button
            type="button"
            onClick={() => void toggleFavorite([asset.id])}
            aria-label={asset.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            className={`h-8 w-8 shrink-0 border flex items-center justify-center ${
              asset.isFavorite
                ? 'border-[#292826] bg-[#292826] text-white'
                : 'border-[#E8E0D6] bg-white text-[#66615A] hover:text-[#292826]'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${asset.isFavorite ? 'fill-current' : ''}`} />
          </button>
        </form>

        <div className="mt-2.5 flex items-center gap-2">
          {asset.isTrashed ? (
            <>
              <button
                type="button"
                onClick={() => void restoreAssets([asset.id])}
                className="flex-1 py-1.5 px-2.5 border border-[#292826] bg-[#292826] text-white text-[11px] uppercase tracking-[0.1em] flex items-center justify-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                Restore
              </button>
              <button
                type="button"
                onClick={() => void permanentlyDeleteAssets([asset.id])}
                className="flex-1 py-1.5 px-2.5 border border-[#8F352E]/50 text-[#8F352E] text-[11px] uppercase tracking-[0.1em] hover:bg-[#8F352E] hover:text-white"
              >
                Delete Forever
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void softDeleteAssets([asset.id])}
              className="w-full py-1.5 px-2.5 border border-[#E8E0D6] bg-white text-[#8F352E] text-[11px] uppercase tracking-[0.1em] hover:border-[#8F352E] flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-3 h-3" />
              Move to Trash
            </button>
          )}
        </div>
      </div>

      {/* Processing Status */}
      {asset.processingStatus && asset.processingStatus !== 'completed' && (
        <div className="px-4 py-3 border-b border-[#E8E0D6] bg-[#FDF4F3] text-xs flex items-center justify-between gap-2">
          <div className="text-[#8F352E]">
            <p className="font-medium uppercase text-[10px] tracking-[0.14em]">
              Processing: {asset.processingStatus}
            </p>
            {asset.processingError && <p className="text-[11px] mt-0.5">{asset.processingError}</p>}
          </div>
          {asset.processingStatus === 'failed' && (
            <button
              type="button"
              onClick={() => void retryAssetProcessing(asset.id)}
              className="px-2.5 py-1 border border-[#8F352E] text-[#8F352E] text-[11px] flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              Retry
            </button>
          )}
        </div>
      )}

      {/* Core Metadata */}
      <div className="p-4 border-b border-[#E8E0D6] space-y-2">
        <p className="text-[11px] uppercase tracking-[0.16em] text-[#66615A]">File Specifications</p>
        <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
          <dt className="text-[#66615A]">Dimensions</dt>
          <dd className="font-mono text-[#292826] text-right">
            {asset.widthPx} × {asset.heightPx} px
          </dd>
          <dt className="text-[#66615A]">Aspect Ratio</dt>
          <dd className="font-mono text-[#292826] text-right">
            {formatAspectRatio(asset.widthPx, asset.heightPx)}
          </dd>
          <dt className="text-[#66615A]">Orientation</dt>
          <dd className="text-[#292826] text-right capitalize">{orientation}</dd>
          <dt className="text-[#66615A]">File Size</dt>
          <dd className="font-mono text-[#292826] text-right">
            {formatBytes(asset.fileSizeBytes)}
          </dd>
          <dt className="text-[#66615A]">Format</dt>
          <dd className="font-mono text-[#292826] text-right uppercase">
            {(asset.mimeType || 'image/jpeg').replace('image/', '')}
          </dd>
          <dt className="text-[#66615A]">Uploaded</dt>
          <dd className="text-[#292826] text-right">{formatDate(asset.uploadedAt)}</dd>
          <dt className="text-[#66615A]">Archival File</dt>
          <dd className="text-[#2F5E45] text-right flex items-center justify-end gap-1">
            <ShieldCheck className="w-3 h-3" />
            <span>Original Intact</span>
          </dd>
        </dl>
      </div>

      {/* Print Resolution Assessment */}
      <div className="p-4 border-b border-[#E8E0D6] space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#66615A]">
            Print Resolution Audit
          </p>
          <label className="flex items-center gap-1 text-[10px] text-[#66615A]">
            <span>Min</span>
            <input
              type="number"
              min={150}
              max={300}
              step={10}
              aria-label="Minimum print DPI warning threshold"
              value={minWarningDpi}
              onChange={(e) => setMinWarningDpi(Number(e.target.value) || 220)}
              className="w-12 h-6 px-1 border border-[#E8E0D6] font-mono text-[11px] text-[#292826] text-right"
            />
            <span>DPI</span>
          </label>
        </div>

        <div className={`p-3 border text-xs ${tierTone}`}>
          <div className="flex items-center justify-between">
            <span className="font-medium">{res8x10.label}</span>
            <span className="font-mono">{res8x10.effectiveDpi} DPI @ 8×10″</span>
          </div>
          <p className="font-mono text-[11px] mt-1 opacity-80">
            12×12″ Full Plate: {res12x12.effectiveDpi} DPI ({res12x12.label})
          </p>
          {res8x10.warningMessage && (
            <p className="mt-1.5 text-[11px] leading-snug flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{res8x10.warningMessage}</span>
            </p>
          )}
        </div>
      </div>

      {/* Usage Information */}
      <div className="p-4 border-b border-[#E8E0D6] space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#66615A]">Album Usage</p>
          <span className="font-mono text-xs text-[#292826]">
            {usage && usage.usageCount > 0 ? `Used ×${usage.usageCount}` : 'Unused'}
          </span>
        </div>

        {usage && usage.placements.length > 0 ? (
          <ul className="space-y-1.5">
            {usage.placements.map((placement) => (
              <li
                key={`${placement.projectId}_${placement.pageId}_${placement.objectId}`}
                className="px-2.5 py-1.5 bg-[#F7F4EF] border border-[#E8E0D6] text-xs flex items-center justify-between gap-2"
              >
                <span className="text-[#292826] truncate">{placement.projectTitle}</span>
                <span className="font-mono text-[11px] text-[#66615A] shrink-0">
                  Page {placement.pageNumber}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-[#66615A]">
            Not yet placed in any active album spread.
          </p>
        )}
      </div>

      {/* Folder & Collections */}
      <div className="p-4 border-b border-[#E8E0D6] space-y-3">
        <div>
          <label
            htmlFor="inspector-folder-select"
            className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.16em] text-[#66615A] mb-1.5"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Folder</span>
          </label>
          <select
            id="inspector-folder-select"
            value={asset.folderId ?? ''}
            onChange={(e) => void moveAssetsToFolder([asset.id], e.target.value || null)}
            className="w-full h-8 px-2.5 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
          >
            <option value="">Unfiled (Root Library)</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.16em] text-[#66615A] mb-1.5">
            <Layers className="w-3.5 h-3.5" />
            <span>Collections</span>
          </p>
          {collections.length === 0 ? (
            <p className="text-xs text-[#66615A]">No collections created yet.</p>
          ) : (
            <div className="space-y-1">
              {collections.map((col) => {
                const isMember = (asset.collectionIds ?? []).includes(col.id);
                return (
                  <label
                    key={col.id}
                    className="flex items-center justify-between px-2.5 py-1.5 border border-[#E8E0D6] hover:bg-[#F7F4EF] text-xs cursor-pointer"
                  >
                    <span className="text-[#292826] truncate">{col.name}</span>
                    <input
                      type="checkbox"
                      checked={isMember}
                      onChange={() =>
                        void assignAssetsToCollection(
                          [asset.id],
                          col.id,
                          isMember ? 'remove' : 'add'
                        )
                      }
                      className="accent-[#292826]"
                    />
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Tags */}
      <div className="p-4 border-b border-[#E8E0D6] space-y-2.5">
        <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.16em] text-[#66615A]">
          <Tag className="w-3.5 h-3.5" />
          <span>Assigned Tags</span>
        </p>

        <div className="flex flex-wrap gap-1.5">
          {(asset.tags ?? []).length === 0 ? (
            <span className="text-xs text-[#66615A]">No tags assigned.</span>
          ) : (
            (asset.tags ?? []).map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#F7F4EF] border border-[#E8E0D6] text-[11px] text-[#292826]"
              >
                <span>{tag}</span>
                <button
                  type="button"
                  onClick={() => void removeTagFromAsset(asset.id, tag)}
                  aria-label={`Remove tag ${tag}`}
                  className="text-[#66615A] hover:text-[#8F352E]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))
          )}
        </div>

        <form onSubmit={handleAddTag} className="flex items-center gap-1.5">
          <input
            type="text"
            aria-label="Add tags to photograph"
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            placeholder="Add tag (e.g. ceremony)"
            className="flex-1 min-w-0 h-8 px-2 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
          />
          <button
            type="submit"
            aria-label="Apply tag"
            className="h-8 px-2.5 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </form>
      </div>

      {/* EXIF Metadata */}
      <div className="p-4 space-y-2">
        <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.16em] text-[#66615A]">
          <Camera className="w-3.5 h-3.5" />
          <span>Camera EXIF Metadata</span>
        </p>

        {hasExif && asset.exif ? (
          <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
            {(asset.exif.cameraMake || asset.exif.cameraModel) && (
              <>
                <dt className="text-[#66615A]">Camera</dt>
                <dd className="text-[#292826] text-right truncate">
                  {[asset.exif.cameraMake, asset.exif.cameraModel].filter(Boolean).join(' ')}
                </dd>
              </>
            )}
            {asset.exif.lensModel && (
              <>
                <dt className="text-[#66615A]">Lens</dt>
                <dd className="text-[#292826] text-right truncate">{asset.exif.lensModel}</dd>
              </>
            )}
            {asset.exif.focalLengthMm && (
              <>
                <dt className="text-[#66615A]">Focal Length</dt>
                <dd className="font-mono text-[#292826] text-right">
                  {asset.exif.focalLengthMm} mm
                </dd>
              </>
            )}
            {asset.exif.aperture && (
              <>
                <dt className="text-[#66615A]">Aperture</dt>
                <dd className="font-mono text-[#292826] text-right">{asset.exif.aperture}</dd>
              </>
            )}
            {asset.exif.shutterSpeed && (
              <>
                <dt className="text-[#66615A]">Shutter</dt>
                <dd className="font-mono text-[#292826] text-right">{asset.exif.shutterSpeed}</dd>
              </>
            )}
            {asset.exif.iso && (
              <>
                <dt className="text-[#66615A]">ISO</dt>
                <dd className="font-mono text-[#292826] text-right">{asset.exif.iso}</dd>
              </>
            )}
            {asset.exif.captureDate && (
              <>
                <dt className="text-[#66615A]">Captured</dt>
                <dd className="font-mono text-[#292826] text-right text-[11px]">
                  {asset.exif.captureDate}
                </dd>
              </>
            )}
            <dt className="text-[#66615A]">GPS Privacy</dt>
            <dd className="text-[#2F5E45] text-right flex items-center justify-end gap-1">
              <Check className="w-3 h-3" />
              <span>Hidden</span>
            </dd>
          </dl>
        ) : (
          <p className="text-xs text-[#66615A]">
            No camera EXIF headers embedded in this file. GPS location data is always hidden by
            default.
          </p>
        )}
      </div>
    </aside>
  );
}
