import test from 'node:test';
import assert from 'node:assert/strict';
import firebaseAppletConfig from '../firebase-applet-config.json';
import { SOLO_STUDIO_OWNER_EMAIL } from '../src/lib/studioConfig';
import { verifyFirebaseIdTokenWebCrypto } from './firebaseJwt';
import { handleSoloWorkerRequest, type SoloWorkerEnv } from './index';

const PROJECT_ID = (firebaseAppletConfig as { projectId: string }).projectId;
const TEST_KID = 'solo-rs256-key-1';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function encodeJsonBase64Url(obj: unknown): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(obj)));
}

async function createTestKeyPair() {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );

  const publicJwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey & {
    kid?: string;
    alg?: string;
    use?: string;
  };
  publicJwk.kid = TEST_KID;
  publicJwk.alg = 'RS256';
  publicJwk.use = 'sig';

  return {
    privateKey: pair.privateKey,
    jwkByKid: { [TEST_KID]: publicJwk },
  };
}

async function signTestFirebaseJwt(
  privateKey: CryptoKey,
  payloadOverrides: Record<string, unknown>
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT', kid: TEST_KID };
  const payload = {
    aud: PROJECT_ID,
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    sub: 'uid-solo-owner',
    iat: nowSec - 10,
    exp: nowSec + 3600,
    email: SOLO_STUDIO_OWNER_EMAIL,
    email_verified: true,
    name: 'Syaqir',
    ...payloadOverrides,
  };
  const headerB64 = encodeJsonBase64Url(header);
  const payloadB64 = encodeJsonBase64Url(payload);
  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const sigBuf = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, signingInput);
  return `${headerB64}.${payloadB64}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

test('Solo Worker verifies RS256 owner JWT, rejects other emails, serves health & AI status, and proxies static assets', async () => {
  const { privateKey, jwkByKid } = await createTestKeyPair();
  const env: SoloWorkerEnv = {
    ASSETS: {
      fetch: async (input) => {
        const reqUrl = typeof input === 'string' ? input : input.url;
        return new Response(`<html>SPA:${new URL(reqUrl).pathname}</html>`, {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      },
    },
  };

  const verifier = (token: string) =>
    verifyFirebaseIdTokenWebCrypto(token, { env, jwkByKidOverride: jwkByKid });

  // 1. Health endpoint
  const healthRes = await handleSoloWorkerRequest(
    new Request('https://leqir.leqirstudio.workers.dev/api/health'),
    env,
    verifier
  );
  assert.equal(healthRes.status, 200);
  const healthJson = (await healthRes.json()) as Record<string, unknown>;
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.mode, 'personal-solo');
  assert.equal(healthJson.runtime, 'cloudflare-workers');

  // 2. AI status reports configured: false when GEMINI_API_KEY is unset
  const aiStatusRes = await handleSoloWorkerRequest(
    new Request('https://leqir.leqirstudio.workers.dev/api/ai/status'),
    env,
    verifier
  );
  assert.equal(aiStatusRes.status, 200);
  const aiStatusJson = (await aiStatusRes.json()) as Record<string, unknown>;
  assert.equal(aiStatusJson.configured, false);

  // 3. Non-owner email is rejected with 403 on POST /api/ai/*
  const strangerJwt = await signTestFirebaseJwt(privateKey, {
    sub: 'uid-stranger',
    email: 'stranger@example.com',
  });
  const blockedRes = await handleSoloWorkerRequest(
    new Request('https://leqir.leqirstudio.workers.dev/api/ai/captions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${strangerJwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ albumTitle: 'Test' }),
    }),
    env,
    verifier
  );
  assert.equal(blockedRes.status, 403);

  // 4. Solo owner passes auth check (reaches 503 GEMINI_NOT_CONFIGURED when key is unset)
  const ownerJwt = await signTestFirebaseJwt(privateKey, {
    sub: 'uid-owner',
    email: SOLO_STUDIO_OWNER_EMAIL,
  });
  const ownerAiRes = await handleSoloWorkerRequest(
    new Request('https://leqir.leqirstudio.workers.dev/api/ai/captions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerJwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ albumTitle: 'Test' }),
    }),
    env,
    verifier
  );
  assert.equal(ownerAiRes.status, 503);
  const ownerAiJson = (await ownerAiRes.json()) as Record<string, unknown>;
  assert.equal(ownerAiJson.code, 'GEMINI_NOT_CONFIGURED');

  // 5. Non-API routes pass through to Cloudflare Static Assets SPA
  const spaRes = await handleSoloWorkerRequest(
    new Request('https://leqir.leqirstudio.workers.dev/dashboard'),
    env,
    verifier
  );
  assert.equal(spaRes.status, 200);
  assert.equal(await spaRes.text(), '<html>SPA:/dashboard</html>');
});
