import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import { ThinkingLevel, Type } from '@google/genai';
import type { AiCreditActionType } from '../src/types/commerce';
import {
  AiServiceError,
  GEMINI_ASSISTANT_MODEL,
  generateStructuredJson,
  isGeminiConfigured,
  normalizeGeminiError,
} from './aiClient';
import { commerceStore } from './commerceStore';
import { createAuthMiddleware } from './firebaseTokenVerifier';
import { createRateLimiter } from './rateLimiter';

export const aiRouter = Router();

const { optionalFirebaseAuth } = createAuthMiddleware(
  () => commerceStore.getAdminUids(),
  () => commerceStore.getOwnerUids()
);

// Apply optional Firebase auth & sliding-window rate limiting to all AI endpoints
aiRouter.use(optionalFirebaseAuth);
aiRouter.use(
  createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    keyPrefix: 'ai_assistant',
  })
);

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_PHOTOS_PER_VISION_BATCH = 16;
const MAX_BASE64_IMAGE_CHARS = 750_000; // ~550 KB per downscaled 512px thumbnail

// Bounded in-memory server-side analysis cache keyed by asset signature to avoid repeat model calls
const serverVisionCache = new Map<string, Record<string, unknown>>();
const MAX_CACHE_ENTRIES = 250;

function setCacheEntry(key: string, value: Record<string, unknown>) {
  if (serverVisionCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = serverVisionCache.keys().next().value;
    if (oldest) serverVisionCache.delete(oldest);
  }
  serverVisionCache.set(key, value);
}

function safeStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sendAiError(res: Response, err: unknown) {
  const normalized = normalizeGeminiError(err);
  res.status(normalized.httpStatus).json({
    ok: false,
    code: normalized.code,
    error: normalized.message,
  });
}

/**
 * Reserves AI credits for authenticated users before invoking Gemini, commits on success,
 * and AUTOMATICALLY REFUNDS if Gemini fails or throws. Uses X-Idempotency-Key to block duplicate deductions.
 * Unauthenticated /editor/demo exploration remains rate-limited so demo previews stay functional.
 */
async function executeWithAiCredits<T>(
  req: Request,
  action: AiCreditActionType,
  fn: () => Promise<T>
): Promise<{ result: T; creditMeta: { cost: number; remaining: number | null } }> {
  const auth = req.authUser;
  if (!auth) {
    const result = await fn();
    return { result, creditMeta: { cost: 0, remaining: null } };
  }

  commerceStore.ensureUserInitialized({
    uid: auth.uid,
    email: auth.email,
    displayName: auth.displayName,
  });

  const rawKey = req.headers['x-idempotency-key'];
  const idempotencyKey =
    typeof rawKey === 'string' && rawKey.trim()
      ? rawKey.trim().slice(0, 128)
      : `ai_${action}_${crypto.randomBytes(8).toString('hex')}`;

  const reservation = commerceStore.reserveAiCredits({
    uid: auth.uid,
    action,
    idempotencyKey,
  });

  if (!reservation.allowed) {
    throw new AiServiceError(
      reservation.quotaError?.code || 'AI_CREDITS_INSUFFICIENT',
      402,
      reservation.quotaError?.message ||
        'Insufficient AI Assistant credits. Please upgrade your plan or top up an AI Credits pack.'
    );
  }

  try {
    const result = await fn();
    if (reservation.reservationId) {
      commerceStore.commitAiCredits(auth.uid, reservation.reservationId);
    }
    return {
      result,
      creditMeta: {
        cost: reservation.cost,
        remaining: commerceStore.getVerifiedEntitlements(auth.uid).aiCreditsRemaining,
      },
    };
  } catch (err) {
    if (reservation.reservationId) {
      const reason = err instanceof Error ? err.message : 'AI request failed';
      commerceStore.refundAiCredits(auth.uid, reservation.reservationId, reason);
    }
    throw err;
  }
}

