import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import type { BillingInterval, PaymentGatewayId } from '../src/types/commerce';
import { getEffectivePlanPriceSen } from '../src/features/commerce/entitlementEngine';
import { commerceStore } from './commerceStore';
import { createAuthMiddleware } from './firebaseTokenVerifier';
import {
  createRealGatewayCheckoutBill,
  getPaymentGatewayStatuses,
  PaymentGatewayError,
  verifyIncomingBillplzWebhook,
  verifyPaymentDirectlyWithGateway,
} from './paymentGateways';
import { createRateLimiter } from './rateLimiter';

const { requireFirebaseAuth } = createAuthMiddleware(
  () => commerceStore.getAdminUids(),
  () => commerceStore.getOwnerUids()
);

const checkoutLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 12,
  keyPrefix: 'checkout',
});

const webhookLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 120,
  keyPrefix: 'webhook',
});

const entitlementLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: 'entitlement',
});

export const commerceRouter = Router();
export const paymentsRouter = Router();

// ============================================================================
// PUBLIC CATALOG: GET /api/commerce/plans
// ============================================================================
commerceRouter.get('/plans', (_req: Request, res: Response) => {
  const settings = commerceStore.getSystemSettings();
  res.json({
    ok: true,
    currency: settings.defaultCurrency,
    timezone: settings.timezone,
    plans: commerceStore.listPlans(false),
    products: commerceStore.listProducts(false),
    gateways: getPaymentGatewayStatuses(settings.paymentGatewayMode),
    systemSettings: {
      paymentGatewayMode: settings.paymentGatewayMode,
      checkoutEnabled: settings.checkoutEnabled,
      paymentHoldNotice: settings.paymentHoldNotice,
      defaultCurrency: settings.defaultCurrency,
      timezone: settings.timezone,
      maintenanceBanner: settings.maintenanceBanner,
    },
  });
});

// ============================================================================
// AUTHENTICATED USER COMMERCIAL STATE: GET /api/commerce/me
// ============================================================================
commerceRouter.get('/me', requireFirebaseAuth, (req: Request, res: Response) => {
  const auth = req.authUser!;
  const legacyPlan =
    typeof req.query.legacyPlan === 'string' ? req.query.legacyPlan.slice(0, 32) : null;

  const { user, subscription, usage, studioBranding } = commerceStore.ensureUserInitialized({
    uid: auth.uid,
    email: auth.email,
    displayName: auth.displayName,
    legacyPlan,
  });

  const entitlements = commerceStore.getVerifiedEntitlements(auth.uid);
  const plan = commerceStore.getPlan(entitlements.effectivePlanId) ?? commerceStore.listPlans(true)[0];
  const settings = commerceStore.getSystemSettings();

  res.json({
    ok: true,
    user: {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      accountStatus: user.accountStatus,
      role: auth.role,
      isOwner: auth.isOwner,
      isAdmin: auth.isAdmin,
    },
    subscription,
    plan,
    entitlements,
    usage,
    passes: commerceStore.getUserPasses(auth.uid),
    transactions: commerceStore.getUserTransactions(auth.uid),
    invoices: commerceStore.getUserInvoices(auth.uid),
    aiLedger: commerceStore.getUserAiLedger(auth.uid),
    studioBranding,
    notifications: commerceStore.getUserNotifications(auth.uid),
    gateways: getPaymentGatewayStatuses(settings.paymentGatewayMode),
    systemSettings: {
      paymentGatewayMode: settings.paymentGatewayMode,
      checkoutEnabled: settings.checkoutEnabled,
      paymentHoldNotice: settings.paymentHoldNotice,
      defaultCurrency: settings.defaultCurrency,
      timezone: settings.timezone,
      maintenanceBanner: settings.maintenanceBanner,
    },
  });
});

// ============================================================================
// USAGE SYNC: POST /api/commerce/usage/sync
// ============================================================================
commerceRouter.post('/usage/sync', requireFirebaseAuth, entitlementLimiter, (req: Request, res: Response) => {
  const auth = req.authUser!;
  commerceStore.ensureUserInitialized({
    uid: auth.uid,
    email: auth.email,
    displayName: auth.displayName,
  });

  const body = req.body as {
    activeProjectsCount?: number;
    storedFilesCount?: number;
    storageBytesUsed?: number;
  };

  const entitlements = commerceStore.syncUsageSnapshot(auth.uid, {
    activeProjectsCount:
      typeof body.activeProjectsCount === 'number' ? body.activeProjectsCount : undefined,
    storedFilesCount:
      typeof body.storedFilesCount === 'number' ? body.storedFilesCount : undefined,
    storageBytesUsed:
      typeof body.storageBytesUsed === 'number' ? body.storageBytesUsed : undefined,
  });

  res.json({ ok: true, entitlements });
});

