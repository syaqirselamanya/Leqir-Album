import { Router, type Request, type Response } from 'express';
import type {
  AccountStatus,
  BillingInterval,
  PayPerExportProductConfig,
  PlanFeatures,
  PlanQuotas,
  SubscriptionGrantType,
  SubscriptionPlanConfig,
  SubscriptionStatus,
  SystemSettingsRecord,
} from '../src/types/commerce';
import { AI_ACTION_CREDIT_COSTS } from '../src/features/commerce/planDefaults';
import { commerceStore } from './commerceStore';
import {
  BOOTSTRAPPED_OWNER_EMAIL,
  createAuthMiddleware,
} from './firebaseTokenVerifier';
import { getPaymentGatewayStatuses } from './paymentGateways';
import { createRateLimiter } from './rateLimiter';

const { requireOwnerAuth } = createAuthMiddleware(
  () => commerceStore.getAdminUids(),
  () => commerceStore.getOwnerUids()
);

const ownerMutationLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 90,
  keyPrefix: 'owner_mutation',
});

export const ownerRouter = Router();

// Strictly require verified Firebase ID token + trusted server-side Platform Owner role.
// Ordinary customers AND ordinary Admins receive HTTP 403 OWNER_REQUIRED.
ownerRouter.use(requireOwnerAuth);

// ============================================================================
// 1. BUSINESS OVERVIEW — GET /api/owner/overview
// ============================================================================
ownerRouter.get('/overview', (_req: Request, res: Response) => {
  const settings = commerceStore.getSystemSettings();
  const users = commerceStore.listUsersAdmin();
  const roleCounts = {
    owners: users.filter((u) => u.role === 'owner').length,
    admins: users.filter((u) => u.role === 'admin').length,
    customers: users.filter((u) => u.role === 'user').length,
  };

  res.json({
    ok: true,
    analytics: commerceStore.getAdminAnalytics(),
    systemSettings: settings,
    gateways: getPaymentGatewayStatuses(settings.paymentGatewayMode),
    recentAuditLogs: commerceStore.listAuditLogsAdmin(12),
    roleCounts,
    plansCount: commerceStore.listPlans(true).length,
    activePlansCount: commerceStore.listPlans(false).length,
  });
});

// ============================================================================
// 2. PRICING & PLANS MANAGEMENT — /api/owner/pricing, /plans, /products
// ============================================================================
ownerRouter.get('/pricing', (_req: Request, res: Response) => {
  const settings = commerceStore.getSystemSettings();
  res.json({
    ok: true,
    plans: commerceStore.listPlans(true),
    priceVersions: commerceStore.listPriceVersions(),
    products: commerceStore.listProducts(true),
    systemSettings: settings,
  });
});

ownerRouter.post('/plans', ownerMutationLimiter, (req: Request, res: Response) => {
  try {
    const owner = req.authUser!;
    const body = req.body as {
      plan?: Partial<SubscriptionPlanConfig> & { id?: string; name?: string };
      effectiveFrom?: string;
      applyToExistingSubscribers?: boolean;
      changeNote?: string;
    };

    const planPayload = body.plan ?? (req.body as Partial<SubscriptionPlanConfig>);
    const rawId = String(planPayload.id || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '');
    const rawName = String(planPayload.name || '').trim();

    if (!rawId) {
      res.status(400).json({
        ok: false,
        error: 'A valid plan ID is required (lowercase letters, digits, hyphens, underscores).',
      });
      return;
    }
    if (!rawName) {
      res.status(400).json({ ok: false, error: 'Plan name is required.' });
      return;
    }
    if (commerceStore.getPlan(rawId)) {
      res.status(409).json({
        ok: false,
        code: 'PLAN_ALREADY_EXISTS',
        error: `A subscription plan with ID "${rawId}" already exists. Edit the existing plan instead.`,
      });
      return;
    }

    const result = commerceStore.upsertPlanOwner(
      { uid: owner.uid, email: owner.email, role: 'owner' },
      { ...planPayload, id: rawId, name: rawName },
      {
        effectiveFrom: body.effectiveFrom,
        applyToExistingSubscribers: Boolean(body.applyToExistingSubscribers),
        changeNote: body.changeNote || `Created subscription plan "${rawName}"`,
      }
    );

    res.status(201).json({
      ok: true,
      ...result,
      plans: commerceStore.listPlans(true),
      priceVersions: commerceStore.listPriceVersions(),
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to create subscription plan.',
    });
  }
});