// ============================================================================
// GET /api/ai/status — Service readiness (never exposes API keys)
// ============================================================================
aiRouter.get('/status', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    configured: isGeminiConfigured(),
    model: GEMINI_ASSISTANT_MODEL,
    capabilities: [
      'multimodal-photo-analysis',
      'auto-arrange',
      'layout-recommendations',
      'storytelling-chapters',
      'captions-en-ms',
    ],
  });
});

// ============================================================================
// POST /api/ai/analyze-photos — Multimodal Gemini Vision Photo Selection
// ============================================================================
interface AnalyzePhotoInput {
  assetId: string;
  cacheKey?: string;
  fileName: string;
  widthPx: number;
  heightPx: number;
  orientation: string;
  capturedAt?: string | null;
  tags?: string[];
  duplicateGroupId?: string | null;
  imageBase64?: string;
  mimeType?: string;
}

aiRouter.post('/analyze-photos', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      albumContext?: {
        title?: string;
        category?: string;
        dimensionsLabel?: string;
        targetDpi?: number;
      };
      photos?: AnalyzePhotoInput[];
      forceRefresh?: boolean;
    };

    if (!Array.isArray(body.photos) || body.photos.length === 0) {
      throw new AiServiceError('INVALID_INPUT', 400, 'Select at least one photograph to analyze.');
    }
    if (body.photos.length > MAX_PHOTOS_PER_VISION_BATCH) {
      throw new AiServiceError(
        'BATCH_TOO_LARGE',
        400,
        `Analyze up to ${MAX_PHOTOS_PER_VISION_BATCH} photographs per batch for fast, reliable results.`
      );
    }

    const cachedResults: Record<string, unknown>[] = [];
    const uncachedPhotos: AnalyzePhotoInput[] = [];

    for (const p of body.photos) {
      const assetId = safeStr(p.assetId, 128);
      if (!assetId) continue;

      if (p.imageBase64) {
        if (!p.mimeType || !ALLOWED_IMAGE_MIME.has(p.mimeType)) {
          throw new AiServiceError(
            'INVALID_MIME',
            400,
            `Unsupported image MIME type for "${safeStr(p.fileName, 80)}". Only JPEG, PNG, and WebP are supported.`
          );
        }
        if (p.imageBase64.length > MAX_BASE64_IMAGE_CHARS) {
          throw new AiServiceError(
            'IMAGE_PAYLOAD_TOO_LARGE',
            413,
            `Thumbnail payload for "${safeStr(p.fileName, 80)}" exceeds maximum size.`
          );
        }
      }

      const key = safeStr(p.cacheKey, 160);
      if (!body.forceRefresh && key && serverVisionCache.has(key)) {
        cachedResults.push(serverVisionCache.get(key)!);
      } else {
        uncachedPhotos.push({ ...p, assetId });
      }
    }

    if (uncachedPhotos.length === 0) {
      res.json({
        ok: true,
        model: GEMINI_ASSISTANT_MODEL,
        cachedCount: cachedResults.length,
        freshCount: 0,
        results: cachedResults,
      });
      return;
    }

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

    const albumTitle = safeStr(body.albumContext?.title, 120) || 'Photo Book';
    const albumCategory = safeStr(body.albumContext?.category, 40) || 'General';
    const dimsLabel = safeStr(body.albumContext?.dimensionsLabel, 60) || '12x8 in';

    parts.push({
      text: [
        `Analyze the following ${uncachedPhotos.length} explicitly user-selected photographs for a luxury editorial photobook.`,
        `Album context: Title="${albumTitle}", Category="${albumCategory}", Format="${dimsLabel}".`,
        `For each photograph, inspect the actual visual image provided (if attached) alongside its resolution and metadata.`,
        `Evaluate:`,
        `1. Visual sharpness and technical quality ("sharp", "soft", "blurry", or "low-resolution" if pixel dimensions are too small for print).`,
        `2. Hero image suitability (isHeroCandidate: true for strongest focal composition, lighting, emotion, and technical clarity; heroScore 1-100).`,
        `3. Visual category (e.g., "Portrait", "Couple Portrait", "Candid Moment", "Detail & Still Life", "Architecture & Venue", "Landscape & Travel", "Family Group", "Editorial Spread").`,
        `4. Recommended album chapter (e.g., "Opening", "Preparation", "Ceremony", "Portrait Session", "Family", "Reception", "Closing", or another fitting editorial chapter).`,
        `5. Visually similar group label (visualGroupId like "scene-1", "scene-2", or empty string if unique) when two or more provided photos depict nearly identical poses/framing/scenes.`,
        `6. Concise, honest recommendation ("recommended", "hero", "review-quality", or "alternate-similar") and a brief editorial visualSummary + rationale.`,
        `CRITICAL HONESTY RULE: Never invent people's names, dates, cities, or unverified event facts. Describe only what is genuinely visible in the image.`,
      ].join('\n'),
    });

    for (let i = 0; i < uncachedPhotos.length; i++) {
      const photo = uncachedPhotos[i];
      parts.push({
        text: `PHOTO_${i + 1}: assetId="${photo.assetId}", fileName="${safeStr(photo.fileName, 140)}", resolution="${Math.round(Number(photo.widthPx) || 0)}x${Math.round(Number(photo.heightPx) || 0)}px", orientation="${safeStr(photo.orientation, 20)}", capturedAt="${safeStr(photo.capturedAt, 40) || 'unknown'}", exactDuplicateCluster="${safeStr(photo.duplicateGroupId, 60) || 'none'}", hasImagePixels=${Boolean(photo.imageBase64)}`,
      });
      if (photo.imageBase64 && photo.mimeType) {
        parts.push({
          inlineData: {
            mimeType: photo.mimeType,
            data: photo.imageBase64,
          },
        });
      }
    }

    const { result: parsed, creditMeta } = await executeWithAiCredits(
      req,
      'analyze-photos',
      () =>
        generateStructuredJson<{
      photos: Array<{
        assetId: string;
        qualityAssessment: 'sharp' | 'soft' | 'blurry' | 'low-resolution';
        qualityScore: number;
        isHeroCandidate: boolean;
        heroScore: number;
        visualCategory: string;
        suggestedChapter: string;
        visualGroupId: string;
        recommendation: 'hero' | 'recommended' | 'alternate-similar' | 'review-quality';
        visualSummary: string;
        rationale: string;
      }>;
    }>({
      systemInstruction:
        'You are a senior luxury photobook art director and photo editor for LEQIR ALBUM. Return strictly valid JSON matching the schema. Base every assessment strictly on the provided pixels and technical resolution metadata. Never invent names, locations, or dates.',
      contents: { parts },
      thinkingLevel: ThinkingLevel.LOW,
      responseSchema: {
        type: Type.OBJECT,
        required: ['photos'],
        properties: {
          photos: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: [
                'assetId',
                'qualityAssessment',
                'qualityScore',
                'isHeroCandidate',
                'heroScore',
                'visualCategory',
                'suggestedChapter',
                'visualGroupId',
                'recommendation',
                'visualSummary',
                'rationale',
              ],
              properties: {
                assetId: { type: Type.STRING },
                qualityAssessment: {
                  type: Type.STRING,
                  enum: ['sharp', 'soft', 'blurry', 'low-resolution'],
                },
                qualityScore: { type: Type.INTEGER },
                isHeroCandidate: { type: Type.BOOLEAN },
                heroScore: { type: Type.INTEGER },
                visualCategory: { type: Type.STRING },
                suggestedChapter: { type: Type.STRING },
                visualGroupId: { type: Type.STRING },
                recommendation: {
                  type: Type.STRING,
                  enum: ['hero', 'recommended', 'alternate-similar', 'review-quality'],
                },
                visualSummary: { type: Type.STRING },
                rationale: { type: Type.STRING },
              },
            },
          },
        },
      },
    }));

    const nowIso = new Date().toISOString();
    const freshMapped = (parsed.photos || []).map((item) => {
      const input = uncachedPhotos.find((u) => u.assetId === item.assetId);
      const record = {
        ...item,
        qualityScore: Math.max(1, Math.min(100, Math.round(item.qualityScore || 75))),
        heroScore: Math.max(1, Math.min(100, Math.round(item.heroScore || 60))),
        analyzedAt: nowIso,
        source: input?.imageBase64 ? 'gemini-vision' : 'gemini-metadata',
      };
      if (input?.cacheKey) {
        setCacheEntry(safeStr(input.cacheKey, 160), record);
      }
      return record;
    });

    res.json({
      ok: true,
      model: GEMINI_ASSISTANT_MODEL,
      cachedCount: cachedResults.length,
      freshCount: freshMapped.length,
      creditsUsed: creditMeta.cost,
      creditsRemaining: creditMeta.remaining,
      results: [...cachedResults, ...freshMapped],
    });
  } catch (err) {
    sendAiError(res, err);
  }
});

