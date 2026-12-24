import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import type { PlatformRole } from '../src/types/commerce';
import { BOOTSTRAPPED_OWNER_EMAIL } from '../src/features/commerce/planDefaults';

const GOOGLE_FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

/**
 * Bootstrapped Platform Owner email (must ALSO have email_verified === true in Google RS256 ID token).
 * Additional Owners may be configured strictly via server-side OWNER_EMAILS / OWNER_UIDS env vars
 * or Firebase Auth custom claims ({ role: 'owner' } / { owner: true }).
 * Users can NEVER self-promote to Owner or Admin from the frontend.
 */
export { BOOTSTRAPPED_OWNER_EMAIL };
export const BOOTSTRAPPED_ADMIN_EMAIL = BOOTSTRAPPED_OWNER_EMAIL;

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  role: PlatformRole;
  isOwner: boolean;
  isAdmin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: VerifiedFirebaseUser | null;
    }
  }
}

function getConfiguredOwnerEmails(): Set<string> {
  const emails = new Set<string>([BOOTSTRAPPED_OWNER_EMAIL.toLowerCase()]);
  const raw = process.env.OWNER_EMAILS || '';
  for (const part of raw.split(',')) {
    const clean = part.trim().toLowerCase();
    if (clean) emails.add(clean);
  }
  return emails;
}

function getConfiguredOwnerUids(): Set<string> {
  const uids = new Set<string>();
  const raw = process.env.OWNER_UIDS || '';
  for (const part of raw.split(',')) {
    const clean = part.trim();
    if (clean) uids.add(clean);
  }
  return uids;
}

let cachedProjectId: string | null = null;
function getFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  if (process.env.FIREBASE_PROJECT_ID?.trim()) {
    cachedProjectId = process.env.FIREBASE_PROJECT_ID.trim();
    return cachedProjectId;
  }
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId) {
      cachedProjectId = parsed.projectId;
      return cachedProjectId;
    }
  } catch {
    // Fallback handled below
  }
  return '';
}

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}
let certCache: CertCache | null = null;

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAtMs > now) {
    return certCache.certs;
  }

  const res = await fetch(GOOGLE_FIREBASE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Firebase public verification keys (HTTP ${res.status}).`);
  }

  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, parseInt(maxAgeMatch[1], 10)) : 3600;

  certCache = {
    certs,
    expiresAtMs: now + maxAgeSec * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const decoded = Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
  return JSON.parse(decoded) as T;
}

/**
 * Resolves the trusted server-authoritative role ('owner' | 'admin' | 'user')
 * from a verified Firebase token payload and trusted server registries.
 */
export function resolveTrustedPlatformRole(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  claims?: { role?: unknown; owner?: unknown; admin?: unknown };
  extraOwnerUids?: Set<string>;
  extraAdminUids?: Set<string>;
}): { role: PlatformRole; isOwner: boolean; isAdmin: boolean } {
  const cleanEmail = params.email.trim().toLowerCase();
  const configuredOwnerEmails = getConfiguredOwnerEmails();
  const configuredOwnerUids = getConfiguredOwnerUids();

  const hasOwnerClaim =
    params.claims?.owner === true || params.claims?.role === 'owner';
  const isOwnerByEmail = params.emailVerified && configuredOwnerEmails.has(cleanEmail);
  const isOwnerByUid =
    configuredOwnerUids.has(params.uid) || Boolean(params.extraOwnerUids?.has(params.uid));

  const isOwner = hasOwnerClaim || isOwnerByEmail || isOwnerByUid;

  const hasAdminClaim =
    params.claims?.admin === true || params.claims?.role === 'admin';
  const isListedAdmin = Boolean(params.extraAdminUids?.has(params.uid));
  const isAdmin = isOwner || hasAdminClaim || isListedAdmin;

  const role: PlatformRole = isOwner ? 'owner' : isAdmin ? 'admin' : 'user';
  return { role, isOwner, isAdmin };
}

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256) against Google's official public
 * X.509 certificates without requiring any IAM service-account privileges.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
  extraAdminUids?: Set<string>,
  extraOwnerUids?: Set<string>
): Promise<VerifiedFirebaseUser> {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase project configuration is missing on server.');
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

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Unknown Firebase signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const sigPadded = signatureB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPadLen = (4 - (sigPadded.length % 4)) % 4;
  const signatureBytes = Buffer.from(sigPadded + '='.repeat(sigPadLen), 'base64');

  const isSignatureValid = verifier.verify(certPem, signatureBytes);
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

  const nowSec = Math.floor(Date.now() / 1000);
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
  const { role, isOwner, isAdmin } = resolveTrustedPlatformRole({
    uid: payload.sub,
    email,
    emailVerified,
    claims: { role: payload.role, owner: payload.owner, admin: payload.admin },
    extraOwnerUids,
    extraAdminUids,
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

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function createAuthMiddleware(
  getExtraAdminUids?: () => Set<string>,
  getExtraOwnerUids?: () => Set<string>
) {
  const optionalFirebaseAuth = async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      req.authUser = null;
      next();
      return;
    }
    try {
      req.authUser = await verifyFirebaseIdToken(token, getExtraAdminUids?.(), getExtraOwnerUids?.());
    } catch {
      req.authUser = null;
    }
    next();
  };

  const requireFirebaseAuth = async (req: Request, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        ok: false,
        code: 'UNAUTHENTICATED',
        error: 'Authentication required. Please sign in to continue.',
      });
      return;
    }
    try {
      req.authUser = await verifyFirebaseIdToken(token, getExtraAdminUids?.(), getExtraOwnerUids?.());
      next();
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Invalid or expired authentication session.';
      console.warn(`[auth] Firebase ID token verification failed on ${req.method} ${req.originalUrl}: ${reason}`);
      res.status(401).json({
        ok: false,
        code: 'INVALID_TOKEN',
        error: reason,
      });
    }
  };

  const requireAdminAuth = async (req: Request, res: Response, next: NextFunction) => {
    await requireFirebaseAuth(req, res, () => {
      if (!req.authUser?.isAdmin) {
        res.status(403).json({
          ok: false,
          code: 'ADMIN_REQUIRED',
          error: 'Administrator privileges are required for this endpoint.',
        });
        return;
      }
      next();
    });
  };

  /**
   * Strict Owner-only middleware.
   * Rejects ordinary customers AND ordinary Admins (403 OWNER_REQUIRED).
   */
  const requireOwnerAuth = async (req: Request, res: Response, next: NextFunction) => {
    await requireFirebaseAuth(req, res, () => {
      if (!req.authUser?.isOwner) {
        res.status(403).json({
          ok: false,
          code: 'OWNER_REQUIRED',
          error: 'Platform Owner privileges are strictly required for this control center operation.',
        });
        return;
      }
      next();
    });
  };

  return { optionalFirebaseAuth, requireFirebaseAuth, requireAdminAuth, requireOwnerAuth };
}
