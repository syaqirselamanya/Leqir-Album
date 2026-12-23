import type {
  AccountStatus,
  AdminAnalyticsSummary,
  AiCreditTransactionRecord,
  BillingInterval,
  CommercialUserSummary,
  CustomerEntitlementOverride,
  NotificationCategory,
  NotificationRecord,
  QuotaCheckResult,
  SubscriptionPlanConfig,
  TransactionRecord,
  UserEntitlementPass,
  UserSubscriptionRecord,
  UserUsageRecord,
  VerifiedEntitlementSnapshot,
} from '../../types/commerce';
import { MALAYSIA_TIMEZONE } from './planDefaults';

/**
 * Formats an integer MYR sen amount cleanly (e.g. 1900 -> "RM 19", 1950 -> "RM 19.50").
 */
export function formatMyr(amountSen: number, options?: { compactZero?: boolean }): string {
  const safe = Number.isFinite(amountSen) ? Math.round(amountSen) : 0;
  if (safe === 0 && options?.compactZero) return 'RM 0';
  const ringgit = safe / 100;
  return `RM ${ringgit.toLocaleString('en-MY', {
    minimumFractionDigits: ringgit % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatStorageBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  if (safe < 1024 * 1024 * 1024) return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
  return `${(safe / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Resolves the active promotional or standard price for a plan at a given timestamp.
 */
export function getEffectivePlanPriceSen(
  plan: SubscriptionPlanConfig,
  interval: BillingInterval,
  nowMs = Date.now()
): {
  activePriceSen: number;
  standardPriceSen: number;
  isPromoActive: boolean;
  promoLabel: string | null;
} {
  const standardPriceSen = interval === 'annual' ? plan.annualPriceSen : plan.monthlyPriceSen;
  const promo = plan.promo;
  if (!promo || !promo.enabled) {
    return { activePriceSen: standardPriceSen, standardPriceSen, isPromoActive: false, promoLabel: null };
  }
  if (promo.startsAt && Date.parse(promo.startsAt) > nowMs) {
    return { activePriceSen: standardPriceSen, standardPriceSen, isPromoActive: false, promoLabel: null };
  }
  if (promo.endsAt && Date.parse(promo.endsAt) <= nowMs) {
    return { activePriceSen: standardPriceSen, standardPriceSen, isPromoActive: false, promoLabel: null };
  }
  const promoPrice = interval === 'annual' ? promo.promoAnnualPriceSen : promo.promoMonthlyPriceSen;
  if (!Number.isFinite(promoPrice) || promoPrice < 0 || promoPrice >= standardPriceSen) {
    return { activePriceSen: standardPriceSen, standardPriceSen, isPromoActive: false, promoLabel: null };
  }
  return {
    activePriceSen: Math.round(promoPrice),
    standardPriceSen,
    isPromoActive: true,
    promoLabel: promo.label || 'Promotional Offer',
  };
}

/**
 * Returns the YYYY-MM billing/quota period key in Malaysia timezone (Asia/Kuala_Lumpur).
 */
export function getMalaysiaPeriodKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MALAYSIA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

/**
 * Returns YYYY-MM-DD date key in Malaysia timezone (Asia/Kuala_Lumpur).
 */
export function getMalaysiaDateKey(dateInput: Date | string = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return getMalaysiaDateKey(new Date());
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MALAYSIA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function formatMalaysiaDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-MY', {
    timeZone: MALAYSIA_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/**
 * Resolves whether a subscription grants paid features right now.
 * Suspended, expired, and past_due subscriptions revert to Free capabilities cleanly.
 * Cancelled subscriptions retain access until currentPeriodEnd.
 */
export function isSubscriptionEntitledNow(
  subscription: UserSubscriptionRecord,
  nowMs = Date.now()
): boolean {
  if (subscription.planId === 'free') return false;
  if (subscription.status === 'suspended' || subscription.status === 'expired' || subscription.status === 'past_due') {
    return false;
  }
  if (subscription.status === 'active' || subscription.status === 'trial') {
    if (!subscription.currentPeriodEnd) return true;
    const endMs = Date.parse(subscription.currentPeriodEnd);
    return Number.isNaN(endMs) || endMs > nowMs;
  }
  if (subscription.status === 'cancelled' && subscription.currentPeriodEnd) {
    const endMs = Date.parse(subscription.currentPeriodEnd);
    return !Number.isNaN(endMs) && endMs > nowMs;
  }
  return false;
}

/**
 * Pure centralized entitlement evaluator combining:
 * 1. Verified subscription status & active plan config (falling back to Free if suspended/expired/past_due)
 * 2. Owner-authorized CustomerEntitlementOverride (server-enforced per-customer adjustments)
 * 3. Unconsumed one-time Pay-per-Export passes (PDF passes, template packs, storage add-ons)
 * 4. Current usage & AI credit balance
 */
export function evaluateEffectiveEntitlements(params: {
  uid: string;
  accountStatus: AccountStatus;
  subscription: UserSubscriptionRecord;
  plans: SubscriptionPlanConfig[];
  passes: UserEntitlementPass[];
  usage: UserUsageRecord;
  override?: CustomerEntitlementOverride | null;
  nowMs?: number;
}): VerifiedEntitlementSnapshot {
  const {
    uid,
    accountStatus,
    subscription,
    plans,
    passes,
    usage,
    override = null,
    nowMs = Date.now(),
  } = params;

  const freePlan = plans.find((p) => p.id === 'free') ?? plans[0];
  const subscribedPlan = plans.find((p) => p.id === subscription.planId) ?? freePlan;
  const paidEntitled = isSubscriptionEntitledNow(subscription, nowMs);
  const effectivePlan = paidEntitled ? subscribedPlan : freePlan;

  const activePasses = passes.filter((p) => {
    if (p.expiresAt && Date.parse(p.expiresAt) <= nowMs) return false;
    return p.consumedClaims < p.totalClaims;
  });

  const availableDigitalExportPasses = activePasses
    .filter((p) => p.productType === 'digital_pdf')
    .reduce((sum, p) => sum + Math.max(0, p.totalClaims - p.consumedClaims), 0);

  const availableHighResExportPasses = activePasses
    .filter((p) => p.productType === 'high_res_pdf')
    .reduce((sum, p) => sum + Math.max(0, p.totalClaims - p.consumedClaims), 0);

  const hasPremiumTemplatePack = passes.some(
    (p) =>
      p.productType === 'premium_template_pack' &&
      (!p.expiresAt || Date.parse(p.expiresAt) > nowMs)
  );

  const bonusStorageBytes = passes
    .filter(
      (p) =>
        p.productType === 'storage_addon' && (!p.expiresAt || Date.parse(p.expiresAt) > nowMs)
    )
    .reduce((sum, p) => sum + Math.max(0, p.totalClaims), 0);

  const hasManualOverride = Boolean(
    override &&
      ((override.quotas && Object.keys(override.quotas).length > 0) ||
        (override.features && Object.keys(override.features).length > 0) ||
        typeof override.watermarkEnabled === 'boolean' ||
        typeof override.allowDigitalPdfExport === 'boolean')
  );

  const mergedQuotas = {
    maxActiveProjects:
      typeof override?.quotas?.maxActiveProjects === 'number'
        ? override.quotas.maxActiveProjects
        : effectivePlan.quotas.maxActiveProjects,
    maxStorageBytes:
      (typeof override?.quotas?.maxStorageBytes === 'number'
        ? override.quotas.maxStorageBytes
        : effectivePlan.quotas.maxStorageBytes) + bonusStorageBytes,
    maxStoredFiles:
      typeof override?.quotas?.maxStoredFiles === 'number'
        ? override.quotas.maxStoredFiles
        : effectivePlan.quotas.maxStoredFiles,
    monthlyPdfExports:
      typeof override?.quotas?.monthlyPdfExports === 'number'
        ? override.quotas.monthlyPdfExports
        : effectivePlan.quotas.monthlyPdfExports,
    maxTeamMembers:
      typeof override?.quotas?.maxTeamMembers === 'number'
        ? override.quotas.maxTeamMembers
        : effectivePlan.quotas.maxTeamMembers,
  };

  const mergedMonthlyAiCredits =
    typeof override?.quotas?.monthlyAiCredits === 'number'
      ? override.quotas.monthlyAiCredits
      : Math.max(effectivePlan.quotas.monthlyAiCredits, usage.aiCreditsIncludedMonthly);

  const mergedFeatures = {
    ...effectivePlan.features,
    ...(override?.features ?? {}),
  };
  mergedFeatures.premiumTemplates = Boolean(mergedFeatures.premiumTemplates || hasPremiumTemplatePack);

  const watermarkRequiredOnDigitalPdf =
    typeof override?.watermarkEnabled === 'boolean'
      ? override.watermarkEnabled
      : !mergedFeatures.watermarkFreeDigitalPdf || effectivePlan.watermarkEnabled === true;

  // Keep watermarkFreeDigitalPdf aligned with explicit watermark override
  if (typeof override?.watermarkEnabled === 'boolean') {
    mergedFeatures.watermarkFreeDigitalPdf = !override.watermarkEnabled;
  }

  const allowDigitalPdfExport =
    typeof override?.allowDigitalPdfExport === 'boolean'
      ? override.allowDigitalPdfExport
      : effectivePlan.allowDigitalPdfExport !== false;

  const aiCreditsTotalPool =
    Math.max(0, mergedMonthlyAiCredits) + Math.max(0, usage.aiCreditsPurchasedBonus);
  const aiCreditsRemaining = Math.max(0, aiCreditsTotalPool - Math.max(0, usage.aiCreditsUsedThisPeriod));

  const pdfExportsThisPeriod =
    usage.digitalPdfExportsThisPeriod + usage.highResPdfExportsThisPeriod;

  const storagePercent =
    mergedQuotas.maxStorageBytes > 0
      ? Math.min(100, Math.round((usage.storageBytesUsed / mergedQuotas.maxStorageBytes) * 100))
      : 0;
  const projectsPercent =
    mergedQuotas.maxActiveProjects > 0
      ? Math.min(
          100,
          Math.round((usage.activeProjectsCount / mergedQuotas.maxActiveProjects) * 100)
        )
      : 0;
  const aiCreditsPercent =
    aiCreditsTotalPool > 0
      ? Math.min(100, Math.round((usage.aiCreditsUsedThisPeriod / aiCreditsTotalPool) * 100))
      : 0;

  return {
    uid,
    accountStatus,
    effectivePlanId: effectivePlan.id,
    effectivePlanName: effectivePlan.name,
    subscriptionStatus: paidEntitled
      ? subscription.status
      : subscription.planId === 'free'
      ? 'free'
      : subscription.status === 'cancelled'
      ? 'expired'
      : subscription.status,
    grantType: subscription.grantType ?? 'free_default',
    isTestSubscription: Boolean(subscription.isTestSubscription),
    isPaidPlan: paidEntitled && effectivePlan.id !== 'free',
    hasManualOverride,
    watermarkRequiredOnDigitalPdf,
    allowDigitalPdfExport,
    quotas: mergedQuotas,
    features: mergedFeatures,
    aiCreditsRemaining,
    aiCreditsTotalPool,
    availableDigitalExportPasses,
    availableHighResExportPasses,
    hasPremiumTemplatePack,
    bonusStorageBytes,
    usage: {
      activeProjectsCount: usage.activeProjectsCount,
      storedFilesCount: usage.storedFilesCount,
      storageBytesUsed: usage.storageBytesUsed,
      pdfExportsThisPeriod,
      aiCreditsUsedThisPeriod: usage.aiCreditsUsedThisPeriod,
      storagePercent,
      projectsPercent,
      aiCreditsPercent,
    },
  };
}

/**
 * Checks whether a user can create a NEW album project.
 * Note: Existing projects are NEVER blocked from being viewed, edited, or deleted.
 */
export function checkProjectCreationQuota(
  entitlements: VerifiedEntitlementSnapshot,
  currentActiveProjects: number
): QuotaCheckResult {
  if (entitlements.accountStatus === 'suspended') {
    return {
      allowed: false,
      code: 'ACCOUNT_SUSPENDED',
      message: 'Your account is currently suspended. Existing albums remain safely archived.',
    };
  }
  const limit = entitlements.quotas.maxActiveProjects;
  if (limit !== -1 && currentActiveProjects >= limit) {
    return {
      allowed: false,
      code: 'PROJECT_LIMIT_REACHED',
      message: `Your ${entitlements.effectivePlanName} plan allows up to ${limit} active album ${
        limit === 1 ? 'project' : 'projects'
      }. Upgrade your plan or archive an existing album to start a new one.`,
      recommendedPlanId: entitlements.effectivePlanId === 'free' ? 'personal' : 'creator',
    };
  }
  return {
    allowed: true,
    code: 'ALLOWED',
    message: 'Project creation authorized.',
  };
}

/**
 * Checks storage and stored-file count limits before image upload.
 */
export function checkStorageUploadQuota(
  entitlements: VerifiedEntitlementSnapshot,
  incomingBytes: number,
  incomingFileCount = 1
): QuotaCheckResult {
  if (entitlements.accountStatus === 'suspended') {
    return {
      allowed: false,
      code: 'ACCOUNT_SUSPENDED',
      message: 'Your account is currently suspended.',
    };
  }
  const nextBytes = entitlements.usage.storageBytesUsed + Math.max(0, incomingBytes);
  if (entitlements.quotas.maxStorageBytes > 0 && nextBytes > entitlements.quotas.maxStorageBytes) {
    return {
      allowed: false,
      code: 'STORAGE_LIMIT_REACHED',
      message: `Uploading ${formatStorageBytes(incomingBytes)} exceeds your ${formatStorageBytes(
        entitlements.quotas.maxStorageBytes
      )} storage allowance on the ${entitlements.effectivePlanName} plan.`,
      recommendedPlanId: entitlements.effectivePlanId === 'free' ? 'personal' : 'creator',
      recommendedProductId: 'ppe_storage_5gb',
    };
  }
  const nextFiles = entitlements.usage.storedFilesCount + Math.max(0, incomingFileCount);
  if (entitlements.quotas.maxStoredFiles !== -1 && nextFiles > entitlements.quotas.maxStoredFiles) {
    return {
      allowed: false,
      code: 'FILE_LIMIT_REACHED',
      message: `Your ${entitlements.effectivePlanName} plan supports up to ${entitlements.quotas.maxStoredFiles} stored image files.`,
      recommendedPlanId: entitlements.effectivePlanId === 'free' ? 'personal' : 'creator',
    };
  }
  return {
    allowed: true,
    code: 'ALLOWED',
    message: 'Storage upload authorized.',
  };
}

/**
 * Authorizes a PDF export request on the server:
 * - High-Resolution 300 DPI Print PDF requires highResPrintPdf300Dpi entitlement OR an unconsumed `high_res_pdf` pass.
 * - Digital PDF respects allowDigitalPdfExport + watermarkRequiredOnDigitalPdf (or unconsumed `digital_pdf` pass).
 */
export function checkPdfExportAuthorization(params: {
  entitlements: VerifiedEntitlementSnapshot;
  passes: UserEntitlementPass[];
  profile: 'digital' | 'print-300dpi';
  exportKey?: string;
}): QuotaCheckResult {
  const { entitlements, passes, profile, exportKey } = params;

  if (entitlements.accountStatus === 'suspended') {
    return {
      allowed: false,
      code: 'ACCOUNT_SUSPENDED',
      message: 'Your account is currently suspended.',
    };
  }

  if (exportKey) {
    const alreadyClaimedPass = passes.find((p) => p.claimedKeys.includes(exportKey));
    if (alreadyClaimedPass) {
      return {
        allowed: true,
        code: 'ALLOWED',
        message: 'PDF export already authorized under your verified pass.',
        requiresWatermark: false,
        consumePassId: null,
      };
    }
  }

  if (profile === 'print-300dpi') {
    if (entitlements.features.highResPrintPdf300Dpi) {
      if (
        entitlements.quotas.monthlyPdfExports !== -1 &&
        entitlements.usage.pdfExportsThisPeriod >= entitlements.quotas.monthlyPdfExports
      ) {
        return {
          allowed: false,
          code: 'EXPORT_QUOTA_REACHED',
          message: `You have reached your monthly limit of ${entitlements.quotas.monthlyPdfExports} PDF exports.`,
          recommendedPlanId: 'studio',
          recommendedProductId: 'ppe_high_res_pdf',
        };
      }
      return {
        allowed: true,
        code: 'ALLOWED',
        message: 'High-Resolution 300 DPI Print PDF authorized by active entitlement.',
        requiresWatermark: false,
        consumePassId: null,
      };
    }

    const availableHighResPass = passes.find(
      (p) => p.productType === 'high_res_pdf' && p.consumedClaims < p.totalClaims
    );
    if (availableHighResPass) {
      return {
        allowed: true,
        code: 'ALLOWED',
        message: 'High-Resolution 300 DPI Print PDF authorized via Pay-per-Export pass.',
        requiresWatermark: false,
        consumePassId: availableHighResPass.id,
      };
    }

    return {
      allowed: false,
      code: 'HIGH_RES_REQUIRES_UPGRADE',
      message:
        'High-Resolution 300 DPI print-ready PDF export requires the Creator or Studio plan, or a one-time High-Resolution Print PDF Pass.',
      recommendedPlanId: 'creator',
      recommendedProductId: 'ppe_high_res_pdf',
    };
  }

  // Digital PDF profile
  if (!entitlements.allowDigitalPdfExport) {
    return {
      allowed: false,
      code: 'DIGITAL_EXPORT_DISABLED',
      message: 'Digital PDF export is currently disabled on your plan.',
      recommendedPlanId: 'personal',
    };
  }

  if (entitlements.features.watermarkFreeDigitalPdf && !entitlements.watermarkRequiredOnDigitalPdf) {
    if (
      entitlements.quotas.monthlyPdfExports !== -1 &&
      entitlements.usage.pdfExportsThisPeriod >= entitlements.quotas.monthlyPdfExports
    ) {
      return {
        allowed: false,
        code: 'EXPORT_QUOTA_REACHED',
        message: `You have reached your monthly limit of ${entitlements.quotas.monthlyPdfExports} PDF exports.`,
        recommendedPlanId: 'creator',
        recommendedProductId: 'ppe_digital_pdf',
      };
    }
    return {
      allowed: true,
      code: 'ALLOWED',
      message: 'Watermark-free Digital PDF authorized by active entitlement.',
      requiresWatermark: false,
      consumePassId: null,
    };
  }

  const availableDigitalPass = passes.find(
    (p) => p.productType === 'digital_pdf' && p.consumedClaims < p.totalClaims
  );
  if (availableDigitalPass) {
    return {
      allowed: true,
      code: 'ALLOWED',
      message: 'Watermark-free Digital PDF authorized via Pay-per-Export pass.',
      requiresWatermark: false,
      consumePassId: availableDigitalPass.id,
    };
  }

  if (
    entitlements.quotas.monthlyPdfExports !== -1 &&
    entitlements.usage.pdfExportsThisPeriod >= entitlements.quotas.monthlyPdfExports
  ) {
    return {
      allowed: false,
      code: 'EXPORT_QUOTA_REACHED',
      message: `Your ${entitlements.effectivePlanName} plan includes ${entitlements.quotas.monthlyPdfExports} Digital PDF exports per month.`,
      recommendedPlanId: 'personal',
      recommendedProductId: 'ppe_digital_pdf',
    };
  }

  return {
    allowed: true,
    code: 'ALLOWED',
    message: 'Digital PDF proof authorized (watermark applied).',
    requiresWatermark: true,
    consumePassId: null,
  };
}

/**
 * Checks whether a user has sufficient AI credits for a requested AI operation.
 */
export function checkAiCreditAuthorization(
  entitlements: VerifiedEntitlementSnapshot,
  creditCost: number
): QuotaCheckResult {
  if (entitlements.accountStatus === 'suspended') {
    return {
      allowed: false,
      code: 'ACCOUNT_SUSPENDED',
      message: 'Your account is currently suspended.',
    };
  }
  if (entitlements.aiCreditsRemaining < creditCost) {
    return {
      allowed: false,
      code: 'AI_CREDITS_INSUFFICIENT',
      message: `This AI action requires ${creditCost} ${
        creditCost === 1 ? 'credit' : 'credits'
      }, but you have ${entitlements.aiCreditsRemaining} remaining. Upgrade your plan or request an AI credits top-up.`,
      recommendedPlanId: entitlements.effectivePlanId === 'free' ? 'personal' : 'creator',
      recommendedProductId: 'ppe_ai_credits_100',
    };
  }
  return {
    allowed: true,
    code: 'ALLOWED',
    message: 'AI credits authorized.',
  };
}

export function checkTemplateAccess(
  entitlements: VerifiedEntitlementSnapshot,
  isPremium: boolean
): QuotaCheckResult {
  if (!isPremium || entitlements.features.premiumTemplates) {
    return { allowed: true, code: 'ALLOWED', message: 'Template authorized.' };
  }
  return {
    allowed: false,
    code: 'PREMIUM_TEMPLATE_LOCKED',
    message:
      'This signature template requires a plan with Premium Templates enabled.',
    recommendedPlanId: 'personal',
    recommendedProductId: 'ppe_premium_templates',
  };
}

export function detectThresholdNotifications(
  entitlements: VerifiedEntitlementSnapshot,
  periodKey: string,
  existingDedupeKeys: Set<string>
): Array<{
  category: NotificationCategory;
  title: string;
  message: string;
  actionUrl: string;
  dedupeKey: string;
}> {
  const candidates: Array<{
    category: NotificationCategory;
    title: string;
    message: string;
    actionUrl: string;
    dedupeKey: string;
  }> = [];

  if (entitlements.usage.storagePercent >= 100) {
    candidates.push({
      category: 'quota_exceeded',
      title: 'Cloud Storage Limit Reached',
      message: `You have used ${formatStorageBytes(
        entitlements.usage.storageBytesUsed
      )} of your ${formatStorageBytes(entitlements.quotas.maxStorageBytes)} allowance.`,
      actionUrl: '/dashboard/billing',
      dedupeKey: `storage_100_${periodKey}`,
    });
  } else if (entitlements.usage.storagePercent >= 80) {
    candidates.push({
      category: 'quota_warning',
      title: 'Cloud Storage Almost Full',
      message: `You have used ${entitlements.usage.storagePercent}% of your ${entitlements.effectivePlanName} storage quota.`,
      actionUrl: '/dashboard/billing',
      dedupeKey: `storage_80_${periodKey}`,
    });
  }

  if (
    entitlements.quotas.maxActiveProjects !== -1 &&
    entitlements.usage.activeProjectsCount >= entitlements.quotas.maxActiveProjects
  ) {
    candidates.push({
      category: 'quota_exceeded',
      title: 'Active Project Limit Reached',
      message: `You have reached ${entitlements.quotas.maxActiveProjects} active album projects on your ${entitlements.effectivePlanName} plan.`,
      actionUrl: '/dashboard/billing',
      dedupeKey: `projects_100_${periodKey}`,
    });
  }

  if (entitlements.aiCreditsTotalPool > 0) {
    const remainingRatio = entitlements.aiCreditsRemaining / entitlements.aiCreditsTotalPool;
    if (entitlements.aiCreditsRemaining === 0) {
      candidates.push({
        category: 'ai_credits_low',
        title: 'AI Assistant Credits Depleted',
        message: 'You have 0 AI credits remaining for this billing period.',
        actionUrl: '/dashboard/billing',
        dedupeKey: `ai_0_${periodKey}`,
      });
    } else if (remainingRatio <= 0.2) {
      candidates.push({
        category: 'ai_credits_low',
        title: 'AI Assistant Credits Running Low',
        message: `Only ${entitlements.aiCreditsRemaining} of ${entitlements.aiCreditsTotalPool} AI credits remain for this billing period.`,
        actionUrl: '/dashboard/billing',
        dedupeKey: `ai_low_${periodKey}`,
      });
    }
  }

  return candidates.filter((c) => !existingDedupeKeys.has(c.dedupeKey));
}

/**
 * Computes Business & Owner SaaS KPIs strictly from verified payment records.
 * Administrative complimentary grants and internal TEST subscriptions are tracked separately
 * and NEVER inflated into verified revenue or MRR!
 */
export function computeAdminAnalytics(params: {
  users: CommercialUserSummary[];
  subscriptions: UserSubscriptionRecord[];
  plans: SubscriptionPlanConfig[];
  transactions: TransactionRecord[];
  usageRecords: UserUsageRecord[];
  aiLedger: AiCreditTransactionRecord[];
  daysWindow?: number;
  now?: Date;
}): AdminAnalyticsSummary {
  const {
    users,
    subscriptions,
    plans,
    transactions,
    usageRecords,
    daysWindow = 14,
    now = new Date(),
  } = params;

  const planById = new Map(plans.map((p) => [p.id, p]));
  const nowMs = now.getTime();

  const activeSubscribers = subscriptions.filter(
    (s) => s.planId !== 'free' && isSubscriptionEntitledNow(s, nowMs)
  );
  const verifiedPaidSubscribers = activeSubscribers.filter(
    (s) => s.grantType === 'verified_payment' && !s.isTestSubscription
  );
  const complimentarySubscribers = activeSubscribers.filter(
    (s) => s.grantType === 'admin_complimentary'
  );
  const testSubscribers = activeSubscribers.filter(
    (s) => s.grantType === 'internal_test' || s.isTestSubscription
  );
  const suspendedSubscriptions = subscriptions.filter((s) => s.status === 'suspended').length;
  const suspendedUsers = users.filter((u) => u.accountStatus === 'suspended').length;
  const freeUsers = Math.max(0, users.length - activeSubscribers.length);

  // Strictly verified real payment transactions ONLY (never test or complimentary grants!)
  const verifiedTxs = transactions.filter(
    (t) => t.status === 'verified' && t.isVerifiedPayment !== false && !t.isTestRecord
  );
  const pendingTxs = transactions.filter((t) => t.status === 'pending' && !t.isTestRecord);
  const failedTxs = transactions.filter((t) => t.status === 'failed' && !t.isTestRecord);

  const verifiedRevenueSen = verifiedTxs.reduce((sum, tx) => sum + Math.max(0, tx.amountSen), 0);

  // MRR computed STRICTLY from verified paid subscriptions using each subscriber's agreedPriceSen (or plan price)
  const mrrSen = verifiedPaidSubscribers.reduce((sum, sub) => {
    const plan = planById.get(sub.planId);
    const agreed =
      typeof sub.agreedPriceSen === 'number' && sub.agreedPriceSen >= 0
        ? sub.agreedPriceSen
        : plan
        ? sub.billingInterval === 'annual'
          ? plan.annualPriceSen
          : plan.monthlyPriceSen
        : 0;
    if (sub.billingInterval === 'annual') {
      return sum + Math.round(agreed / 12);
    }
    return sum + agreed;
  }, 0);

  const totalProjectsTracked = usageRecords.reduce((s, u) => s + u.activeProjectsCount, 0);
  const totalPdfExportsTracked = usageRecords.reduce((s, u) => s + u.totalPdfExportsAllTime, 0);
  const totalAiCreditsUsed = usageRecords.reduce((s, u) => s + u.aiCreditsUsedThisPeriod, 0);
  const totalStorageBytesUsed = usageRecords.reduce((s, u) => s + u.storageBytesUsed, 0);

  const countsByPlan = new Map<string, number>();
  for (const plan of plans) {
    countsByPlan.set(plan.id, 0);
  }
  for (const user of users) {
    countsByPlan.set(user.planId, (countsByPlan.get(user.planId) ?? 0) + 1);
  }
  const totalUserDenom = Math.max(1, users.length);
  const planDistribution = Array.from(countsByPlan.entries()).map(([planId, userCount]) => ({
    planId,
    planName: planById.get(planId)?.name ?? planId,
    userCount,
    sharePercent: Math.round((userCount / totalUserDenom) * 100),
  }));

  const dayBuckets = new Map<
    string,
    { date: string; registrations: number; verifiedRevenueSen: number; verifiedTransactions: number }
  >();
  for (let i = daysWindow - 1; i >= 0; i--) {
    const d = new Date(nowMs - i * 86_400_000);
    const key = getMalaysiaDateKey(d);
    dayBuckets.set(key, {
      date: key,
      registrations: 0,
      verifiedRevenueSen: 0,
      verifiedTransactions: 0,
    });
  }

  for (const u of users) {
    const key = getMalaysiaDateKey(u.createdAt);
    const bucket = dayBuckets.get(key);
    if (bucket) bucket.registrations += 1;
  }

  for (const tx of verifiedTxs) {
    const key = getMalaysiaDateKey(tx.verifiedAt || tx.createdAt);
    const bucket = dayBuckets.get(key);
    if (bucket) {
      bucket.verifiedRevenueSen += tx.amountSen;
      bucket.verifiedTransactions += 1;
    }
  }

  return {
    kpis: {
      totalUsers: users.length,
      activeSubscribers: activeSubscribers.length,
      verifiedPaidSubscribers: verifiedPaidSubscribers.length,
      complimentarySubscribers: complimentarySubscribers.length,
      testSubscribers: testSubscribers.length,
      suspendedSubscriptions,
      freeUsers,
      suspendedUsers,
      verifiedRevenueSen,
      mrrSen,
      totalProjectsTracked,
      totalPdfExportsTracked,
      totalAiCreditsUsed,
      totalStorageBytesUsed,
      verifiedTransactionCount: verifiedTxs.length,
      pendingTransactionCount: pendingTxs.length,
      failedTransactionCount: failedTxs.length,
    },
    planDistribution,
    dailySeries: Array.from(dayBuckets.values()),
  };
}

export function createNotificationRecord(params: {
  id: string;
  uid: string;
  category: NotificationCategory;
  title: string;
  message: string;
  actionUrl?: string | null;
  dedupeKey?: string | null;
  createdAt?: string;
}): NotificationRecord {
  return {
    id: params.id,
    uid: params.uid,
    category: params.category,
    title: params.title,
    message: params.message,
    actionUrl: params.actionUrl ?? null,
    dedupeKey: params.dedupeKey ?? null,
    read: false,
    createdAt: params.createdAt ?? new Date().toISOString(),
  };
}