// ============================================================================
// POST /api/ai/auto-arrange — Gemini-Guided Editorial Page Sequencing
// ============================================================================
aiRouter.post('/auto-arrange', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      albumContext?: {
        title?: string;
        category?: string;
        orientation?: string;
        dimensionsLabel?: string;
      };
      style?: string;
      imagesPerPage?: 'auto' | number;
      photos?: Array<{
        assetId: string;
        fileName: string;
        orientation: string;
        aspectRatio: number;
        widthPx: number;
        heightPx: number;
        capturedAt?: string | null;
        visualCategory?: string;
        suggestedChapter?: string;
        isHeroCandidate?: boolean;
        visualSummary?: string;
      }>;
      availablePresets?: Array<{
        id: string;
        name: string;
        group: string;
        imageSlotCount: number;
        slotOrientations: string[];
      }>;
    };

    if (!Array.isArray(body.photos) || body.photos.length === 0) {
      throw new AiServiceError('INVALID_INPUT', 400, 'Select at least one photograph for Auto Arrange.');
    }
    if (!Array.isArray(body.availablePresets) || body.availablePresets.length === 0) {
      throw new AiServiceError('INVALID_INPUT', 400, 'Layout preset catalog is required.');
    }

    const style = safeStr(body.style, 32) || 'Editorial';
    const density = body.imagesPerPage ?? 'auto';
    const validPresetIds = new Set(body.availablePresets.map((p) => p.id));
    const validAssetIds = new Set(body.photos.map((p) => p.assetId));

    const prompt = [
      `Design a cohesive photobook interior page arrangement using ONLY the provided assetIds and ONLY the provided presetIds.`,
      `Album: Title="${safeStr(body.albumContext?.title, 120)}", Category="${safeStr(body.albumContext?.category, 40)}", PageOrientation="${safeStr(body.albumContext?.orientation, 20)}", Format="${safeStr(body.albumContext?.dimensionsLabel, 60)}".`,
      `Selected Album Style: ${style}.`,
      `Desired images per page: ${density === 'auto' ? 'AI Recommended (vary visual rhythm naturally between hero 1-image plates and balanced 2-3 image spreads; avoid overcrowding)' : `${density} images per page where possible`}.`,
      `Rules:`,
      `- Every input assetId should be placed once (unless too many; prioritize visual balance and never duplicate an assetId across pages).`,
      `- Match portrait images to portrait slots and landscape images to landscape slots to prevent awkward cropping.`,
      `- Place hero candidates in prominent single-image or focal slots.`,
      `- Respect visual pacing: alternate denser groupings with breathing room.`,
      `- Never invent dates, names, locations, or events in page titles.`,
      ``,
      `AVAILABLE LAYOUT PRESETS:`,
      JSON.stringify(body.availablePresets.slice(0, 30)),
      ``,
      `SELECTED PHOTOGRAPHS (${body.photos.length}):`,
      JSON.stringify(body.photos.slice(0, 60)),
    ].join('\n');

    const { result: parsed, creditMeta } = await executeWithAiCredits(
      req,
      'auto-arrange',
      () =>
        generateStructuredJson<{
      editorialSummary: string;
      pacingNotes: string;
      pages: Array<{
        pageTitle: string;
        chapterLabel: string;
        presetId: string;
        assetIds: string[];
        rationale: string;
      }>;
    }>({
      systemInstruction:
        'You are a luxury photobook layout director for LEQIR ALBUM. Return strictly valid JSON using ONLY exact presetId and assetId values from the prompt.',
      contents: prompt,
      thinkingLevel: ThinkingLevel.LOW,
      responseSchema: {
        type: Type.OBJECT,
        required: ['editorialSummary', 'pacingNotes', 'pages'],
        properties: {
          editorialSummary: { type: Type.STRING },
          pacingNotes: { type: Type.STRING },
          pages: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['pageTitle', 'chapterLabel', 'presetId', 'assetIds', 'rationale'],
              properties: {
                pageTitle: { type: Type.STRING },
                chapterLabel: { type: Type.STRING },
                presetId: { type: Type.STRING },
                assetIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                rationale: { type: Type.STRING },
              },
            },
          },
        },
      },
    }));

    // Sanitize IDs strictly against provided lists
    const sanitizedPages = (parsed.pages || [])
      .map((p) => ({
        pageTitle: safeStr(p.pageTitle, 80) || 'Editorial Page',
        chapterLabel: safeStr(p.chapterLabel, 60) || '',
        presetId: validPresetIds.has(p.presetId) ? p.presetId : body.availablePresets![0].id,
        assetIds: (p.assetIds || []).filter((id) => validAssetIds.has(id)),
        rationale: safeStr(p.rationale, 240),
      }))
      .filter((p) => p.assetIds.length > 0);

    res.json({
      ok: true,
      model: GEMINI_ASSISTANT_MODEL,
      creditsUsed: creditMeta.cost,
      creditsRemaining: creditMeta.remaining,
      editorialSummary: safeStr(parsed.editorialSummary, 360),
      pacingNotes: safeStr(parsed.pacingNotes, 360),
      pages: sanitizedPages,
    });
  } catch (err) {
    sendAiError(res, err);
  }
});

