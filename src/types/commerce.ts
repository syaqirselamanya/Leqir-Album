export type PlatformRole = 'owner' | 'admin' | 'user';

export type SubscriptionStatus =
  | 'free'
  | 'trial'
  | 'active'
  | 'suspended'
  | 'past_due'
  | 'cancelled'
  | 'expired';

export type SubscriptionGrantType =
  | 'free_default'
  | 'verified_payment'
  | 'admin_complimentary'
  | 'internal_test';

export type BillingInterval = 'monthly' | 'annual';

export type PaymentGatewayId = 'toyyibpay' | 'billplz' | 'stripe';

export type PaymentGatewayMode = 'hold' | 'live';

export type PaymentStatus =
  | 'pending'
  | 'verified'
  | 'failed'
  | 'refunded'
  | 'cancelled'
  | 'complimentary'
  | 'test';

export type PayPerExportProductType =
  | 'digital_pdf'
  | 'high_res_pdf'
  | 'premium_template_pack'
  | 'ai_credits'
  | 'storage_addon';

export type AccountStatus = 'active' | 'suspended';

export type AiCreditActionType =
  | 'analyze-photos'
  | 'auto-arrange'
  | 'layout-recommend'
  | 'storytelling'
  | 'captions';

export interface PlanQuotas {
  /** -1 means unlimited */
  maxActiveProjects: number;
  /** Storage limit in bytes */
  maxStorageBytes: number;
  /** Maximum uploaded image files (-1 unlimited) */
  maxStoredFiles: number;
  /** Monthly included AI credits */
  monthlyAiCredits: number;
  /** Monthly PDF exports (-1 unlimited) */
  monthlyPdfExports: number;
  /** Maximum team seats (1 = solo user) */
  maxTeamMembers: number;
}

export interface PlanFeatures {
  watermarkFreeDigitalPdf: boolean;
  highResPrintPdf300Dpi: boolean;
  premiumTemplates: boolean;
  commercialRights: boolean;
  studioBranding: boolean;
  clientPresentationMode: boolean;
  teamCollaboration: boolean;
  prioritySupport: boolean;
}

export interface PlanPromoConfig {
  enabled: boolean;
  label: string;
  promoMonthlyPriceSen: number;
  promoAnnualPriceSen: number;
  startsAt: string | null;
  endsAt: string | null;
}

export interface SubscriptionPlanConfig {
  id: string;
  name: string;
  tagline: string;
  audience: string;
  description: string;
  currency: 'MYR';
  /** Price in MYR sen (e.g. RM19.00 = 1900) */
  monthlyPriceSen: number;
  /** Annual price in MYR sen (full year total) */
  annualPriceSen: number;
  /** Promotional pricing configuration */
  promo?: PlanPromoConfig | null;
  /** Version number incremented on every published pricing/quota change */
  version: number;
  /** ISO date when this version takes effect */
  effectiveFrom: string;
  /** Explicit watermark toggle (kept synchronized with !features.watermarkFreeDigitalPdf) */
  watermarkEnabled: boolean;
  /** Whether Digital PDF export is permitted at all on this plan */
  allowDigitalPdfExport: boolean;
  isActive: boolean;
  isHighlighted: boolean;
  sortOrder: number;
  quotas: PlanQuotas;
  features: PlanFeatures;
  deliverables: string[];
  createdAt?: string;
  updatedAt: string;
  updatedByEmail?: string | null;
}

export interface PlanPriceVersionRecord {
  id: string;
  planId: string;
  planName: string;
  version: number;
  currency: 'MYR';
  monthlyPriceSen: number;
  annualPriceSen: number;
  promo: PlanPromoConfig | null;
  quotas: PlanQuotas;
  features: PlanFeatures;
  watermarkEnabled: boolean;
  allowDigitalPdfExport: boolean;
  effectiveFrom: string;
  applyToExistingSubscribers: boolean;
  affectedExistingSubscribersCount: number;
  changeNote: string;
  changedByUid: string;
  changedByEmail: string;
  createdAt: string;
}

