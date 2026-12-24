import test from 'node:test';
import assert from 'node:assert/strict';
import firebaseAppletConfig from '../firebase-applet-config.json';
import { CommerceStore } from '../server/commerceStore';
import { BOOTSTRAPPED_OWNER_EMAIL } from '../src/features/commerce/planDefaults';
import { verifyFirebaseIdTokenWebCrypto } from './firebaseJwt';
import { handleWorkerApiRequest, type WorkerRuntimeEnv } from './router';

const PROJECT_ID = (firebaseAppletConfig as { projectId: string }).projectId;
const TEST_KID = 'test-rs256-key-1';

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
  payloadOverrides: Record<string, unknown>,
  headerOverrides?: Record<string, unknown>
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = {
    alg: 'RS256',
    typ: 'JWT',
    kid: TEST_KID,
    ...headerOverrides,
  };
  const payload = {
    aud: PROJECT_ID,
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    sub: 'uid-test-user',
    iat: nowSec - 10,
    exp: nowSec + 3600,
    email: 'photographer@example.com',
    email_verified: true,
    name: 'Test Photographer',
    ...payloadOverrides,
  };
  const headerB64 = encodeJsonBase64Url(header);
  const payloadB64 = encodeJsonBase64Url(payload);
  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const sigBuf = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, signingInput);
  const sigB64 = toBase64Url(new Uint8Array(sigBuf));
  return `${headerB64}.${payloadB64}.${sigB64}`;
}

test('verifyFirebaseIdTokenWebCrypto verifies RS256 owner and customer tokens and rejects invalid tokens', async () => {
  const { privateKey, jwkByKid } = await createTestKeyPair();

  // 1. Verified owner email receives owner + admin privileges
  const ownerJwt = await signTestFirebaseJwt(privateKey, {
    sub: 'owner-uid-001',
    email: BOOTSTRAPPED_OWNER_EMAIL,
    email_verified: true,
    name: 'Syaqir Owner',
  });
  const ownerUser = await verifyFirebaseIdTokenWebCrypto(ownerJwt, { jwkByKidOverride: jwkByKid });
  assert.equal(ownerUser.uid, 'owner-uid-001');
  assert.equal(ownerUser.role, 'owner');
  assert.equal(ownerUser.isOwner, true);
  assert.equal(ownerUser.isAdmin, true);

  // 2. Unverified owner email is NOT granted owner privileges
  const unverifiedOwnerJwt = await signTestFirebaseJwt(privateKey, {
    sub: 'owner-uid-unverified',
    email: BOOTSTRAPPED_OWNER_EMAIL,
    email_verified: false,
  });
  const unverifiedUser = await verifyFirebaseIdTokenWebCrypto(unverifiedOwnerJwt, {
    jwkByKidOverride: jwkByKid,
  });
  assert.equal(unverifiedUser.role, 'user');
  assert.equal(unverifiedUser.isOwner, false);

  // 3. Regular verified user gets standard user role
  const customerJwt = await signTestFirebaseJwt(privateKey, {
    sub: 'cust-uid-002',
    email: 'client@leqir.my',
    email_verified: true,
  });
  const customerUser = await verifyFirebaseIdTokenWebCrypto(customerJwt, {
    jwkByKidOverride: jwkByKid,
  });
  assert.equal(customerUser.role, 'user');
  assert.equal(customerUser.isOwner, false);
  assert.equal(customerUser.isAdmin, false);

  // 4. Tampered signature is rejected
  const tamperedJwt = `${ownerJwt.slice(0, -4)}AAAA`;
  await assert.rejects(
    () => verifyFirebaseIdTokenWebCrypto(tamperedJwt, { jwkByKidOverride: jwkByKid }),
    /Invalid authentication token signature/
  );

  // 5. Expired token is rejected
  const expiredJwt = await signTestFirebaseJwt(privateKey, {
    exp: Math.floor(Date.now() / 1000) - 600,
  });
  await assert.rejects(
    () => verifyFirebaseIdTokenWebCrypto(expiredJwt, { jwkByKidOverride: jwkByKid }),
    /expired/
  );

  // 6. Wrong audience is rejected
  const wrongAudJwt = await signTestFirebaseJwt(privateKey, {
    aud: 'some-other-firebase-project',
  });
  await assert.rejects(
    () => verifyFirebaseIdTokenWebCrypto(wrongAudJwt, { jwkByKidOverride: jwkByKid }),
    /audience mismatch/
  );
});

