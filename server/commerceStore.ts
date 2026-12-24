import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountStatus,
  AdminAnalyticsSummary,
  AdminAuditLogRecord,
  AiCreditActionType,
  AiCreditTransactionRecord,
  BillingInterval,
  CommercialUserSummary,
  CustomerDetailRecord,
  CustomerEntitlementOverride,
  InvoiceRecord,
  NotificationCategory,
  NotificationRecord,
  PaymentGatewayId,
  PayPerExportProductConfig,
  PlanFeatures,
  PlanPriceVersionRecord,
  PlanPromoConfig,
  PlanQuotas,
  PlatformRole,
  QuotaCheckResult,
  StudioBrandingProfile,
  SubscriptionGrantType,
  SubscriptionHistoryEvent,
  SubscriptionPlanConfig,
  SubscriptionStatus,
  SystemSettingsRecord,
  TransactionRecord,
  UserEntitlementPass,
  UserSubscriptionRecord,
  UserUsageRecord,
  VerifiedEntitlementSnapshot,
} from '../src/types/commerce';
import {
  AI_ACTION_CREDIT_COSTS,
  createDefaultPayPerExportProducts,
  createDefaultSubscriptionPlans,
  createDefaultSystemSettings,
  mapLegacyPlanToPhase7PlanId,
} from '../src/features/commerce/planDefaults';
import {
  checkAiCreditAuthorization,
  checkPdfExportAuthorization,
  checkProjectCreationQuota,
  checkStorageUploadQuota,
  computeAdminAnalytics,
  createNotificationRecord,
  detectThresholdNotifications,
  evaluateEffectiveEntitlements,
  formatMyr,
  getEffectivePlanPriceSen,
  getMalaysiaPeriodKey,
} from '../src/features/commerce/entitlementEngine';
import type { PaymentStatus } from '../src/types/commerce';
import { BOOTSTRAPPED_OWNER_EMAIL } from '../src/features/commerce/planDefaults';

function canTransitionTransactionStatus(from: PaymentStatus, to: PaymentStatus): boolean {
  if (from === to) return false;
  if (from === 'pending') {
    return to === 'verified' || to === 'failed' || to === 'cancelled';
  }
  if (from === 'verified') {
    return to === 'refunded';
  }
  return false;
}

export interface StoredCommercialUser {
  uid: string;
  email: string;
  displayName: string;
  studioName: string | null;
  accountStatus: AccountStatus;
  createdAt: string;
  lastActiveAt: string;
}

export interface ActorIdentity {
  uid: string;
  email: string;
  role?: PlatformRole;
}

interface CommerceStoreState {
  schemaVersion: number;
  ownerUids: string[];
  adminUids: string[];
  plans: Record<string, SubscriptionPlanConfig>;
  priceVersions: PlanPriceVersionRecord[];
  products: Record<string, PayPerExportProductConfig>;
  users: Record<string, StoredCommercialUser>;
  subscriptions: Record<string, UserSubscriptionRecord>;
  entitlementOverrides: Record<string, CustomerEntitlementOverride>;
  passes: Record<string, UserEntitlementPass>;
  usage: Record<string, UserUsageRecord>;
  aiLedger: AiCreditTransactionRecord[];
  transactions: Record<string, TransactionRecord>;
  invoices: Record<string, InvoiceRecord>;
  studioBranding: Record<string, StudioBrandingProfile>;
  notifications: NotificationRecord[];
  auditLogs: AdminAuditLogRecord[];
  systemSettings: SystemSettingsRecord;
  invoiceCounter: number;
}

export type { CommerceStoreState };

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function makeId(prefix: string): string {
  return `${prefix}_${randomHex(6)}`;
}

function createInitialState(): CommerceStoreState {
  const nowIso = new Date().toISOString();
  const plans: Record<string, SubscriptionPlanConfig> = {};
  const priceVersions: PlanPriceVersionRecord[] = [];

  for (const p of createDefaultSubscriptionPlans(nowIso)) {
    plans[p.id] = p;
    priceVersions.push({
      id: makeId('pv'),
      planId: p.id,
      planName: p.name,
      version: p.version,
      currency: 'MYR',
      monthlyPriceSen: p.monthlyPriceSen,
      annualPriceSen: p.annualPriceSen,
      promo: p.promo ?? null,
      quotas: { ...p.quotas },
      features: { ...p.features },
      watermarkEnabled: p.watermarkEnabled,
      allowDigitalPdfExport: p.allowDigitalPdfExport,
      effectiveFrom: p.effectiveFrom,
      applyToExistingSubscribers: false,
      affectedExistingSubscribersCount: 0,
      changeNote: 'Initial baseline pricing version',
      changedByUid: 'system',
      changedByEmail: 'system@leqiralbum.local',
      createdAt: nowIso,
    });
  }

  const products: Record<string, PayPerExportProductConfig> = {};
  for (const pr of createDefaultPayPerExportProducts(nowIso)) {
    products[pr.id] = pr;
  }

  return {
    schemaVersion: 2,
    ownerUids: [],
    adminUids: [],
    plans,
    priceVersions,
    products,
    users: {},
    subscriptions: {},
    entitlementOverrides: {},
    passes: {},
    usage: {},
    aiLedger: [],
    transactions: {},
    invoices: {},
    studioBranding: {},
    notifications: [],
    auditLogs: [],
    systemSettings: createDefaultSystemSettings(nowIso),
    invoiceCounter: 1000,
  };
}

function normalizeLoadedState(parsed: Partial<CommerceStoreState>): CommerceStoreState {
  const defaults = createInitialState();
  const nowIso = new Date().toISOString();

  const rawPlans =
    parsed.plans && Object.keys(parsed.plans).length > 0 ? parsed.plans : defaults.plans;
  const normalizedPlans: Record<string, SubscriptionPlanConfig> = {};
  for (const [id, plan] of Object.entries(rawPlans)) {
    normalizedPlans[id] = {
      ...plan,
      version: typeof plan.version === 'number' && plan.version >= 1 ? plan.version : 1,
      effectiveFrom: plan.effectiveFrom || plan.updatedAt || nowIso,
      promo: plan.promo ?? null,
      watermarkEnabled:
        typeof plan.watermarkEnabled === 'boolean'
          ? plan.watermarkEnabled
          : !plan.features?.watermarkFreeDigitalPdf,
      allowDigitalPdfExport:
        typeof plan.allowDigitalPdfExport === 'boolean' ? plan.allowDigitalPdfExport : true,
      createdAt: plan.createdAt || plan.updatedAt || nowIso,
      updatedByEmail: plan.updatedByEmail ?? null,
    };
  }

  const rawSubs = parsed.subscriptions ?? {};
  const normalizedSubs: Record<string, UserSubscriptionRecord> = {};
  for (const [uid, sub] of Object.entries(rawSubs)) {
    normalizedSubs[uid] = {
      ...sub,
      grantType:
        sub.grantType ??
        (sub.planId === 'free'
          ? 'free_default'
          : sub.lastTransactionId
          ? 'verified_payment'
          : 'admin_complimentary'),
      isTestSubscription: Boolean(sub.isTestSubscription),
      priceVersion: typeof sub.priceVersion === 'number' && sub.priceVersion >= 1 ? sub.priceVersion : 1,
      agreedPriceSen: typeof sub.agreedPriceSen === 'number' ? sub.agreedPriceSen : null,
      suspendedAt: sub.suspendedAt ?? null,
      grantedByUid: sub.grantedByUid ?? null,
      grantedByEmail: sub.grantedByEmail ?? null,
      grantReason: sub.grantReason ?? null,
      history: Array.isArray(sub.history) ? sub.history : [],
    };
  }

  const rawTxs = parsed.transactions ?? {};
  const normalizedTxs: Record<string, TransactionRecord> = {};
  for (const [id, tx] of Object.entries(rawTxs)) {
    normalizedTxs[id] = {
      ...tx,
      isVerifiedPayment:
        typeof tx.isVerifiedPayment === 'boolean'
          ? tx.isVerifiedPayment
          : tx.status === 'verified' && tx.gateway !== 'owner_manual' && tx.gateway !== 'internal_test',
      isTestRecord: Boolean(tx.isTestRecord || tx.gateway === 'internal_test'),
    };
  }

  const normalizedAuditLogs: AdminAuditLogRecord[] = Array.isArray(parsed.auditLogs)
    ? parsed.auditLogs.map((a) => ({
        ...a,
        actorRole: a.actorRole ?? 'owner',
      }))
    : [];

  return {
    ...defaults,
    ...parsed,
    schemaVersion: 2,
    ownerUids: Array.isArray(parsed.ownerUids) ? parsed.ownerUids : [],
    adminUids: Array.isArray(parsed.adminUids) ? parsed.adminUids : [],
    plans: normalizedPlans,
    priceVersions:
      Array.isArray(parsed.priceVersions) && parsed.priceVersions.length > 0
        ? parsed.priceVersions
        : defaults.priceVersions,
    products:
      parsed.products && Object.keys(parsed.products).length > 0
        ? parsed.products
        : defaults.products,
    subscriptions: normalizedSubs,
    entitlementOverrides: parsed.entitlementOverrides ?? {},
    transactions: normalizedTxs,
    auditLogs: normalizedAuditLogs,
    systemSettings: {
      ...defaults.systemSettings,
      ...(parsed.systemSettings ?? {}),
    },
  };
}

/**
 * Optional server-side transactional email hook.
 * Dispatches only if EMAIL_WEBHOOK_URL is explicitly configured on the server; never fakes delivery.
 */
function readEnv(key: string): string {
  try {
    if (typeof process !== 'undefined' && process.env) {
      return process.env[key] || '';
    }
  } catch {
    // Non-Node runtime
  }
  return '';
}

function isCloudflareWorkerRuntime(): boolean {
  return typeof (globalThis as Record<string, unknown>).WebSocketPair !== 'undefined';
}

