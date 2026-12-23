import { Router, type Request, type Response } from 'express';
import type {
  AccountStatus,
  BillingInterval,
  PayPerExportProductConfig,
  SubscriptionPlanConfig,
  SubscriptionStatus,
} from '../src/types/commerce';
import { commerceStore } from './commerceStore';
import { createAuthMiddleware } from './firebaseTokenVerifier';
import { getPaymentGatewayStatuses } from './paymentGateways';
import { createRateLimiter } from './rateLimiter';

const { requireAdminAuth, requireOwnerAuth } = createAuthMiddleware(
  () => commerceStore.getAdminUids(),
  () => commerceStore.getOwnerUids()
);

const adminMutationLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: 'admin_mutation',
});

export const adminRouter = Router();

// All admin routes strictly enforce verified Firebase ID token + Admin/Owner RBAC
adminRouter.use(requireAdminAuth);

// ============================================================================
// GET /api/admin/overview — Verified SaaS KPIs & Analytics
// ============================================================================
adminRouter.get('/overview', (_req: Request, res: Response) => {
  const settings = commerceStore.getSystemSettings();
  res.json({
    ok: true,
    analytics: commerceStore.getAdminAnalytics(),
    gateways: getPaymentGatewayStatuses(settings.paymentGatewayMode),
    systemSettings: settings,
  });
});

// ============================================================================
// USER MANAGEMENT
// ============================================================================
adminRouter.get('/users', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    users: commerceStore.listUsersAdmin(),
  });
});

adminRouter.post('/users/:uid/status', adminMutationLimiter, (req: Request, res: Response) => {
  try {
    const admin = req.authUser!;
    const targetUid = String(req.params.uid || '').trim();
    const body = req.body as { status?: AccountStatus; reason?: string };
    const nextStatus: AccountStatus = body.status === 'suspended' ? 'suspended' : 'active';

    if (targetUid === admin.uid && nextStatus === 'suspended') {
      res.status(400).json({
        ok: false,
        error: 'Administrators cannot suspend their own account.',
      });
      return;
    }

    const user = commerceStore.adminSetUserStatus(
      { uid: admin.uid, email: admin.email, role: admin.role },
      targetUid,
      nextStatus,
      typeof body.reason === 'string' ? body.reason.slice(0, 200) : undefined
    );
    res.json({ ok: true, user });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to update user status.',
    });
  }
});

// Pricing & complimentary plan grants are strictly Platform Owner operations
adminRouter.post(
  '/users/:uid/plan',
  requireOwnerAuth,
  adminMutationLimiter,
  (req: Request, res: Response) => {
    try {
      const owner = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      const body = req.body as {
        planId?: string;
        status?: SubscriptionStatus;
        billingInterval?: BillingInterval;
        durationDays?: number;
        bonusAiCredits?: number;
        note?: string;
      };

      if (!body.planId) {
        res.status(400).json({ ok: false, error: 'planId is required.' });
        return;
      }

      const subscription = commerceStore.adminAssignUserPlan(
        { uid: owner.uid, email: owner.email, role: 'owner' },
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

      res.json({
        ok: true,
        subscription,
        entitlements: commerceStore.getVerifiedEntitlements(targetUid),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to assign user plan.',
      });
    }
  }
);

// ============================================================================
// PLAN & PAY-PER-EXPORT PRODUCT CONFIGURATION (READ FOR ADMINS, WRITE FOR OWNER ONLY)
// ============================================================================
adminRouter.get('/plans', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    plans: commerceStore.listPlans(true),
    products: commerceStore.listProducts(true),
  });
});

adminRouter.put(
  '/plans/:planId',
  requireOwnerAuth,
  adminMutationLimiter,
  (req: Request, res: Response) => {
    try {
      const owner = req.authUser!;
      const planId = String(req.params.planId || '').trim();
      const body = req.body as SubscriptionPlanConfig;
      const saved = commerceStore.upsertPlanAdmin(
        { uid: owner.uid, email: owner.email, role: 'owner' },
        { ...body, id: planId }
      );
      res.json({ ok: true, plan: saved });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save subscription plan.',
      });
    }
  }
);

adminRouter.put(
  '/products/:productId',
  requireOwnerAuth,
  adminMutationLimiter,
  (req: Request, res: Response) => {
    try {
      const owner = req.authUser!;
      const productId = String(req.params.productId || '').trim();
      const body = req.body as PayPerExportProductConfig;
      const saved = commerceStore.upsertProductAdmin(
        { uid: owner.uid, email: owner.email, role: 'owner' },
        { ...body, id: productId }
      );
      res.json({ ok: true, product: saved });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save pay-per-export product.',
      });
    }
  }
);

// ============================================================================
// TRANSACTIONS & IMMUTABLE AUDIT LOGS
// ============================================================================
adminRouter.get('/transactions', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    transactions: commerceStore.listAllTransactionsAdmin(),
  });
});

adminRouter.get('/audit-logs', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    auditLogs: commerceStore.listAuditLogsAdmin(150),
  });
});