test('Cloudflare Worker API router enforces RBAC, Payment Hold Mode, Owner Control Center mutations, and Durable Object persistence round-trip', async () => {
  const { privateKey, jwkByKid } = await createTestKeyPair();
  const env: WorkerRuntimeEnv = {};

  let persistedSnapshotJson = '';
  const store = new CommerceStore(null, {
    onSave: (state) => {
      persistedSnapshotJson = JSON.stringify(state);
    },
  });

  const verifyToken = (token: string, extraAdminUids: Set<string>, extraOwnerUids: Set<string>) =>
    verifyFirebaseIdTokenWebCrypto(token, {
      env,
      extraAdminUids,
      extraOwnerUids,
      jwkByKidOverride: jwkByKid,
    });

  const ownerJwt = await signTestFirebaseJwt(privateKey, {
    sub: 'owner-uid-001',
    email: BOOTSTRAPPED_OWNER_EMAIL,
    email_verified: true,
    name: 'Syaqir Owner',
  });
  const customerJwt = await signTestFirebaseJwt(privateKey, {
    sub: 'cust-uid-999',
    email: 'alia@studio.my',
    email_verified: true,
    name: 'Alia Photographer',
  });

  const callApi = async (
    path: string,
    options?: { method?: string; token?: string; body?: unknown },
    targetStore: CommerceStore = store
  ) => {
    const headers: Record<string, string> = {};
    if (options?.token) headers.Authorization = `Bearer ${options.token}`;
    if (options?.body !== undefined) headers['Content-Type'] = 'application/json';
    const req = new Request(`https://album.leqirstudio.workers.dev${path}`, {
      method: options?.method ?? 'GET',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const res = await handleWorkerApiRequest({
      request: req,
      store: targetStore,
      env,
      verifyToken,
    });
    const json = (await res.json()) as Record<string, unknown>;
    return { status: res.status, json };
  };

  // Health & public catalog
  const health = await callApi('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);
  assert.equal(health.json.runtime, 'cloudflare-workers');

  const plans = await callApi('/api/commerce/plans');
  assert.equal(plans.status, 200);
  const publicSettings = plans.json.systemSettings as {
    paymentGatewayMode: string;
    checkoutEnabled: boolean;
  };
  assert.equal(publicSettings.paymentGatewayMode, 'hold');
  assert.equal(publicSettings.checkoutEnabled, false);
  assert.ok(Array.isArray(plans.json.plans) && plans.json.plans.length >= 4);

  // Payment gateways are ON HOLD by default
  const gateways = await callApi('/api/payments/gateways');
  assert.equal(gateways.status, 200);
  assert.equal(gateways.json.paymentGatewayMode, 'hold');

  // Checkout is blocked with 503 PAYMENT_GATEWAY_ON_HOLD
  const checkoutAttempt = await callApi('/api/payments/checkout', {
    method: 'POST',
    token: customerJwt,
    body: { gateway: 'toyyibpay', kind: 'subscription', planId: 'creator', billingInterval: 'monthly' },
  });
  assert.equal(checkoutAttempt.status, 503);
  assert.equal(checkoutAttempt.json.code, 'PAYMENT_GATEWAY_ON_HOLD');

  // Customer account bootstrap + /api/commerce/me shape
  const customerMe = await callApi('/api/commerce/me', { token: customerJwt });
  assert.equal(customerMe.status, 200);
  const customerUserObj = customerMe.json.user as { isOwner: boolean; role: string };
  assert.equal(customerUserObj.isOwner, false);
  assert.equal(customerUserObj.role, 'user');
  assert.ok(Array.isArray(customerMe.json.notifications));

  // Owner /api/commerce/me recognizes bootstrapped owner
  const ownerMe = await callApi('/api/commerce/me', { token: ownerJwt });
  assert.equal(ownerMe.status, 200);
  const ownerUserObj = ownerMe.json.user as { isOwner: boolean; role: string };
  assert.equal(ownerUserObj.isOwner, true);
  assert.equal(ownerUserObj.role, 'owner');

  // Owner RBAC enforcement: 401 unauthenticated, 403 non-owner, 200 owner
  const ownerUnauth = await callApi('/api/owner/overview');
  assert.equal(ownerUnauth.status, 401);

  const ownerForbidden = await callApi('/api/owner/overview', { token: customerJwt });
  assert.equal(ownerForbidden.status, 403);

  const ownerOverview = await callApi('/api/owner/overview', { token: ownerJwt });
  assert.equal(ownerOverview.status, 200);
  assert.equal(ownerOverview.json.ok, true);

  // Owner creates a new subscription plan
  const createdPlan = await callApi('/api/owner/plans', {
    method: 'POST',
    token: ownerJwt,
    body: {
      id: 'wedding-boutique',
      name: 'Wedding Boutique',
      tagline: 'Curated editorial spreads for bridal studios',
      description: 'Tailored tier for Malaysian wedding photographers.',
      monthlyPriceSen: 12900,
      annualPriceSen: 129000,
      quotas: {
        maxActiveProjects: 40,
        maxStorageBytes: 20 * 1024 * 1024 * 1024,
        maxStoredFiles: 10000,
        monthlyAiCredits: 400,
        monthlyPdfExports: 100,
        maxTeamMembers: 5,
      },
      features: {
        watermarkFreeDigitalPdf: true,
        highResPrintPdf300Dpi: true,
        premiumTemplates: true,
        commercialRights: true,
        studioBranding: true,
        clientPresentationMode: true,
        teamCollaboration: true,
        prioritySupport: true,
      },
    },
  });
  assert.equal(createdPlan.status, 201);
  assert.equal(createdPlan.json.ok, true);

  // Owner manually grants complimentary Studio subscription to customer
  const grantRes = await callApi('/api/owner/customers/cust-uid-999/subscription', {
    method: 'POST',
    token: ownerJwt,
    body: {
      planId: 'studio',
      grantType: 'admin_complimentary',
      durationDays: 90,
      note: 'VIP beta partner grant',
    },
  });
  assert.equal(grantRes.status, 200);
  assert.equal(grantRes.json.ok, true);

  // Owner updates system settings
  const settingsRes = await callApi('/api/owner/settings', {
    method: 'PUT',
    token: ownerJwt,
    body: {
      maintenanceBanner: 'Cloudflare Workers production live',
      defaultWatermarkText: 'LEQIR STUDIO PROOF',
    },
  });
  assert.equal(settingsRes.status, 200);
  assert.equal(settingsRes.json.ok, true);

  // Verify persistence snapshot survived into a fresh CommerceStore instance (simulating DO cold restart)
  assert.ok(persistedSnapshotJson.length > 100, 'Expected onSave snapshot to be written');
  const reloadedStore = new CommerceStore(null, {
    initialState: JSON.parse(persistedSnapshotJson),
  });

  const reloadedPlans = await callApi('/api/commerce/plans', undefined, reloadedStore);
  const planIds = (reloadedPlans.json.plans as Array<{ id: string }>).map((p) => p.id);
  assert.ok(planIds.includes('wedding-boutique'), 'Reloaded store must retain owner-created plan');

  const reloadedCustomerMe = await callApi('/api/commerce/me', { token: customerJwt }, reloadedStore);
  const sub = reloadedCustomerMe.json.subscription as {
    planId: string;
    grantType: string;
    grantedByEmail: string | null;
  };
  assert.equal(sub.planId, 'studio');
  assert.equal(sub.grantType, 'admin_complimentary');
  assert.equal(sub.grantedByEmail, BOOTSTRAPPED_OWNER_EMAIL);

  const reloadedSettings = await callApi('/api/owner/settings', { token: ownerJwt }, reloadedStore);
  const settingsObj = reloadedSettings.json.settings as {
    maintenanceBanner: string;
    defaultWatermarkText: string;
  };
  assert.equal(settingsObj.maintenanceBanner, 'Cloudflare Workers production live');
  assert.equal(settingsObj.defaultWatermarkText, 'LEQIR STUDIO PROOF');
});