// ============================================================================
// POST /api/ai/layout-recommend — Contextual Gemini Ranking of Phase 3 Presets
// ============================================================================
aiRouter.post('/layout-recommend', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      albumStyle?: string;
      pageOrientation?: string;
      imageSummary?: Array<{ orientation: string; aspectRatio: number; resolutionLabel: string }>;
      candidates?: Array<{
        presetId: string;
        name: string;
        group: string;
        imageSlotCount: number;
        deterministicScore: number;
        description: string;
      }>;
    };

    if (!Array.isArray(body.candidates) || body.candidates.length === 0) {
      throw new AiServiceError('INVALID_INPUT', 400, 'Candidate layout presets are required.');
    }

    const candidates = body.candidates;
    const validIds = new Set(candidates.map((c) => c.presetId));
    const { result: parsed, creditMeta } = await executeWithAiCredits(
      req,
      'layout-recommend',
      () =>
        generateStructuredJson<{
      recommendations: Array<{
        presetId: string;
        editorialScore: number;
        rationale: string;
        bestForTag: string;
      }>;
    }>({
      systemInstruction:
        'You are an editorial photobook layout curator for LEQIR ALBUM. Rank the candidate Phase 3 layout presets based on image count, orientation match, visual balance, and album style. Use ONLY candidate presetIds provided.',
      contents: [
        `Album style: ${safeStr(body.albumStyle, 32) || 'Editorial'}, Page orientation: ${safeStr(body.pageOrientation, 20) || 'landscape'}.`,
        `Images to place (${body.imageSummary?.length || 0}): ${JSON.stringify((body.imageSummary || []).slice(0, 12))}`,
        `Candidate presets: ${JSON.stringify(candidates.slice(0, 10))}`,
        `Return the top 5 ranked presets with concise editorial rationale explaining why each layout fits these specific images and avoids awkward cropping.`,
      ].join('\n'),
      thinkingLevel: ThinkingLevel.LOW,
      responseSchema: {
        type: Type.OBJECT,
        required: ['recommendations'],
        properties: {
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['presetId', 'editorialScore', 'rationale', 'bestForTag'],
              properties: {
                presetId: { type: Type.STRING },
                editorialScore: { type: Type.INTEGER },
                rationale: { type: Type.STRING },
                bestForTag: { type: Type.STRING },
              },
            },
          },
        },
      },
    }));

    res.json({
      ok: true,
      model: GEMINI_ASSISTANT_MODEL,
      creditsUsed: creditMeta.cost,
      creditsRemaining: creditMeta.remaining,
      recommendations: (parsed.recommendations || [])
        .filter((r) => validIds.has(r.presetId))
        .map((r) => ({
          presetId: r.presetId,
          editorialScore: Math.max(1, Math.min(100, Math.round(r.editorialScore || 80))),
          rationale: safeStr(r.rationale, 240),
          bestForTag: safeStr(r.bestForTag, 48),
        })),
    });
  } catch (err) {
    sendAiError(res, err);
  }
});

