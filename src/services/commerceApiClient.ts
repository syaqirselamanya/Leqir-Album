import { auth } from '../lib/firebase';
import type {
  AccountStatus,
  AdminAnalyticsSummary,
  AdminAuditLogRecord,
  AiCreditActionType,
  AiCreditTransactionRecord,
  BillingInterval,
  CommerceMeResponse,
  CommercialUserSummary,
  CustomerDetailRecord,
  CustomerEntitlementOverride,
  PaymentGatewayId,
  PaymentGatewayStatus,
  PayPerExportProductConfig,
  PlanFeatures,
  PlanPriceVersionRecord,
  PlanQuotas,
  PlatformRole,
  QuotaCheckResult,
  StudioBrandingProfile,
  SubscriptionGrantType,
  SubscriptionPlanConfig,
  SubscriptionStatus,
  SystemSettingsRecord,
  TransactionRecord,
  UserSubscriptionRecord,
  VerifiedEntitlementSnapshot,
} from '../types/commerce';

export class CommerceApiError extends Error {
  code: string;
  httpStatus: number;
  decision?: QuotaCheckResult;

  constructor(code: string, httpStatus: number, message: string, decision?: QuotaCheckResult) {
    super(message);
    this.name = 'CommerceApiError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.decision = decision;
  }
}

async function getAuthHeaders(
  extra?: Record<string, string>,
  forceRefresh = false
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra,
  };
  if (auth.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken(forceRefresh);
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // Let server handle unauthenticated fallback cleanly
    }
  }
  return headers;
}

async function requestJson<T>(
  url: string,
  options: { method?: string; body?: unknown; requireAuth?: boolean } = {}
): Promise<T> {
  const execute = async (forceRefresh: boolean) => {
    const headers = options.requireAuth
      ? await getAuthHeaders(undefined, forceRefresh)
      : { 'Content-Type': 'application/json' };

    return fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  let res = await execute(false);

  // Automatically refresh the Firebase ID token once if the server rejects a stale/expired token
  if (res.status === 401 && options.requireAuth && auth.currentUser) {
    res = await execute(true);
  }

  const contentType = res.headers.get('content-type') || '';
  let payload: Record<string, unknown> | null = null;
  if (contentType.includes('application/json')) {
    payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  } else {
    const rawText = await res.text().catch(() => '');
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      payload = null;
    }
  }

  if (!payload) {
    throw new CommerceApiError(
      'BACKEND_UNAVAILABLE',
      res.status || 503,
      `Backend API (${url}) did not return JSON. If this site is hosted as static files only (e.g. Cloudflare Workers assets), deploy the Express backend (server.ts) or use the primary AI Studio App URL.`
    );
  }

  if (!res.ok || payload.ok === false) {
    const decision = payload.decision as QuotaCheckResult | undefined;
    throw new CommerceApiError(
      typeof payload.code === 'string'
        ? payload.code
        : decision?.code || 'REQUEST_FAILED',
      res.status,
      typeof payload.error === 'string'
        ? payload.error
        : decision?.message || `Request failed (HTTP ${res.status}).`,
      decision
    );
  }

  return payload as T;
}

// ============================================================================
// PUBLIC CATALOG & GATEWAYS
// ============================================================================
export async function fetchPublicPlansCatalog(): Promise<{
  currency: 'MYR';
  timezone: string;
  plans: SubscriptionPlanConfig[];
  products: PayPerExportProductConfig[];
  gateways: PaymentGatewayStatus[];
  systemSettings: Pick<
    SystemSettingsRecord,
    | 'paymentGatewayMode'
    | 'checkoutEnabled'
    | 'paymentHoldNotice'
    | 'defaultCurrency'
    | 'timezone'
    | 'maintenanceBanner'
  >;
}> {
  return requestJson('/api/commerce/plans');
}

