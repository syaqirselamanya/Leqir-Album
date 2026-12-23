import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CommerceStore } from '../../../server/commerceStore';
import {
  BOOTSTRAPPED_OWNER_EMAIL,
  resolveTrustedPlatformRole,
} from '../../../server/firebaseTokenVerifier';
import { getPaymentGatewayStatuses } from '../../../server/paymentGateways';
import { getEffectivePlanPriceSen } from './entitlementEngine';

const tempFiles: string[] = [];

function createTempStore(): CommerceStore {
  const filePath = path.join(
    os.tmpdir(),
    `leqir-owner-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`
  );
  tempFiles.push(filePath);
  return new CommerceStore(filePath);
}

after(() => {
  for (const f of tempFiles) {
    try {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch {
      // Ignore cleanup errors
    }
  }
});

const OWNER_ACTOR = {
  uid: 'owner_uid_001',
  email: BOOTSTRAPPED_OWNER_EMAIL,
  role: 'owner' as const,
};

describe('LEQIR ALBUM Owner Control Center — Full 12-Point Verification Suite', () => {
  it('1. Trusted Owner role resolution recognizes verified Owner and rejects unverified spoofing', () => {
    const ownerRes = resolveTrustedPlatformRole({
      uid: 'owner_uid_001',
      email: BOOTSTRAPPED_OWNER_EMAIL,
      emailVerified: true,
    });
    assert.equal(ownerRes.role, 'owner');
    assert.equal(ownerRes.isOwner, true);
    assert.equal(ownerRes.isAdmin, true);

    // Unverified email spoofing must NEVER become Owner
    const unverifiedRes = resolveTrustedPlatformRole({
      uid: 'spoof_uid',
      email: BOOTSTRAPPED_OWNER_EMAIL,
      emailVerified: false,
    });
    assert.equal(unverifiedRes.role, 'user');
    assert.equal(unverifiedRes.isOwner, false);
  });

  it('2. Separates Platform Owner strictly from ordinary Admins and customers (zero self-promotion)', () => {
    const store = createTempStore();
    store.ensureUserInitialized({ uid: 'cust_1', email: 'cust@example.com', displayName: 'Customer' });
    store.ensureUserInitialized({ uid: 'adm_1', email: 'ops@example.com', displayName: 'Ops Admin' });

    assert.equal(store.getUserRole('cust_1', 'cust@example.com'), 'user');
    assert.equal(store.getUserRole('adm_1', 'ops@example.com'), 'user');

    // Owner delegates ordinary Admin role
    const granted = store.ownerSetAdminRole(OWNER_ACTOR, 'adm_1', true, 'Ops support');
    assert.equal(granted.role, 'admin');

    const adminResolved = resolveTrustedPlatformRole({
      uid: 'adm_1',
      email: 'ops@example.com',
      emailVerified: true,
      extraAdminUids: store.getAdminUids(),
      extraOwnerUids: store.getOwnerUids(),
    });
    assert.equal(adminResolved.role, 'admin');
    assert.equal(adminResolved.isAdmin, true);
    assert.equal(adminResolved.isOwner, false); // Ordinary Admin is NEVER Owner!

    // Owner cannot be demoted through ordinary admin role management
    store.ensureUserInitialized({
      uid: OWNER_ACTOR.uid,
      email: OWNER_ACTOR.email,
      displayName: 'Studio Owner',
    });
    assert.throws(() => store.ownerSetAdminRole(OWNER_ACTOR, OWNER_ACTOR.uid, false));
  });

  it('3. Owner creates a new subscription plan and edits prices, promos, quotas, watermark, and branding', () => {
    const store = createTempStore();
    const created = store.upsertPlanOwner(
      OWNER_ACTOR,
      {
        id: 'atelier_vip',
        name: 'Atelier VIP',
        audience: 'Luxury Editorial Studios',
        description: 'Bespoke high-volume studio tier',
        monthlyPriceSen: 24900,
        annualPriceSen: 239000,
        promo: {
          enabled: true,
          label: 'Founder Launch',
          promoMonthlyPriceSen: 19900,
          promoAnnualPriceSen: 199000,
          startsAt: null,
          endsAt: null,
        },
        watermarkEnabled: false,
        allowDigitalPdfExport: true,
        isActive: true,
        isHighlighted: false,
        quotas: {
          maxActiveProjects: -1,
          maxStorageBytes: 50 * 1024 * 1024 * 1024,
          maxStoredFiles: -1,
          monthlyAiCredits: 600,
          monthlyPdfExports: -1,
          maxTeamMembers: 10,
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
        deliverables: ['50 GB Cloud Storage', '600 AI Credits / month', 'Full Studio Branding'],
      },
      { changeNote: 'Launched Atelier VIP plan' }
    );

    assert.equal(created.plan.id, 'atelier_vip');
    assert.equal(created.plan.version, 1);
    assert.equal(created.plan.watermarkEnabled, false);
    assert.equal(created.plan.features.studioBranding, true);

    const promoPrice = getEffectivePlanPriceSen(created.plan, 'monthly');
    assert.equal(promoPrice.isPromoActive, true);
    assert.equal(promoPrice.activePriceSen, 19900);
    assert.equal(promoPrice.standardPriceSen, 24900);

    // Verify dynamic plan list includes newly created plan
    assert.ok(store.listPlans(false).some((p) => p.id === 'atelier_vip'));
  });

  it('4. Safe Price Versioning grandfathers existing subscribers by default and supports explicit migration', () => {
    const store = createTempStore();
    store.ensureUserInitialized({ uid: 'paid_user', email: 'paid@studio.my', displayName: 'Paid' });

    // Simulate a verified subscription on Creator v1 (RM 79/mo = 7900 sen)
    const tx = store.createPendingTransaction({
      uid: 'paid_user',
      userEmail: 'paid@studio.my',
      gateway: 'toyyibpay',
      kind: 'subscription',
      planId: 'creator',
      billingInterval: 'monthly',
      productId: null,
      productType: null,
      amountSen: 7900,
      description: 'Creator Monthly',
    });
    store.verifyAndFulfillTransaction({
      transactionId: tx.id,
      gatewayTransactionRef: 'TP_VER_01',
      webhookEventId: 'wh_ver_01',
    });

    const detailBefore = store.getCustomerDetail('paid_user')!;
    assert.equal(detailBefore.subscription.priceVersion, 1);
    assert.equal(detailBefore.subscription.agreedPriceSen, 7900);

    // Publish v2 at RM 99/mo with default applyToExistingSubscribers = false
    const v2 = store.upsertPlanOwner(
      OWNER_ACTOR,
      { ...store.getPlan('creator')!, monthlyPriceSen: 9900 },
      { applyToExistingSubscribers: false, changeNote: 'Price revision for new subscribers' }
    );
    assert.equal(v2.plan.version, 2);
    assert.equal(v2.affectedExistingSubscribersCount, 0);

    // Existing subscriber MUST still have historical v1 & RM 79.00 agreedPriceSen!
    const afterGrandfather = store.getCustomerDetail('paid_user')!;
    assert.equal(afterGrandfather.subscription.priceVersion, 1);
    assert.equal(afterGrandfather.subscription.agreedPriceSen, 7900);

    // Publish v3 at RM 109/mo with explicit applyToExistingSubscribers = true
    const v3 = store.upsertPlanOwner(
      OWNER_ACTOR,
      { ...store.getPlan('creator')!, monthlyPriceSen: 10900 },
      { applyToExistingSubscribers: true, changeNote: 'Explicit annual cohort migration' }
    );
    assert.equal(v3.plan.version, 3);
    assert.equal(v3.affectedExistingSubscribersCount, 1);

    const afterMigrate = store.getCustomerDetail('paid_user')!;
    assert.equal(afterMigrate.subscription.priceVersion, 3);
    assert.equal(afterMigrate.subscription.agreedPriceSen, 10900);
    assert.ok(
      afterMigrate.subscription.history.some((h) => h.action === 'price_version_migrated')
    );

    // Historical price version snapshots are preserved immutably
    const versions = store.listPriceVersions('creator');
    assert.ok(versions.length >= 2);
  });

  it('5. Complimentary & Internal TEST subscriptions unlock features without inflating Verified Revenue/MRR', () => {
    const store = createTempStore();
    store.ensureUserInitialized({ uid: 'comp_u', email: 'comp@studio.my', displayName: 'Comp' });
    store.ensureUserInitialized({ uid: 'test_u', email: 'test@studio.my', displayName: 'Tester' });

    const compRes = store.ownerManageSubscription(OWNER_ACTOR, {
      targetUid: 'comp_u',
      planId: 'studio',
      grantType: 'admin_complimentary',
      durationDays: 60,
      note: 'Launch partner studio',
    });
    assert.equal(compRes.subscription.grantType, 'admin_complimentary');
    assert.equal(compRes.subscription.isTestSubscription, false);
    assert.equal(compRes.subscription.agreedPriceSen, 0);
    assert.equal(compRes.entitlements.features.highResPrintPdf300Dpi, true);

    const testRes = store.ownerManageSubscription(OWNER_ACTOR, {
      targetUid: 'test_u',
      planId: 'creator',
      grantType: 'internal_test',
      durationDays: 14,
      note: 'QA verification',
    });
    assert.equal(testRes.subscription.grantType, 'internal_test');
    assert.equal(testRes.subscription.isTestSubscription, true);
    assert.equal(testRes.entitlements.features.studioBranding, true);

    const analytics = store.getAdminAnalytics();
    assert.equal(analytics.kpis.verifiedRevenueSen, 0);
    assert.equal(analytics.kpis.mrrSen, 0);
    assert.equal(analytics.kpis.verifiedPaidSubscribers, 0);
    assert.equal(analytics.kpis.complimentarySubscribers, 1);
    assert.equal(analytics.kpis.testSubscribers, 1);

    // Verify clearly labelled transaction markers exist with isVerifiedPayment === false
    const allTx = store.listAllTransactionsAdmin();
    assert.ok(allTx.some((t) => t.uid === 'test_u' && t.isTestRecord && !t.isVerifiedPayment));
    assert.ok(allTx.some((t) => t.uid === 'comp_u' && t.status === 'complimentary' && !t.isVerifiedPayment));
  });

  it('6. Owner extends subscription expiry cleanly and logs history & audit trail', () => {
    const store = createTempStore();
    store.ensureUserInitialized({ uid: 'ext_u', email: 'ext@studio.my', displayName: 'Ext' });
    const initial = store.ownerManageSubscription(OWNER_ACTOR, {
      targetUid: 'ext_u',
      planId: 'personal',
      grantType: 'admin_complimentary',
      durationDays: 10,
    });
    const oldEndMs = Date.parse(initial.subscription.currentPeriodEnd!);

    const extended = store.ownerExtendSubscriptionExpiry(OWNER_ACTOR, {
      targetUid: 'ext_u',
      extendDays: 30,
      note: 'Extended 30 days for festival',
    });
    const newEndMs = Date.parse(extended.subscription.currentPeriodEnd!);
    assert.ok(newEndMs > oldEndMs + 28 * 86_400_000);
    assert.ok(extended.subscription.history.some((h) => h.action === 'extended'));
    assert.ok(store.listAuditLogsAdmin(20).some((l) => l.action === 'extend_subscription'));
  });

  it('7. Suspending & reactivating a subscription immediately revokes and restores paid features', () => {
    const store = createTempStore();
    store.ensureUserInitialized({ uid: 'sus_u', email: 'sus@studio.my', displayName: 'Sus' });
    store.ownerManageSubscription(OWNER_ACTOR, {
      targetUid: 'sus_u',
      planId: 'studio',
      grantType: 'admin_complimentary',
      durationDays: 30,
    });
    assert.equal(store.getVerifiedEntitlements('sus_u').features.highResPrintPdf300Dpi, true);

    // Suspend subscription -> drops to Free entitlements immediately
    const suspended = store.ownerUpdateSubscriptionLifecycle(OWNER_ACTOR, {
      targetUid: 'sus_u',
      action: 'suspend',
      note: 'Temporary review hold',
    });
    assert.equal(suspended.subscription.status, 'suspended');
    assert.equal(suspended.entitlements.effectivePlanId, 'free');
    assert.equal(suspended.entitlements.features.highResPrintPdf300Dpi, false);

    // Reactivate -> restores Studio entitlements immediately
    const reactivated = store.ownerUpdateSubscriptionLifecycle(OWNER_ACTOR, {
      targetUid: 'sus_u',
      action: 'reactivate',
      note: 'Review cleared',
    });
    assert.equal(reactivated.subscription.status, 'active');
    assert.equal(reactivated.entitlements.effectivePlanId, 'studio');
    assert.equal(reactivated.entitlements.features.highResPrintPdf300Dpi, true);
  });

  it('8. Centralized Customer Entitlement Overrides are enforced server-side and reset cleanly', () => {
    const store = createTempStore();
    store.ensureUserInitialized({ uid: 'ovr_u', email: 'ovr@studio.my', displayName: 'Free User' });

    // Free plan default: max 2 projects, 300 DPI blocked, watermark required
    assert.equal(store.authorizeProjectCreation('ovr_u', 2).allowed, false);
    assert.equal(
      store.authorizeAndRecordPdfExport({
        uid: 'ovr_u',
        profile: 'print-300dpi',
        exportKey: 'exp_ovr_1',
      }).decision.allowed,
      false
    );

    // Owner applies custom entitlement override on Free user
    const overridden = store.ownerSetEntitlementOverride(OWNER_ACTOR, 'ovr_u', {
      quotas: {
        maxActiveProjects: 8,
        maxStorageBytes: 10 * 1024 * 1024 * 1024,
        monthlyAiCredits: 120,
      },
      features: {
        highResPrintPdf300Dpi: true,
        studioBranding: true,
      },
      watermarkEnabled: false,
      note: 'Custom pilot quota boost',
    });

    assert.equal(overridden.entitlements.hasManualOverride, true);
    assert.equal(overridden.entitlements.quotas.maxActiveProjects, 8);
    assert.equal(overridden.entitlements.watermarkRequiredOnDigitalPdf, false);
    assert.equal(store.authorizeProjectCreation('ovr_u', 5).allowed, true);

    const exportCheck = store.authorizeAndRecordPdfExport({
      uid: 'ovr_u',
      profile: 'print-300dpi',
      exportKey: 'exp_ovr_2',
    });
    assert.equal(exportCheck.decision.allowed, true);
    assert.equal(exportCheck.decision.requiresWatermark, false);
    assert.ok(exportCheck.studioBranding !== null);

    // Clear override -> returns cleanly to Free defaults
    const cleared = store.ownerClearEntitlementOverride(OWNER_ACTOR, 'ovr_u', 'Pilot ended');
    assert.equal(cleared.hasManualOverride, false);
    assert.equal(cleared.quotas.maxActiveProjects, 2);
    assert.equal(cleared.features.highResPrintPdf300Dpi, false);
  });

  it('9. Firestore security rules strictly isolate Platform Owner and block client self-edits', () => {
    const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    assert.ok(rulesText.includes('function isPlatformOwner()'));
    assert.ok(rulesText.includes('match /owners/{userId}'));
    assert.ok(rulesText.includes('match /priceVersions/{versionId}'));
    assert.ok(rulesText.includes('match /entitlementOverrides/{userId}'));
    assert.ok(rulesText.includes('match /systemSettings/{settingId}'));
    assert.ok(rulesText.includes('allow create, update: if isPlatformOwner()'));
  });

  it('10. Payment Gateway HOLD Mode works with ZERO ToyyibPay/Billplz credentials and blocks checkout cleanly', () => {
    const store = createTempStore();
    const settings = store.getSystemSettings();
    assert.equal(settings.paymentGatewayMode, 'hold');
    assert.equal(settings.checkoutEnabled, false);

    // Gateway status cleanly reports on_hold with zero missing env var errors
    const gateways = getPaymentGatewayStatuses(settings.paymentGatewayMode);
    assert.equal(gateways.length, 2);
    for (const gw of gateways) {
      assert.equal(gw.status, 'on_hold');
      assert.equal(gw.environment, 'on_hold');
      assert.deepEqual(gw.missingEnvVars, []);
    }

    // Even if someone tries to force checkoutEnabled: true while mode is 'hold', store keeps checkout disabled
    const updated = store.ownerUpdateSystemSettings(OWNER_ACTOR, {
      paymentGatewayMode: 'hold',
      checkoutEnabled: true,
    });
    assert.equal(updated.paymentGatewayMode, 'hold');
    assert.equal(updated.checkoutEnabled, false);
  });

  it('11. Existing projects remain accessible after downgrade or suspension while new creation is gated', () => {
    const store = createTempStore();
    store.ensureUserInitialized({ uid: 'proj_u', email: 'proj@studio.my', displayName: 'Proj' });
    store.ownerManageSubscription(OWNER_ACTOR, {
      targetUid: 'proj_u',
      planId: 'creator',
      grantType: 'admin_complimentary',
      durationDays: 30,
    });
    store.syncUsageSnapshot('proj_u', { activeProjectsCount: 6 });

    // Downgrade to Free (max 2 projects) -> existing 6 projects remain untouched in usage/read access,
    // only creating a 7th new project is blocked!
    store.downgradeToFree('proj_u');
    const ent = store.getVerifiedEntitlements('proj_u');
    assert.equal(ent.usage.activeProjectsCount, 6);
    assert.equal(store.authorizeProjectCreation('proj_u', 6).allowed, false);
  });

  it('12. AI credit Owner adjustment + atomic reserve/refund workflow remain 100% functional', () => {
    const store = createTempStore();
    store.ensureUserInitialized({ uid: 'ai_u', email: 'ai@studio.my', displayName: 'AI User' });

    const beforeCredits = store.getVerifiedEntitlements('ai_u').aiCreditsRemaining;
    const adjusted = store.ownerAdjustAiCredits(OWNER_ACTOR, {
      targetUid: 'ai_u',
      deltaCredits: 50,
      note: 'Bonus test credits',
    });
    assert.equal(adjusted.entitlements.aiCreditsRemaining, beforeCredits + 50);

    // Reserve and refund on simulated AI failure -> balance returns cleanly
    const res = store.reserveAiCredits({
      uid: 'ai_u',
      action: 'auto-arrange',
      idempotencyKey: 'idem_owner_test_1',
    });
    assert.equal(res.allowed, true);
    assert.equal(store.getVerifiedEntitlements('ai_u').aiCreditsRemaining, beforeCredits + 50 - 4);

    store.refundAiCredits('ai_u', res.reservationId!, 'Simulated model error');
    assert.equal(store.getVerifiedEntitlements('ai_u').aiCreditsRemaining, beforeCredits + 50);
  });
});
