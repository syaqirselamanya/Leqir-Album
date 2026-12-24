import type {
  AccountStatus,
  BillingInterval,
  PaymentGatewayStatus,
  PayPerExportProductConfig,
  PlanFeatures,
  PlanQuotas,
  SubscriptionGrantType,
  SubscriptionPlanConfig,
  SubscriptionStatus,
  SystemSettingsRecord,
} from '../src/types/commerce';
import {
  AI_ACTION_CREDIT_COSTS,
  BOOTSTRAPPED_OWNER_EMAIL,
} from '../src/features/commerce/planDefaults';
import type { CommerceStore } from '../server/commerceStore';
import {
  extractBearerTokenFromRequest,
  verifyFirebaseIdTokenWebCrypto,
  type VerifiedWorkerUser,
  type WorkerAuthEnv,
} from './firebaseJwt';

export interface WorkerRuntimeEnv extends WorkerAuthEnv {
  GEMINI_API_KEY?: string;
  TOYYIBPAY_SECRET_KEY?: string;
  TOYYIBPAY_CATEGORY_CODE?: string;
  TOYYIBPAY_ENV?: string;
  BILLPLZ_API_KEY?: string;
  BILLPLZ_COLLECTION_ID?: string;
  BILLPLZ_X_SIGNATURE_KEY?: string;
  BILLPLZ_ENV?: string;
}

export type TokenVerifierFn = (
  token: string,
  extraAdminUids: Set<string>,
  extraOwnerUids: Set<string>
) => Promise<VerifiedWorkerUser>;

const GEMINI_WORKER_MODEL = 'gemini-2.5-flash';