// ============================================================================
// SERVER-SIDE QUOTA AUTHORIZATION GATES
// ============================================================================
commerceRouter.post(
  '/entitlements/authorize-project',
  requireFirebaseAuth,
  entitlementLimiter,
  (req: Request, res: Response) => {
    const auth = req.authUser!;
    commerceStore.ensureUserInitialized({
      uid: auth.uid,
      email: auth.email,
      displayName: auth.displayName,
    });
    const body = req.body as { currentActiveProjects?: number };
    const decision = commerceStore.authorizeProjectCreation(
      auth.uid,
      typeof body.currentActiveProjects === 'number' ? body.currentActiveProjects : undefined
    );
    const entitlements = commerceStore.getVerifiedEntitlements(auth.uid);
    res.status(decision.allowed ? 200 : 403).json({
      ok: decision.allowed,
      decision,
      entitlements,
    });
  }
);

commerceRouter.post(
  '/entitlements/authorize-storage',
  requireFirebaseAuth,
  entitlementLimiter,
  (req: Request, res: Response) => {
    const auth = req.authUser!;
    commerceStore.ensureUserInitialized({
      uid: auth.uid,
      email: auth.email,
      displayName: auth.displayName,
    });
    const body = req.body as { incomingBytes?: number; incomingFileCount?: number };
    const decision = commerceStore.authorizeStorageUpload(
      auth.uid,
      Math.max(0, Number(body.incomingBytes) || 0),
      Math.max(1, Number(body.incomingFileCount) || 1)
    );
    const entitlements = commerceStore.getVerifiedEntitlements(auth.uid);
    res.status(decision.allowed ? 200 : 403).json({
      ok: decision.allowed,
      decision,
      entitlements,
    });
  }
);

commerceRouter.post(
  '/entitlements/authorize-export',
  requireFirebaseAuth,
  entitlementLimiter,
  (req: Request, res: Response) => {
    const auth = req.authUser!;
    commerceStore.ensureUserInitialized({
      uid: auth.uid,
      email: auth.email,
      displayName: auth.displayName,
    });

    const body = req.body as {
      profile?: 'digital' | 'print-300dpi';
      exportKey?: string;
    };
    const profile = body.profile === 'print-300dpi' ? 'print-300dpi' : 'digital';
    const exportKey =
      typeof body.exportKey === 'string' && body.exportKey.trim()
        ? body.exportKey.trim().slice(0, 128)
        : `exp_${crypto.randomBytes(6).toString('hex')}`;

    const result = commerceStore.authorizeAndRecordPdfExport({
      uid: auth.uid,
      profile,
      exportKey,
    });

    res.status(result.decision.allowed ? 200 : 403).json({
      ok: result.decision.allowed,
      decision: result.decision,
      entitlements: result.entitlements,
      studioBranding: result.studioBranding,
    });
  }
);

// ============================================================================
// SUBSCRIPTION MANAGEMENT (CANCEL / DOWNGRADE TO FREE)
// ============================================================================
commerceRouter.post('/subscription/cancel', requireFirebaseAuth, (req: Request, res: Response) => {
  const auth = req.authUser!;
  commerceStore.ensureUserInitialized({
    uid: auth.uid,
    email: auth.email,
    displayName: auth.displayName,
  });
  const subscription = commerceStore.cancelSubscription(auth.uid);
  const entitlements = commerceStore.getVerifiedEntitlements(auth.uid);
  res.json({ ok: true, subscription, entitlements });
});

commerceRouter.post('/subscription/downgrade-free', requireFirebaseAuth, (req: Request, res: Response) => {
  const auth = req.authUser!;
  commerceStore.ensureUserInitialized({
    uid: auth.uid,
    email: auth.email,
    displayName: auth.displayName,
  });
  const subscription = commerceStore.downgradeToFree(auth.uid);
  const entitlements = commerceStore.getVerifiedEntitlements(auth.uid);
  res.json({ ok: true, subscription, entitlements });
});