// ============================================================================
// AUTHENTICATED USER COMMERCIAL STATE & QUOTAS
// ============================================================================
export async function fetchCommerceMe(legacyPlan?: string | null): Promise<CommerceMeResponse> {
  const qs = legacyPlan ? `?legacyPlan=${encodeURIComponent(legacyPlan)}` : '';
  return requestJson(`/api/commerce/me${qs}`, { requireAuth: true });
}

export async function syncCommerceUsage(snapshot: {
  activeProjectsCount?: number;
  storedFilesCount?: number;
  storageBytesUsed?: number;
}): Promise<{ entitlements: VerifiedEntitlementSnapshot }> {
  return requestJson('/api/commerce/usage/sync', {
    method: 'POST',
    body: snapshot,
    requireAuth: true,
  });
}

export async function authorizeProjectCreationOnServer(currentActiveProjects: number): Promise<{
  decision: QuotaCheckResult;
  entitlements: VerifiedEntitlementSnapshot;
}> {
  return requestJson('/api/commerce/entitlements/authorize-project', {
    method: 'POST',
    body: { currentActiveProjects },
    requireAuth: true,
  });
}

export async function authorizeStorageUploadOnServer(
  incomingBytes: number,
  incomingFileCount = 1
): Promise<{
  decision: QuotaCheckResult;
  entitlements: VerifiedEntitlementSnapshot;
}> {
  return requestJson('/api/commerce/entitlements/authorize-storage', {
    method: 'POST',
    body: { incomingBytes, incomingFileCount },
    requireAuth: true,
  });
}

export async function authorizePdfExportOnServer(params: {
  profile: 'digital' | 'print-300dpi';
  exportKey: string;
}): Promise<{
  decision: QuotaCheckResult;
  entitlements: VerifiedEntitlementSnapshot;
  studioBranding: StudioBrandingProfile | null;
}> {
  return requestJson('/api/commerce/entitlements/authorize-export', {
    method: 'POST',
    body: params,
    requireAuth: true,
  });
}

export async function cancelUserSubscription(): Promise<{
  entitlements: VerifiedEntitlementSnapshot;
}> {
  return requestJson('/api/commerce/subscription/cancel', {
    method: 'POST',
    requireAuth: true,
  });
}

export async function downgradeUserToFree(): Promise<{
  entitlements: VerifiedEntitlementSnapshot;
}> {
  return requestJson('/api/commerce/subscription/downgrade-free', {
    method: 'POST',
    requireAuth: true,
  });
}

export async function saveStudioBrandingProfile(
  patch: Partial<Omit<StudioBrandingProfile, 'uid' | 'updatedAt'>>
): Promise<{ studioBranding: StudioBrandingProfile }> {
  return requestJson('/api/commerce/studio-branding', {
    method: 'PUT',
    body: patch,
    requireAuth: true,
  });
}

export async function markNotificationReadOnServer(id: string): Promise<void> {
  await requestJson(`/api/commerce/notifications/${encodeURIComponent(id)}/read`, {
    method: 'POST',
    requireAuth: true,
  });
}

export async function markAllNotificationsReadOnServer(): Promise<void> {
  await requestJson('/api/commerce/notifications/read-all', {
    method: 'POST',
    requireAuth: true,
  });
}

// ============================================================================
// REAL PAYMENT GATEWAY CHECKOUT & SERVER VERIFICATION
// ============================================================================
export async function startGatewayCheckout(params: {
  gateway: PaymentGatewayId;
  kind: 'subscription' | 'pay_per_export';
  planId?: string;
  billingInterval?: BillingInterval;
  productId?: string;
  customerPhone?: string;
}): Promise<{
  transaction: TransactionRecord;
  paymentUrl: string;
  billCode: string;
}> {
  return requestJson('/api/payments/checkout', {
    method: 'POST',
    body: params,
    requireAuth: true,
  });
}

export async function verifyGatewayTransactionOnServer(transactionId: string): Promise<{
  status: 'verified' | 'pending' | 'failed';
  transaction: TransactionRecord;
  message?: string;
}> {
  return requestJson(`/api/payments/verify/${encodeURIComponent(transactionId)}`, {
    method: 'POST',
    requireAuth: true,
  });
}