export interface PayPerExportProductConfig {
  id: string;
  type: PayPerExportProductType;
  name: string;
  description: string;
  currency: 'MYR';
  priceSen: number;
  /** Quantity granted on verified purchase (e.g., 1 export pass, 100 AI credits, or 5368709120 bytes) */
  grantQuantity: number;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface SubscriptionHistoryEvent {
  id: string;
  action:
    | 'initialized'
    | 'verified_payment'
    | 'plan_assigned'
    | 'upgraded'
    | 'downgraded'
    | 'complimentary_grant'
    | 'test_grant'
    | 'extended'
    | 'suspended'
    | 'reactivated'
    | 'cancelled'
    | 'expired'
    | 'price_version_migrated';
  fromPlanId: string | null;
  toPlanId: string;
  fromStatus: SubscriptionStatus | null;
  toStatus: SubscriptionStatus;
  grantType: SubscriptionGrantType;
  priceVersion: number;
  agreedPriceSen: number | null;
  periodEnd: string | null;
  actorUid: string;
  actorEmail: string;
  note: string;
  createdAt: string;
}

export interface UserSubscriptionRecord {
  uid: string;
  planId: string;
  status: SubscriptionStatus;
  grantType: SubscriptionGrantType;
  isTestSubscription: boolean;
  billingInterval: BillingInterval;
  /** Locked pricing version agreed when subscription began (prevents silent price changes) */
  priceVersion: number;
  /** Agreed price in MYR sen at subscription start (0 for complimentary/free, null if legacy) */
  agreedPriceSen: number | null;
  startedAt: string;
  currentPeriodStart: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  suspendedAt?: string | null;
  gateway: PaymentGatewayId | null;
  lastTransactionId: string | null;
  grantedByUid?: string | null;
  grantedByEmail?: string | null;
  grantReason?: string | null;
  legacyPlanMigratedFrom?: string | null;
  history: SubscriptionHistoryEvent[];
  updatedAt: string;
}

export interface CustomerEntitlementOverride {
  uid: string;
  quotas?: Partial<PlanQuotas>;
  features?: Partial<PlanFeatures>;
  watermarkEnabled?: boolean;
  allowDigitalPdfExport?: boolean;
  note: string;
  updatedByUid: string;
  updatedByEmail: string;
  updatedAt: string;
}

export interface UserEntitlementPass {
  id: string;
  uid: string;
  productId: string;
  productType: PayPerExportProductType;
  transactionId: string;
  totalClaims: number;
  consumedClaims: number;
  /** Prevents duplicate consumption on same export/resource */
  claimedKeys: string[];
  grantedAt: string;
  expiresAt: string | null;
}

export interface UserUsageRecord {
  uid: string;
  periodKey: string; // e.g., "2026-12" in Asia/Kuala_Lumpur
  activeProjectsCount: number;
  storedFilesCount: number;
  storageBytesUsed: number;
  digitalPdfExportsThisPeriod: number;
  highResPdfExportsThisPeriod: number;
  totalPdfExportsAllTime: number;
  aiCreditsIncludedMonthly: number;
  aiCreditsPurchasedBonus: number;
  aiCreditsUsedThisPeriod: number;
  aiOperationsThisPeriod: number;
  updatedAt: string;
}

export interface AiCreditTransactionRecord {
  id: string;
  uid: string;
  idempotencyKey: string;
  action: AiCreditActionType | 'monthly_grant' | 'purchase' | 'admin_adjust' | 'owner_adjust' | 'refund';
  deltaCredits: number;
  balanceAfter: number;
  status: 'reserved' | 'committed' | 'refunded';
  referenceId?: string;
  note: string;
  createdAt: string;
}

export interface TransactionRecord {
  id: string;
  uid: string;
  userEmail: string;
  gateway: PaymentGatewayId | 'owner_manual' | 'internal_test';
  gatewayBillCode: string | null;
  gatewayTransactionRef: string | null;
  kind: 'subscription' | 'pay_per_export' | 'complimentary_grant' | 'internal_test_grant';
  isVerifiedPayment: boolean;
  isTestRecord: boolean;
  planId: string | null;
  billingInterval: BillingInterval | null;
  productId: string | null;
  productType: PayPerExportProductType | null;
  amountSen: number;
  currency: 'MYR';
  status: PaymentStatus;
  description: string;
  paymentUrl: string | null;
  webhookEventsProcessed: string[];
  failureReason: string | null;
  createdAt: string;
  verifiedAt: string | null;
  updatedAt: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  uid: string;
  transactionId: string;
  customerName: string;
  customerEmail: string;
  studioName: string | null;
  description: string;
  amountSen: number;
  currency: 'MYR';
  status: 'paid' | 'void' | 'refunded';
  issuedAt: string;
  gateway: PaymentGatewayId;
}

export interface StudioBrandingProfile {
  uid: string;
  studioName: string;
  photographerName: string;
  tagline: string;
  website: string;
  contactEmail: string;
  logoDataUrl: string | null;
  primaryColor: string;
  accentColor: string;
  pdfFooterText: string;
  showColophonInPdf: boolean;
  clientPresentationEnabled: boolean;
  updatedAt: string;
}

export type NotificationCategory =
  | 'payment_success'
  | 'payment_failed'
  | 'subscription_renewal'
  | 'subscription_expiry'
  | 'quota_warning'
  | 'quota_exceeded'
  | 'ai_credits_low'
  | 'plan_feature';

export interface NotificationRecord {
  id: string;
  uid: string;
  category: NotificationCategory;
  title: string;
  message: string;
  actionUrl: string | null;
  dedupeKey: string | null;
  read: boolean;
  createdAt: string;
}

export interface SystemSettingsRecord {
  paymentGatewayMode: PaymentGatewayMode;
  checkoutEnabled: boolean;
  paymentHoldNotice: string;
  allowInternalTestSubscriptions: boolean;
  defaultCurrency: 'MYR';
  timezone: 'Asia/Kuala_Lumpur';
  defaultWatermarkText: string;
  maintenanceBanner: string;
  futureGatewayAdapter: 'toyyibpay' | 'billplz' | 'stripe' | 'unselected';
  updatedAt: string;
  updatedByUid: string | null;
  updatedByEmail: string | null;
}

export interface AdminAuditLogRecord {
  id: string;
  adminUid: string;
  adminEmail: string;
  actorRole: PlatformRole;
  action:
    | 'assign_plan'
    | 'grant_complimentary_subscription'
    | 'grant_test_subscription'
    | 'extend_subscription'
    | 'suspend_subscription'
    | 'reactivate_subscription'
    | 'cancel_subscription'
    | 'suspend_user'
    | 'reactivate_user'
    | 'update_plan_config'
    | 'create_plan_config'
    | 'publish_price_version'
    | 'update_product_config'
    | 'update_entitlement_override'
    | 'clear_entitlement_override'
    | 'adjust_ai_credits'
    | 'update_system_settings'
    | 'grant_admin_role'
    | 'revoke_admin_role'
    | 'migrate_legacy_users';
  targetType: 'user' | 'subscription' | 'entitlement' | 'plan' | 'product' | 'settings' | 'role' | 'system';
  targetId: string;
  summary: string;
  beforeSnapshot?: Record<string, unknown> | null;
  afterSnapshot?: Record<string, unknown> | null;
  createdAt: string;
}

export interface VerifiedEntitlementSnapshot {
  uid: string;
  accountStatus: AccountStatus;
  effectivePlanId: string;
  effectivePlanName: string;
  subscriptionStatus: SubscriptionStatus;
  grantType: SubscriptionGrantType;
  isTestSubscription: boolean;
  isPaidPlan: boolean;
  hasManualOverride: boolean;
  watermarkRequiredOnDigitalPdf: boolean;
  allowDigitalPdfExport: boolean;
  quotas: {
    maxActiveProjects: number;
    maxStorageBytes: number;
    maxStoredFiles: number;
    monthlyPdfExports: number;
    maxTeamMembers: number;
  };
  features: PlanFeatures;
  aiCreditsRemaining: number;
  aiCreditsTotalPool: number;
  availableDigitalExportPasses: number;
  availableHighResExportPasses: number;
  hasPremiumTemplatePack: boolean;
  bonusStorageBytes: number;
  usage: {
    activeProjectsCount: number;
    storedFilesCount: number;
    storageBytesUsed: number;
    pdfExportsThisPeriod: number;
    aiCreditsUsedThisPeriod: number;
    storagePercent: number;
    projectsPercent: number;
    aiCreditsPercent: number;
  };
}

export interface QuotaCheckResult {
  allowed: boolean;
  code:
    | 'ALLOWED'
    | 'ACCOUNT_SUSPENDED'
    | 'SUBSCRIPTION_SUSPENDED'
    | 'PROJECT_LIMIT_REACHED'
    | 'STORAGE_LIMIT_REACHED'
    | 'FILE_LIMIT_REACHED'
    | 'EXPORT_QUOTA_REACHED'
    | 'DIGITAL_EXPORT_DISABLED'
    | 'HIGH_RES_REQUIRES_UPGRADE'
    | 'AI_CREDITS_INSUFFICIENT'
    | 'PREMIUM_TEMPLATE_LOCKED'
    | 'STUDIO_BRANDING_LOCKED';
  message: string;
  requiresWatermark?: boolean;
  consumePassId?: string | null;
  recommendedPlanId?: string | null;
  recommendedProductId?: string | null;
}

export interface PaymentGatewayStatus {
  id: PaymentGatewayId;
  label: string;
  region: string;
  supportedMethods: string[];
  configured: boolean;
  environment: 'sandbox' | 'production' | 'unconfigured' | 'on_hold';
  status: 'ready' | 'awaiting_credentials' | 'on_hold';
  missingEnvVars: string[];
  setupInstructions: string;
}

export interface CommercialUserSummary {
  uid: string;
  email: string;
  displayName: string;
  studioName: string | null;
  role: PlatformRole;
  accountStatus: AccountStatus;
  planId: string;
  planName: string;
  subscriptionStatus: SubscriptionStatus;
  grantType: SubscriptionGrantType;
  isTestSubscription: boolean;
  priceVersion: number;
  agreedPriceSen: number | null;
  currentPeriodEnd: string | null;
  hasManualOverride: boolean;
  activeProjectsCount: number;
  storageBytesUsed: number;
  totalPdfExports: number;
  aiCreditsRemaining: number;
  aiCreditsUsedThisPeriod: number;
  aiCreditsPurchasedBonus: number;
  verifiedRevenueSen: number;
  createdAt: string;
  lastActiveAt: string;
}

export interface CustomerDetailRecord {
  summary: CommercialUserSummary;
  subscription: UserSubscriptionRecord;
  usage: UserUsageRecord;
  entitlements: VerifiedEntitlementSnapshot;
  override: CustomerEntitlementOverride | null;
  passes: UserEntitlementPass[];
  aiLedger: AiCreditTransactionRecord[];
  transactions: TransactionRecord[];
}

export interface AdminAnalyticsSummary {
  kpis: {
    totalUsers: number;
    activeSubscribers: number;
    verifiedPaidSubscribers: number;
    complimentarySubscribers: number;
    testSubscribers: number;
    suspendedSubscriptions: number;
    freeUsers: number;
    suspendedUsers: number;
    verifiedRevenueSen: number;
    mrrSen: number;
    totalProjectsTracked: number;
    totalPdfExportsTracked: number;
    totalAiCreditsUsed: number;
    totalStorageBytesUsed: number;
    verifiedTransactionCount: number;
    pendingTransactionCount: number;
    failedTransactionCount: number;
  };
  planDistribution: Array<{
    planId: string;
    planName: string;
    userCount: number;
    sharePercent: number;
  }>;
  dailySeries: Array<{
    date: string; // YYYY-MM-DD (Asia/Kuala_Lumpur)
    registrations: number;
    verifiedRevenueSen: number;
    verifiedTransactions: number;
  }>;
}

export interface CommerceMeResponse {
  ok: true;
  user: {
    uid: string;
    email: string;
    displayName: string;
    accountStatus: AccountStatus;
    role: PlatformRole;
    isOwner: boolean;
    isAdmin: boolean;
  };
  subscription: UserSubscriptionRecord;
  plan: SubscriptionPlanConfig;
  entitlements: VerifiedEntitlementSnapshot;
  usage: UserUsageRecord;
  passes: UserEntitlementPass[];
  transactions: TransactionRecord[];
  invoices: InvoiceRecord[];
  aiLedger: AiCreditTransactionRecord[];
  studioBranding: StudioBrandingProfile;
  notifications: NotificationRecord[];
  gateways: PaymentGatewayStatus[];
  systemSettings: Pick<
    SystemSettingsRecord,
    'paymentGatewayMode' | 'checkoutEnabled' | 'paymentHoldNotice' | 'defaultCurrency' | 'timezone' | 'maintenanceBanner'
  >;
}