// ============================================================================
// STUDIO BRANDING (CREATOR & STUDIO PLANS ONLY — SERVER-VERIFIED)
// ============================================================================
commerceRouter.put('/studio-branding', requireFirebaseAuth, (req: Request, res: Response) => {
  const auth = req.authUser!;
  commerceStore.ensureUserInitialized({
    uid: auth.uid,
    email: auth.email,
    displayName: auth.displayName,
  });

  const result = commerceStore.updateStudioBranding(auth.uid, req.body ?? {});
  if (!result.ok) {
    res.status(403).json({
      ok: false,
      code: 'STUDIO_BRANDING_LOCKED',
      error: result.error,
    });
    return;
  }

  res.json({ ok: true, studioBranding: result.profile });
});

// ============================================================================
// NOTIFICATIONS
// ============================================================================
commerceRouter.post('/notifications/:id/read', requireFirebaseAuth, (req: Request, res: Response) => {
  const auth = req.authUser!;
  const id = String(req.params.id || '');
  commerceStore.markNotificationRead(auth.uid, id);
  res.json({ ok: true });
});

commerceRouter.post('/notifications/read-all', requireFirebaseAuth, (req: Request, res: Response) => {
  const auth = req.authUser!;
  const updated = commerceStore.markAllNotificationsRead(auth.uid);
  res.json({ ok: true, updated });
});

// ============================================================================
// PAYMENTS: REAL MALAYSIAN GATEWAY CHECKOUT, VERIFICATION & WEBHOOKS
// ============================================================================
paymentsRouter.get('/gateways', (_req: Request, res: Response) => {
  const settings = commerceStore.getSystemSettings();
  res.json({
    ok: true,
    paymentGatewayMode: settings.paymentGatewayMode,
    checkoutEnabled: settings.checkoutEnabled,
    paymentHoldNotice: settings.paymentHoldNotice,
    gateways: getPaymentGatewayStatuses(settings.paymentGatewayMode),
  });
});

paymentsRouter.post('/checkout', requireFirebaseAuth, checkoutLimiter, async (req: Request, res: Response) => {
  try {
    const settings = commerceStore.getSystemSettings();
    if (settings.paymentGatewayMode === 'hold' || !settings.checkoutEnabled) {
      res.status(503).json({
        ok: false,
        code: 'PAYMENT_GATEWAY_ON_HOLD',
        error:
          settings.paymentHoldNotice ||
          'Online payment gateway checkout is currently on hold. Please contact the studio owner for plan activation.',
      });
      return;
    }

    const auth = req.authUser!;
    const { user } = commerceStore.ensureUserInitialized({
      uid: auth.uid,
      email: auth.email,
      displayName: auth.displayName,
    });

    if (user.accountStatus === 'suspended') {
      res.status(403).json({
        ok: false,
        code: 'ACCOUNT_SUSPENDED',
        error: 'Suspended accounts cannot initiate checkout.',
      });
      return;
    }

    const body = req.body as {
      gateway?: PaymentGatewayId;
      kind?: 'subscription' | 'pay_per_export';
      planId?: string;
      billingInterval?: BillingInterval;
      productId?: string;
      customerPhone?: string;
    };

    const gateway: PaymentGatewayId = body.gateway === 'billplz' ? 'billplz' : 'toyyibpay';
    const kind = body.kind === 'pay_per_export' ? 'pay_per_export' : 'subscription';

    let amountSen = 0;
    let title = '';
    let description = '';
    let planId: string | null = null;
    let billingInterval: BillingInterval | null = null;
    let productId: string | null = null;
    let productType: ReturnType<typeof commerceStore.getProduct> extends infer P
      ? P extends { type: infer T }
        ? T | null
        : null
      : null = null;

    if (kind === 'subscription') {
      const plan = commerceStore.getPlan(String(body.planId || ''));
      if (!plan || !plan.isActive) {
        res.status(400).json({ ok: false, code: 'INVALID_PLAN', error: 'Selected plan is unavailable.' });
        return;
      }
      if (plan.id === 'free' || plan.monthlyPriceSen === 0) {
        res.status(400).json({
          ok: false,
          code: 'FREE_PLAN_NO_CHECKOUT',
          error: 'The Free plan does not require payment checkout.',
        });
        return;
      }
      billingInterval = body.billingInterval === 'annual' ? 'annual' : 'monthly';
      amountSen = getEffectivePlanPriceSen(plan, billingInterval).activePriceSen;
      planId = plan.id;
      title = `LEQIR ${plan.name} Plan`;
      description = `LEQIR ALBUM ${plan.name} Subscription (${billingInterval})`;
    } else {
      const product = commerceStore.getProduct(String(body.productId || ''));
      if (!product || !product.isActive) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_PRODUCT',
          error: 'Selected pay-per-export product is unavailable.',
        });
        return;
      }
      amountSen = product.priceSen;
      productId = product.id;
      productType = product.type;
      title = `LEQIR ${product.name.slice(0, 22)}`;
      description = `LEQIR ALBUM — ${product.name}`;
    }

    // Create pending transaction first, then call real gateway API
    const tx = commerceStore.createPendingTransaction({
      uid: auth.uid,
      userEmail: auth.email,
      gateway,
      kind,
      planId,
      billingInterval,
      productId,
      productType,
      amountSen,
      description,
    });

    try {
      const createdBill = await createRealGatewayCheckoutBill({
        gateway,
        transactionId: tx.id,
        title,
        description,
        amountSen,
        customerName: user.displayName,
        customerEmail: user.email,
        customerPhone: typeof body.customerPhone === 'string' ? body.customerPhone : undefined,
      });

      const updatedTx = commerceStore.attachGatewayBill(
        tx.id,
        createdBill.billCode,
        createdBill.paymentUrl
      );

      res.json({
        ok: true,
        transaction: updatedTx,
        paymentUrl: createdBill.paymentUrl,
        billCode: createdBill.billCode,
      });
    } catch (gatewayErr) {
      const msg =
        gatewayErr instanceof Error ? gatewayErr.message : 'Unable to initialize payment gateway.';
      commerceStore.markTransactionFailed({
        transactionId: tx.id,
        reason: msg,
      });
      const status = gatewayErr instanceof PaymentGatewayError ? gatewayErr.httpStatus : 502;
      const code = gatewayErr instanceof PaymentGatewayError ? gatewayErr.code : 'GATEWAY_ERROR';
      res.status(status).json({ ok: false, code, error: msg });
    }
  } catch (err) {
    res.status(500).json({
      ok: false,
      code: 'CHECKOUT_ERROR',
      error: err instanceof Error ? err.message : 'Unexpected checkout error.',
    });
  }
});

