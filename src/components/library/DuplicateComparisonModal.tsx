import { Check, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react';
import type { AssetRecord, AssetUsageIndex, DuplicateGroup } from '../../types/asset';

interface DuplicateComparisonModalProps {
  groups: DuplicateGroup[];
  activeGroupId: string | null;
  assetsById: Record<string, AssetRecord>;
  usageIndex: AssetUsageIndex;
  onSelectGroup: (groupId: string | null) => void;
  onTrashAsset: (assetId: string) => Promise<void>;
}

function formatSizeMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DuplicateComparisonModal({
  groups,
  activeGroupId,
  assetsById,
  usageIndex,
  onSelectGroup,
  onTrashAsset,
}: DuplicateComparisonModalProps) {
  if (!activeGroupId || groups.length === 0) return null;

  const groupIndex = Math.max(
    0,
    groups.findIndex((g) => g.id === activeGroupId)
  );
  const group = groups[groupIndex];
  if (!group || group.assetIds.length < 2) return null;

  const rawPair = group.assetIds
    .map((id) => assetsById[id])
    .filter((a): a is AssetRecord => Boolean(a));
  if (rawPair.length < 2) return null;

  // Prefer the actively used / higher-resolution photograph on the Left as Original / Primary
  const sortedPair = [...rawPair].sort((a, b) => {
    const usageDiff =
      (usageIndex.byAssetId[b.id]?.usageCount ?? 0) -
      (usageIndex.byAssetId[a.id]?.usageCount ?? 0);
    if (usageDiff !== 0) return usageDiff;
    const pixelDiff = b.widthPx * b.heightPx - a.widthPx * a.heightPx;
    if (pixelDiff !== 0) return pixelDiff;
    return (a.uploadedAt ?? '').localeCompare(b.uploadedAt ?? '');
  });

  const leftAsset = sortedPair[0];
  const rightAsset = sortedPair[1];

  const leftUsage = usageIndex.byAssetId[leftAsset.id]?.usageCount ?? 0;
  const rightUsage = usageIndex.byAssetId[rightAsset.id]?.usageCount ?? 0;

  const handleNext = () => {
    if (groupIndex + 1 < groups.length) {
      onSelectGroup(groups[groupIndex + 1].id);
    } else {
      onSelectGroup(null);
    }
  };

  const handlePrev = () => {
    if (groupIndex > 0) {
      onSelectGroup(groups[groupIndex - 1].id);
    }
  };

  const handleDeleteSide = async (assetId: string) => {
    await onTrashAsset(assetId);
    // If no more groups remain or current group resolved, close or advance cleanly
    const remaining = groups.filter((g) => g.id !== group.id);
    if (remaining.length > 0) {
      onSelectGroup(remaining[0].id);
    } else {
      onSelectGroup(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Duplicate Photograph Comparison"
      className="fixed inset-0 z-50 bg-[#292826]/65 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#E8E0D6] w-full max-w-4xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E8E0D6] bg-[#F7F4EF] flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#66615A]">
              Duplicate Review ({groupIndex + 1} of {groups.length})
            </p>
            <h2 className="font-serif text-2xl font-normal text-[#292826]">
              {group.matchType === 'exact'
                ? 'Exact Binary Duplicate (SHA-256 Match — 100%)'
                : `Visually Similar Photographs (dHash Match — ${group.similarityPercent}%)`}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onSelectGroup(null)}
            aria-label="Close duplicate comparison"
            className="p-2 text-[#66615A] hover:text-[#292826] border border-transparent hover:border-[#E8E0D6]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Comparison Split */}
        <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-6">
          {[
            { label: 'Original / Primary', asset: leftAsset, usage: leftUsage, side: 'left' },
            { label: 'Possible Duplicate', asset: rightAsset, usage: rightUsage, side: 'right' },
          ].map(({ label, asset, usage, side }) => (
            <div key={asset.id} className="border border-[#E8E0D6] bg-[#F7F4EF]/40 flex flex-col">
              <div className="px-4 py-2.5 border-b border-[#E8E0D6] bg-[#F7F4EF] flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-[0.14em] text-[#66615A]">
                  {label}
                </span>
                <span className="font-mono text-[11px] text-[#292826]">
                  {usage > 0 ? `Used ×${usage}` : 'Unused'}
                </span>
              </div>

              <div className="aspect-[4/3] bg-[#EAE3DA] overflow-hidden flex items-center justify-center">
                <img
                  src={asset.previewUrl || asset.originalUrl || asset.thumbnailUrl}
                  alt={asset.fileName}
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="p-4 space-y-2 text-xs flex-1">
                <p className="font-medium text-[#292826] break-all">{asset.fileName}</p>
                <div className="grid grid-cols-2 gap-y-1.5 text-[11px] text-[#66615A] pt-1">
                  <span>Dimensions</span>
                  <span className="font-mono text-[#292826] text-right">
                    {asset.widthPx} × {asset.heightPx} px
                  </span>
                  <span>File Size</span>
                  <span className="font-mono text-[#292826] text-right">
                    {formatSizeMb(asset.fileSizeBytes)}
                  </span>
                  <span>Format</span>
                  <span className="font-mono text-[#292826] text-right uppercase">
                    {(asset.mimeType || 'image/jpeg').replace('image/', '')}
                  </span>
                  {asset.checksum && (
                    <>
                      <span>SHA-256</span>
                      <span className="font-mono text-[#292826] text-right">
                        {asset.checksum.slice(0, 10)}…
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="p-4 pt-0">
                <button
                  type="button"
                  onClick={() => void handleDeleteSide(asset.id)}
                  className="w-full py-2 px-3 border border-[#8F352E]/50 text-[#8F352E] text-xs uppercase tracking-[0.1em] hover:bg-[#8F352E] hover:text-white transition-colors flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Move {side === 'left' ? 'Left' : 'Right'} to Trash</span>
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-[#E8E0D6] bg-[#F7F4EF] flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#66615A]">
            Visually similar images are never deleted automatically. Trashed items can be restored
            from Trash.
          </p>
          <div className="flex items-center gap-2">
            {groups.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={handlePrev}
                  disabled={groupIndex === 0}
                  aria-label="Previous duplicate group"
                  className="p-2 border border-[#E8E0D6] bg-white text-[#292826] disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next duplicate group"
                  className="p-2 border border-[#E8E0D6] bg-white text-[#292826]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleNext}
              className="px-4 py-2 bg-[#292826] text-white text-xs uppercase tracking-[0.12em] hover:bg-[#3f3d3a] flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Keep Both</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