ownerRouter.put('/plans/:planId', ownerMutationLimiter, (req: Request, res: Response) => {
  try {
    const owner = req.authUser!;
    const planId = String(req.params.planId || '').trim();
    const body = req.body as {
      plan?: Partial<SubscriptionPlanConfig>;
      effectiveFrom?: string;
      applyToExistingSubscribers?: boolean;
      changeNote?: string;
    };

    const planPayload = body.plan ?? (req.body as Partial<SubscriptionPlanConfig>);
    const name = String(planPayload.name || commerceStore.getPlan(planId)?.name || '').trim();
    if (!name) {
      res.status(400).json({ ok: false, error: 'Plan name is required.' });
      return;
    }

    const result = commerceStore.upsertPlanOwner(
      { uid: owner.uid, email: owner.email, role: 'owner' },
      { ...planPayload, id: planId, name },
      {
        effectiveFrom: body.effectiveFrom,
        applyToExistingSubscribers: Boolean(body.applyToExistingSubscribers),
        changeNote: body.changeNote,
      }
    );

    res.json({
      ok: true,
      ...result,
      plans: commerceStore.listPlans(true),
      priceVersions: commerceStore.listPriceVersions(),
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to update subscription plan.',
    });
  }
});

ownerRouter.put('/products/:productId', ownerMutationLimiter, (req: Request, res: Response) => {
  try {
    const owner = req.authUser!;
    const productId = String(req.params.productId || '').trim();
    const body = req.body as PayPerExportProductConfig;
    const saved = commerceStore.upsertProductAdmin(
      { uid: owner.uid, email: owner.email, role: 'owner' },
      { ...body, id: productId }
    );
    res.json({
      ok: true,
      product: saved,
      products: commerceStore.listProducts(true),
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to save pay-per-export product.',
    });
  }
});

// ============================================================================
// 3 & 4. CUSTOMER & SUBSCRIPTION MANAGEMENT — /api/owner/customers
// ============================================================================
ownerRouter.get('/customers', (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const planFilter = typeof req.query.plan === 'string' ? req.query.plan.trim().toLowerCase() : '';
  const statusFilter =
    typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
  const grantFilter =
    typeof req.query.grantType === 'string' ? req.query.grantType.trim().toLowerCase() : '';

  let customers = commerceStore.listUsersAdmin();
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

  res.json({
    ok: true,
    customers,
    plans: commerceStore.listPlans(true),
  });
});

ownerRouter.get('/customers/:uid', (req: Request, res: Response) => {
  const targetUid = String(req.params.uid || '').trim();
  const detail = commerceStore.getCustomerDetail(targetUid);
  if (!detail) {
    res.status(404).json({ ok: false, code: 'CUSTOMER_NOT_FOUND', error: 'Customer not found.' });
    return;
  }
  res.json({
    ok: true,
    customer: detail,
    plans: commerceStore.listPlans(true),
  });
});