// ============================================================================
// ADMIN SAAS MANAGEMENT API
// ============================================================================
export async function fetchAdminOverviewApi(): Promise<{
  analytics: AdminAnalyticsSummary;
  gateways: PaymentGatewayStatus[];
}> {
  return requestJson('/api/admin/overview', { requireAuth: true });
}

export async function fetchAdminUsersApi(): Promise<{ users: CommercialUserSummary[] }> {
  return requestJson('/api/admin/users', { requireAuth: true });
}

export async function adminUpdateUserStatusApi(
  uid: string,
  status: AccountStatus,
  reason?: string
): Promise<void> {
  await requestJson(`/api/admin/users/${encodeURIComponent(uid)}/status`, {
    method: 'POST',
    body: { status, reason },
    requireAuth: true,
  });
}

export async function adminAssignUserPlanApi(params: {
  uid: string;
  planId: string;
  status?: SubscriptionStatus;
  billingInterval?: BillingInterval;
  durationDays?: number;
  bonusAiCredits?: number;
  note?: string;
}): Promise<void> {
  await requestJson(`/api/admin/users/${encodeURIComponent(params.uid)}/plan`, {
    method: 'POST',
    body: params,
    requireAuth: true,
  });
}

export async function fetchAdminPlansAndProductsApi(): Promise<{
  plans: SubscriptionPlanConfig[];
  products: PayPerExportProductConfig[];
}> {
  return requestJson('/api/admin/plans', { requireAuth: true });
}

export async function adminSavePlanApi(
  plan: SubscriptionPlanConfig
): Promise<{ plan: SubscriptionPlanConfig }> {
  return requestJson(`/api/admin/plans/${encodeURIComponent(plan.id)}`, {
    method: 'PUT',
    body: plan,
    requireAuth: true,
  });
}

export async function adminSaveProductApi(
  product: PayPerExportProductConfig
): Promise<{ product: PayPerExportProductConfig }> {
  return requestJson(`/api/admin/products/${encodeURIComponent(product.id)}`, {
    method: 'PUT',
    body: product,
    requireAuth: true,
  });
}

export async function fetchAdminTransactionsApi(): Promise<{
  transactions: TransactionRecord[];
}> {
  return requestJson('/api/admin/transactions', { requireAuth: true });
}

export async function fetchAdminAuditLogsApi(): Promise<{
  auditLogs: AdminAuditLogRecord[];
}> {
  return requestJson('/api/admin/audit-logs', { requireAuth: true });
}

// ============================================================================
// OWNER CONTROL CENTER API (/api/owner/* — STRICTLY OWNER ROLE ONLY)
// ============================================================================
export async function fetchOwnerOverviewApi(): Promise<{
  analytics: AdminAnalyticsSummary;
  systemSettings: SystemSettingsRecord;
  gateways: PaymentGatewayStatus[];
  recentAuditLogs: AdminAuditLogRecord[];
  roleCounts: { owners: number; admins: number; customers: number };
  plansCount: number;
  activePlansCount: number;
}> {
  return requestJson('/api/owner/overview', { requireAuth: true });
}

export async function fetchOwnerPricingApi(): Promise<{
  plans: SubscriptionPlanConfig[];
  priceVersions: PlanPriceVersionRecord[];
  products: PayPerExportProductConfig[];
  systemSettings: SystemSettingsRecord;
}> {
  return requestJson('/api/owner/pricing', { requireAuth: true });
}

export async function ownerCreatePlanApi(params: {
  plan: Partial<SubscriptionPlanConfig> & { id: string; name: string };
  effectiveFrom?: string;
  applyToExistingSubscribers?: boolean;
  changeNote?: string;
}): Promise<{
  plan: SubscriptionPlanConfig;
  priceVersion: PlanPriceVersionRecord;
  affectedExistingSubscribersCount: number;
  plans: SubscriptionPlanConfig[];
  priceVersions: PlanPriceVersionRecord[];
}> {
  return requestJson('/api/owner/plans', {
    method: 'POST',
    body: params,
    requireAuth: true,
  });
}