/**
 * Server-side payment re-verification endpoint called after redirect return.
 * NEVER trusts URL query parameters — always asks the gateway API directly!
 */
paymentsRouter.post(
  '/verify/:transactionId',
  requireFirebaseAuth,
  checkoutLimiter,
  async (req: Request, res: Response) => {
    try {
      const auth = req.authUser!;
      const txId = String(req.params.transactionId || '');
      const tx = commerceStore.getTransaction(txId);

      if (!tx || (tx.uid !== auth.uid && !auth.isAdmin)) {
        res.status(404).json({ ok: false, code: 'TX_NOT_FOUND', error: 'Transaction not found.' });
        return;
      }

      if (tx.status === 'verified') {
        res.json({
          ok: true,
          status: 'verified',
          transaction: tx,
          entitlements: commerceStore.getVerifiedEntitlements(tx.uid),
        });
        return;
      }

      if (!tx.gatewayBillCode || (tx.gateway !== 'toyyibpay' && tx.gateway !== 'billplz')) {
        res.status(400).json({
          ok: false,
          code: 'NO_GATEWAY_BILL',
          error: 'Transaction does not have an associated external payment gateway bill code.',
        });
        return;
      }

      const verification = await verifyPaymentDirectlyWithGateway({
        gateway: tx.gateway,
        billCode: tx.gatewayBillCode,
        expectedTransactionId: tx.id,
        expectedAmountSen: tx.amountSen,
      });

      if (verification.verified) {
        const fulfilled = commerceStore.verifyAndFulfillTransaction({
          transactionId: tx.id,
          gatewayTransactionRef: verification.gatewayRef,
          webhookEventId: `manual_verify_${tx.gatewayBillCode}`,
        });
        res.json({
          ok: true,
          status: 'verified',
          transaction: fulfilled.transaction,
          invoice: fulfilled.invoice,
          entitlements: commerceStore.getVerifiedEntitlements(tx.uid),
        });
        return;
      }

      if (verification.status === 'failed') {
        const failedTx = commerceStore.markTransactionFailed({
          transactionId: tx.id,
          reason: verification.reason,
        });
        res.json({
          ok: false,
          status: 'failed',
          error: verification.reason,
          transaction: failedTx,
        });
        return;
      }

      res.json({
        ok: true,
        status: 'pending',
        message: verification.reason,
        transaction: tx,
      });
    } catch (err) {
      const status = err instanceof PaymentGatewayError ? err.httpStatus : 500;
      res.status(status).json({
        ok: false,
        code: err instanceof PaymentGatewayError ? err.code : 'VERIFY_ERROR',
        error: err instanceof Error ? err.message : 'Unable to verify payment status.',
      });
    }
  }
);

