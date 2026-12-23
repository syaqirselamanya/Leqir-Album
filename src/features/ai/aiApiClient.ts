import type {
  AiAlbumStyle,
  AiCaptionTarget,
  AiLanguage,
  AiServiceStatus,
  AiWritingStyle,
  AlbumContextSnapshot,
  AlbumPhotoSummary,
  PhotoAnalysisResult,
} from '../../types/aiAssistant';
import { LAYOUT_PRESETS } from '../templates/layoutPresets';
import { getPresetImageSlotProfiles } from './layoutRecommender';
import type { AlbumDimensions } from '../../types/album';

import { auth } from '../../lib/firebase';
import { useCommerceStore } from '../../store/commerceStore';

export class AiApiClientError extends Error {
  code: string;
  httpStatus: number;

  constructor(code: string, httpStatus: number, message: string) {
    super(message);
    this.name = 'AiApiClientError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

async function buildAiRequestHeaders(actionKey: string): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Idempotency-Key': `${actionKey}_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`,
  };
  if (auth.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // Fall back cleanly if token cannot be retrieved
    }
  }
  return headers;
}

function syncRemainingCreditsIfPresent(payload: Record<string, unknown>) {
  if (typeof payload.creditsRemaining === 'number') {
    void useCommerceStore.getState().fetchCommerceMe();
  }
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new AiApiClientError(
      'INVALID_SERVER_RESPONSE',
      res.status,
      `AI endpoint returned an unexpected response (HTTP ${res.status}).`
    );
  }

  if (!res.ok || payload.ok === false) {
    throw new AiApiClientError(
      typeof payload.code === 'string' ? payload.code : 'AI_REQUEST_FAILED',
      res.status,
      typeof payload.error === 'string'
        ? payload.error
        : `AI request failed with HTTP ${res.status}.`
    );
  }

  syncRemainingCreditsIfPresent(payload);
  return payload as T;
}

/**
 * Checks whether the server-side Gemini API is configured and reachable.
 */
export async function fetchAiServiceStatus(): Promise<AiServiceStatus> {
  try {
    const res = await fetch('/api/ai/status');
    const data = await parseJsonResponse<{
      configured: boolean;
      model: string;
      capabilities: string[];
    }>(res);
    return {
      configured: Boolean(data.configured),
      model: data.model || 'gemini-4-hydrogen',
      capabilities: data.capabilities ?? [],
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      configured: false,
      model: 'gemini-4-hydrogen',
      capabilities: [],
      checkedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : 'Unable to reach AI service.',
    };
  }
}

/**
 * Downscales an explicitly user-selected image into a compact <= 512px JPEG base64 payload
 * so multimodal Gemini Vision analysis stays fast, bandwidth-efficient, and never sends
 * full-resolution original print masters over the wire.
 */
export async function encodeCompactThumbnailBase64(
  imageUrl: string,
  maxEdgePx = 512
): Promise<{ base64: string; mimeType: 'image/jpeg' } | null> {
  if (!imageUrl || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const timer = window.setTimeout(() => resolve(null), 8000);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const natW = Math.max(1, img.naturalWidth || img.width);
        const natH = Math.max(1, img.naturalHeight || img.height);
        const scale = Math.min(1, maxEdgePx / Math.max(natW, natH));
        const targetW = Math.max(1, Math.round(natW * scale));
        const targetH = Math.max(1, Math.round(natH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        const commaIdx = dataUrl.indexOf(',');
        if (commaIdx === -1) {
          resolve(null);
          return;
        }
        resolve({
          base64: dataUrl.slice(commaIdx + 1),
          mimeType: 'image/jpeg',
        });
      } catch {
        // Cross-origin tainted canvas: return null so caller falls back to metadata transparency
        resolve(null);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };

    img.src = imageUrl;
  });
}

/**
 * Runs multimodal Gemini Vision analysis ONLY on explicitly selected photographs.
 */
export async function requestAiPhotoAnalysis(params: {
  context: AlbumContextSnapshot;
  photos: AlbumPhotoSummary[];
  forceRefresh?: boolean;
  onProgress?: (msg: string) => void;
}): Promise<{
  model: string;
  cachedCount: number;
  freshCount: number;
  results: PhotoAnalysisResult[];
}> {
  const { context, photos, forceRefresh = false, onProgress } = params;

  onProgress?.(`Preparing ${photos.length} compact thumbnails for visual analysis…`);
  const encodedPhotos = await Promise.all(
    photos.map(async (photo) => {
      const compact = await encodeCompactThumbnailBase64(photo.thumbnailUrl || photo.src, 480);
      return {
        assetId: photo.assetId,
        cacheKey: photo.cacheKey,
        fileName: photo.fileName,
        widthPx: photo.widthPx,
        heightPx: photo.heightPx,
        orientation: photo.orientation,
        capturedAt: photo.capturedAt,
        tags: photo.tags,
        duplicateGroupId: photo.duplicateGroupId,
        imageBase64: compact?.base64,
        mimeType: compact?.mimeType,
      };
    })
  );

  onProgress?.('Analyzing composition, sharpness, and visual categories with Gemini…');
  const headers = await buildAiRequestHeaders('analyze');
  const res = await fetch('/api/ai/analyze-photos', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      albumContext: {
        title: context.title,
        category: context.category,
        dimensionsLabel: context.dimensionsLabel,
        targetDpi: context.targetDpi,
      },
      photos: encodedPhotos,
      forceRefresh,
    }),
  });

  return parseJsonResponse(res);
}