// ============================================================================
// POST /api/ai/storytelling — Narrative Chapter Sequence & Visual Rhythm
// ============================================================================
aiRouter.post('/storytelling', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      albumTitle?: string;
      albumCategory?: string;
      userContext?: string;
      preferredChapters?: string[];
      useChronologicalOrder?: boolean;
      photos?: Array<{
        assetId: string;
        fileName: string;
        orientation: string;
        capturedAt?: string | null;
        visualCategory?: string;
        suggestedChapter?: string;
        isHeroCandidate?: boolean;
        visualSummary?: string;
      }>;
    };

    if (!Array.isArray(body.photos) || body.photos.length === 0) {
      throw new AiServiceError('INVALID_INPUT', 400, 'Select photographs before building a story structure.');
    }

    const storyPhotos = body.photos;
    const validAssetIds = new Set(storyPhotos.map((p) => p.assetId));
    const hasDates = storyPhotos.some((p) => Boolean(p.capturedAt));

    const { result: parsed, creditMeta } = await executeWithAiCredits(
      req,
      'storytelling',
      () =>
        generateStructuredJson<{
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
    }>({
      systemInstruction: [
        'You are a documentary & editorial photobook storytelling director for LEQIR ALBUM.',
        'STRICT INTEGRITY RULE: NEVER invent dates, people names, venues, cities, or unprovided event details.',
        'If photo context or dates are insufficient to determine an exact chronology or event name, explain honestly in missingContextPrompt what context the user can provide or arrange manually.',
      ].join(' '),
      contents: [
        `Album title: "${safeStr(body.albumTitle, 120)}", Category: "${safeStr(body.albumCategory, 40)}".`,
        `User-provided factual context: "${safeStr(body.userContext, 400) || '(none provided)'}".`,
        `User's custom/preferred chapters: ${JSON.stringify((body.preferredChapters || []).slice(0, 15))}.`,
        `Chronological preference: ${body.useChronologicalOrder ? 'Yes, preserve chronological sequence where reliable capturedAt timestamps exist' : 'Editorial visual flow'}.`,
        `Reliable EXIF dates present: ${hasDates ? 'Yes (partial or full)' : 'No EXIF capture dates available'}.`,
        `Photographs (${storyPhotos.length}): ${JSON.stringify(storyPhotos.slice(0, 60))}`,
        `Group these assetIds into ordered editorial chapters, choose a heroAssetId for each chapter, and suggest opening/closing visual pacing.`,
      ].join('\n'),
      thinkingLevel: ThinkingLevel.LOW,
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'narrativeArc',
          'openingSuggestion',
          'closingSuggestion',
          'missingContextPrompt',
          'chapters',
        ],
        properties: {
          narrativeArc: { type: Type.STRING },
          openingSuggestion: { type: Type.STRING },
          closingSuggestion: { type: Type.STRING },
          missingContextPrompt: { type: Type.STRING },
          chapters: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['title', 'assetIds', 'heroAssetId', 'pacingNote'],
              properties: {
                title: { type: Type.STRING },
                assetIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                heroAssetId: { type: Type.STRING },
                pacingNote: { type: Type.STRING },
              },
            },
          },
        },
      },
    }));

    const sanitizedChapters = (parsed.chapters || [])
      .map((ch) => {
        const filteredIds = (ch.assetIds || []).filter((id) => validAssetIds.has(id));
        return {
          title: safeStr(ch.title, 80) || 'Chapter',
          assetIds: filteredIds,
          heroAssetId: validAssetIds.has(ch.heroAssetId) ? ch.heroAssetId : (filteredIds[0] || ''),
          pacingNote: safeStr(ch.pacingNote, 240),
        };
      })
      .filter((ch) => ch.assetIds.length > 0);

    res.json({
      ok: true,
      model: GEMINI_ASSISTANT_MODEL,
      creditsUsed: creditMeta.cost,
      creditsRemaining: creditMeta.remaining,
      narrativeArc: safeStr(parsed.narrativeArc, 400),
      openingSuggestion: safeStr(parsed.openingSuggestion, 260),
      closingSuggestion: safeStr(parsed.closingSuggestion, 260),
      missingContextPrompt: safeStr(parsed.missingContextPrompt, 300),
      chapters: sanitizedChapters,
    });
  } catch (err) {
    sendAiError(res, err);
  }
});