ownerRouter.post(
  '/customers/:uid/subscription',
  ownerMutationLimiter,
  (req: Request, res: Response) => {
    try {
      const owner = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      const body = req.body as {
        planId?: string;
        grantType?: SubscriptionGrantType;
        billingInterval?: BillingInterval;
        durationDays?: number;
        expiresAt?: string | null;
        status?: SubscriptionStatus;
        bonusAiCredits?: number;
        note?: string;
      };

      if (!body.planId) {
        res.status(400).json({ ok: false, error: 'planId is required.' });
        return;
      }

      const result = commerceStore.ownerManageSubscription(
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

      res.json({
        ok: true,
        ...result,
        customer: commerceStore.getCustomerDetail(targetUid),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update customer subscription.',
      });
    }
  }
);

ownerRouter.post(
  '/customers/:uid/subscription/extend',
  ownerMutationLimiter,
  (req: Request, res: Response) => {
    try {
      const owner = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      const body = req.body as {
        extendDays?: number;
        newExpiresAt?: string;
        note?: string;
      };

      const result = commerceStore.ownerExtendSubscriptionExpiry(
        { uid: owner.uid, email: owner.email, role: 'owner' },
        {
          targetUid,
          extendDays: body.extendDays,
          newExpiresAt: body.newExpiresAt,
          note: typeof body.note === 'string' ? body.note.slice(0, 240) : undefined,
        }
      );

      res.json({
        ok: true,
        ...result,
        customer: commerceStore.getCustomerDetail(targetUid),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to extend subscription expiry.',
      });
    }
  }
);

ownerRouter.post(
  '/customers/:uid/subscription/lifecycle',
  ownerMutationLimiter,
  (req: Request, res: Response) => {
    try {
      const owner = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      const body = req.body as {
        action?: 'suspend' | 'reactivate' | 'cancel';
        note?: string;
      };

      if (body.action !== 'suspend' && body.action !== 'reactivate' && body.action !== 'cancel') {
        res.status(400).json({
          ok: false,
          error: 'action must be one of "suspend", "reactivate", or "cancel".',
        });
        return;
      }

      const result = commerceStore.ownerUpdateSubscriptionLifecycle(
        { uid: owner.uid, email: owner.email, role: 'owner' },
        {
          targetUid,
          action: body.action,
          note: typeof body.note === 'string' ? body.note.slice(0, 240) : undefined,
        }
      );

      res.json({
        ok: true,
        ...result,
        customer: commerceStore.getCustomerDetail(targetUid),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update subscription lifecycle.',
      });
    }
  }
);

ownerRouter.post(
  '/customers/:uid/status',
  ownerMutationLimiter,
  (req: Request, res: Response) => {
    try {
      const owner = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      const body = req.body as { status?: AccountStatus; reason?: string };
      const nextStatus: AccountStatus = body.status === 'suspended' ? 'suspended' : 'active';

      if (targetUid === owner.uid && nextStatus === 'suspended') {
        res.status(400).json({
          ok: false,
          error: 'The Platform Owner cannot suspend their own account.',
        });
        return;
      }

      const user = commerceStore.adminSetUserStatus(
        { uid: owner.uid, email: owner.email, role: 'owner' },
        targetUid,
        nextStatus,
        typeof body.reason === 'string' ? body.reason.slice(0, 200) : undefined
      );

      res.json({
        ok: true,
        user,
        customer: commerceStore.getCustomerDetail(targetUid),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update customer account status.',
      });
    }
  }
);

ownerRouter.post(
  '/customers/:uid/role',
  ownerMutationLimiter,
  (req: Request, res: Response) => {
    try {
      const owner = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      const body = req.body as { grantAdmin?: boolean; note?: string };

      const result = commerceStore.ownerSetAdminRole(
        { uid: owner.uid, email: owner.email, role: 'owner' },
        targetUid,
        Boolean(body.grantAdmin),
        typeof body.note === 'string' ? body.note.slice(0, 200) : undefined
      );

      res.json({
        ok: true,
        ...result,
        customer: commerceStore.getCustomerDetail(targetUid),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update customer role.',
      });
    }
  }
);

// ============================================================================
// 5. CENTRALIZED ENTITLEMENT OVERRIDES — /api/owner/customers/:uid/entitlements
// ============================================================================
ownerRouter.put(
  '/customers/:uid/entitlements',
  ownerMutationLimiter,
  (req: Request, res: Response) => {
    try {
      const owner = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      const body = req.body as {
        quotas?: Partial<PlanQuotas>;
        features?: Partial<PlanFeatures>;
        watermarkEnabled?: boolean;
        allowDigitalPdfExport?: boolean;
        note?: string;
      };

      const result = commerceStore.ownerSetEntitlementOverride(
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

      res.json({
        ok: true,
        ...result,
        customer: commerceStore.getCustomerDetail(targetUid),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save customer entitlement override.',
      });
    }
  }
);

ownerRouter.delete(
  '/customers/:uid/entitlements',
  ownerMutationLimiter,
  (req: Request, res: Response) => {
    try {
      const owner = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      const note =
        typeof req.body?.note === 'string'
          ? req.body.note.slice(0, 200)
          : typeof req.query.note === 'string'
          ? req.query.note.slice(0, 200)
          : undefined;

      const entitlements = commerceStore.ownerClearEntitlementOverride(
        { uid: owner.uid, email: owner.email, role: 'owner' },
        targetUid,
        note
      );

      res.json({
        ok: true,
        entitlements,
        customer: commerceStore.getCustomerDetail(targetUid),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to reset entitlement overrides.',
      });
    }
  }
);

// ============================================================================
// 6. AI CREDIT MANAGEMENT — /api/owner/ai-credits & /customers/:uid/ai-credits
// ============================================================================
ownerRouter.get('/ai-credits', (_req: Request, res: Response) => {
  const customers = commerceStore.listUsersAdmin();
  const ledger = commerceStore.listAllAiLedgerAdmin(200);
  res.json({
    ok: true,
    actionCosts: AI_ACTION_CREDIT_COSTS,
    customers,
    ledger,
  });
});

ownerRouter.post(
  '/customers/:uid/ai-credits',
  ownerMutationLimiter,
  (req: Request, res: Response) => {
    try {
      const owner = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      const body = req.body as { deltaCredits?: number; note?: string };

      const result = commerceStore.ownerAdjustAiCredits(
        { uid: owner.uid, email: owner.email, role: 'owner' },
        {
          targetUid,
          deltaCredits: Number(body.deltaCredits) || 0,
          note: typeof body.note === 'string' ? body.note : 'Owner AI credit adjustment',
        }
      );

      res.json({
        ok: true,
        ...result,
        customer: commerceStore.getCustomerDetail(targetUid),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to adjust AI credits.',
      });
    }
  }
);

// ============================================================================
// 7. TRANSACTION RECORDS — /api/owner/transactions
// ============================================================================
ownerRouter.get('/transactions', (_req: Request, res: Response) => {
  const transactions = commerceStore.listAllTransactionsAdmin();
  const verifiedTotalSen = transactions
    .filter((t) => t.status === 'verified' && t.isVerifiedPayment && !t.isTestRecord)
    .reduce((sum, t) => sum + t.amountSen, 0);
  const complimentaryCount = transactions.filter(
    (t) => t.status === 'complimentary' || t.kind === 'complimentary_grant'
  ).length;
  const testCount = transactions.filter(
    (t) => t.isTestRecord || t.status === 'test' || t.kind === 'internal_test_grant'
  ).length;

  res.json({
    ok: true,
    transactions,
    summary: {
      totalRecords: transactions.length,
      verifiedCount: transactions.filter((t) => t.status === 'verified' && t.isVerifiedPayment).length,
      verifiedTotalSen,
      complimentaryCount,
      testCount,
    },
  });
});

// ============================================================================
// 8. IMMUTABLE AUDIT LOGS — /api/owner/audit-logs
// ============================================================================
ownerRouter.get('/audit-logs', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    auditLogs: commerceStore.listAuditLogsAdmin(300),
  });
});

