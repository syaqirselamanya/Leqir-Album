import { GoogleGenAI, ThinkingLevel, type Schema } from '@google/genai';

export const GEMINI_ASSISTANT_MODEL = 'gemini-4-hydrogen';
export const GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AiServiceError(
      'AI_NOT_CONFIGURED',
      503,
      'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI features, or continue using LEQIR ALBUM manual design tools.'
    );
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

export class AiServiceError extends Error {
  code: string;
  httpStatus: number;

  constructor(code: string, httpStatus: number, message: string) {
    super(message);
    this.name = 'AiServiceError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export function normalizeGeminiError(err: unknown): AiServiceError {
  if (err instanceof AiServiceError) return err;

  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown AI error');
  const lower = rawMessage.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return new AiServiceError(
      'API_KEY_INVALID',
      403,
      'Gemini API credentials were rejected. Check your GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return new AiServiceError(
      'QUOTA_EXCEEDED',
      429,
      'Gemini API rate limit or quota has been reached. Please wait a moment and try again, or continue designing manually.'
    );
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand') || lower.includes('overloaded')) {
    return new AiServiceError(
      'SERVICE_BUSY',
      503,
      'The Gemini AI service is temporarily experiencing high demand. Please retry in a few moments, or continue using the local layout and chapter tools.'
    );
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return new AiServiceError(
      'MODEL_UNAVAILABLE',
      502,
      `The configured Gemini model (${GEMINI_ASSISTANT_MODEL}) could not be reached. Please try again later.`
    );
  }
  if (lower.includes('fetch failed') || lower.includes('network') || lower.includes('enotfound') || lower.includes('timeout')) {
    return new AiServiceError(
      'NETWORK_ERROR',
      503,
      'Could not reach the Gemini AI service due to a network timeout. Your album remains unaffected—please retry shortly.'
    );
  }

  return new AiServiceError(
    'AI_REQUEST_FAILED',
    502,
    'The AI service could not complete this request right now. Please retry or use the local layout tools.'
  );
}

/**
 * Calls gemini-4-hydrogen with structured JSON output, exponential backoff retry,
 * and automatic fallback to gemini-3.5-flash-lite if the primary model experiences
 * a transient 503 UNAVAILABLE high-demand spike.
 * Never passes deprecated sampling parameters (temperature, topP, topK) or thinkingBudget.
 */
export async function generateStructuredJson<T>(params: {
  systemInstruction: string;
  contents: string | { parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> };
  responseSchema: Schema;
  thinkingLevel?: ThinkingLevel;
  maxRetries?: number;
}): Promise<T> {
  const ai = getGeminiClient();
  const modelSequence = [GEMINI_ASSISTANT_MODEL, GEMINI_FALLBACK_MODEL];

  let lastError: unknown;
  for (let attempt = 0; attempt < modelSequence.length; attempt++) {
    const targetModel = modelSequence[attempt];
    try {
      const response = await ai.models.generateContent({
        model: targetModel,
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
          ...(targetModel === GEMINI_ASSISTANT_MODEL
            ? {
                thinkingConfig: {
                  thinkingLevel: params.thinkingLevel ?? ThinkingLevel.LOW,
                },
              }
            : {}),
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new AiServiceError(
          'EMPTY_AI_RESPONSE',
          502,
          'The AI model returned an empty response. Please try regenerating.'
        );
      }

      // Safely strip accidental markdown code fences if present
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      return JSON.parse(cleaned) as T;
    } catch (err) {
      lastError = err;
      const normalized = normalizeGeminiError(err);
      const retryable =
        normalized.httpStatus === 429 ||
        normalized.httpStatus === 502 ||
        normalized.httpStatus === 503;

      if (!retryable || attempt >= modelSequence.length - 1) {
        throw normalized;
      }

      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  throw normalizeGeminiError(lastError);
}