// ============================================================================
// POST /api/ai/captions — Editorial Caption Generator (English & Bahasa Melayu)
// ============================================================================
aiRouter.post('/captions', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      target?: string;
      writingStyle?: string;
      language?: 'en' | 'ms';
      albumTitle?: string;
      albumCategory?: string;
      pageName?: string;
      userContext?: string;
      visualSummaries?: string[];
      existingText?: string;
      variationSeed?: number;
    };

    const target = safeStr(body.target, 32) || 'image-caption';
    const writingStyle = safeStr(body.writingStyle, 32) || 'Editorial';
    const language = body.language === 'ms' ? 'ms' : 'en';
    const langLabel = language === 'ms' ? 'Bahasa Melayu (natural, refined editorial Malay)' : 'English';

    const { result: parsed, creditMeta } = await executeWithAiCredits(
      req,
      'captions',
      () =>
        generateStructuredJson<{
      suggestions: Array<{
        text: string;
        rationale: string;
      }>;
    }>({
      systemInstruction: [
        `You are an editorial photobook copywriter for LEQIR ALBUM writing in ${langLabel}.`,
        'Return 4 distinct, publication-grade options matching the requested target type and writing style.',
        'STRICT GROUNDING RULE: NEVER invent names, dates, years, venues, cities, or specific events unless the user explicitly supplied them in userContext or albumTitle.',
        'Avoid clichés, hashtags, emojis, or exclamation marks. Keep copy refined, concise, and ready for print typography.',
      ].join(' '),
      contents: [
        `Target element: ${target}`,
        `Writing style: ${writingStyle}`,
        `Language: ${langLabel}`,
        `Album title: "${safeStr(body.albumTitle, 120)}"`,
        `Album category: "${safeStr(body.albumCategory, 40)}"`,
        `Active page: "${safeStr(body.pageName, 80)}"`,
        `User-provided factual context: "${safeStr(body.userContext, 400) || '(none provided)'}"`,
        `Visual descriptions of photos on this page: ${JSON.stringify((body.visualSummaries || []).slice(0, 6))}`,
        `Existing text (if revising): "${safeStr(body.existingText, 240)}"`,
        `Variation index: ${Number(body.variationSeed) || 1}`,
      ].join('\n'),
      thinkingLevel: ThinkingLevel.LOW,
      responseSchema: {
        type: Type.OBJECT,
        required: ['suggestions'],
        properties: {
          suggestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['text', 'rationale'],
              properties: {
                text: { type: Type.STRING },
                rationale: { type: Type.STRING },
              },
            },
          },
        },
      },
    }));

    res.json({
      ok: true,
      model: GEMINI_ASSISTANT_MODEL,
      creditsUsed: creditMeta.cost,
      creditsRemaining: creditMeta.remaining,
      language,
      target,
      writingStyle,
      suggestions: (parsed.suggestions || []).slice(0, 5).map((s) => ({
        text: safeStr(s.text, 280),
        rationale: safeStr(s.rationale, 180),
      })),
    });
  } catch (err) {
    sendAiError(res, err);
  }
});