export async function ownerUpdatePlanApi(params: {
  planId: string;
  plan: Partial<SubscriptionPlanConfig>;
  effectiveFrom?: string;
  applyToExistingSubscribers?: boolean;
  changeNote?: string;
}): Promise<{
  plan: SubscriptionPlanConfig;
  priceVersion: PlanPriceVersionRecord;
  affectedExistingSubscribersCount: number;
  plans: SubscriptionPlanConfig[];
  priceVersions: PlanPriceVersionRecord[];
}> {
  return requestJson(`/api/owner/plans/${encodeURIComponent(params.planId)}`, {
    method: 'PUT',
    body: {
      plan: params.plan,
      effectiveFrom: params.effectiveFrom,
      applyToExistingSubscribers: params.applyToExistingSubscribers,
      changeNote: params.changeNote,
    },
    requireAuth: true,
  });
}

export async function ownerSaveProductApi(
  product: PayPerExportProductConfig
): Promise<{ product: PayPerExportProductConfig; products: PayPerExportProductConfig[] }> {
  return requestJson(`/api/owner/products/${encodeURIComponent(product.id)}`, {
    method: 'PUT',
    body: product,
    requireAuth: true,
  });
}

export async function fetchOwnerCustomersApi(filters?: {
  q?: string;
  plan?: string;
  status?: string;
  grantType?: string;
}): Promise<{
  customers: CommercialUserSummary[];
  plans: SubscriptionPlanConfig[];
}> {
  const qs = new URLSearchParams();
  if (filters?.q) qs.set('q', filters.q);
  if (filters?.plan && filters.plan !== 'all') qs.set('plan', filters.plan);
  if (filters?.status && filters.status !== 'all') qs.set('status', filters.status);
  if (filters?.grantType && filters.grantType !== 'all') qs.set('grantType', filters.grantType);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestJson(`/api/owner/customers${suffix}`, { requireAuth: true });
}

export async function fetchOwnerCustomerDetailApi(uid: string): Promise<{
  customer: CustomerDetailRecord;
  plans: SubscriptionPlanConfig[];
}> {
  return requestJson(`/api/owner/customers/${encodeURIComponent(uid)}`, { requireAuth: true });
}

export async function ownerManageSubscriptionApi(params: {
  uid: string;
  planId: string;
  grantType?: SubscriptionGrantType;
  billingInterval?: BillingInterval;
  durationDays?: number;
  expiresAt?: string | null;
  status?: SubscriptionStatus;
  bonusAiCredits?: number;
  note?: string;
}): Promise<{
  subscription: UserSubscriptionRecord;
  entitlements: VerifiedEntitlementSnapshot;
  customer: CustomerDetailRecord | null;
}> {
  return requestJson(`/api/owner/customers/${encodeURIComponent(params.uid)}/subscription`, {
    method: 'POST',
    body: params,
    requireAuth: true,
  });
}

export async function ownerExtendSubscriptionApi(params: {
  uid: string;
  extendDays?: number;
  newExpiresAt?: string;
  note?: string;
}): Promise<{
  subscription: UserSubscriptionRecord;
  entitlements: VerifiedEntitlementSnapshot;
  customer: CustomerDetailRecord | null;
}> {
  return requestJson(`/api/owner/customers/${encodeURIComponent(params.uid)}/subscription/extend`, {
    method: 'POST',
    body: params,
    requireAuth: true,
  });
}

export async function ownerUpdateSubscriptionLifecycleApi(params: {
  uid: string;
  action: 'suspend' | 'reactivate' | 'cancel';
  note?: string;
}): Promise<{
  subscription: UserSubscriptionRecord;
  entitlements: VerifiedEntitlementSnapshot;
  customer: CustomerDetailRecord | null;
}> {
  return requestJson(
    `/api/owner/customers/${encodeURIComponent(params.uid)}/subscription/lifecycle`,
    {
      method: 'POST',
      body: { action: params.action, note: params.note },
      requireAuth: true,
    }
  );
}