async function dispatchEmailHookIfConfigured(payload: {
  to: string;
  subject: string;
  category: NotificationCategory;
  body: string;
}): Promise<void> {
  const hookUrl = readEnv('EMAIL_WEBHOOK_URL').trim();
  if (!hookUrl) return;
  try {
    const hookSecret = readEnv('EMAIL_WEBHOOK_SECRET');
    await fetch(hookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(hookSecret ? { 'X-Webhook-Secret': hookSecret } : {}),
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.warn('[LEQIR Email Hook] Non-blocking delivery error:', err);
  }
}

export interface CommerceStoreOptions {
  initialState?: Partial<CommerceStoreState> | null;
  onSave?: (state: CommerceStoreState) => void;
  envOwnerEmails?: string[];
  envOwnerUids?: string[];
}

/**
 * Server-authoritative commercial state store with pluggable persistence:
 * - Node.js: atomic JSON persistence on disk
 * - Cloudflare Workers Durable Objects: synchronous SQLite persistence via `options.onSave`
 * - Unit tests: isolated in-memory (`persistFilePath: null`)
 */
export class CommerceStore {
  private state: CommerceStoreState;
  private persistFilePath: string | null;
  private onSaveHook?: (state: CommerceStoreState) => void;
  private extraEnvOwnerEmails: string[];
  private extraEnvOwnerUids: string[];

  constructor(
    persistFilePath: string | null = isCloudflareWorkerRuntime()
      ? null
      : path.resolve(process.cwd(), '.data/leqir-commerce-store.json'),
    options?: CommerceStoreOptions
  ) {
    this.persistFilePath = persistFilePath;
    this.onSaveHook = options?.onSave;
    this.extraEnvOwnerEmails = (options?.envOwnerEmails ?? [])
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    this.extraEnvOwnerUids = (options?.envOwnerUids ?? []).map((u) => u.trim()).filter(Boolean);

    if (options?.initialState) {
      this.state = normalizeLoadedState(options.initialState);
    } else {
      this.state = this.loadFromDisk();
    }
  }

  exportState(): CommerceStoreState {
    return this.state;
  }

  hydrateState(parsed: Partial<CommerceStoreState>): void {
    this.state = normalizeLoadedState(parsed);
  }

  private loadFromDisk(): CommerceStoreState {
    if (!this.persistFilePath) return createInitialState();
    try {
      if (!fs.existsSync(this.persistFilePath)) {
        const fresh = createInitialState();
        this.writeStateToDisk(fresh);
        return fresh;
      }
      const raw = fs.readFileSync(this.persistFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CommerceStoreState>;
      return normalizeLoadedState(parsed);
    } catch (err) {
      console.warn('[CommerceStore] Failed to load existing store; initializing clean state:', err);
      return createInitialState();
    }
  }

  private writeStateToDisk(state: CommerceStoreState): void {
    if (!this.persistFilePath) return;
    try {
      const dir = path.dirname(this.persistFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const pid = typeof process !== 'undefined' && process.pid ? process.pid : 1;
      const tmpPath = `${this.persistFilePath}.${pid}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.persistFilePath);
    } catch (err) {
      console.error('[CommerceStore] Failed to persist state:', err);
    }
  }

  private save(): void {
    if (this.onSaveHook) {
      this.onSaveHook(this.state);
      return;
    }
    this.writeStateToDisk(this.state);
  }

  // ==========================================================================
  // TRUSTED ROLE REGISTRIES (OWNER SEPARATED FROM ORDINARY ADMIN)
  // ==========================================================================

  getOwnerUids(): Set<string> {
    return new Set(this.state.ownerUids);
  }

  getAdminUids(): Set<string> {
    return new Set(this.state.adminUids);
  }

  getUserRole(uid: string, email?: string): PlatformRole {
    const cleanEmail = (email || this.state.users[uid]?.email || '').toLowerCase();
    const envOwnerEmails = new Set<string>([
      BOOTSTRAPPED_OWNER_EMAIL.toLowerCase(),
      ...this.extraEnvOwnerEmails,
      ...readEnv('OWNER_EMAILS')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ]);
    const envOwnerUids = new Set<string>([
      ...this.extraEnvOwnerUids,
      ...readEnv('OWNER_UIDS')
        .split(',')
        .map((u) => u.trim())
        .filter(Boolean),
    ]);
    if (
      this.state.ownerUids.includes(uid) ||
      envOwnerUids.has(uid) ||
      (cleanEmail && envOwnerEmails.has(cleanEmail))
    ) {
      return 'owner';
    }
    if (this.state.adminUids.includes(uid)) {
      return 'admin';
    }
    return 'user';
  }

  ownerSetAdminRole(
    owner: ActorIdentity,
    targetUid: string,
    grantAdmin: boolean,
    note?: string
  ): { uid: string; role: PlatformRole } {
    const user = this.state.users[targetUid];
    if (!user) throw new Error('Customer account not found.');
    const currentRole = this.getUserRole(targetUid, user.email);
    if (currentRole === 'owner') {
      throw new Error('Platform Owner roles cannot be modified through ordinary admin role management.');
    }

    const exists = this.state.adminUids.includes(targetUid);
    if (grantAdmin && !exists) {
      this.state.adminUids.push(targetUid);
    } else if (!grantAdmin && exists) {
      this.state.adminUids = this.state.adminUids.filter((id) => id !== targetUid);
    }

    const nextRole = this.getUserRole(targetUid, user.email);
    this.appendAuditLog({
      adminUid: owner.uid,
      adminEmail: owner.email,
      actorRole: 'owner',
      action: grantAdmin ? 'grant_admin_role' : 'revoke_admin_role',
      targetType: 'role',
      targetId: targetUid,
      summary: `${grantAdmin ? 'Granted' : 'Revoked'} ordinary Admin role for ${user.email}${
        note ? ` — ${note}` : ''
      }`,
      beforeSnapshot: { role: currentRole },
      afterSnapshot: { role: nextRole },
    });
    this.save();
    return { uid: targetUid, role: nextRole };
  }

  // ==========================================================================
  // SYSTEM SETTINGS & PAYMENT GATEWAY HOLD MODE
  // ==========================================================================

  getSystemSettings(): SystemSettingsRecord {
    return { ...this.state.systemSettings };
  }

  ownerUpdateSystemSettings(
    owner: ActorIdentity,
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
  ): SystemSettingsRecord {
    const prev = { ...this.state.systemSettings };
    const nextMode =
      patch.paymentGatewayMode === 'live'
        ? 'live'
        : patch.paymentGatewayMode === 'hold'
        ? 'hold'
        : prev.paymentGatewayMode;

    // When in HOLD mode, real checkout is strictly disabled!
    const nextCheckoutEnabled =
      nextMode === 'hold'
        ? false
        : typeof patch.checkoutEnabled === 'boolean'
        ? patch.checkoutEnabled
        : prev.checkoutEnabled;

    const next: SystemSettingsRecord = {
      ...prev,
      paymentGatewayMode: nextMode,
      checkoutEnabled: nextCheckoutEnabled,
      paymentHoldNotice:
        typeof patch.paymentHoldNotice === 'string'
          ? patch.paymentHoldNotice.trim().slice(0, 400)
          : prev.paymentHoldNotice,
      allowInternalTestSubscriptions:
        typeof patch.allowInternalTestSubscriptions === 'boolean'
          ? patch.allowInternalTestSubscriptions
          : prev.allowInternalTestSubscriptions,
      defaultWatermarkText:
        typeof patch.defaultWatermarkText === 'string' && patch.defaultWatermarkText.trim()
          ? patch.defaultWatermarkText.trim().slice(0, 80)
          : prev.defaultWatermarkText,
      maintenanceBanner:
        typeof patch.maintenanceBanner === 'string'
          ? patch.maintenanceBanner.trim().slice(0, 260)
          : prev.maintenanceBanner,
      futureGatewayAdapter:
        patch.futureGatewayAdapter &&
        ['toyyibpay', 'billplz', 'stripe', 'unselected'].includes(patch.futureGatewayAdapter)
          ? patch.futureGatewayAdapter
          : prev.futureGatewayAdapter,
      updatedAt: new Date().toISOString(),
      updatedByUid: owner.uid,
      updatedByEmail: owner.email,
    };

    this.state.systemSettings = next;
    this.appendAuditLog({
      adminUid: owner.uid,
      adminEmail: owner.email,
      actorRole: 'owner',
      action: 'update_system_settings',
      targetType: 'settings',
      targetId: 'system_settings',
      summary: `Updated system settings (Payment Mode: ${next.paymentGatewayMode.toUpperCase()}, Checkout: ${
        next.checkoutEnabled ? 'Enabled' : 'Disabled'
      })`,
      beforeSnapshot: {
        paymentGatewayMode: prev.paymentGatewayMode,
        checkoutEnabled: prev.checkoutEnabled,
        allowInternalTestSubscriptions: prev.allowInternalTestSubscriptions,
      },
      afterSnapshot: {
        paymentGatewayMode: next.paymentGatewayMode,
        checkoutEnabled: next.checkoutEnabled,
        allowInternalTestSubscriptions: next.allowInternalTestSubscriptions,
      },
    });
    this.save();
    return { ...next };
  }

  // ==========================================================================
  // PLANS, SAFE PRICE VERSIONING & PAY-PER-EXPORT CATALOG
  // ==========================================================================

  listPlans(includeInactive = false): SubscriptionPlanConfig[] {
    return Object.values(this.state.plans)
      .filter((p) => includeInactive || p.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  getPlan(planId: string): SubscriptionPlanConfig | null {
    return this.state.plans[planId] ?? null;
  }

  listPriceVersions(planId?: string): PlanPriceVersionRecord[] {
    return this.state.priceVersions
      .filter((v) => !planId || v.planId === planId)
      .slice()
      .reverse();
  }

  listProducts(includeInactive = false): PayPerExportProductConfig[] {
    return Object.values(this.state.products)
      .filter((p) => includeInactive || p.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  getProduct(productId: string): PayPerExportProductConfig | null {
    return this.state.products[productId] ?? null;
  }

  /**
   * Owner-only plan creator/editor with safe Price Versioning & grandfathering protection.
   * Existing subscribers' agreedPriceSen and priceVersion are NEVER silently modified unless
   * `options.applyToExistingSubscribers === true` is explicitly selected by the Owner.
   */
  upsertPlanOwner(
    owner: ActorIdentity,
    planInput: Partial<SubscriptionPlanConfig> & { id: string; name: string },
    options?: {
      effectiveFrom?: string;
      applyToExistingSubscribers?: boolean;
      changeNote?: string;
      auditActionOverride?: AdminAuditLogRecord['action'];
    }
  ): {
    plan: SubscriptionPlanConfig;
    priceVersion: PlanPriceVersionRecord;
    affectedExistingSubscribersCount: number;
  } {
    const nowIso = new Date().toISOString();
    const id = String(planInput.id || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '');
    if (!id) throw new Error('Plan ID is required (lowercase letters, digits, hyphens, underscores).');

    const name = String(planInput.name || '').trim().slice(0, 80);
    if (!name) throw new Error('Plan name is required.');

    const existing = this.state.plans[id] ?? null;
    const nextVersion = existing ? (existing.version || 1) + 1 : 1;

    const effectiveFromRaw = options?.effectiveFrom || planInput.effectiveFrom || nowIso;
    const effectiveFrom = Number.isNaN(Date.parse(effectiveFromRaw)) ? nowIso : effectiveFromRaw;
    const applyToExisting = Boolean(options?.applyToExistingSubscribers);
    const changeNote = (
      options?.changeNote ||
      (existing ? `Published version ${nextVersion} of ${name}` : `Created new plan "${name}"`)
    )
      .trim()
      .slice(0, 240);

    const incomingQuotas: PlanQuotas = {
      maxActiveProjects: Math.round(
        Number(planInput.quotas?.maxActiveProjects ?? existing?.quotas.maxActiveProjects ?? 2)
      ),
      maxStorageBytes: Math.max(
        10 * 1024 * 1024,
        Math.round(
          Number(planInput.quotas?.maxStorageBytes ?? existing?.quotas.maxStorageBytes ?? 500 * 1024 * 1024)
        )
      ),
      maxStoredFiles: Math.round(
        Number(planInput.quotas?.maxStoredFiles ?? existing?.quotas.maxStoredFiles ?? 200)
      ),
      monthlyAiCredits: Math.max(
        0,
        Math.round(
          Number(planInput.quotas?.monthlyAiCredits ?? existing?.quotas.monthlyAiCredits ?? 15)
        )
      ),
      monthlyPdfExports: Math.round(
        Number(planInput.quotas?.monthlyPdfExports ?? existing?.quotas.monthlyPdfExports ?? 5)
      ),
      maxTeamMembers: Math.max(
        1,
        Math.round(Number(planInput.quotas?.maxTeamMembers ?? existing?.quotas.maxTeamMembers ?? 1))
      ),
    };

    const incomingFeatures: PlanFeatures = {
      watermarkFreeDigitalPdf: Boolean(
        planInput.features?.watermarkFreeDigitalPdf ??
          existing?.features.watermarkFreeDigitalPdf ??
          false
      ),
      highResPrintPdf300Dpi: Boolean(
        planInput.features?.highResPrintPdf300Dpi ??
          existing?.features.highResPrintPdf300Dpi ??
          false
      ),
      premiumTemplates: Boolean(
        planInput.features?.premiumTemplates ?? existing?.features.premiumTemplates ?? false
      ),
      commercialRights: Boolean(
        planInput.features?.commercialRights ?? existing?.features.commercialRights ?? false
      ),
      studioBranding: Boolean(
        planInput.features?.studioBranding ?? existing?.features.studioBranding ?? false
      ),
      clientPresentationMode: Boolean(
        planInput.features?.clientPresentationMode ??
          existing?.features.clientPresentationMode ??
          false
      ),
      teamCollaboration: Boolean(
        planInput.features?.teamCollaboration ?? existing?.features.teamCollaboration ?? false
      ),
      prioritySupport: Boolean(
        planInput.features?.prioritySupport ?? existing?.features.prioritySupport ?? false
      ),
    };

    // Keep explicit watermarkEnabled aligned with features.watermarkFreeDigitalPdf
    const watermarkEnabled =
      typeof planInput.watermarkEnabled === 'boolean'
        ? planInput.watermarkEnabled
        : !incomingFeatures.watermarkFreeDigitalPdf;
    incomingFeatures.watermarkFreeDigitalPdf = !watermarkEnabled;

    const allowDigitalPdfExport =
      typeof planInput.allowDigitalPdfExport === 'boolean'
        ? planInput.allowDigitalPdfExport
        : existing?.allowDigitalPdfExport ?? true;

    let sanitizedPromo: PlanPromoConfig | null = null;
    if (planInput.promo && planInput.promo.enabled) {
      sanitizedPromo = {
        enabled: true,
        label: String(planInput.promo.label || 'Limited Promo').trim().slice(0, 60),
        promoMonthlyPriceSen: Math.max(
          0,
          Math.round(Number(planInput.promo.promoMonthlyPriceSen) || 0)
        ),
        promoAnnualPriceSen: Math.max(
          0,
          Math.round(Number(planInput.promo.promoAnnualPriceSen) || 0)
        ),
        startsAt:
          planInput.promo.startsAt && !Number.isNaN(Date.parse(planInput.promo.startsAt))
            ? planInput.promo.startsAt
            : null,
        endsAt:
          planInput.promo.endsAt && !Number.isNaN(Date.parse(planInput.promo.endsAt))
            ? planInput.promo.endsAt
            : null,
      };
    }

    const monthlyPriceSen = Math.max(
      0,
      Math.round(Number(planInput.monthlyPriceSen ?? existing?.monthlyPriceSen ?? 0))
    );
    const annualPriceSen = Math.max(
      0,
      Math.round(Number(planInput.annualPriceSen ?? existing?.annualPriceSen ?? 0))
    );

    const deliverables = Array.isArray(planInput.deliverables)
      ? planInput.deliverables
          .map((d) => String(d).trim())
          .filter(Boolean)
          .slice(0, 12)
      : existing?.deliverables ?? [];

    const sanitized: SubscriptionPlanConfig = {
      id,
      name,
      tagline: String(planInput.tagline ?? existing?.tagline ?? '').trim().slice(0, 140),
      audience: String(planInput.audience ?? existing?.audience ?? '').trim().slice(0, 120),
      description: String(planInput.description ?? existing?.description ?? '').trim().slice(0, 400),
      currency: 'MYR',
      monthlyPriceSen,
      annualPriceSen,
      promo: sanitizedPromo,
      version: nextVersion,
      effectiveFrom,
      watermarkEnabled,
      allowDigitalPdfExport,
      isActive: typeof planInput.isActive === 'boolean' ? planInput.isActive : existing?.isActive ?? true,
      isHighlighted:
        typeof planInput.isHighlighted === 'boolean'
          ? planInput.isHighlighted
          : existing?.isHighlighted ?? false,
      sortOrder: Math.max(
        0,
        Math.round(Number(planInput.sortOrder ?? existing?.sortOrder ?? Object.keys(this.state.plans).length + 1))
      ),
      quotas: incomingQuotas,
      features: incomingFeatures,
      deliverables,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
      updatedByEmail: owner.email,
    };

    // Safely handle existing subscribers on this plan
    let affectedExistingSubscribersCount = 0;
    if (existing && applyToExisting) {
      for (const sub of Object.values(this.state.subscriptions)) {
        if (sub.planId !== id) continue;
        if (sub.status !== 'active' && sub.status !== 'trial') continue;
        const newAgreedPriceSen =
          sub.grantType === 'admin_complimentary' || sub.grantType === 'internal_test'
            ? 0
            : sub.billingInterval === 'annual'
            ? sanitized.annualPriceSen
            : sanitized.monthlyPriceSen;

        sub.priceVersion = nextVersion;
        sub.agreedPriceSen = newAgreedPriceSen;
        sub.updatedAt = nowIso;
        sub.history.push({
          id: makeId('subh'),
          action: 'price_version_migrated',
          fromPlanId: sub.planId,
          toPlanId: sub.planId,
          fromStatus: sub.status,
          toStatus: sub.status,
          grantType: sub.grantType,
          priceVersion: nextVersion,
          agreedPriceSen: newAgreedPriceSen,
          periodEnd: sub.currentPeriodEnd,
          actorUid: owner.uid,
          actorEmail: owner.email,
          note: `Explicitly migrated to ${sanitized.name} v${nextVersion}: ${changeNote}`,
          createdAt: nowIso,
        });

        const usage = this.state.usage[sub.uid];
        if (usage) {
          usage.aiCreditsIncludedMonthly = sanitized.quotas.monthlyAiCredits;
          usage.updatedAt = nowIso;
        }

        this.pushNotification({
          uid: sub.uid,
          category: 'plan_feature',
          title: `${sanitized.name} Plan Updated (v${nextVersion})`,
          message: `The LEQIR ALBUM owner updated your ${sanitized.name} plan configuration (effective ${effectiveFrom.slice(
            0,
            10
          )}).`,
          actionUrl: '/dashboard/billing',
        });

        affectedExistingSubscribersCount += 1;
      }
    }

    this.state.plans[id] = sanitized;

    const versionRecord: PlanPriceVersionRecord = {
      id: makeId('pv'),
      planId: id,
      planName: sanitized.name,
      version: nextVersion,
      currency: 'MYR',
      monthlyPriceSen: sanitized.monthlyPriceSen,
      annualPriceSen: sanitized.annualPriceSen,
      promo: sanitized.promo ? { ...sanitized.promo } : null,
      quotas: { ...sanitized.quotas },
      features: { ...sanitized.features },
      watermarkEnabled: sanitized.watermarkEnabled,
      allowDigitalPdfExport: sanitized.allowDigitalPdfExport,
      effectiveFrom,
      applyToExistingSubscribers: applyToExisting,
      affectedExistingSubscribersCount,
      changeNote,
      changedByUid: owner.uid,
      changedByEmail: owner.email,
      createdAt: nowIso,
    };
    this.state.priceVersions.push(versionRecord);

    this.appendAuditLog({
      adminUid: owner.uid,
      adminEmail: owner.email,
      actorRole: owner.role ?? 'owner',
      action:
        options?.auditActionOverride ??
        (existing ? 'publish_price_version' : 'create_plan_config'),
      targetType: 'plan',
      targetId: id,
      summary: `${existing ? `Published v${nextVersion} of` : 'Created'} plan "${sanitized.name}" (${formatMyr(
        sanitized.monthlyPriceSen
      )}/mo, ${applyToExisting ? `applied to ${affectedExistingSubscribersCount} existing` : 'new subscribers only'})`,
      beforeSnapshot: existing
        ? {
            version: existing.version,
            monthlyPriceSen: existing.monthlyPriceSen,
            annualPriceSen: existing.annualPriceSen,
            quotas: existing.quotas,
          }
        : null,
      afterSnapshot: {
        version: sanitized.version,
        monthlyPriceSen: sanitized.monthlyPriceSen,
        annualPriceSen: sanitized.annualPriceSen,
        promo: sanitized.promo,
        applyToExistingSubscribers: applyToExisting,
        affectedExistingSubscribersCount,
        quotas: sanitized.quotas,
      },
    });

    this.save();
    return { plan: sanitized, priceVersion: versionRecord, affectedExistingSubscribersCount };
  }

  /**
   * Backwards-compatible wrapper retained for Phase 7 tests.
   */
  upsertPlanAdmin(
    admin: ActorIdentity,
    planInput: SubscriptionPlanConfig
  ): SubscriptionPlanConfig {
    return this.upsertPlanOwner(admin, planInput, {
      applyToExistingSubscribers: false,
      changeNote: 'Updated plan configuration',
      auditActionOverride: 'update_plan_config',
    }).plan;
  }

  upsertProductAdmin(
    admin: ActorIdentity,
    productInput: PayPerExportProductConfig
  ): PayPerExportProductConfig {
    const nowIso = new Date().toISOString();
    const id = productInput.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!id) throw new Error('Product ID is required.');
    const existing = this.state.products[id] ?? null;
    const sanitized: PayPerExportProductConfig = {
      ...productInput,
      id,
      currency: 'MYR',
      priceSen: Math.max(100, Math.round(Number(productInput.priceSen) || 100)),
      grantQuantity: Math.max(1, Math.round(Number(productInput.grantQuantity) || 1)),
      sortOrder: Math.max(0, Math.round(Number(productInput.sortOrder) || 10)),
      updatedAt: nowIso,
    };
    this.state.products[id] = sanitized;
    this.appendAuditLog({
      adminUid: admin.uid,
      adminEmail: admin.email,
      actorRole: admin.role ?? 'owner',
      action: 'update_product_config',
      targetType: 'product',
      targetId: id,
      summary: `${existing ? 'Updated' : 'Created'} pay-per-export product "${sanitized.name}" (${formatMyr(
        sanitized.priceSen
      )})`,
      beforeSnapshot: existing ? { priceSen: existing.priceSen, grantQuantity: existing.grantQuantity } : null,
      afterSnapshot: { priceSen: sanitized.priceSen, grantQuantity: sanitized.grantQuantity },
    });
    this.save();
    return sanitized;
  }

  // ==========================================================================
  // USER ONBOARDING, MIGRATION & ENTITLEMENT RESOLUTION
  // ==========================================================================

  ensureUserInitialized(params: {
    uid: string;
    email: string;
    displayName?: string;
    studioName?: string | null;
    legacyPlan?: string | null;
  }): {
    user: StoredCommercialUser;
    subscription: UserSubscriptionRecord;
    usage: UserUsageRecord;
    studioBranding: StudioBrandingProfile;
  } {
    const nowIso = new Date().toISOString();
    const periodKey = getMalaysiaPeriodKey();
    let changed = false;

    let user = this.state.users[params.uid];
    if (!user) {
      user = {
        uid: params.uid,
        email: params.email.toLowerCase(),
        displayName: params.displayName || params.email || 'Studio Member',
        studioName: params.studioName ?? null,
        accountStatus: 'active',
        createdAt: nowIso,
        lastActiveAt: nowIso,
      };
      this.state.users[params.uid] = user;
      changed = true;
    } else {
      user.lastActiveAt = nowIso;
      if (params.email && user.email !== params.email.toLowerCase()) {
        user.email = params.email.toLowerCase();
        changed = true;
      }
      if (params.displayName && user.displayName !== params.displayName) {
        user.displayName = params.displayName;
        changed = true;
      }
    }

    let sub = this.state.subscriptions[params.uid];
    if (!sub) {
      const mappedPlanId = mapLegacyPlanToPhase7PlanId(params.legacyPlan);
      const isMigratedPaid = mappedPlanId !== 'free';
      const targetPlan = this.state.plans[mappedPlanId] ?? this.state.plans.free;
      sub = {
        uid: params.uid,
        planId: targetPlan.id,
        status: isMigratedPaid ? 'active' : 'free',
        grantType: isMigratedPaid ? 'admin_complimentary' : 'free_default',
        isTestSubscription: false,
        billingInterval: 'monthly',
        priceVersion: targetPlan.version || 1,
        agreedPriceSen: isMigratedPaid ? 0 : 0,
        startedAt: nowIso,
        currentPeriodStart: nowIso,
        currentPeriodEnd: isMigratedPaid
          ? new Date(Date.now() + 30 * 86_400_000).toISOString()
          : null,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        suspendedAt: null,
        gateway: null,
        lastTransactionId: null,
        grantedByUid: null,
        grantedByEmail: null,
        grantReason: isMigratedPaid ? `Migrated from legacy plan (${params.legacyPlan})` : null,
        legacyPlanMigratedFrom: params.legacyPlan ?? null,
        history: [
          {
            id: makeId('subh'),
            action: 'initialized',
            fromPlanId: null,
            toPlanId: targetPlan.id,
            fromStatus: null,
            toStatus: isMigratedPaid ? 'active' : 'free',
            grantType: isMigratedPaid ? 'admin_complimentary' : 'free_default',
            priceVersion: targetPlan.version || 1,
            agreedPriceSen: 0,
            periodEnd: isMigratedPaid
              ? new Date(Date.now() + 30 * 86_400_000).toISOString()
              : null,
            actorUid: 'system',
            actorEmail: 'system@leqiralbum.local',
            note: isMigratedPaid
              ? `Initialized via legacy plan migration (${params.legacyPlan})`
              : 'Initialized on Free starter tier',
            createdAt: nowIso,
          },
        ],
        updatedAt: nowIso,
      };
      this.state.subscriptions[params.uid] = sub;
      changed = true;
    }

    // Automatic subscription expiration enforcement
    if (
      sub.planId !== 'free' &&
      (sub.status === 'active' || sub.status === 'trial' || sub.status === 'cancelled') &&
      sub.currentPeriodEnd &&
      Date.parse(sub.currentPeriodEnd) <= Date.now()
    ) {
      const prevStatus = sub.status;
      sub.status = 'expired';
      sub.updatedAt = nowIso;
      sub.history.push({
        id: makeId('subh'),
        action: 'expired',
        fromPlanId: sub.planId,
        toPlanId: sub.planId,
        fromStatus: prevStatus,
        toStatus: 'expired',
        grantType: sub.grantType,
        priceVersion: sub.priceVersion,
        agreedPriceSen: sub.agreedPriceSen,
        periodEnd: sub.currentPeriodEnd,
        actorUid: 'system',
        actorEmail: 'system@leqiralbum.local',
        note: 'Subscription period ended automatically',
        createdAt: nowIso,
      });
      this.pushNotification({
        uid: params.uid,
        category: 'subscription_expiry',
        title: 'Subscription Period Ended',
        message:
          'Your subscription period has ended and your account has reverted to the Free plan. All existing albums remain safely accessible.',
        actionUrl: '/dashboard/billing',
        dedupeKey: `sub_expired_${sub.currentPeriodEnd}`,
      });
      changed = true;
    }

    const plan = this.state.plans[sub.planId] ?? this.state.plans.free;
    let usage = this.state.usage[params.uid];
    if (!usage) {
      usage = {
        uid: params.uid,
        periodKey,
        activeProjectsCount: 0,
        storedFilesCount: 0,
        storageBytesUsed: 0,
        digitalPdfExportsThisPeriod: 0,
        highResPdfExportsThisPeriod: 0,
        totalPdfExportsAllTime: 0,
        aiCreditsIncludedMonthly: plan.quotas.monthlyAiCredits,
        aiCreditsPurchasedBonus: 0,
        aiCreditsUsedThisPeriod: 0,
        aiOperationsThisPeriod: 0,
        updatedAt: nowIso,
      };
      this.state.usage[params.uid] = usage;
      changed = true;
    } else if (usage.periodKey !== periodKey) {
      usage.periodKey = periodKey;
      usage.digitalPdfExportsThisPeriod = 0;
      usage.highResPdfExportsThisPeriod = 0;
      usage.aiCreditsUsedThisPeriod = 0;
      usage.aiOperationsThisPeriod = 0;
      usage.aiCreditsIncludedMonthly = plan.quotas.monthlyAiCredits;
      usage.updatedAt = nowIso;
      changed = true;
    }

    let branding = this.state.studioBranding[params.uid];
    if (!branding) {
      branding = {
        uid: params.uid,
        studioName: user.studioName || `${user.displayName} Studio`,
        photographerName: user.displayName,
        tagline: 'Fine Art Editorial Photobooks',
        website: '',
        contactEmail: user.email,
        logoDataUrl: null,
        primaryColor: '#292826',
        accentColor: '#8B7355',
        pdfFooterText: `Crafted by ${user.studioName || user.displayName}`,
        showColophonInPdf: true,
        clientPresentationEnabled: true,
        updatedAt: nowIso,
      };
      this.state.studioBranding[params.uid] = branding;
      changed = true;
    }

    if (changed) this.save();
    return { user, subscription: sub, usage, studioBranding: branding };
  }

  getUserPasses(uid: string): UserEntitlementPass[] {
    return Object.values(this.state.passes)
      .filter((p) => p.uid === uid)
      .sort((a, b) => b.grantedAt.localeCompare(a.grantedAt));
  }

  getCustomerEntitlementOverride(uid: string): CustomerEntitlementOverride | null {
    return this.state.entitlementOverrides[uid] ?? null;
  }

  getVerifiedEntitlements(uid: string): VerifiedEntitlementSnapshot {
    const user = this.state.users[uid];
    if (!user) {
      throw new Error('User commercial profile is not initialized.');
    }
    const sub = this.state.subscriptions[uid];
    const usage = this.state.usage[uid];
    const passes = this.getUserPasses(uid);
    const override = this.state.entitlementOverrides[uid] ?? null;
    return evaluateEffectiveEntitlements({
      uid,
      accountStatus: user.accountStatus,
      subscription: sub,
      plans: this.listPlans(true),
      passes,
      usage,
      override,
    });
  }

  getUserTransactions(uid: string): TransactionRecord[] {
    return Object.values(this.state.transactions)
      .filter((t) => t.uid === uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getUserInvoices(uid: string): InvoiceRecord[] {
    return Object.values(this.state.invoices)
      .filter((i) => i.uid === uid)
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  }

  getUserAiLedger(uid: string, limit = 30): AiCreditTransactionRecord[] {
    return this.state.aiLedger
      .filter((r) => r.uid === uid)
      .slice(-limit)
      .reverse();
  }

  listAllAiLedgerAdmin(limit = 150): AiCreditTransactionRecord[] {
    return this.state.aiLedger.slice(-limit).reverse();
  }

  getUserNotifications(uid: string, limit = 40): NotificationRecord[] {
    return this.state.notifications
      .filter((n) => n.uid === uid)
      .slice(-limit)
      .reverse();
  }

  private pushNotification(params: {
    uid: string;
    category: NotificationCategory;
    title: string;
    message: string;
    actionUrl?: string | null;
    dedupeKey?: string | null;
  }): NotificationRecord | null {
    if (params.dedupeKey) {
      const exists = this.state.notifications.some(
        (n) => n.uid === params.uid && n.dedupeKey === params.dedupeKey
      );
      if (exists) return null;
    }
    const record = createNotificationRecord({
      id: makeId('ntf'),
      uid: params.uid,
      category: params.category,
      title: params.title,
      message: params.message,
      actionUrl: params.actionUrl,
      dedupeKey: params.dedupeKey,
    });
    this.state.notifications.push(record);
    if (this.state.notifications.length > 5000) {
      this.state.notifications = this.state.notifications.slice(-4000);
    }

    const targetUser = this.state.users[params.uid];
    if (targetUser?.email) {
      void dispatchEmailHookIfConfigured({
        to: targetUser.email,
        subject: `LEQIR ALBUM — ${params.title}`,
        category: params.category,
        body: params.message,
      });
    }
    return record;
  }

  private evaluateAndEmitQuotaNotifications(uid: string): void {
    const ent = this.getVerifiedEntitlements(uid);
    const periodKey = getMalaysiaPeriodKey();
    const existingKeys = new Set(
      this.state.notifications
        .filter((n) => n.uid === uid && n.dedupeKey)
        .map((n) => n.dedupeKey as string)
    );
    const alerts = detectThresholdNotifications(ent, periodKey, existingKeys);
    for (const a of alerts) {
      this.pushNotification({
        uid,
        category: a.category,
        title: a.title,
        message: a.message,
        actionUrl: a.actionUrl,
        dedupeKey: a.dedupeKey,
      });
    }
  }

  markNotificationRead(uid: string, notificationId: string): boolean {
    const found = this.state.notifications.find((n) => n.id === notificationId && n.uid === uid);
    if (!found) return false;
    found.read = true;
    this.save();
    return true;
  }

  markAllNotificationsRead(uid: string): number {
    let count = 0;
    for (const n of this.state.notifications) {
      if (n.uid === uid && !n.read) {
        n.read = true;
        count++;
      }
    }
    if (count > 0) this.save();
    return count;
  }

  // ==========================================================================
  // USAGE SYNC & SERVER-SIDE QUOTA AUTHORIZATION
  // ==========================================================================

  syncUsageSnapshot(
    uid: string,
    snapshot: {
      activeProjectsCount?: number;
      storedFilesCount?: number;
      storageBytesUsed?: number;
    }
  ): VerifiedEntitlementSnapshot {
    const usage = this.state.usage[uid];
    if (!usage) throw new Error('User usage record not initialized.');
    if (typeof snapshot.activeProjectsCount === 'number' && snapshot.activeProjectsCount >= 0) {
      usage.activeProjectsCount = Math.round(snapshot.activeProjectsCount);
    }
    if (typeof snapshot.storedFilesCount === 'number' && snapshot.storedFilesCount >= 0) {
      usage.storedFilesCount = Math.round(snapshot.storedFilesCount);
    }
    if (typeof snapshot.storageBytesUsed === 'number' && snapshot.storageBytesUsed >= 0) {
      usage.storageBytesUsed = Math.round(snapshot.storageBytesUsed);
    }
    usage.updatedAt = new Date().toISOString();
    this.evaluateAndEmitQuotaNotifications(uid);
    this.save();
    return this.getVerifiedEntitlements(uid);
  }

  authorizeProjectCreation(uid: string, currentActiveProjects?: number): QuotaCheckResult {
    const usage = this.state.usage[uid];
    if (typeof currentActiveProjects === 'number' && currentActiveProjects >= 0 && usage) {
      usage.activeProjectsCount = Math.max(usage.activeProjectsCount, Math.round(currentActiveProjects));
      usage.updatedAt = new Date().toISOString();
      this.save();
    }
    const ent = this.getVerifiedEntitlements(uid);
    return checkProjectCreationQuota(
      ent,
      typeof currentActiveProjects === 'number'
        ? currentActiveProjects
        : ent.usage.activeProjectsCount
    );
  }

  authorizeStorageUpload(
    uid: string,
    incomingBytes: number,
    incomingFileCount = 1
  ): QuotaCheckResult {
    const ent = this.getVerifiedEntitlements(uid);
    return checkStorageUploadQuota(ent, incomingBytes, incomingFileCount);
  }

  authorizeAndRecordPdfExport(params: {
    uid: string;
    profile: 'digital' | 'print-300dpi';
    exportKey: string;
  }): {
    decision: QuotaCheckResult;
    entitlements: VerifiedEntitlementSnapshot;
    studioBranding: StudioBrandingProfile | null;
  } {
    const { uid, profile, exportKey } = params;
    const ent = this.getVerifiedEntitlements(uid);
    const passes = this.getUserPasses(uid);
    const decision = checkPdfExportAuthorization({
      entitlements: ent,
      passes,
      profile,
      exportKey,
    });

    if (!decision.allowed) {
      return { decision, entitlements: ent, studioBranding: null };
    }

    const usage = this.state.usage[uid];
    const alreadyCountedForKey = passes.some((p) => p.claimedKeys.includes(exportKey));

    if (decision.consumePassId) {
      const pass = this.state.passes[decision.consumePassId];
      if (!pass || pass.consumedClaims >= pass.totalClaims) {
        return {
          decision: {
            allowed: false,
            code: 'HIGH_RES_REQUIRES_UPGRADE',
            message: 'This one-time export pass has already been claimed.',
            recommendedProductId: profile === 'print-300dpi' ? 'ppe_high_res_pdf' : 'ppe_digital_pdf',
          },
          entitlements: ent,
          studioBranding: null,
        };
      }
      if (!pass.claimedKeys.includes(exportKey)) {
        pass.consumedClaims += 1;
        pass.claimedKeys.push(exportKey);
      }
    }

    if (usage && !alreadyCountedForKey) {
      if (profile === 'print-300dpi') {
        usage.highResPdfExportsThisPeriod += 1;
      } else {
        usage.digitalPdfExportsThisPeriod += 1;
      }
      usage.totalPdfExportsAllTime += 1;
      usage.updatedAt = new Date().toISOString();
    }

    this.evaluateAndEmitQuotaNotifications(uid);
    this.save();

    const updatedEnt = this.getVerifiedEntitlements(uid);
    const branding = updatedEnt.features.studioBranding ? this.state.studioBranding[uid] ?? null : null;
    return {
      decision,
      entitlements: updatedEnt,
      studioBranding: branding,
    };
  }

  // ==========================================================================
  // AI CREDITS: ATOMIC RESERVE / COMMIT / AUTOMATIC REFUND ON FAILURE
  // ==========================================================================

  reserveAiCredits(params: {
    uid: string;
    action: AiCreditActionType;
    idempotencyKey: string;
  }): {
    allowed: boolean;
    alreadyReserved?: boolean;
    reservationId: string | null;
    cost: number;
    remainingAfter: number;
    quotaError?: QuotaCheckResult;
  } {
    const cost = AI_ACTION_CREDIT_COSTS[params.action] ?? 1;
    const existing = this.state.aiLedger.find(
      (r) => r.uid === params.uid && r.idempotencyKey === params.idempotencyKey
    );
    if (existing) {
      return {
        allowed: existing.status !== 'refunded',
        alreadyReserved: true,
        reservationId: existing.id,
        cost,
        remainingAfter: this.getVerifiedEntitlements(params.uid).aiCreditsRemaining,
      };
    }

    const ent = this.getVerifiedEntitlements(params.uid);
    const check = checkAiCreditAuthorization(ent, cost);
    if (!check.allowed) {
      return {
        allowed: false,
        reservationId: null,
        cost,
        remainingAfter: ent.aiCreditsRemaining,
        quotaError: check,
      };
    }

    const usage = this.state.usage[params.uid];
    usage.aiCreditsUsedThisPeriod += cost;
    usage.aiOperationsThisPeriod += 1;
    usage.updatedAt = new Date().toISOString();

    const updatedEnt = this.getVerifiedEntitlements(params.uid);
    const tx: AiCreditTransactionRecord = {
      id: makeId('aic'),
      uid: params.uid,
      idempotencyKey: params.idempotencyKey,
      action: params.action,
      deltaCredits: -cost,
      balanceAfter: updatedEnt.aiCreditsRemaining,
      status: 'reserved',
      note: `Reserved ${cost} AI credit(s) for ${params.action}`,
      createdAt: new Date().toISOString(),
    };
    this.state.aiLedger.push(tx);
    if (this.state.aiLedger.length > 10000) {
      this.state.aiLedger = this.state.aiLedger.slice(-8000);
    }
    this.save();

    return {
      allowed: true,
      reservationId: tx.id,
      cost,
      remainingAfter: updatedEnt.aiCreditsRemaining,
    };
  }

  commitAiCredits(uid: string, reservationId: string): void {
    const tx = this.state.aiLedger.find((r) => r.id === reservationId && r.uid === uid);
    if (!tx || tx.status !== 'reserved') return;
    tx.status = 'committed';
    tx.note = `${tx.note} (completed)`;
    this.evaluateAndEmitQuotaNotifications(uid);
    this.save();
  }

  refundAiCredits(uid: string, reservationId: string, reason: string): number {
    const tx = this.state.aiLedger.find((r) => r.id === reservationId && r.uid === uid);
    if (!tx || tx.status === 'refunded') {
      return this.getVerifiedEntitlements(uid).aiCreditsRemaining;
    }
    const refundAmount = Math.abs(tx.deltaCredits);
    tx.status = 'refunded';

    const usage = this.state.usage[uid];
    if (usage) {
      usage.aiCreditsUsedThisPeriod = Math.max(0, usage.aiCreditsUsedThisPeriod - refundAmount);
      usage.aiOperationsThisPeriod = Math.max(0, usage.aiOperationsThisPeriod - 1);
      usage.updatedAt = new Date().toISOString();
    }

    const updatedEnt = this.getVerifiedEntitlements(uid);
    this.state.aiLedger.push({
      id: makeId('aic'),
      uid,
      idempotencyKey: `refund_${tx.id}`,
      action: 'refund',
      deltaCredits: refundAmount,
      balanceAfter: updatedEnt.aiCreditsRemaining,
      status: 'committed',
      referenceId: tx.id,
      note: `Automatic refund (+${refundAmount} credits): ${reason.slice(0, 140)}`,
      createdAt: new Date().toISOString(),
    });
    this.save();
    return updatedEnt.aiCreditsRemaining;
  }

  // ==========================================================================
  // STUDIO BRANDING (SERVER-VERIFIED ENTITLEMENT ONLY)
  // ==========================================================================

  updateStudioBranding(
    uid: string,
    patch: Partial<Omit<StudioBrandingProfile, 'uid' | 'updatedAt'>>
  ): { ok: true; profile: StudioBrandingProfile } | { ok: false; error: string } {
    const ent = this.getVerifiedEntitlements(uid);
    if (!ent.features.studioBranding) {
      return {
        ok: false,
        error:
          'Studio Branding & Photographer Profile require an active Creator or Studio subscription (or Owner entitlement grant).',
      };
    }

    const current = this.state.studioBranding[uid];
    const hexRegex = /^#[0-9A-Fa-f]{6}$/;

    const next: StudioBrandingProfile = {
      ...current,
      studioName:
        typeof patch.studioName === 'string'
          ? patch.studioName.trim().slice(0, 120)
          : current.studioName,
      photographerName:
        typeof patch.photographerName === 'string'
          ? patch.photographerName.trim().slice(0, 120)
          : current.photographerName,
      tagline:
        typeof patch.tagline === 'string' ? patch.tagline.trim().slice(0, 180) : current.tagline,
      website:
        typeof patch.website === 'string' ? patch.website.trim().slice(0, 200) : current.website,
      contactEmail:
        typeof patch.contactEmail === 'string'
          ? patch.contactEmail.trim().slice(0, 160)
          : current.contactEmail,
      logoDataUrl:
        patch.logoDataUrl === null
          ? null
          : typeof patch.logoDataUrl === 'string' &&
            patch.logoDataUrl.startsWith('data:image/') &&
            patch.logoDataUrl.length <= 400_000
          ? patch.logoDataUrl
          : current.logoDataUrl,
      primaryColor:
        typeof patch.primaryColor === 'string' && hexRegex.test(patch.primaryColor)
          ? patch.primaryColor
          : current.primaryColor,
      accentColor:
        typeof patch.accentColor === 'string' && hexRegex.test(patch.accentColor)
          ? patch.accentColor
          : current.accentColor,
      pdfFooterText:
        typeof patch.pdfFooterText === 'string'
          ? patch.pdfFooterText.trim().slice(0, 160)
          : current.pdfFooterText,
      showColophonInPdf:
        typeof patch.showColophonInPdf === 'boolean'
          ? patch.showColophonInPdf
          : current.showColophonInPdf,
      clientPresentationEnabled:
        typeof patch.clientPresentationEnabled === 'boolean'
          ? patch.clientPresentationEnabled
          : current.clientPresentationEnabled,
      updatedAt: new Date().toISOString(),
    };

    this.state.studioBranding[uid] = next;
    if (this.state.users[uid]) {
      this.state.users[uid].studioName = next.studioName || null;
    }
    this.save();
    return { ok: true, profile: next };
  }

  // ==========================================================================
  // TRANSACTIONS, VERIFIED PAYMENT ACTIVATION & SUBSCRIPTION LIFECYCLE
  // ==========================================================================

  createPendingTransaction(params: {
    uid: string;
    userEmail: string;
    gateway: PaymentGatewayId;
    kind: 'subscription' | 'pay_per_export';
    planId?: string | null;
    billingInterval?: BillingInterval | null;
    productId?: string | null;
    productType?: PayPerExportProductConfig['type'] | null;
    amountSen: number;
    description: string;
  }): TransactionRecord {
    const nowIso = new Date().toISOString();
    const tx: TransactionRecord = {
      id: makeId('txn'),
      uid: params.uid,
      userEmail: params.userEmail.toLowerCase(),
      gateway: params.gateway,
      gatewayBillCode: null,
      gatewayTransactionRef: null,
      kind: params.kind,
      isVerifiedPayment: false,
      isTestRecord: false,
      planId: params.planId ?? null,
      billingInterval: params.billingInterval ?? null,
      productId: params.productId ?? null,
      productType: params.productType ?? null,
      amountSen: Math.max(100, Math.round(params.amountSen)),
      currency: 'MYR',
      status: 'pending',
      description: params.description,
      paymentUrl: null,
      webhookEventsProcessed: [],
      failureReason: null,
      createdAt: nowIso,
      verifiedAt: null,
      updatedAt: nowIso,
    };
    this.state.transactions[tx.id] = tx;
    this.save();
    return tx;
  }

  attachGatewayBill(
    transactionId: string,
    billCode: string,
    paymentUrl: string
  ): TransactionRecord | null {
    const tx = this.state.transactions[transactionId];
    if (!tx) return null;
    tx.gatewayBillCode = billCode;
    tx.paymentUrl = paymentUrl;
    tx.updatedAt = new Date().toISOString();
    this.save();
    return tx;
  }

  getTransaction(transactionId: string): TransactionRecord | null {
    return this.state.transactions[transactionId] ?? null;
  }

  findTransactionByGatewayBillCode(
    gateway: PaymentGatewayId,
    billCode: string
  ): TransactionRecord | null {
    return (
      Object.values(this.state.transactions).find(
        (t) => t.gateway === gateway && t.gatewayBillCode === billCode
      ) ?? null
    );
  }

  verifyAndFulfillTransaction(params: {
    transactionId: string;
    gatewayTransactionRef: string | null;
    webhookEventId: string;
  }): {
    applied: boolean;
    duplicate: boolean;
    transaction: TransactionRecord | null;
    invoice: InvoiceRecord | null;
  } {
    const tx = this.state.transactions[params.transactionId];
    if (!tx) {
      return { applied: false, duplicate: false, transaction: null, invoice: null };
    }

    if (tx.webhookEventsProcessed.includes(params.webhookEventId) || tx.status === 'verified') {
      const existingInv =
        Object.values(this.state.invoices).find((i) => i.transactionId === tx.id) ?? null;
      return { applied: false, duplicate: true, transaction: tx, invoice: existingInv };
    }

    if (!canTransitionTransactionStatus(tx.status, 'verified')) {
      return { applied: false, duplicate: false, transaction: tx, invoice: null };
    }

    const nowIso = new Date().toISOString();
    tx.status = 'verified';
    tx.isVerifiedPayment = true;
    tx.isTestRecord = false;
    tx.gatewayTransactionRef = params.gatewayTransactionRef;
    tx.verifiedAt = nowIso;
    tx.updatedAt = nowIso;
    tx.webhookEventsProcessed.push(params.webhookEventId);

    const user = this.state.users[tx.uid];
    if (!user) {
      this.ensureUserInitialized({ uid: tx.uid, email: tx.userEmail });
    }

    this.state.invoiceCounter += 1;
    const invNumber = `LQR-${new Date().getFullYear()}-${String(this.state.invoiceCounter).padStart(
      5,
      '0'
    )}`;
    const invoice: InvoiceRecord = {
      id: makeId('inv'),
      invoiceNumber: invNumber,
      uid: tx.uid,
      transactionId: tx.id,
      customerName: this.state.users[tx.uid]?.displayName || tx.userEmail,
      customerEmail: tx.userEmail,
      studioName: this.state.users[tx.uid]?.studioName || null,
      description: tx.description,
      amountSen: tx.amountSen,
      currency: 'MYR',
      status: 'paid',
      issuedAt: nowIso,
      gateway: tx.gateway as PaymentGatewayId,
    };
    this.state.invoices[invoice.id] = invoice;

    if (tx.kind === 'subscription' && tx.planId) {
      const plan = this.state.plans[tx.planId];
      if (plan) {
        const interval: BillingInterval = tx.billingInterval === 'annual' ? 'annual' : 'monthly';
        const periodDays = interval === 'annual' ? 365 : 30;
        const periodEnd = new Date(Date.now() + periodDays * 86_400_000).toISOString();

        const currentSub = this.state.subscriptions[tx.uid];
        const history: SubscriptionHistoryEvent[] = [
          ...(currentSub?.history ?? []),
          {
            id: makeId('subh'),
            action: 'verified_payment',
            fromPlanId: currentSub?.planId ?? null,
            toPlanId: plan.id,
            fromStatus: currentSub?.status ?? null,
            toStatus: 'active',
            grantType: 'verified_payment',
            priceVersion: plan.version || 1,
            agreedPriceSen: tx.amountSen,
            periodEnd,
            actorUid: tx.uid,
            actorEmail: tx.userEmail,
            note: `Verified payment ${formatMyr(tx.amountSen)} (Invoice ${invNumber})`,
            createdAt: nowIso,
          },
        ];

        this.state.subscriptions[tx.uid] = {
          uid: tx.uid,
          planId: plan.id,
          status: 'active',
          grantType: 'verified_payment',
          isTestSubscription: false,
          billingInterval: interval,
          priceVersion: plan.version || 1,
          agreedPriceSen: tx.amountSen,
          startedAt: currentSub?.startedAt || nowIso,
          currentPeriodStart: nowIso,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          suspendedAt: null,
          gateway: tx.gateway as PaymentGatewayId,
          lastTransactionId: tx.id,
          grantedByUid: null,
          grantedByEmail: null,
          grantReason: null,
          history,
          updatedAt: nowIso,
        };

        const usage = this.state.usage[tx.uid];
        if (usage) {
          usage.aiCreditsIncludedMonthly = Math.max(
            usage.aiCreditsIncludedMonthly,
            plan.quotas.monthlyAiCredits
          );
          usage.updatedAt = nowIso;
        }

        this.pushNotification({
          uid: tx.uid,
          category: 'payment_success',
          title: `${plan.name} Plan Activated`,
          message: `Payment of ${formatMyr(tx.amountSen)} verified (Invoice ${invNumber}). Your ${
            plan.name
          } subscription is now active.`,
          actionUrl: '/dashboard/billing',
          dedupeKey: `tx_verified_${tx.id}`,
        });
      }
    } else if (tx.kind === 'pay_per_export' && tx.productId) {
      const product = this.state.products[tx.productId];
      if (product) {
        if (product.type === 'ai_credits') {
          const usage = this.state.usage[tx.uid];
          if (usage) {
            usage.aiCreditsPurchasedBonus += product.grantQuantity;
            usage.updatedAt = nowIso;
          }
          const updatedEnt = this.getVerifiedEntitlements(tx.uid);
          this.state.aiLedger.push({
            id: makeId('aic'),
            uid: tx.uid,
            idempotencyKey: `purchase_${tx.id}`,
            action: 'purchase',
            deltaCredits: product.grantQuantity,
            balanceAfter: updatedEnt.aiCreditsRemaining,
            status: 'committed',
            referenceId: tx.id,
            note: `Purchased ${product.name} (+${product.grantQuantity} credits)`,
            createdAt: nowIso,
          });
        } else {
          const pass: UserEntitlementPass = {
            id: makeId('pass'),
            uid: tx.uid,
            productId: product.id,
            productType: product.type,
            transactionId: tx.id,
            totalClaims: product.grantQuantity,
            consumedClaims: 0,
            claimedKeys: [],
            grantedAt: nowIso,
            expiresAt: null,
          };
          this.state.passes[pass.id] = pass;
        }

        this.pushNotification({
          uid: tx.uid,
          category: 'payment_success',
          title: 'Add-On Purchase Verified',
          message: `Payment of ${formatMyr(tx.amountSen)} verified (Invoice ${invNumber}). "${
            product.name
          }" has been credited to your account.`,
          actionUrl: '/dashboard/billing',
          dedupeKey: `tx_verified_${tx.id}`,
        });
      }
    }

    this.save();
    return { applied: true, duplicate: false, transaction: tx, invoice };
  }

  markTransactionFailed(params: {
    transactionId: string;
    reason: string;
    webhookEventId?: string;
  }): TransactionRecord | null {
    const tx = this.state.transactions[params.transactionId];
    if (!tx) return null;
    if (!canTransitionTransactionStatus(tx.status, 'failed')) {
      return tx;
    }
    tx.status = 'failed';
    tx.failureReason = params.reason.slice(0, 240);
    tx.updatedAt = new Date().toISOString();
    if (params.webhookEventId && !tx.webhookEventsProcessed.includes(params.webhookEventId)) {
      tx.webhookEventsProcessed.push(params.webhookEventId);
    }

    this.pushNotification({
      uid: tx.uid,
      category: 'payment_failed',
      title: 'Payment Could Not Be Completed',
      message: `${tx.description} (${formatMyr(tx.amountSen)}) did not complete: ${
        tx.failureReason
      }. No charges were applied to your plan.`,
      actionUrl: '/dashboard/billing',
      dedupeKey: `tx_failed_${tx.id}`,
    });

    this.save();
    return tx;
  }

  cancelSubscription(uid: string): UserSubscriptionRecord {
    const sub = this.state.subscriptions[uid];
    if (!sub) throw new Error('Subscription not found.');
    if (sub.planId === 'free') return sub;

    const nowIso = new Date().toISOString();
    const prevStatus = sub.status;
    sub.status = 'cancelled';
    sub.cancelAtPeriodEnd = true;
    sub.cancelledAt = nowIso;
    sub.updatedAt = nowIso;
    sub.history.push({
      id: makeId('subh'),
      action: 'cancelled',
      fromPlanId: sub.planId,
      toPlanId: sub.planId,
      fromStatus: prevStatus,
      toStatus: 'cancelled',
      grantType: sub.grantType,
      priceVersion: sub.priceVersion,
      agreedPriceSen: sub.agreedPriceSen,
      periodEnd: sub.currentPeriodEnd,
      actorUid: uid,
      actorEmail: this.state.users[uid]?.email || '',
      note: 'Customer scheduled cancellation at period end',
      createdAt: nowIso,
    });

    this.pushNotification({
      uid,
      category: 'subscription_expiry',
      title: 'Subscription Cancellation Scheduled',
      message:
        'Your subscription will not renew. You retain full access to your current plan until the end of the billing period.',
      actionUrl: '/dashboard/billing',
      dedupeKey: `sub_cancel_${nowIso.slice(0, 10)}`,
    });

    this.save();
    return sub;
  }

  downgradeToFree(uid: string): UserSubscriptionRecord {
    const sub = this.state.subscriptions[uid];
    if (!sub) throw new Error('Subscription not found.');
    const nowIso = new Date().toISOString();
    const prevPlan = sub.planId;
    const prevStatus = sub.status;
    sub.planId = 'free';
    sub.status = 'free';
    sub.grantType = 'free_default';
    sub.isTestSubscription = false;
    sub.cancelAtPeriodEnd = false;
    sub.cancelledAt = nowIso;
    sub.currentPeriodEnd = null;
    sub.agreedPriceSen = 0;
    sub.updatedAt = nowIso;
    sub.history.push({
      id: makeId('subh'),
      action: 'downgraded',
      fromPlanId: prevPlan,
      toPlanId: 'free',
      fromStatus: prevStatus,
      toStatus: 'free',
      grantType: 'free_default',
      priceVersion: this.state.plans.free?.version || 1,
      agreedPriceSen: 0,
      periodEnd: null,
      actorUid: uid,
      actorEmail: this.state.users[uid]?.email || '',
      note: 'Customer downgraded to Free plan',
      createdAt: nowIso,
    });
    this.save();
    return sub;
  }

  // ==========================================================================
  // OWNER SUBSCRIPTION, ENTITLEMENT OVERRIDE & AI CREDIT OPERATIONS
  // ==========================================================================

  private appendAuditLog(entry: Omit<AdminAuditLogRecord, 'id' | 'createdAt'>): AdminAuditLogRecord {
    const record: AdminAuditLogRecord = {
      id: makeId('aud'),
      ...entry,
      createdAt: new Date().toISOString(),
    };
    this.state.auditLogs.push(record);
    if (this.state.auditLogs.length > 5000) {
      this.state.auditLogs = this.state.auditLogs.slice(-4000);
    }
    return record;
  }

  /**
   * Owner-only subscription management:
   * - Assign plan (upgrade / downgrade)
   * - Grant Complimentary subscription (`admin_complimentary`)
   * - Grant Internal TEST subscription (`internal_test`, clearly badged TEST, NEVER counted as verified revenue)
   * - Set custom duration days or explicit expiry date
   */
  ownerManageSubscription(
    owner: ActorIdentity,
    params: {
      targetUid: string;
      planId: string;
      grantType?: SubscriptionGrantType;
      billingInterval?: BillingInterval;
      durationDays?: number;
      expiresAt?: string | null;
      status?: SubscriptionStatus;
      bonusAiCredits?: number;
      note?: string;
    }
  ): { subscription: UserSubscriptionRecord; entitlements: VerifiedEntitlementSnapshot } {
    const user = this.state.users[params.targetUid];
    if (!user) throw new Error('Customer not found.');
    const plan = this.state.plans[params.planId];
    if (!plan) throw new Error(`Unknown subscription plan "${params.planId}".`);

    const grantType: SubscriptionGrantType =
      plan.id === 'free'
        ? 'free_default'
        : params.grantType === 'internal_test'
        ? 'internal_test'
        : 'admin_complimentary';

    if (
      grantType === 'internal_test' &&
      !this.state.systemSettings.allowInternalTestSubscriptions
    ) {
      throw new Error(
        'Internal TEST subscriptions are currently disabled in Owner System Settings.'
      );
    }

    const nowIso = new Date().toISOString();
    const prev = this.state.subscriptions[params.targetUid];
    const interval: BillingInterval = params.billingInterval === 'annual' ? 'annual' : 'monthly';
    const nextStatus: SubscriptionStatus =
      params.status ?? (plan.id === 'free' ? 'free' : 'active');

    let periodEnd: string | null = null;
    if (plan.id !== 'free') {
      if (params.expiresAt && !Number.isNaN(Date.parse(params.expiresAt))) {
        periodEnd = new Date(params.expiresAt).toISOString();
      } else {
        const durationDays =
          typeof params.durationDays === 'number' && params.durationDays > 0
            ? Math.min(3650, Math.round(params.durationDays))
            : interval === 'annual'
            ? 365
            : 30;
        periodEnd = new Date(Date.now() + durationDays * 86_400_000).toISOString();
      }
    }

    const isTest = grantType === 'internal_test';
    const prevPlan = prev ? this.state.plans[prev.planId] : null;
    const historyAction: SubscriptionHistoryEvent['action'] = isTest
      ? 'test_grant'
      : grantType === 'admin_complimentary'
      ? 'complimentary_grant'
      : prevPlan && plan.sortOrder > prevPlan.sortOrder
      ? 'upgraded'
      : prevPlan && plan.sortOrder < prevPlan.sortOrder
      ? 'downgraded'
      : 'plan_assigned';

    // Administrative complimentary & internal test grants NEVER masquerade as verified payments (agreedPriceSen = 0)
    const effectivePrice = getEffectivePlanPriceSen(plan, interval);
    const agreedPriceSen =
      grantType === 'admin_complimentary' || grantType === 'internal_test' || plan.id === 'free'
        ? 0
        : effectivePrice.activePriceSen;

    const noteClean = (params.note || '').trim().slice(0, 240);
    const historyEvent: SubscriptionHistoryEvent = {
      id: makeId('subh'),
      action: historyAction,
      fromPlanId: prev?.planId ?? null,
      toPlanId: plan.id,
      fromStatus: prev?.status ?? null,
      toStatus: nextStatus,
      grantType,
      priceVersion: plan.version || 1,
      agreedPriceSen,
      periodEnd,
      actorUid: owner.uid,
      actorEmail: owner.email,
      note:
        noteClean ||
        (isTest
          ? `Internal TEST subscription (${plan.name})`
          : grantType === 'admin_complimentary'
          ? `Administrative complimentary grant (${plan.name})`
          : `Assigned ${plan.name} plan`),
      createdAt: nowIso,
    };

    const nextSub: UserSubscriptionRecord = {
      uid: params.targetUid,
      planId: plan.id,
      status: nextStatus,
      grantType,
      isTestSubscription: isTest,
      billingInterval: interval,
      priceVersion: plan.version || 1,
      agreedPriceSen,
      startedAt: prev?.startedAt || nowIso,
      currentPeriodStart: nowIso,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      suspendedAt: nextStatus === 'suspended' ? nowIso : null,
      gateway: null,
      lastTransactionId: prev?.lastTransactionId ?? null,
      grantedByUid: owner.uid,
      grantedByEmail: owner.email,
      grantReason: noteClean || historyEvent.note,
      history: [...(prev?.history ?? []), historyEvent],
      updatedAt: nowIso,
    };

    this.state.subscriptions[params.targetUid] = nextSub;

    // Record clearly labelled non-verified ledger marker for complimentary / TEST grants
    if (plan.id !== 'free' && (grantType === 'admin_complimentary' || grantType === 'internal_test')) {
      const markerTx: TransactionRecord = {
        id: makeId(isTest ? 'test' : 'comp'),
        uid: params.targetUid,
        userEmail: user.email,
        gateway: isTest ? 'internal_test' : 'owner_manual',
        gatewayBillCode: null,
        gatewayTransactionRef: null,
        kind: isTest ? 'internal_test_grant' : 'complimentary_grant',
        isVerifiedPayment: false,
        isTestRecord: isTest,
        planId: plan.id,
        billingInterval: interval,
        productId: null,
        productType: null,
        amountSen: 0,
        currency: 'MYR',
        status: isTest ? 'test' : 'complimentary',
        description: isTest
          ? `[TEST — NOT A VERIFIED PAYMENT] Internal test ${plan.name} (${interval})`
          : `[COMPLIMENTARY GRANT — RM 0] Owner granted ${plan.name} (${interval})`,
        paymentUrl: null,
        webhookEventsProcessed: [],
        failureReason: null,
        createdAt: nowIso,
        verifiedAt: null,
        updatedAt: nowIso,
      };
      this.state.transactions[markerTx.id] = markerTx;
    }

    const usage = this.state.usage[params.targetUid];
    if (usage) {
      usage.aiCreditsIncludedMonthly = plan.quotas.monthlyAiCredits;
      if (typeof params.bonusAiCredits === 'number' && params.bonusAiCredits !== 0) {
        usage.aiCreditsPurchasedBonus = Math.max(
          0,
          usage.aiCreditsPurchasedBonus + Math.round(params.bonusAiCredits)
        );
      }
      usage.updatedAt = nowIso;
    }

    this.pushNotification({
      uid: params.targetUid,
      category: 'plan_feature',
      title: isTest
        ? `Internal TEST Plan Active: ${plan.name}`
        : `Subscription Updated to ${plan.name}`,
      message: isTest
        ? `An internal TEST subscription (${plan.name}) was assigned for evaluation.${
            noteClean ? ` Note: ${noteClean}` : ''
          }`
        : `The LEQIR ALBUM studio owner assigned your account to the ${plan.name} plan (${
            grantType === 'admin_complimentary' ? 'Complimentary Administrative Grant' : 'Active'
          }).${noteClean ? ` Note: ${noteClean}` : ''}`,
      actionUrl: '/dashboard/billing',
    });

    this.appendAuditLog({
      adminUid: owner.uid,
      adminEmail: owner.email,
      actorRole: owner.role ?? 'owner',
      action: isTest
        ? 'grant_test_subscription'
        : grantType === 'admin_complimentary'
        ? 'grant_complimentary_subscription'
        : 'assign_plan',
      targetType: 'subscription',
      targetId: params.targetUid,
      summary: `${
        isTest
          ? 'Granted internal TEST subscription'
          : grantType === 'admin_complimentary'
          ? 'Granted complimentary subscription'
          : 'Assigned plan'
      } "${plan.name}" (${nextStatus}) to ${user.email}${noteClean ? ` — ${noteClean}` : ''}`,
      beforeSnapshot: prev
        ? {
            planId: prev.planId,
            status: prev.status,
            grantType: prev.grantType,
            currentPeriodEnd: prev.currentPeriodEnd,
          }
        : null,
      afterSnapshot: {
        planId: nextSub.planId,
        status: nextSub.status,
        grantType: nextSub.grantType,
        isTestSubscription: nextSub.isTestSubscription,
        currentPeriodEnd: nextSub.currentPeriodEnd,
      },
    });

    this.save();
    return { subscription: nextSub, entitlements: this.getVerifiedEntitlements(params.targetUid) };
  }

  ownerExtendSubscriptionExpiry(
    owner: ActorIdentity,
    params: {
      targetUid: string;
      extendDays?: number;
      newExpiresAt?: string;
      note?: string;
    }
  ): { subscription: UserSubscriptionRecord; entitlements: VerifiedEntitlementSnapshot } {
    const user = this.state.users[params.targetUid];
    if (!user) throw new Error('Customer not found.');
    const sub = this.state.subscriptions[params.targetUid];
    if (!sub) throw new Error('Customer subscription not found.');
    if (sub.planId === 'free') {
      throw new Error('Cannot extend expiry on the Free plan. Assign a paid or complimentary plan first.');
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const prevEnd = sub.currentPeriodEnd;
    const prevStatus = sub.status;

    let nextEndIso: string;
    if (params.newExpiresAt && !Number.isNaN(Date.parse(params.newExpiresAt))) {
      nextEndIso = new Date(params.newExpiresAt).toISOString();
    } else {
      const days = Math.max(1, Math.min(3650, Math.round(Number(params.extendDays) || 30)));
      const baseMs =
        sub.currentPeriodEnd && Date.parse(sub.currentPeriodEnd) > nowMs
          ? Date.parse(sub.currentPeriodEnd)
          : nowMs;
      nextEndIso = new Date(baseMs + days * 86_400_000).toISOString();
    }

    sub.currentPeriodEnd = nextEndIso;
    if (sub.status === 'expired' || sub.status === 'cancelled') {
      sub.status = 'active';
      sub.cancelAtPeriodEnd = false;
    }
    sub.updatedAt = nowIso;

    const noteClean = (params.note || 'Owner extended subscription expiry date').trim().slice(0, 240);
    sub.history.push({
      id: makeId('subh'),
      action: 'extended',
      fromPlanId: sub.planId,
      toPlanId: sub.planId,
      fromStatus: prevStatus,
      toStatus: sub.status,
      grantType: sub.grantType,
      priceVersion: sub.priceVersion,
      agreedPriceSen: sub.agreedPriceSen,
      periodEnd: nextEndIso,
      actorUid: owner.uid,
      actorEmail: owner.email,
      note: noteClean,
      createdAt: nowIso,
    });

    this.appendAuditLog({
      adminUid: owner.uid,
      adminEmail: owner.email,
      actorRole: owner.role ?? 'owner',
      action: 'extend_subscription',
      targetType: 'subscription',
      targetId: params.targetUid,
      summary: `Extended ${user.email}'s ${sub.planId} subscription expiry to ${nextEndIso.slice(0, 10)}`,
      beforeSnapshot: { currentPeriodEnd: prevEnd, status: prevStatus },
      afterSnapshot: { currentPeriodEnd: nextEndIso, status: sub.status },
    });

    this.save();
    return { subscription: sub, entitlements: this.getVerifiedEntitlements(params.targetUid) };
  }

  ownerUpdateSubscriptionLifecycle(
    owner: ActorIdentity,
    params: {
      targetUid: string;
      action: 'suspend' | 'reactivate' | 'cancel';
      note?: string;
    }
  ): { subscription: UserSubscriptionRecord; entitlements: VerifiedEntitlementSnapshot } {
    const user = this.state.users[params.targetUid];
    if (!user) throw new Error('Customer not found.');
    const sub = this.state.subscriptions[params.targetUid];
    if (!sub) throw new Error('Customer subscription not found.');

    const nowIso = new Date().toISOString();
    const prevStatus = sub.status;
    const noteClean = (params.note || '').trim().slice(0, 240);

    if (params.action === 'suspend') {
      sub.status = 'suspended';
      sub.suspendedAt = nowIso;
    } else if (params.action === 'reactivate') {
      sub.status = sub.planId === 'free' ? 'free' : 'active';
      sub.suspendedAt = null;
      sub.cancelAtPeriodEnd = false;
      if (
        sub.planId !== 'free' &&
        sub.currentPeriodEnd &&
        Date.parse(sub.currentPeriodEnd) <= Date.now()
      ) {
        sub.currentPeriodEnd = new Date(Date.now() + 30 * 86_400_000).toISOString();
      }
    } else if (params.action === 'cancel') {
      sub.status = 'cancelled';
      sub.cancelAtPeriodEnd = true;
      sub.cancelledAt = nowIso;
    }
    sub.updatedAt = nowIso;

    const historyAction: SubscriptionHistoryEvent['action'] =
      params.action === 'suspend'
        ? 'suspended'
        : params.action === 'reactivate'
        ? 'reactivated'
        : 'cancelled';

    sub.history.push({
      id: makeId('subh'),
      action: historyAction,
      fromPlanId: sub.planId,
      toPlanId: sub.planId,
      fromStatus: prevStatus,
      toStatus: sub.status,
      grantType: sub.grantType,
      priceVersion: sub.priceVersion,
      agreedPriceSen: sub.agreedPriceSen,
      periodEnd: sub.currentPeriodEnd,
      actorUid: owner.uid,
      actorEmail: owner.email,
      note: noteClean || `Owner ${historyAction} subscription`,
      createdAt: nowIso,
    });

    this.appendAuditLog({
      adminUid: owner.uid,
      adminEmail: owner.email,
      actorRole: owner.role ?? 'owner',
      action:
        params.action === 'suspend'
          ? 'suspend_subscription'
          : params.action === 'reactivate'
          ? 'reactivate_subscription'
          : 'cancel_subscription',
      targetType: 'subscription',
      targetId: params.targetUid,
      summary: `${
        params.action === 'suspend'
          ? 'Suspended'
          : params.action === 'reactivate'
          ? 'Reactivated'
          : 'Cancelled'
      } subscription for ${user.email}${noteClean ? ` — ${noteClean}` : ''}`,
      beforeSnapshot: { status: prevStatus },
      afterSnapshot: { status: sub.status, currentPeriodEnd: sub.currentPeriodEnd },
    });

    this.save();
    return { subscription: sub, entitlements: this.getVerifiedEntitlements(params.targetUid) };
  }

  /**
   * Centralized Customer Entitlement Override (server-enforced).
   */
  ownerSetEntitlementOverride(
    owner: ActorIdentity,
    targetUid: string,
    patch: {
      quotas?: Partial<PlanQuotas>;
      features?: Partial<PlanFeatures>;
      watermarkEnabled?: boolean;
      allowDigitalPdfExport?: boolean;
      note: string;
    }
  ): { override: CustomerEntitlementOverride; entitlements: VerifiedEntitlementSnapshot } {
    const user = this.state.users[targetUid];
    if (!user) throw new Error('Customer not found.');

    const prev = this.state.entitlementOverrides[targetUid] ?? null;
    const nowIso = new Date().toISOString();

    const sanitizedQuotas: Partial<PlanQuotas> = {};
    if (patch.quotas) {
      if (typeof patch.quotas.maxActiveProjects === 'number' && Number.isFinite(patch.quotas.maxActiveProjects)) {
        sanitizedQuotas.maxActiveProjects = Math.round(patch.quotas.maxActiveProjects);
      }
      if (typeof patch.quotas.maxStorageBytes === 'number' && Number.isFinite(patch.quotas.maxStorageBytes)) {
        sanitizedQuotas.maxStorageBytes = Math.max(10 * 1024 * 1024, Math.round(patch.quotas.maxStorageBytes));
      }
      if (typeof patch.quotas.maxStoredFiles === 'number' && Number.isFinite(patch.quotas.maxStoredFiles)) {
        sanitizedQuotas.maxStoredFiles = Math.round(patch.quotas.maxStoredFiles);
      }
      if (typeof patch.quotas.monthlyAiCredits === 'number' && Number.isFinite(patch.quotas.monthlyAiCredits)) {
        sanitizedQuotas.monthlyAiCredits = Math.max(0, Math.round(patch.quotas.monthlyAiCredits));
      }
      if (typeof patch.quotas.monthlyPdfExports === 'number' && Number.isFinite(patch.quotas.monthlyPdfExports)) {
        sanitizedQuotas.monthlyPdfExports = Math.round(patch.quotas.monthlyPdfExports);
      }
      if (typeof patch.quotas.maxTeamMembers === 'number' && Number.isFinite(patch.quotas.maxTeamMembers)) {
        sanitizedQuotas.maxTeamMembers = Math.max(1, Math.round(patch.quotas.maxTeamMembers));
      }
    }

    const sanitizedFeatures: Partial<PlanFeatures> = {};
    if (patch.features) {
      const keys: Array<keyof PlanFeatures> = [
        'watermarkFreeDigitalPdf',
        'highResPrintPdf300Dpi',
        'premiumTemplates',
        'commercialRights',
        'studioBranding',
        'clientPresentationMode',
        'teamCollaboration',
        'prioritySupport',
      ];
      for (const k of keys) {
        if (typeof patch.features[k] === 'boolean') {
          sanitizedFeatures[k] = patch.features[k];
        }
      }
    }

    const nextOverride: CustomerEntitlementOverride = {
      uid: targetUid,
      quotas: Object.keys(sanitizedQuotas).length > 0 ? sanitizedQuotas : undefined,
      features: Object.keys(sanitizedFeatures).length > 0 ? sanitizedFeatures : undefined,
      watermarkEnabled:
        typeof patch.watermarkEnabled === 'boolean' ? patch.watermarkEnabled : undefined,
      allowDigitalPdfExport:
        typeof patch.allowDigitalPdfExport === 'boolean' ? patch.allowDigitalPdfExport : undefined,
      note: (patch.note || 'Manual Owner entitlement adjustment').trim().slice(0, 240),
      updatedByUid: owner.uid,
      updatedByEmail: owner.email,
      updatedAt: nowIso,
    };

    this.state.entitlementOverrides[targetUid] = nextOverride;

    this.appendAuditLog({
      adminUid: owner.uid,
      adminEmail: owner.email,
      actorRole: owner.role ?? 'owner',
      action: 'update_entitlement_override',
      targetType: 'entitlement',
      targetId: targetUid,
      summary: `Updated entitlement overrides for ${user.email}: ${nextOverride.note}`,
      beforeSnapshot: prev ? { quotas: prev.quotas, features: prev.features } : null,
      afterSnapshot: {
        quotas: nextOverride.quotas,
        features: nextOverride.features,
        watermarkEnabled: nextOverride.watermarkEnabled,
      },
    });

    this.save();
    return {
      override: nextOverride,
      entitlements: this.getVerifiedEntitlements(targetUid),
    };
  }

  ownerClearEntitlementOverride(
    owner: ActorIdentity,
    targetUid: string,
    note?: string
  ): VerifiedEntitlementSnapshot {
    const user = this.state.users[targetUid];
    if (!user) throw new Error('Customer not found.');
    const prev = this.state.entitlementOverrides[targetUid] ?? null;
    delete this.state.entitlementOverrides[targetUid];

    this.appendAuditLog({
      adminUid: owner.uid,
      adminEmail: owner.email,
      actorRole: owner.role ?? 'owner',
      action: 'clear_entitlement_override',
      targetType: 'entitlement',
      targetId: targetUid,
      summary: `Reset entitlement overrides to plan defaults for ${user.email}${
        note ? ` — ${note}` : ''
      }`,
      beforeSnapshot: prev ? { quotas: prev.quotas, features: prev.features } : null,
      afterSnapshot: null,
    });

    this.save();
    return this.getVerifiedEntitlements(targetUid);
  }

  ownerAdjustAiCredits(
    owner: ActorIdentity,
    params: {
      targetUid: string;
      deltaCredits: number;
      note: string;
    }
  ): { entitlements: VerifiedEntitlementSnapshot; ledgerEntry: AiCreditTransactionRecord } {
    const user = this.state.users[params.targetUid];
    if (!user) throw new Error('Customer not found.');
    const usage = this.state.usage[params.targetUid];
    if (!usage) throw new Error('Customer usage record not initialized.');

    const delta = Math.round(Number(params.deltaCredits) || 0);
    if (delta === 0) throw new Error('Credit adjustment must be a non-zero integer.');

    const prevBonus = usage.aiCreditsPurchasedBonus;
    const prevRemaining = this.getVerifiedEntitlements(params.targetUid).aiCreditsRemaining;
    const nowIso = new Date().toISOString();

    if (delta > 0) {
      usage.aiCreditsPurchasedBonus += delta;
    } else {
      const deduct = Math.abs(delta);
      const fromBonus = Math.min(usage.aiCreditsPurchasedBonus, deduct);
      usage.aiCreditsPurchasedBonus -= fromBonus;
      const remainder = deduct - fromBonus;
      if (remainder > 0) {
        usage.aiCreditsUsedThisPeriod += remainder;
      }
    }
    usage.updatedAt = nowIso;

    const nextEnt = this.getVerifiedEntitlements(params.targetUid);
    const noteClean = (params.note || 'Owner AI credit adjustment').trim().slice(0, 200);
    const ledgerEntry: AiCreditTransactionRecord = {
      id: makeId('aic'),
      uid: params.targetUid,
      idempotencyKey: `owner_adj_${Date.now()}_${randomHex(3)}`,
      action: 'owner_adjust',
      deltaCredits: delta,
      balanceAfter: nextEnt.aiCreditsRemaining,
      status: 'committed',
      note: `Owner adjustment (${delta > 0 ? `+${delta}` : delta} cr): ${noteClean}`,
      createdAt: nowIso,
    };
    this.state.aiLedger.push(ledgerEntry);

    if (delta > 0) {
      this.pushNotification({
        uid: params.targetUid,
        category: 'plan_feature',
        title: `+${delta} Bonus AI Credits Credited`,
        message: `The LEQIR ALBUM owner added ${delta} bonus AI credits to your account. ${noteClean}`,
        actionUrl: '/dashboard/billing',
      });
    }

    this.appendAuditLog({
      adminUid: owner.uid,
      adminEmail: owner.email,
      actorRole: owner.role ?? 'owner',
      action: 'adjust_ai_credits',
      targetType: 'user',
      targetId: params.targetUid,
      summary: `Adjusted AI credits for ${user.email} by ${delta > 0 ? `+${delta}` : delta} (${prevRemaining} -> ${
        nextEnt.aiCreditsRemaining
      }) — ${noteClean}`,
      beforeSnapshot: { bonusCredits: prevBonus, remaining: prevRemaining },
      afterSnapshot: {
        bonusCredits: usage.aiCreditsPurchasedBonus,
        remaining: nextEnt.aiCreditsRemaining,
      },
    });

    this.save();
    return { entitlements: nextEnt, ledgerEntry };
  }

  // ==========================================================================
  // ADMIN & OWNER LISTING, DETAILS & ANALYTICS
  // ==========================================================================

  listUsersAdmin(): CommercialUserSummary[] {
    const plans = this.state.plans;
    return Object.values(this.state.users)
      .map((u) => {
        const sub = this.state.subscriptions[u.uid];
        const usage = this.state.usage[u.uid];
        const ent = this.getVerifiedEntitlements(u.uid);
        const verifiedRevenueSen = Object.values(this.state.transactions)
          .filter((t) => t.uid === u.uid && t.status === 'verified' && t.isVerifiedPayment && !t.isTestRecord)
          .reduce((sum, t) => sum + t.amountSen, 0);

        return {
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
          studioName: u.studioName,
          role: this.getUserRole(u.uid, u.email),
          accountStatus: u.accountStatus,
          planId: ent.effectivePlanId,
          planName: plans[ent.effectivePlanId]?.name ?? ent.effectivePlanId,
          subscriptionStatus: sub?.status ?? 'free',
          grantType: sub?.grantType ?? 'free_default',
          isTestSubscription: Boolean(sub?.isTestSubscription),
          priceVersion: sub?.priceVersion ?? 1,
          agreedPriceSen: sub?.agreedPriceSen ?? null,
          currentPeriodEnd: sub?.currentPeriodEnd ?? null,
          hasManualOverride: ent.hasManualOverride,
          activeProjectsCount: usage?.activeProjectsCount ?? 0,
          storageBytesUsed: usage?.storageBytesUsed ?? 0,
          totalPdfExports: usage?.totalPdfExportsAllTime ?? 0,
          aiCreditsRemaining: ent.aiCreditsRemaining,
          aiCreditsUsedThisPeriod: usage?.aiCreditsUsedThisPeriod ?? 0,
          aiCreditsPurchasedBonus: usage?.aiCreditsPurchasedBonus ?? 0,
          verifiedRevenueSen,
          createdAt: u.createdAt,
          lastActiveAt: u.lastActiveAt,
        };
      })
      .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
  }

  getCustomerDetail(uid: string): CustomerDetailRecord | null {
    const summary = this.listUsersAdmin().find((u) => u.uid === uid);
    if (!summary) return null;
    const subscription = this.state.subscriptions[uid];
    const usage = this.state.usage[uid];
    if (!subscription || !usage) return null;
    return {
      summary,
      subscription,
      usage,
      entitlements: this.getVerifiedEntitlements(uid),
      override: this.state.entitlementOverrides[uid] ?? null,
      passes: this.getUserPasses(uid),
      aiLedger: this.getUserAiLedger(uid, 50),
      transactions: this.getUserTransactions(uid),
    };
  }

  adminSetUserStatus(
    admin: ActorIdentity,
    targetUid: string,
    nextStatus: AccountStatus,
    reason?: string
  ): StoredCommercialUser {
    const user = this.state.users[targetUid];
    if (!user) throw new Error('User not found.');
    if (this.getUserRole(targetUid, user.email) === 'owner' && nextStatus === 'suspended') {
      throw new Error('Platform Owner accounts cannot be suspended.');
    }
    const prevStatus = user.accountStatus;
    user.accountStatus = nextStatus;
    this.appendAuditLog({
      adminUid: admin.uid,
      adminEmail: admin.email,
      actorRole: admin.role ?? 'owner',
      action: nextStatus === 'suspended' ? 'suspend_user' : 'reactivate_user',
      targetType: 'user',
      targetId: targetUid,
      summary: `${nextStatus === 'suspended' ? 'Suspended' : 'Reactivated'} ${user.email}${
        reason ? ` — ${reason}` : ''
      }`,
      beforeSnapshot: { accountStatus: prevStatus },
      afterSnapshot: { accountStatus: nextStatus },
    });
    this.save();
    return user;
  }

  /**
   * Backwards-compatible wrapper delegating to Owner subscription management.
   */
  adminAssignUserPlan(
    admin: ActorIdentity,
    params: {
      targetUid: string;
      planId: string;
      status?: SubscriptionStatus;
      billingInterval?: BillingInterval;
      durationDays?: number;
      bonusAiCredits?: number;
      note?: string;
    }
  ): UserSubscriptionRecord {
    return this.ownerManageSubscription(admin, {
      ...params,
      grantType: params.planId === 'free' ? 'free_default' : 'admin_complimentary',
    }).subscription;
  }

  listAllTransactionsAdmin(): TransactionRecord[] {
    return Object.values(this.state.transactions).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  listAuditLogsAdmin(limit = 200): AdminAuditLogRecord[] {
    return this.state.auditLogs.slice(-limit).reverse();
  }

  getAdminAnalytics(): AdminAnalyticsSummary {
    return computeAdminAnalytics({
      users: this.listUsersAdmin(),
      subscriptions: Object.values(this.state.subscriptions),
      plans: this.listPlans(true),
      transactions: Object.values(this.state.transactions),
      usageRecords: Object.values(this.state.usage),
      aiLedger: this.state.aiLedger,
    });
  }
}

export const commerceStore = new CommerceStore();