function jsonResponse(data: unknown, status = 200, noStore = true): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
  };
  if (noStore) {
    headers['Cache-Control'] = 'no-store';
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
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

function getWorkerPaymentGatewayStatuses(
  mode: 'hold' | 'live',
  env: WorkerRuntimeEnv
): PaymentGatewayStatus[] {
  if (mode === 'hold') {
    return [
      {
        id: 'toyyibpay',
        label: 'ToyyibPay (Malaysia FPX & Cards)',
        region: 'Malaysia (MYR)',
        supportedMethods: ['FPX Online Banking', 'Visa / Mastercard'],
        configured: false,
        environment: 'on_hold',
        status: 'on_hold',
        missingEnvVars: [],
        setupInstructions:
          'Payment gateway integration is currently ON HOLD by Owner System Settings. No credentials are required while on hold.',
      },
      {
        id: 'billplz',
        label: 'Billplz (Malaysia FPX)',
        region: 'Malaysia (MYR)',
        supportedMethods: ['FPX Online Banking', 'DuitNow / E-Wallet'],
        configured: false,
        environment: 'on_hold',
        status: 'on_hold',
        missingEnvVars: [],
        setupInstructions:
          'Payment gateway integration is currently ON HOLD by Owner System Settings. No credentials are required while on hold.',
      },
    ];
  }

  const toyyibMissing: string[] = [];
  if (!env.TOYYIBPAY_SECRET_KEY?.trim()) toyyibMissing.push('TOYYIBPAY_SECRET_KEY');
  if (!env.TOYYIBPAY_CATEGORY_CODE?.trim()) toyyibMissing.push('TOYYIBPAY_CATEGORY_CODE');
  const toyyibEnv: 'sandbox' | 'production' =
    env.TOYYIBPAY_ENV?.trim().toLowerCase() === 'production' ? 'production' : 'sandbox';

  const billplzMissing: string[] = [];
  if (!env.BILLPLZ_API_KEY?.trim()) billplzMissing.push('BILLPLZ_API_KEY');
  if (!env.BILLPLZ_COLLECTION_ID?.trim()) billplzMissing.push('BILLPLZ_COLLECTION_ID');
  if (!env.BILLPLZ_X_SIGNATURE_KEY?.trim()) billplzMissing.push('BILLPLZ_X_SIGNATURE_KEY');
  const billplzEnv: 'sandbox' | 'production' =
    env.BILLPLZ_ENV?.trim().toLowerCase() === 'production' ? 'production' : 'sandbox';

  return [
    {
      id: 'toyyibpay',
      label: 'ToyyibPay (Malaysia FPX & Cards)',
      region: 'Malaysia (MYR)',
      supportedMethods: ['FPX Online Banking', 'Visa / Mastercard'],
      configured: toyyibMissing.length === 0,
      environment: toyyibMissing.length === 0 ? toyyibEnv : 'unconfigured',
      status: toyyibMissing.length === 0 ? 'ready' : 'awaiting_credentials',
      missingEnvVars: toyyibMissing,
      setupInstructions:
        toyyibMissing.length === 0
          ? `Connected to ToyyibPay (${toyyibEnv}).`
          : `Set ${toyyibMissing.join(', ')} in Cloudflare Worker Secrets to enable ToyyibPay.`,
    },
    {
      id: 'billplz',
      label: 'Billplz (Malaysia FPX)',
      region: 'Malaysia (MYR)',
      supportedMethods: ['FPX Online Banking', 'DuitNow / E-Wallet'],
      configured: billplzMissing.length === 0,
      environment: billplzMissing.length === 0 ? billplzEnv : 'unconfigured',
      status: billplzMissing.length === 0 ? 'ready' : 'awaiting_credentials',
      missingEnvVars: billplzMissing,
      setupInstructions:
        billplzMissing.length === 0
          ? `Connected to Billplz (${billplzEnv}).`
          : `Set ${billplzMissing.join(', ')} in Cloudflare Worker Secrets to enable Billplz.`,
    },
  ];
}

function publicSettingsProjection(settings: SystemSettingsRecord) {
  return {
    paymentGatewayMode: settings.paymentGatewayMode,
    checkoutEnabled: settings.checkoutEnabled,
    paymentHoldNotice: settings.paymentHoldNotice,
    defaultCurrency: settings.defaultCurrency,
    timezone: settings.timezone,
    maintenanceBanner: settings.maintenanceBanner,
  };
}

async function callGeminiJsonOnWorker(
  apiKey: string,
  systemInstruction: string,
  userPrompt: string
): Promise<unknown> {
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
 * Full-stack LEQIR ALBUM API Router for Cloudflare Workers (runs inside LeqirCommerceDO).
 * Supports every Commercial, Owner Control Center, Admin, Payment Hold Mode, and AI endpoint.
 */
export async function handleWorkerApiRequest(params: {
  request: Request;
  store: CommerceStore;
  env: WorkerRuntimeEnv;
  verifyToken?: TokenVerifierFn;
}): Promise<Response> {
  const { request, store, env } = params;
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  const verifyFn: TokenVerifierFn =
    params.verifyToken ??
    ((token, extraAdminUids, extraOwnerUids) =>
      verifyFirebaseIdTokenWebCrypto(token, {
        env,
        extraAdminUids,
        extraOwnerUids,
      }));

  const authenticate = async (): Promise<
    { ok: true; user: VerifiedWorkerUser } | { ok: false; response: Response }
  > => {
    const token = extractBearerTokenFromRequest(request);
    if (!token) {
      return {
        ok: false,
        response: jsonResponse(
          {
            ok: false,
            code: 'UNAUTHENTICATED',
            error: 'Authentication required. Please sign in to continue.',
          },
          401
        ),
      };
    }
    try {
      const user = await verifyFn(token, store.getAdminUids(), store.getOwnerUids());
      return { ok: true, user };
    } catch (err) {
      return {
        ok: false,
        response: jsonResponse(
          {
            ok: false,
            code: 'INVALID_TOKEN',
            error: err instanceof Error ? err.message : 'Invalid or expired authentication session.',
          },
          401
        ),
      };
    }
  };

  const requireAdmin = async (): Promise<
    { ok: true; user: VerifiedWorkerUser } | { ok: false; response: Response }
  > => {
    const auth = await authenticate();
    if (!auth.ok) return auth;
    if (!auth.user.isAdmin) {
      return {
        ok: false,
        response: jsonResponse(
          {
            ok: false,
            code: 'ADMIN_REQUIRED',
            error: 'Administrator privileges are required for this endpoint.',
          },
          403
        ),
      };
    }
    return auth;
  };

  const requireOwner = async (): Promise<
    { ok: true; user: VerifiedWorkerUser } | { ok: false; response: Response }
  > => {
    const auth = await authenticate();
    if (!auth.ok) return auth;
    if (!auth.user.isOwner) {
      return {
        ok: false,
        response: jsonResponse(
          {
            ok: false,
            code: 'OWNER_REQUIRED',
            error: 'Platform Owner privileges are strictly required for this control center operation.',
          },
          403
        ),
      };
    }
    return auth;
  };

  // ==========================================================================
  // HEALTH
  // ==========================================================================
  if (pathname === '/api/health' && method === 'GET') {
    return jsonResponse({ ok: true, service: 'leqir-album', runtime: 'cloudflare-workers' });
  }

  // ==========================================================================
  // PUBLIC COMMERCE CATALOG & PAYMENT GATEWAYS
  // ==========================================================================
  if (pathname === '/api/commerce/plans' && method === 'GET') {
    const settings = store.getSystemSettings();
    return jsonResponse({
      ok: true,
      currency: settings.defaultCurrency,
      timezone: settings.timezone,
      plans: store.listPlans(false),
      products: store.listProducts(false),
      gateways: getWorkerPaymentGatewayStatuses(settings.paymentGatewayMode, env),
      systemSettings: publicSettingsProjection(settings),
    });
  }

  if (pathname === '/api/payments/gateways' && method === 'GET') {
    const settings = store.getSystemSettings();
    return jsonResponse({
      ok: true,
      paymentGatewayMode: settings.paymentGatewayMode,
      checkoutEnabled: settings.checkoutEnabled,
      paymentHoldNotice: settings.paymentHoldNotice,
      gateways: getWorkerPaymentGatewayStatuses(settings.paymentGatewayMode, env),
    });
  }

  if (pathname === '/api/payments/checkout' && method === 'POST') {
    const auth = await authenticate();
    if (!auth.ok) return auth.response;
    const settings = store.getSystemSettings();
    if (settings.paymentGatewayMode === 'hold' || !settings.checkoutEnabled) {
      return jsonResponse(
        {
          ok: false,
          code: 'PAYMENT_GATEWAY_ON_HOLD',
          error:
            settings.paymentHoldNotice ||
            'Online payment gateway checkout is currently on hold. Please contact the studio owner for plan activation.',
        },
        503
      );
    }
    return jsonResponse(
      {
        ok: false,
        code: 'GATEWAY_NOT_CONFIGURED',
        error:
          'Online payment gateway onboarding is not yet enabled on this Worker. Keep Payment Gateway Mode on HOLD until ToyyibPay/Billplz integration is approved.',
      },
      503
    );
  }

  // ==========================================================================
  // AUTHENTICATED COMMERCE ROUTES (/api/commerce/*)
  // ==========================================================================
  if (pathname === '/api/commerce/me' && method === 'GET') {
    const auth = await authenticate();
    if (!auth.ok) return auth.response;
    const legacyPlanRaw = url.searchParams.get('legacyPlan');
    const legacyPlan = legacyPlanRaw ? legacyPlanRaw.slice(0, 32) : null;
    const { user, subscription, usage, studioBranding } = store.ensureUserInitialized({
      uid: auth.user.uid,
      email: auth.user.email,
      displayName: auth.user.displayName,
      legacyPlan,
    });
    const entitlements = store.getVerifiedEntitlements(auth.user.uid);
    const plan = store.getPlan(entitlements.effectivePlanId) ?? store.listPlans(true)[0];
    const settings = store.getSystemSettings();

    return jsonResponse({
      ok: true,
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        accountStatus: user.accountStatus,
        role: auth.user.role,
        isOwner: auth.user.isOwner,
        isAdmin: auth.user.isAdmin,
      },
      subscription,
      plan,
      entitlements,
      usage,
      passes: store.getUserPasses(auth.user.uid),
      transactions: store.getUserTransactions(auth.user.uid),
      invoices: store.getUserInvoices(auth.user.uid),
      aiLedger: store.getUserAiLedger(auth.user.uid),
      studioBranding,
      notifications: store.getUserNotifications(auth.user.uid),
      gateways: getWorkerPaymentGatewayStatuses(settings.paymentGatewayMode, env),
      systemSettings: publicSettingsProjection(settings),
    });
  }

  if (pathname === '/api/commerce/usage/sync' && method === 'POST') {
    const auth = await authenticate();
    if (!auth.ok) return auth.response;
    store.ensureUserInitialized({
      uid: auth.user.uid,
      email: auth.user.email,
      displayName: auth.user.displayName,
    });
    const body = await readJsonBody<{
      activeProjectsCount?: number;
      storedFilesCount?: number;
      storageBytesUsed?: number;
    }>(request);
    const entitlements = store.syncUsageSnapshot(auth.user.uid, {
      activeProjectsCount:
        typeof body.activeProjectsCount === 'number' ? body.activeProjectsCount : undefined,
      storedFilesCount:
        typeof body.storedFilesCount === 'number' ? body.storedFilesCount : undefined,
      storageBytesUsed:
        typeof body.storageBytesUsed === 'number' ? body.storageBytesUsed : undefined,
    });
    return jsonResponse({ ok: true, entitlements });
  }

  if (pathname === '/api/commerce/entitlements/authorize-project' && method === 'POST') {
    const auth = await authenticate();
    if (!auth.ok) return auth.response;
    store.ensureUserInitialized({
      uid: auth.user.uid,
      email: auth.user.email,
      displayName: auth.user.displayName,
    });
    const body = await readJsonBody<{ currentActiveProjects?: number }>(request);
    const decision = store.authorizeProjectCreation(
      auth.user.uid,
      typeof body.currentActiveProjects === 'number' ? body.currentActiveProjects : undefined
    );
    const entitlements = store.getVerifiedEntitlements(auth.user.uid);
    return jsonResponse({ ok: decision.allowed, decision, entitlements }, decision.allowed ? 200 : 403);
  }

  if (pathname === '/api/commerce/entitlements/authorize-storage' && method === 'POST') {
    const auth = await authenticate();
    if (!auth.ok) return auth.response;
    store.ensureUserInitialized({
      uid: auth.user.uid,
      email: auth.user.email,
      displayName: auth.user.displayName,
    });
    const body = await readJsonBody<{ incomingBytes?: number; incomingFileCount?: number }>(request);
    const decision = store.authorizeStorageUpload(
      auth.user.uid,
      Math.max(0, Number(body.incomingBytes) || 0),
      Math.max(1, Number(body.incomingFileCount) || 1)
    );
    const entitlements = store.getVerifiedEntitlements(auth.user.uid);
    return jsonResponse({ ok: decision.allowed, decision, entitlements }, decision.allowed ? 200 : 403);
  }

  if (pathname === '/api/commerce/entitlements/authorize-export' && method === 'POST') {
    const auth = await authenticate();
    if (!auth.ok) return auth.response;
    store.ensureUserInitialized({
      uid: auth.user.uid,
      email: auth.user.email,
      displayName: auth.user.displayName,
    });
    const body = await readJsonBody<{ profile?: 'digital' | 'print-300dpi'; exportKey?: string }>(
      request
    );
    const profile = body.profile === 'print-300dpi' ? 'print-300dpi' : 'digital';
    const exportKey =
      typeof body.exportKey === 'string' && body.exportKey.trim()
        ? body.exportKey.trim().slice(0, 128)
        : `exp_${randomHex(6)}`;
    const result = store.authorizeAndRecordPdfExport({
      uid: auth.user.uid,
      profile,
      exportKey,
    });
    return jsonResponse(
      {
        ok: result.decision.allowed,
        decision: result.decision,
        entitlements: result.entitlements,
        studioBranding: result.studioBranding,
      },
      result.decision.allowed ? 200 : 403
    );
  }

  if (pathname === '/api/commerce/subscription/cancel' && method === 'POST') {
    const auth = await authenticate();
    if (!auth.ok) return auth.response;
    store.ensureUserInitialized({
      uid: auth.user.uid,
      email: auth.user.email,
      displayName: auth.user.displayName,
    });
    const subscription = store.cancelSubscription(auth.user.uid);
    const entitlements = store.getVerifiedEntitlements(auth.user.uid);
    return jsonResponse({ ok: true, subscription, entitlements });
  }

  if (pathname === '/api/commerce/subscription/downgrade-free' && method === 'POST') {
    const auth = await authenticate();
    if (!auth.ok) return auth.response;
    store.ensureUserInitialized({
      uid: auth.user.uid,
      email: auth.user.email,
      displayName: auth.user.displayName,
    });
    const subscription = store.downgradeToFree(auth.user.uid);
    const entitlements = store.getVerifiedEntitlements(auth.user.uid);
    return jsonResponse({ ok: true, subscription, entitlements });
  }

  if (pathname === '/api/commerce/studio-branding' && method === 'PUT') {
    const auth = await authenticate();
    if (!auth.ok) return auth.response;
    store.ensureUserInitialized({
      uid: auth.user.uid,
      email: auth.user.email,
      displayName: auth.user.displayName,
    });
    const body = await readJsonBody(request);
    const result = store.updateStudioBranding(auth.user.uid, body);
    if (!result.ok) {
      return jsonResponse(
        { ok: false, code: 'STUDIO_BRANDING_LOCKED', error: result.error },
        403
      );
    }
    return jsonResponse({ ok: true, studioBranding: result.profile });
  }

  if (pathname === '/api/commerce/notifications/read-all' && method === 'POST') {
    const auth = await authenticate();
    if (!auth.ok) return auth.response;
    const updated = store.markAllNotificationsRead(auth.user.uid);
    return jsonResponse({ ok: true, updated });
  }

  const notifReadMatch = pathname.match(/^\/api\/commerce\/notifications\/([^/]+)\/read$/);
  if (notifReadMatch && method === 'POST') {
    const auth = await authenticate();
    if (!auth.ok) return auth.response;
    store.markNotificationRead(auth.user.uid, decodeURIComponent(notifReadMatch[1]));
    return jsonResponse({ ok: true });
  }

  // ==========================================================================
  // OWNER CONTROL CENTER ROUTES (/api/owner/* — STRICTLY OWNER ROLE ONLY)
  // ==========================================================================
  if (pathname.startsWith('/api/owner')) {
    const ownerAuth = await requireOwner();
    if (!ownerAuth.ok) return ownerAuth.response;
    const owner = ownerAuth.user;

    try {
      if (pathname === '/api/owner/overview' && method === 'GET') {
        const settings = store.getSystemSettings();
        const users = store.listUsersAdmin();
        return jsonResponse({
          ok: true,
          analytics: store.getAdminAnalytics(),
          systemSettings: settings,
          gateways: getWorkerPaymentGatewayStatuses(settings.paymentGatewayMode, env),
          recentAuditLogs: store.listAuditLogsAdmin(12),
          roleCounts: {
            owners: users.filter((u) => u.role === 'owner').length,
            admins: users.filter((u) => u.role === 'admin').length,
            customers: users.filter((u) => u.role === 'user').length,
          },
          plansCount: store.listPlans(true).length,
          activePlansCount: store.listPlans(false).length,
        });
      }

      if (pathname === '/api/owner/pricing' && method === 'GET') {
        return jsonResponse({
          ok: true,
          plans: store.listPlans(true),
          priceVersions: store.listPriceVersions(),
          products: store.listProducts(true),
          systemSettings: store.getSystemSettings(),
        });
      }

      if (pathname === '/api/owner/plans' && method === 'POST') {
        const body = await readJsonBody<{
          plan?: Partial<SubscriptionPlanConfig> & { id?: string; name?: string };
          effectiveFrom?: string;
          applyToExistingSubscribers?: boolean;
          changeNote?: string;
        }>(request);
        const planPayload = body.plan ?? (body as Partial<SubscriptionPlanConfig>);
        const rawId = String(planPayload.id || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '');
        const rawName = String(planPayload.name || '').trim();
        if (!rawId) {
          return jsonResponse(
            {
              ok: false,
              error: 'A valid plan ID is required (lowercase letters, digits, hyphens, underscores).',
            },
            400
          );
        }
        if (!rawName) {
          return jsonResponse({ ok: false, error: 'Plan name is required.' }, 400);
        }
        if (store.getPlan(rawId)) {
          return jsonResponse(
            {
              ok: false,
              code: 'PLAN_ALREADY_EXISTS',
              error: `A subscription plan with ID "${rawId}" already exists. Edit the existing plan instead.`,
            },
            409
          );
        }
        const result = store.upsertPlanOwner(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          { ...planPayload, id: rawId, name: rawName },
          {
            effectiveFrom: body.effectiveFrom,
            applyToExistingSubscribers: Boolean(body.applyToExistingSubscribers),
            changeNote: body.changeNote || `Created subscription plan "${rawName}"`,
          }
        );
        return jsonResponse(
          {
            ok: true,
            ...result,
            plans: store.listPlans(true),
            priceVersions: store.listPriceVersions(),
          },
          201
        );
      }

      const ownerPlanMatch = pathname.match(/^\/api\/owner\/plans\/([^/]+)$/);
      if (ownerPlanMatch && method === 'PUT') {
        const planId = decodeURIComponent(ownerPlanMatch[1]).trim();
        const body = await readJsonBody<{
          plan?: Partial<SubscriptionPlanConfig>;
          effectiveFrom?: string;
          applyToExistingSubscribers?: boolean;
          changeNote?: string;
        }>(request);
        const planPayload = body.plan ?? (body as Partial<SubscriptionPlanConfig>);
        const name = String(planPayload.name || store.getPlan(planId)?.name || '').trim();
        if (!name) {
          return jsonResponse({ ok: false, error: 'Plan name is required.' }, 400);
        }
        const result = store.upsertPlanOwner(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          { ...planPayload, id: planId, name },
          {
            effectiveFrom: body.effectiveFrom,
            applyToExistingSubscribers: Boolean(body.applyToExistingSubscribers),
            changeNote: body.changeNote,
          }
        );
        return jsonResponse({
          ok: true,
          ...result,
          plans: store.listPlans(true),
          priceVersions: store.listPriceVersions(),
        });
      }

      const ownerProductMatch = pathname.match(/^\/api\/owner\/products\/([^/]+)$/);
      if (ownerProductMatch && method === 'PUT') {
        const productId = decodeURIComponent(ownerProductMatch[1]).trim();
        const body = await readJsonBody<PayPerExportProductConfig>(request);
        const saved = store.upsertProductAdmin(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          { ...body, id: productId }
        );
        return jsonResponse({ ok: true, product: saved, products: store.listProducts(true) });
      }

      if (pathname === '/api/owner/customers' && method === 'GET') {
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        const planFilter = (url.searchParams.get('plan') || '').trim().toLowerCase();
        const statusFilter = (url.searchParams.get('status') || '').trim().toLowerCase();
        const grantFilter = (url.searchParams.get('grantType') || '').trim().toLowerCase();

        let customers = store.listUsersAdmin();
        if (q) {
          customers = customers.filter(
            (c) =>
              c.email.toLowerCase().includes(q) ||
              c.displayName.toLowerCase().includes(q) ||
              c.uid.toLowerCase().includes(q) ||
              (c.studioName && c.studioName.toLowerCase().includes(q))
          );
        }
        if (planFilter && planFilter !== 'all') {
          customers = customers.filter((c) => c.planId.toLowerCase() === planFilter);
        }
        if (statusFilter && statusFilter !== 'all') {
          customers = customers.filter(
            (c) =>
              c.subscriptionStatus.toLowerCase() === statusFilter ||
              c.accountStatus.toLowerCase() === statusFilter
          );
        }
        if (grantFilter && grantFilter !== 'all') {
          customers = customers.filter((c) => c.grantType.toLowerCase() === grantFilter);
        }
        return jsonResponse({ ok: true, customers, plans: store.listPlans(true) });
      }

      const customerDetailMatch = pathname.match(/^\/api\/owner\/customers\/([^/]+)$/);
      if (customerDetailMatch && method === 'GET') {
        const targetUid = decodeURIComponent(customerDetailMatch[1]).trim();
        const detail = store.getCustomerDetail(targetUid);
        if (!detail) {
          return jsonResponse({ ok: false, code: 'CUSTOMER_NOT_FOUND', error: 'Customer not found.' }, 404);
        }
        return jsonResponse({ ok: true, customer: detail, plans: store.listPlans(true) });
      }

      const customerSubMatch = pathname.match(/^\/api\/owner\/customers\/([^/]+)\/subscription$/);
      if (customerSubMatch && method === 'POST') {
        const targetUid = decodeURIComponent(customerSubMatch[1]).trim();
        const body = await readJsonBody<{
          planId?: string;
          grantType?: SubscriptionGrantType;
          billingInterval?: BillingInterval;
          durationDays?: number;
          expiresAt?: string | null;
          status?: SubscriptionStatus;
          bonusAiCredits?: number;
          note?: string;
        }>(request);
        if (!body.planId) {
          return jsonResponse({ ok: false, error: 'planId is required.' }, 400);
        }
        const result = store.ownerManageSubscription(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          {
            targetUid,
            planId: String(body.planId),
            grantType: body.grantType,
            billingInterval: body.billingInterval,
            durationDays: body.durationDays,
            expiresAt: body.expiresAt,
            status: body.status,
            bonusAiCredits: body.bonusAiCredits,
            note: typeof body.note === 'string' ? body.note.slice(0, 240) : undefined,
          }
        );
        return jsonResponse({ ok: true, ...result, customer: store.getCustomerDetail(targetUid) });
      }

      const customerExtendMatch = pathname.match(
        /^\/api\/owner\/customers\/([^/]+)\/subscription\/extend$/
      );
      if (customerExtendMatch && method === 'POST') {
        const targetUid = decodeURIComponent(customerExtendMatch[1]).trim();
        const body = await readJsonBody<{ extendDays?: number; newExpiresAt?: string; note?: string }>(
          request
        );
        const result = store.ownerExtendSubscriptionExpiry(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          {
            targetUid,
            extendDays: body.extendDays,
            newExpiresAt: body.newExpiresAt,
            note: typeof body.note === 'string' ? body.note.slice(0, 240) : undefined,
          }
        );
        return jsonResponse({ ok: true, ...result, customer: store.getCustomerDetail(targetUid) });
      }

      const customerLifecycleMatch = pathname.match(
        /^\/api\/owner\/customers\/([^/]+)\/subscription\/lifecycle$/
      );
      if (customerLifecycleMatch && method === 'POST') {
        const targetUid = decodeURIComponent(customerLifecycleMatch[1]).trim();
        const body = await readJsonBody<{
          action?: 'suspend' | 'reactivate' | 'cancel';
          note?: string;
        }>(request);
        if (body.action !== 'suspend' && body.action !== 'reactivate' && body.action !== 'cancel') {
          return jsonResponse(
            { ok: false, error: 'action must be one of "suspend", "reactivate", or "cancel".' },
            400
          );
        }
        const result = store.ownerUpdateSubscriptionLifecycle(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          {
            targetUid,
            action: body.action,
            note: typeof body.note === 'string' ? body.note.slice(0, 240) : undefined,
          }
        );
        return jsonResponse({ ok: true, ...result, customer: store.getCustomerDetail(targetUid) });
      }

      const customerStatusMatch = pathname.match(/^\/api\/owner\/customers\/([^/]+)\/status$/);
      if (customerStatusMatch && method === 'POST') {
        const targetUid = decodeURIComponent(customerStatusMatch[1]).trim();
        const body = await readJsonBody<{ status?: AccountStatus; reason?: string }>(request);
        const nextStatus: AccountStatus = body.status === 'suspended' ? 'suspended' : 'active';
        if (targetUid === owner.uid && nextStatus === 'suspended') {
          return jsonResponse(
            { ok: false, error: 'The Platform Owner cannot suspend their own account.' },
            400
          );
        }
        const user = store.adminSetUserStatus(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          targetUid,
          nextStatus,
          typeof body.reason === 'string' ? body.reason.slice(0, 200) : undefined
        );
        return jsonResponse({ ok: true, user, customer: store.getCustomerDetail(targetUid) });
      }

      const customerRoleMatch = pathname.match(/^\/api\/owner\/customers\/([^/]+)\/role$/);
      if (customerRoleMatch && method === 'POST') {
        const targetUid = decodeURIComponent(customerRoleMatch[1]).trim();
        const body = await readJsonBody<{ grantAdmin?: boolean; note?: string }>(request);
        const result = store.ownerSetAdminRole(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          targetUid,
          Boolean(body.grantAdmin),
          typeof body.note === 'string' ? body.note.slice(0, 200) : undefined
        );
        return jsonResponse({ ok: true, ...result, customer: store.getCustomerDetail(targetUid) });
      }

      const customerEntMatch = pathname.match(/^\/api\/owner\/customers\/([^/]+)\/entitlements$/);
      if (customerEntMatch && method === 'PUT') {
        const targetUid = decodeURIComponent(customerEntMatch[1]).trim();
        const body = await readJsonBody<{
          quotas?: Partial<PlanQuotas>;
          features?: Partial<PlanFeatures>;
          watermarkEnabled?: boolean;
          allowDigitalPdfExport?: boolean;
          note?: string;
        }>(request);
        const result = store.ownerSetEntitlementOverride(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          targetUid,
          {
            quotas: body.quotas,
            features: body.features,
            watermarkEnabled: body.watermarkEnabled,
            allowDigitalPdfExport: body.allowDigitalPdfExport,
            note: typeof body.note === 'string' ? body.note : 'Manual Owner entitlement adjustment',
          }
        );
        return jsonResponse({ ok: true, ...result, customer: store.getCustomerDetail(targetUid) });
      }

      if (customerEntMatch && method === 'DELETE') {
        const targetUid = decodeURIComponent(customerEntMatch[1]).trim();
        const body = await readJsonBody<{ note?: string }>(request);
        const note =
          typeof body.note === 'string'
            ? body.note.slice(0, 200)
            : url.searchParams.get('note')?.slice(0, 200) || undefined;
        const entitlements = store.ownerClearEntitlementOverride(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          targetUid,
          note
        );
        return jsonResponse({
          ok: true,
          entitlements,
          customer: store.getCustomerDetail(targetUid),
        });
      }

      if (pathname === '/api/owner/ai-credits' && method === 'GET') {
        return jsonResponse({
          ok: true,
          actionCosts: AI_ACTION_CREDIT_COSTS,
          customers: store.listUsersAdmin(),
          ledger: store.listAllAiLedgerAdmin(200),
        });
      }

      const customerAiMatch = pathname.match(/^\/api\/owner\/customers\/([^/]+)\/ai-credits$/);
      if (customerAiMatch && method === 'POST') {
        const targetUid = decodeURIComponent(customerAiMatch[1]).trim();
        const body = await readJsonBody<{ deltaCredits?: number; note?: string }>(request);
        const result = store.ownerAdjustAiCredits(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          {
            targetUid,
            deltaCredits: Number(body.deltaCredits) || 0,
            note: typeof body.note === 'string' ? body.note : 'Owner AI credit adjustment',
          }
        );
        return jsonResponse({ ok: true, ...result, customer: store.getCustomerDetail(targetUid) });
      }

      if (pathname === '/api/owner/transactions' && method === 'GET') {
        const transactions = store.listAllTransactionsAdmin();
        const verifiedTotalSen = transactions
          .filter((t) => t.status === 'verified' && t.isVerifiedPayment && !t.isTestRecord)
          .reduce((sum, t) => sum + t.amountSen, 0);
        const complimentaryCount = transactions.filter(
          (t) => t.status === 'complimentary' || t.kind === 'complimentary_grant'
        ).length;
        const testCount = transactions.filter(
          (t) => t.isTestRecord || t.status === 'test' || t.kind === 'internal_test_grant'
        ).length;
        return jsonResponse({
          ok: true,
          transactions,
          summary: {
            totalRecords: transactions.length,
            verifiedCount: transactions.filter((t) => t.status === 'verified' && t.isVerifiedPayment)
              .length,
            verifiedTotalSen,
            complimentaryCount,
            testCount,
          },
        });
      }

      if (pathname === '/api/owner/audit-logs' && method === 'GET') {
        return jsonResponse({ ok: true, auditLogs: store.listAuditLogsAdmin(300) });
      }

      if (pathname === '/api/owner/settings' && method === 'GET') {
        const settings = store.getSystemSettings();
        return jsonResponse({
          ok: true,
          settings,
          gateways: getWorkerPaymentGatewayStatuses(settings.paymentGatewayMode, env),
          ownerRegistry: {
            bootstrappedOwnerEmail: BOOTSTRAPPED_OWNER_EMAIL,
            envOwnerEmailsConfigured: Boolean(env.OWNER_EMAILS?.trim()),
            envOwnerUidsConfigured: Boolean(env.OWNER_UIDS?.trim()),
            trustedOwnerUidsCount: store.getOwnerUids().size,
            trustedAdminUidsCount: store.getAdminUids().size,
          },
        });
      }

      if (pathname === '/api/owner/settings' && method === 'PUT') {
        const body = await readJsonBody<
          Partial<
            Pick<
              SystemSettingsRecord,
              | 'paymentGatewayMode'
              | 'checkoutEnabled'
              | 'paymentHoldNotice'
              | 'allowInternalTestSubscriptions'
              | 'defaultWatermarkText'
              | 'maintenanceBanner'
              | 'futureGatewayAdapter'
            >
          >
        >(request);
        const updated = store.ownerUpdateSystemSettings(
          { uid: owner.uid, email: owner.email, role: 'owner' },
          body
        );
        return jsonResponse({
          ok: true,
          settings: updated,
          gateways: getWorkerPaymentGatewayStatuses(updated.paymentGatewayMode, env),
        });
      }
    } catch (err) {
      return jsonResponse(
        {
          ok: false,
          error: err instanceof Error ? err.message : 'Owner control center operation failed.',
        },
        400
      );
    }
  }

  // ==========================================================================
  // ADMIN CONSOLE ROUTES (/api/admin/* — READ FOR ADMIN, PRICING WRITES FOR OWNER)
  // ==========================================================================
  if (pathname.startsWith('/api/admin')) {
    const adminAuth = await requireAdmin();
    if (!adminAuth.ok) return adminAuth.response;
    const admin = adminAuth.user;

    try {
      if (pathname === '/api/admin/overview' && method === 'GET') {
        const settings = store.getSystemSettings();
        return jsonResponse({
          ok: true,
          analytics: store.getAdminAnalytics(),
          gateways: getWorkerPaymentGatewayStatuses(settings.paymentGatewayMode, env),
          systemSettings: settings,
        });
      }

      if (pathname === '/api/admin/users' && method === 'GET') {
        return jsonResponse({ ok: true, users: store.listUsersAdmin() });
      }

      const adminStatusMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
      if (adminStatusMatch && method === 'POST') {
        const targetUid = decodeURIComponent(adminStatusMatch[1]).trim();
        const body = await readJsonBody<{ status?: AccountStatus; reason?: string }>(request);
        const nextStatus: AccountStatus = body.status === 'suspended' ? 'suspended' : 'active';
        if (targetUid === admin.uid && nextStatus === 'suspended') {
          return jsonResponse(
            { ok: false, error: 'Administrators cannot suspend their own account.' },
            400
          );
        }
        const user = store.adminSetUserStatus(
          { uid: admin.uid, email: admin.email, role: admin.role },
          targetUid,
          nextStatus,
          typeof body.reason === 'string' ? body.reason.slice(0, 200) : undefined
        );
        return jsonResponse({ ok: true, user });
      }

      const adminPlanAssignMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/plan$/);
      if (adminPlanAssignMatch && method === 'POST') {
        if (!admin.isOwner) {
          return jsonResponse(
            {
              ok: false,
              code: 'OWNER_REQUIRED',
              error: 'Platform Owner privileges are strictly required for plan assignments.',
            },
            403
          );
        }
        const targetUid = decodeURIComponent(adminPlanAssignMatch[1]).trim();
        const body = await readJsonBody<{
          planId?: string;
          status?: SubscriptionStatus;
          billingInterval?: BillingInterval;
          durationDays?: number;
          bonusAiCredits?: number;
          note?: string;
        }>(request);
        if (!body.planId) {
          return jsonResponse({ ok: false, error: 'planId is required.' }, 400);
        }
        const subscription = store.adminAssignUserPlan(
          { uid: admin.uid, email: admin.email, role: 'owner' },
          {
            targetUid,
            planId: String(body.planId),
            status: body.status,
            billingInterval: body.billingInterval,
            durationDays: body.durationDays,
            bonusAiCredits: body.bonusAiCredits,
            note: typeof body.note === 'string' ? body.note.slice(0, 200) : undefined,
          }
        );
        return jsonResponse({
          ok: true,
          subscription,
          entitlements: store.getVerifiedEntitlements(targetUid),
        });
      }

      if (pathname === '/api/admin/plans' && method === 'GET') {
        return jsonResponse({
          ok: true,
          plans: store.listPlans(true),
          products: store.listProducts(true),
        });
      }

      const adminPlanEditMatch = pathname.match(/^\/api\/admin\/plans\/([^/]+)$/);
      if (adminPlanEditMatch && method === 'PUT') {
        if (!admin.isOwner) {
          return jsonResponse(
            { ok: false, code: 'OWNER_REQUIRED', error: 'Platform Owner privileges required.' },
            403
          );
        }
        const planId = decodeURIComponent(adminPlanEditMatch[1]).trim();
        const body = await readJsonBody<SubscriptionPlanConfig>(request);
        const saved = store.upsertPlanAdmin(
          { uid: admin.uid, email: admin.email, role: 'owner' },
          { ...body, id: planId }
        );
        return jsonResponse({ ok: true, plan: saved });
      }

      const adminProdEditMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)$/);
      if (adminProdEditMatch && method === 'PUT') {
        if (!admin.isOwner) {
          return jsonResponse(
            { ok: false, code: 'OWNER_REQUIRED', error: 'Platform Owner privileges required.' },
            403
          );
        }
        const productId = decodeURIComponent(adminProdEditMatch[1]).trim();
        const body = await readJsonBody<PayPerExportProductConfig>(request);
        const saved = store.upsertProductAdmin(
          { uid: admin.uid, email: admin.email, role: 'owner' },
          { ...body, id: productId }
        );
        return jsonResponse({ ok: true, product: saved });
      }

      if (pathname === '/api/admin/transactions' && method === 'GET') {
        return jsonResponse({ ok: true, transactions: store.listAllTransactionsAdmin() });
      }

      if (pathname === '/api/admin/audit-logs' && method === 'GET') {
        return jsonResponse({ ok: true, auditLogs: store.listAuditLogsAdmin(150) });
      }
    } catch (err) {
      return jsonResponse(
        { ok: false, error: err instanceof Error ? err.message : 'Admin operation failed.' },
        400
      );
    }
  }

  // ==========================================================================
  // AI ASSISTANT ROUTES (/api/ai/*)
  // ==========================================================================
  if (pathname === '/api/ai/status' && method === 'GET') {
    return jsonResponse({
      ok: true,
      configured: Boolean(env.GEMINI_API_KEY?.trim()),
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

  if (pathname.startsWith('/api/ai/') && method === 'POST') {
    const apiKey = env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return jsonResponse(
        {
          ok: false,
          code: 'AI_NOT_CONFIGURED',
          error:
            'GEMINI_API_KEY is not configured in Cloudflare Worker Secrets yet. Add GEMINI_API_KEY in Cloudflare Workers → Settings → Variables and Secrets to enable AI Assistant.',
        },
        503
      );
    }

    const action = pathname.replace('/api/ai/', '') as keyof typeof AI_ACTION_CREDIT_COSTS;
    const token = extractBearerTokenFromRequest(request);
    let authedUser: VerifiedWorkerUser | null = null;
    if (token) {
      try {
        authedUser = await verifyFn(token, store.getAdminUids(), store.getOwnerUids());
      } catch {
        authedUser = null;
      }
    }

    let reservationId: string | undefined;
    if (authedUser && action in AI_ACTION_CREDIT_COSTS) {
      store.ensureUserInitialized({
        uid: authedUser.uid,
        email: authedUser.email,
        displayName: authedUser.displayName,
      });
      const resv = store.reserveAiCredits({
        uid: authedUser.uid,
        action,
        idempotencyKey: `cf_ai_${action}_${Date.now()}_${randomHex(4)}`,
      });
      if (!resv.allowed) {
        return jsonResponse(
          {
            ok: false,
            code: resv.quotaError?.code ?? 'AI_CREDITS_INSUFFICIENT',
            error: resv.quotaError?.message ?? 'Insufficient AI credits for this action.',
            quotaError: resv.quotaError,
          },
          403
        );
      }
      reservationId = resv.reservationId ?? undefined;
    }

    try {
      const body = await readJsonBody(request);
      const data = await callGeminiJsonOnWorker(
        apiKey,
        'You are the LEQIR ALBUM editorial photobook creative director. Return strictly valid JSON matching the requested schema.',
        `Action: ${action}\nInput JSON:\n${JSON.stringify(body).slice(0, 18000)}`
      );
      if (authedUser && reservationId) {
        store.commitAiCredits(authedUser.uid, reservationId);
      }
      return jsonResponse({
        ok: true,
        model: GEMINI_WORKER_MODEL,
        ...(data && typeof data === 'object' ? (data as Record<string, unknown>) : { result: data }),
        ...(authedUser ? { entitlements: store.getVerifiedEntitlements(authedUser.uid) } : {}),
      });
    } catch (err) {
      if (authedUser && reservationId) {
        store.refundAiCredits(
          authedUser.uid,
          reservationId,
          err instanceof Error ? err.message : 'Worker AI request failed'
        );
      }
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

  return jsonResponse({ ok: false, code: 'NOT_FOUND', error: `API route not found: ${pathname}` }, 404);
}