export async function ownerUpdateCustomerStatusApi(
  uid: string,
  status: AccountStatus,
  reason?: string
): Promise<{ customer: CustomerDetailRecord | null }> {
  return requestJson(`/api/owner/customers/${encodeURIComponent(uid)}/status`, {
    method: 'POST',
    body: { status, reason },
    requireAuth: true,
  });
}

export async function ownerSetAdminRoleApi(
  uid: string,
  grantAdmin: boolean,
  note?: string
): Promise<{ uid: string; role: PlatformRole; customer: CustomerDetailRecord | null }> {
  return requestJson(`/api/owner/customers/${encodeURIComponent(uid)}/role`, {
    method: 'POST',
    body: { grantAdmin, note },
    requireAuth: true,
  });
}

export async function ownerSetEntitlementOverrideApi(
  uid: string,
  patch: {
    quotas?: Partial<PlanQuotas>;
    features?: Partial<PlanFeatures>;
    watermarkEnabled?: boolean;
    allowDigitalPdfExport?: boolean;
    note: string;
  }
): Promise<{
  override: CustomerEntitlementOverride;
  entitlements: VerifiedEntitlementSnapshot;
  customer: CustomerDetailRecord | null;
}> {
  return requestJson(`/api/owner/customers/${encodeURIComponent(uid)}/entitlements`, {
    method: 'PUT',
    body: patch,
    requireAuth: true,
  });
}

export async function ownerClearEntitlementOverrideApi(
  uid: string,
  note?: string
): Promise<{
  entitlements: VerifiedEntitlementSnapshot;
  customer: CustomerDetailRecord | null;
}> {
  return requestJson(`/api/owner/customers/${encodeURIComponent(uid)}/entitlements`, {
    method: 'DELETE',
    body: { note },
    requireAuth: true,
  });
}

export async function fetchOwnerAiCreditsApi(): Promise<{
  actionCosts: Record<AiCreditActionType, number>;
  customers: CommercialUserSummary[];
  ledger: AiCreditTransactionRecord[];
}> {
  return requestJson('/api/owner/ai-credits', { requireAuth: true });
}

export async function ownerAdjustAiCreditsApi(params: {
  uid: string;
  deltaCredits: number;
  note: string;
}): Promise<{
  entitlements: VerifiedEntitlementSnapshot;
  ledgerEntry: AiCreditTransactionRecord;
  customer: CustomerDetailRecord | null;
}> {
  return requestJson(`/api/owner/customers/${encodeURIComponent(params.uid)}/ai-credits`, {
    method: 'POST',
    body: { deltaCredits: params.deltaCredits, note: params.note },
    requireAuth: true,
  });
}

export async function fetchOwnerTransactionsApi(): Promise<{
  transactions: TransactionRecord[];
  summary: {
    totalRecords: number;
    verifiedCount: number;
    verifiedTotalSen: number;
    complimentaryCount: number;
    testCount: number;
  };
}> {
  return requestJson('/api/owner/transactions', { requireAuth: true });
}

export async function fetchOwnerAuditLogsApi(): Promise<{
  auditLogs: AdminAuditLogRecord[];
}> {
  return requestJson('/api/owner/audit-logs', { requireAuth: true });
}

export async function fetchOwnerSettingsApi(): Promise<{
  settings: SystemSettingsRecord;
  gateways: PaymentGatewayStatus[];
  ownerRegistry: {
    bootstrappedOwnerEmail: string;
    envOwnerEmailsConfigured: boolean;
    envOwnerUidsConfigured: boolean;
    trustedOwnerUidsCount: number;
    trustedAdminUidsCount: number;
  };
}> {
  return requestJson('/api/owner/settings', { requireAuth: true });
}

export async function ownerUpdateSettingsApi(
  patch: Partial<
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
): Promise<{
  settings: SystemSettingsRecord;
  gateways: PaymentGatewayStatus[];
}> {
  return requestJson('/api/owner/settings', {
    method: 'PUT',
    body: patch,
    requireAuth: true,
  });
}