/**
 * Requests a Gemini-curated Auto-Arrange sequence over selected photographs and Phase 3 presets.
 */
export async function requestAiAutoArrange(params: {
  context: AlbumContextSnapshot;
  dimensions: AlbumDimensions;
  style: AiAlbumStyle;
  imagesPerPage: 'auto' | 1 | 2 | 3 | 4;
  photos: AlbumPhotoSummary[];
  analysisByAssetId: Record<string, PhotoAnalysisResult>;
}): Promise<{
  model: string;
  editorialSummary: string;
  pacingNotes: string;
  pages: Array<{
    pageTitle: string;
    chapterLabel: string;
    presetId: string;
    assetIds: string[];
    rationale: string;
  }>;
}> {
  const { context, dimensions, style, imagesPerPage, photos, analysisByAssetId } = params;

  const availablePresets = LAYOUT_PRESETS.filter((p) => p.imageSlotCount > 0).map((p) => ({
    id: p.id,
    name: p.name,
    group: p.group,
    imageSlotCount: p.imageSlotCount,
    slotOrientations: getPresetImageSlotProfiles(p, dimensions).map((s) => s.orientation),
  }));

  const headers = await buildAiRequestHeaders('arrange');
  const res = await fetch('/api/ai/auto-arrange', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      albumContext: {
        title: context.title,
        category: context.category,
        orientation: context.orientation,
        dimensionsLabel: context.dimensionsLabel,
      },
      style,
      imagesPerPage,
      availablePresets,
      photos: photos.map((p) => {
        const a = analysisByAssetId[p.assetId];
        return {
          assetId: p.assetId,
          fileName: p.fileName,
          orientation: p.orientation,
          aspectRatio: p.aspectRatio,
          widthPx: p.widthPx,
          heightPx: p.heightPx,
          capturedAt: p.capturedAt,
          visualCategory: a?.visualCategory,
          suggestedChapter: a?.suggestedChapter,
          isHeroCandidate: a?.isHeroCandidate,
          visualSummary: a?.visualSummary,
        };
      }),
    }),
  });

  return parseJsonResponse(res);
}

/**
 * Enhances deterministic Phase 3 layout recommendations with Gemini editorial rationale.
 */
export async function requestAiLayoutRanking(params: {
  albumStyle: AiAlbumStyle;
  pageOrientation: string;
  imageSummary: Array<{ orientation: string; aspectRatio: number; resolutionLabel: string }>;
  candidates: Array<{
    presetId: string;
    name: string;
    group: string;
    imageSlotCount: number;
    deterministicScore: number;
    description: string;
  }>;
}): Promise<{
  model: string;
  recommendations: Array<{
    presetId: string;
    editorialScore: number;
    rationale: string;
    bestForTag: string;
  }>;
}> {
  const headers = await buildAiRequestHeaders('layout');
  const res = await fetch('/api/ai/layout-recommend', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse(res);
}

/**
 * Requests a grounded Storytelling & Chapter sequence plan from Gemini.
 */
export async function requestAiStorytellingPlan(params: {
  albumTitle: string;
  albumCategory: string;
  userContext: string;
  preferredChapters: string[];
  useChronologicalOrder: boolean;
  photos: AlbumPhotoSummary[];
  analysisByAssetId: Record<string, PhotoAnalysisResult>;
}): Promise<{
  model: string;
  narrativeArc: string;
  openingSuggestion: string;
  closingSuggestion: string;
  missingContextPrompt: string;
  chapters: Array<{
    title: string;
    assetIds: string[];
    heroAssetId: string;
    pacingNote: string;
  }>;
}> {
  const headers = await buildAiRequestHeaders('story');
  const res = await fetch('/api/ai/storytelling', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      albumTitle: params.albumTitle,
      albumCategory: params.albumCategory,
      userContext: params.userContext,
      preferredChapters: params.preferredChapters,
      useChronologicalOrder: params.useChronologicalOrder,
      photos: params.photos.map((p) => {
        const a = params.analysisByAssetId[p.assetId];
        return {
          assetId: p.assetId,
          fileName: p.fileName,
          orientation: p.orientation,
          capturedAt: p.capturedAt,
          visualCategory: a?.visualCategory,
          suggestedChapter: a?.suggestedChapter,
          isHeroCandidate: a?.isHeroCandidate,
          visualSummary: a?.visualSummary,
        };
      }),
    }),
  });
  return parseJsonResponse(res);
}

/**
 * Generates publication-grade captions in English or Bahasa Melayu via Gemini.
 */
export async function requestAiCaptions(params: {
  target: AiCaptionTarget;
  writingStyle: AiWritingStyle;
  language: AiLanguage;
  albumTitle: string;
  albumCategory: string;
  pageName: string;
  userContext: string;
  visualSummaries: string[];
  existingText?: string;
  variationSeed?: number;
}): Promise<{
  model: string;
  language: AiLanguage;
  target: AiCaptionTarget;
  writingStyle: AiWritingStyle;
  suggestions: Array<{ text: string; rationale: string }>;
}> {
  const headers = await buildAiRequestHeaders('captions');
  const res = await fetch('/api/ai/captions', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse(res);
}
