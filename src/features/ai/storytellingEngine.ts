import type { AlbumPhotoSummary, PhotoAnalysisResult, StoryChapter } from '../../types/aiAssistant';

export const SUGGESTED_STARTER_CHAPTERS: string[] = [
  'Opening',
  'Preparation',
  'Ceremony',
  'Portrait Session',
  'Family',
  'Reception',
  'Closing',
];

/**
 * Safely parses reliable ISO/EXIF capture timestamps.
 * Returns null if the timestamp is absent or invalid — NEVER invents dates.
 */
export function parseReliableCaptureTimestamp(capturedAt: string | null | undefined): number | null {
  if (!capturedAt || typeof capturedAt !== 'string') return null;
  const trimmed = capturedAt.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Sorts photos chronologically ONLY using verified EXIF timestamps.
 * Photos without capture timestamps remain in their original relative order after dated photos.
 */
export function sortPhotosChronologically(photos: AlbumPhotoSummary[]): {
  sorted: AlbumPhotoSummary[];
  datedCount: number;
  undatedCount: number;
} {
  const dated: Array<{ photo: AlbumPhotoSummary; ts: number; idx: number }> = [];
  const undated: AlbumPhotoSummary[] = [];

  photos.forEach((photo, idx) => {
    const ts = parseReliableCaptureTimestamp(photo.capturedAt);
    if (ts !== null) {
      dated.push({ photo, ts, idx });
    } else {
      undated.push(photo);
    }
  });

  dated.sort((a, b) => a.ts - b.ts || a.idx - b.idx);
  return {
    sorted: [...dated.map((d) => d.photo), ...undated],
    datedCount: dated.length,
    undatedCount: undated.length,
  };
}

/**
 * Computes an honest date range label for a chapter ONLY if its photos have verified EXIF dates.
 */
export function computeChapterDateRangeLabel(
  assetIds: string[],
  photosById: Map<string, AlbumPhotoSummary>
): string | null {
  const timestamps = assetIds
    .map((id) => parseReliableCaptureTimestamp(photosById.get(id)?.capturedAt))
    .filter((ts): ts is number => ts !== null)
    .sort((a, b) => a - b);

  if (timestamps.length === 0) return null;

  const fmt = (ms: number) =>
    new Date(ms).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

  const start = new Date(timestamps[0]);
  const end = new Date(timestamps[timestamps.length - 1]);
  const sameDay = start.toDateString() === end.toDateString();

  if (timestamps.length === 1) {
    return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${fmt(timestamps[0])}`;
  }
  if (sameDay) {
    return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${fmt(timestamps[0])} – ${fmt(timestamps[timestamps.length - 1])}`;
  }
  return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

/**
 * Builds manual/local chapter groupings from existing photo analysis tags or chronological chunks
 * so users can organize chapters even without calling external AI.
 */
export function buildManualChaptersFromPhotos(params: {
  photos: AlbumPhotoSummary[];
  chapterNames: string[];
  analysisByAssetId: Record<string, PhotoAnalysisResult>;
  useChronologicalOrder: boolean;
}): StoryChapter[] {
  const { photos, chapterNames, analysisByAssetId, useChronologicalOrder } = params;
  if (photos.length === 0) return [];

  const photosById = new Map(photos.map((p) => [p.assetId, p]));
  const ordered = useChronologicalOrder ? sortPhotosChronologically(photos).sorted : [...photos];
  const titles = chapterNames.length > 0 ? chapterNames : ['Opening', 'Story Sequence', 'Closing'];

  // First try matching analyzed chapter suggestions if any exist
  const buckets = new Map<string, AlbumPhotoSummary[]>();
  titles.forEach((t) => buckets.set(t, []));

  const unassigned: AlbumPhotoSummary[] = [];
  for (const photo of ordered) {
    const suggested = analysisByAssetId[photo.assetId]?.suggestedChapter;
    const matchedTitle = suggested
      ? titles.find((t) => t.toLowerCase() === suggested.toLowerCase())
      : undefined;
    if (matchedTitle) {
      buckets.get(matchedTitle)!.push(photo);
    } else {
      unassigned.push(photo);
    }
  }

  // Distribute unassigned photos evenly across the chapter sequence
  if (unassigned.length > 0) {
    const chunkSize = Math.max(1, Math.ceil(unassigned.length / titles.length));
    unassigned.forEach((photo, idx) => {
      const targetIdx = Math.min(titles.length - 1, Math.floor(idx / chunkSize));
      buckets.get(titles[targetIdx])!.push(photo);
    });
  }

  return titles
    .map((title, idx) => {
      const items = buckets.get(title) ?? [];
      if (items.length === 0) return null;
      const hero =
        items.find((p) => analysisByAssetId[p.assetId]?.isHeroCandidate) ?? items[0];
      return {
        id: `chapter_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        assetIds: items.map((p) => p.assetId),
        heroAssetId: hero?.assetId ?? null,
        pacingNote:
          idx === 0
            ? 'Establish tone with an unhurried opening plate.'
            : idx === titles.length - 1
            ? 'Close gently with a resonant portrait or quiet detail.'
            : 'Balance wider context frames with tighter detail studies.',
        dateRangeLabel: computeChapterDateRangeLabel(
          items.map((p) => p.assetId),
          photosById
        ),
      } as StoryChapter;
    })
    .filter((c): c is StoryChapter => c !== null);
}
