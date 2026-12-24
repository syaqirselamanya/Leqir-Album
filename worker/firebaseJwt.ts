import firebaseAppletConfig from '../firebase-applet-config.json';
import { BOOTSTRAPPED_OWNER_EMAIL } from '../src/features/commerce/planDefaults';
import type { PlatformRole } from '../src/types/commerce';

const GOOGLE_FIREBASE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

export interface VerifiedWorkerUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  role: PlatformRole;
  isOwner: boolean;
  isAdmin: boolean;
}

export interface WorkerAuthEnv {
  FIREBASE_PROJECT_ID?: string;
  OWNER_EMAILS?: string;
  OWNER_UIDS?: string;
}

interface JwkKey extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

interface JwkCacheEntry {
  keysByKid: Record<string, JwkKey>;
  expiresAtMs: number;
}

let jwkCache: JwkCacheEntry | null = null;

function base64UrlToUint8Array(segment: string): Uint8Array<ArrayBuffer> {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const binary = atob(normalized + '='.repeat(padLen));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const bytes = base64UrlToUint8Array(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as T;
}

function getFirebaseProjectId(env?: WorkerAuthEnv): string {
  const envId = env?.FIREBASE_PROJECT_ID?.trim();
  if (envId) return envId;
  return (firebaseAppletConfig as { projectId?: string }).projectId?.trim() || '';
}

function parseCsvSet(raw?: string, lowercase = false): Set<string> {
  const set = new Set<string>();
  if (!raw) return set;
  for (const part of raw.split(',')) {
    const clean = lowercase ? part.trim().toLowerCase() : part.trim();
    if (clean) set.add(clean);
  }
  return set;
}

export function resolveWorkerPlatformRole(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  claims?: { role?: unknown; owner?: unknown; admin?: unknown };
  env?: WorkerAuthEnv;
  extraOwnerUids?: Set<string>;
  extraAdminUids?: Set<string>;
}): { role: PlatformRole; isOwner: boolean; isAdmin: boolean } {
  const cleanEmail = params.email.trim().toLowerCase();
  const configuredOwnerEmails = parseCsvSet(params.env?.OWNER_EMAILS, true);
  configuredOwnerEmails.add(BOOTSTRAPPED_OWNER_EMAIL.toLowerCase());
  const configuredOwnerUids = parseCsvSet(params.env?.OWNER_UIDS, false);

  const hasOwnerClaim = params.claims?.owner === true || params.claims?.role === 'owner';
  const isOwnerByEmail = params.emailVerified && configuredOwnerEmails.has(cleanEmail);
  const isOwnerByUid =
    configuredOwnerUids.has(params.uid) || Boolean(params.extraOwnerUids?.has(params.uid));

  const isOwner = hasOwnerClaim || isOwnerByEmail || isOwnerByUid;
  const hasAdminClaim = params.claims?.admin === true || params.claims?.role === 'admin';
  const isListedAdmin = Boolean(params.extraAdminUids?.has(params.uid));
  const isAdmin = isOwner || hasAdminClaim || isListedAdmin;
  const role: PlatformRole = isOwner ? 'owner' : isAdmin ? 'admin' : 'user';
  return { role, isOwner, isAdmin };
}

async function fetchGoogleFirebaseJwks(forceRefresh = false): Promise<Record<string, JwkKey>> {
  const now = Date.now();
  if (!forceRefresh && jwkCache && jwkCache.expiresAtMs > now) {
    return jwkCache.keysByKid;
  }

  const res = await fetch(GOOGLE_FIREBASE_JWK_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Firebase public JWK verification keys (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { keys?: JwkKey[] };
  const keysByKid: Record<string, JwkKey> = {};
  for (const key of data.keys ?? []) {
    if (key.kid) keysByKid[key.kid] = key;
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, parseInt(maxAgeMatch[1], 10)) : 3600;

  jwkCache = {
    keysByKid,
    expiresAtMs: now + maxAgeSec * 1000,
  };
  return keysByKid;
}

export function extractBearerTokenFromRequest(request: Request): string | null {
  const header = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Cryptographically verifies a Firebase Auth RS256 ID token using pure Web Crypto (`crypto.subtle`)
 * and Google's official Firebase JWK keys. Works natively on Cloudflare Workers and Node 22+.
 */
export async function verifyFirebaseIdTokenWebCrypto(
  idToken: string,
  options?: {
    env?: WorkerAuthEnv;
    extraAdminUids?: Set<string>;
    extraOwnerUids?: Set<string>;
    jwkByKidOverride?: Record<string, JwkKey>;
    nowSecOverride?: number;
  }
): Promise<VerifiedWorkerUser> {
  const projectId = getFirebaseProjectId(options?.env);
  if (!projectId) {
    throw new Error('Firebase project configuration is missing on Worker.');
  }

  const segments = idToken.split('.');
  if (segments.length !== 3) {
    throw new Error('Malformed authentication token.');
  }

  const [headerB64, payloadB64, signatureB64] = segments;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token signing algorithm.');
  }

  let jwk: JwkKey | undefined;
  if (options?.jwkByKidOverride) {
    jwk = options.jwkByKidOverride[header.kid];
  } else {
    let keys = await fetchGoogleFirebaseJwks(false);
    jwk = keys[header.kid];
    if (!jwk) {
      keys = await fetchGoogleFirebaseJwks(true);
      jwk = keys[header.kid];
    }
  }

  if (!jwk) {
    throw new Error('Unknown Firebase signing key.');
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signatureBytes = base64UrlToUint8Array(signatureB64);

  const isSignatureValid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signatureBytes,
    signingInput
  );

  if (!isSignatureValid) {
    throw new Error('Invalid authentication token signature.');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    role?: unknown;
    owner?: unknown;
    admin?: unknown;
  }>(payloadB64);

  const nowSec = options?.nowSecOverride ?? Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) {
    throw new Error('Authentication token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Authentication token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Authentication token missing valid subject.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 60) {
    throw new Error('Authentication token has expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Authentication token issued-at timestamp is invalid.');
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true;
  const { role, isOwner, isAdmin } = resolveWorkerPlatformRole({
    uid: payload.sub,
    email,
    emailVerified,
    claims: { role: payload.role, owner: payload.owner, admin: payload.admin },
    env: options?.env,
    extraOwnerUids: options?.extraOwnerUids,
    extraAdminUids: options?.extraAdminUids,
  });

  return {
    uid: payload.sub,
    email,
    emailVerified,
    displayName:
      typeof payload.name === 'string' && payload.name.trim()
        ? payload.name.trim()
        : email || 'Studio Member',
    role,
    isOwner,
    isAdmin,
  };
}