// ============================================================================
// 9. SYSTEM SETTINGS & PAYMENT GATEWAY HOLD MODE — /api/owner/settings
// ============================================================================
ownerRouter.get('/settings', (_req: Request, res: Response) => {
  const settings = commerceStore.getSystemSettings();
  res.json({
    ok: true,
    settings,
    gateways: getPaymentGatewayStatuses(settings.paymentGatewayMode),
    ownerRegistry: {
      bootstrappedOwnerEmail: BOOTSTRAPPED_OWNER_EMAIL,
      envOwnerEmailsConfigured: Boolean(process.env.OWNER_EMAILS?.trim()),
      envOwnerUidsConfigured: Boolean(process.env.OWNER_UIDS?.trim()),
      trustedOwnerUidsCount: commerceStore.getOwnerUids().size,
      trustedAdminUidsCount: commerceStore.getAdminUids().size,
    },
  });
});

ownerRouter.put('/settings', ownerMutationLimiter, (req: Request, res: Response) => {
  try {
    const owner = req.authUser!;
    const body = req.body as Partial<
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
    >;

    const updated = commerceStore.ownerUpdateSystemSettings(
      { uid: owner.uid, email: owner.email, role: 'owner' },
      body
    );

    res.json({
      ok: true,
      settings: updated,
      gateways: getPaymentGatewayStatuses(updated.paymentGatewayMode),
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to update system settings.',
    });
  }
});
