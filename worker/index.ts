import {
  extractBearerTokenFromRequest,
  verifyFirebaseIdTokenWebCrypto,
  type VerifiedWorkerUser,
  type WorkerAuthEnv,
} from './firebaseJwt';
import { SOLO_STUDIO_OWNER_EMAIL } from '../src/lib/studioConfig';

interface FetcherBinding {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

export interface SoloWorkerEnv extends WorkerAuthEnv {
  ASSETS?: FetcherBinding;
  GEMINI_API_KEY?: string;
}

export type SoloTokenVerifier = (token: string) => Promise<VerifiedWorkerUser>;

const GEMINI_WORKER_MODEL = 'gemini-2.5-flash';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function readJsonBody<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === 'object') {
      return parsed as T;
    }
    return {} as T;
  } catch {
    return {} as T;
  }
}

async function callGeminiJson(apiKey: string, systemInstruction: string, userPrompt: string) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_WORKER_MODEL}:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.3,
        responseMimeType: 'application/json',
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  return JSON.parse(raw);
}

/**
 * Pure Web-Standards Cloudflare Worker router for LEQIR ALBUM Personal Solo Studio.
 * Zero global-scope side effects, zero subscription/commerce logic, zero Durable Objects.
 */
export async function handleSoloWorkerRequest(
  request: Request,
  env: SoloWorkerEnv,
  verifyToken?: SoloTokenVerifier
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  // Health check
  if (pathname === '/api/health' && method === 'GET') {
    return jsonResponse({
      ok: true,
      service: 'leqir-album',
      mode: 'personal-solo',
      runtime: 'cloudflare-workers',
    });
  }

  // AI status
  if (pathname === '/api/ai/status' && method === 'GET') {
    const configured = Boolean(env.GEMINI_API_KEY?.trim());
    return jsonResponse({
      ok: true,
      configured,
      model: GEMINI_WORKER_MODEL,
      capabilities: [
        'multimodal-photo-analysis',
        'auto-arrange',
        'layout-recommendations',
        'storytelling-chapters',
        'captions-en-ms',
      ],
    });
  }

  // AI Assistant endpoints (unlimited for solo studio owner)
  if (pathname.startsWith('/api/ai/') && method === 'POST') {
    const token = extractBearerTokenFromRequest(request);
    if (token) {
      const verifier: SoloTokenVerifier =
        verifyToken ?? ((rawToken) => verifyFirebaseIdTokenWebCrypto(rawToken, { env }));
      try {
        const verified = await verifier(token);
        if (verified.email.trim().toLowerCase() !== SOLO_STUDIO_OWNER_EMAIL) {
          return jsonResponse(
            {
              ok: false,
              code: 'STUDIO_OWNER_ONLY',
              error: 'This private LEQIR ALBUM studio is restricted to the studio owner.',
            },
            403
          );
        }
      } catch (err) {
        return jsonResponse(
          {
            ok: false,
            code: 'INVALID_TOKEN',
            error: err instanceof Error ? err.message : 'Invalid authentication session.',
          },
          401
        );
      }
    }

    const apiKey = env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return jsonResponse(
        {
          ok: false,
          code: 'GEMINI_NOT_CONFIGURED',
          error:
            'GEMINI_API_KEY is not set in Cloudflare Worker Secrets. Add GEMINI_API_KEY in Cloudflare → Settings → Variables and Secrets to enable AI features.',
        },
        503
      );
    }

    const action = pathname.slice('/api/ai/'.length);
    try {
      const body = await readJsonBody(request);
      const data = await callGeminiJson(
        apiKey,
        'You are the LEQIR ALBUM editorial photobook creative director. Return strictly valid JSON matching the requested schema.',
        `Action: ${action}\nInput JSON:\n${JSON.stringify(body).slice(0, 18000)}`
      );
      return jsonResponse({
        ok: true,
        model: GEMINI_WORKER_MODEL,
        ...(data && typeof data === 'object' ? (data as Record<string, unknown>) : { result: data }),
      });
    } catch (err) {
      return jsonResponse(
        {
          ok: false,
          code: 'AI_REQUEST_FAILED',
          error: err instanceof Error ? err.message : 'Unable to complete AI request.',
        },
        502
      );
    }
  }

  if (pathname.startsWith('/api/')) {
    return jsonResponse(
      { ok: false, code: 'NOT_FOUND', error: `API route not found: ${pathname}` },
      404
    );
  }

  if (env.ASSETS) {
    return env.ASSETS.fetch(request);
  }

  return new Response('Static assets binding not configured.', { status: 404 });
}

export default {
  async fetch(request: Request, env: SoloWorkerEnv): Promise<Response> {
    return handleSoloWorkerRequest(request, env);
  },
};