/**
 * ToyyibPay server-to-server callback webhook.
 * NEVER trusts raw callback fields directly — always cross-verifies via ToyyibPay getBillTransactions API!
 */
paymentsRouter.post('/webhooks/toyyibpay', webhookLimiter, async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const billCode = String(body.billcode || body.billCode || '').trim();
    const externalRef = String(body.order_id || body.billExternalReferenceNo || '').trim();

    if (!billCode) {
      res.status(400).json({ ok: false, error: 'Missing ToyyibPay billcode.' });
      return;
    }

    const tx =
      (externalRef ? commerceStore.getTransaction(externalRef) : null) ||
      commerceStore.findTransactionByGatewayBillCode('toyyibpay', billCode);

    if (!tx) {
      res.status(404).json({ ok: false, error: 'Matching transaction not found.' });
      return;
    }

    const verification = await verifyPaymentDirectlyWithGateway({
      gateway: 'toyyibpay',
      billCode,
      expectedTransactionId: tx.id,
      expectedAmountSen: tx.amountSen,
    });

    const eventKey = `toyyibpay_${billCode}_${verification.gatewayRef || verification.status}`;

    if (verification.verified) {
      const result = commerceStore.verifyAndFulfillTransaction({
        transactionId: tx.id,
        gatewayTransactionRef: verification.gatewayRef,
        webhookEventId: eventKey,
      });
      res.json({ ok: true, status: 'verified', duplicate: result.duplicate });
      return;
    }

    if (verification.status === 'failed') {
      commerceStore.markTransactionFailed({
        transactionId: tx.id,
        reason: verification.reason,
        webhookEventId: eventKey,
      });
    }

    res.json({ ok: true, status: verification.status });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'ToyyibPay webhook verification failed.',
    });
  }
});

/**
 * Billplz authenticated callback webhook with strict HMAC-SHA256 X-Signature verification.
 */
paymentsRouter.post('/webhooks/billplz', webhookLimiter, async (req: Request, res: Response) => {
  try {
    const payload = (req.body || {}) as Record<string, unknown>;
    const sigCheck = verifyIncomingBillplzWebhook(payload);
    if (!sigCheck.valid) {
      res.status(401).json({ ok: false, code: 'INVALID_SIGNATURE', error: sigCheck.reason });
      return;
    }

    const billId = String(payload.id || '').trim();
    const txRef = String(payload.reference_1 || '').trim();
    const tx =
      (txRef ? commerceStore.getTransaction(txRef) : null) ||
      commerceStore.findTransactionByGatewayBillCode('billplz', billId);

    if (!tx) {
      res.status(404).json({ ok: false, error: 'Matching transaction not found.' });
      return;
    }

    const paidFlag = payload.paid === true || String(payload.paid).toLowerCase() === 'true';
    const stateStr = String(payload.state || '').toLowerCase();
    const paidAmountSen = Math.round(Number(payload.paid_amount ?? payload.amount ?? 0));
    const eventKey = `billplz_${billId}_${stateStr}_${paidAmountSen}`;

    if (paidFlag && stateStr === 'paid') {
      if (paidAmountSen !== tx.amountSen) {
        commerceStore.markTransactionFailed({
          transactionId: tx.id,
          reason: `Billplz webhook amount mismatch (${paidAmountSen} vs ${tx.amountSen} sen).`,
          webhookEventId: eventKey,
        });
        res.status(400).json({ ok: false, error: 'Amount mismatch.' });
        return;
      }

      const result = commerceStore.verifyAndFulfillTransaction({
        transactionId: tx.id,
        gatewayTransactionRef: billId,
        webhookEventId: eventKey,
      });
      res.json({ ok: true, status: 'verified', duplicate: result.duplicate });
      return;
    }

    if (stateStr === 'deleted' || stateStr === 'failed') {
      commerceStore.markTransactionFailed({
        transactionId: tx.id,
        reason: `Billplz bill marked ${stateStr}.`,
        webhookEventId: eventKey,
      });
    }

    res.json({ ok: true, status: stateStr || 'pending' });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Billplz webhook processing failed.',
    });
  }
});
