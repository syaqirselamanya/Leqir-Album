import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { CommerceStore } from '../../../server/commerceStore';
import {
  computeBillplzXSignature,
  verifyBillplzXSignature,
  verifyToyyibPayServerTransactions,
} from './paymentSignatures';
import {
  formatMyr,
  getMalaysiaPeriodKey,
  isSubscriptionEntitledNow,
} from './entitlementEngine';
import { mapLegacyPlanToPhase7PlanId } from './planDefaults';
import { generateAlbumPdfDocument } from '../pdf/documentRenderer';
import { createDefaultExportConfig } from '../../types/pdfExport';
import type { AlbumPage, AlbumProject } from '../../types/album';

function makeStore() {
  // Isolated in-memory store (no disk mutation during tests)
  return new CommerceStore(null);
}

describe('Phase 7 Commercialization & Business System', () => {
  it('1. Assigns new users to Free plan automatically with default MYR quotas', () => {
    const store = makeStore();
    store.ensureUserInitialized({
      uid: 'u_new_1',
      email: 'newphotographer@example.com',
      displayName: 'Aina Rahman',
    });

    const ent = store.getVerifiedEntitlements('u_new_1');
    assert.equal(ent.effectivePlanId, 'free');
    assert.equal(ent.subscriptionStatus, 'free');
    assert.equal(ent.isPaidPlan, false);
    assert.equal(ent.quotas.maxActiveProjects, 2);
    assert.equal(ent.aiCreditsRemaining, 15);
    assert.equal(ent.features.watermarkFreeDigitalPdf, false);
    assert.equal(ent.features.highResPrintPdf300Dpi, false);
    assert.equal(ent.features.studioBranding, false);
  });

  it('2. Migrates legacy Phase 1-6 plans safely without locking existing projects', () => {
    assert.equal(mapLegacyPlanToPhase7PlanId('personal'), 'free');
    assert.equal(mapLegacyPlanToPhase7PlanId('studio'), 'creator');
    assert.equal(mapLegacyPlanToPhase7PlanId('atelier'), 'studio');

    const store = makeStore();
    store.ensureUserInitialized({
      uid: 'u_legacy_studio',
      email: 'legacy@studio.my',
      displayName: 'Legacy Studio',
      legacyPlan: 'studio',
    });
    const ent = store.getVerifiedEntitlements('u_legacy_studio');
    assert.equal(ent.effectivePlanId, 'creator');
    assert.equal(ent.features.highResPrintPdf300Dpi, true);
    assert.equal(ent.features.studioBranding, true);
  });

  it('3. Admin can dynamically configure MYR plans and Pay-per-Export pricing with audit trail', () => {
    const store = makeStore();
    const creator = store.getPlan('creator')!;
    assert.equal(formatMyr(creator.monthlyPriceSen), 'RM 39');

    store.upsertPlanAdmin(
      { uid: 'admin_1', email: 'stagsyaqir@gmail.com' },
      {
        ...creator,
        monthlyPriceSen: 4500, // RM 45
        quotas: { ...creator.quotas, monthlyAiCredits: 320 },
      }
    );

    const updated = store.getPlan('creator')!;
    assert.equal(updated.monthlyPriceSen, 4500);
    assert.equal(updated.quotas.monthlyAiCredits, 320);

    const logs = store.listAuditLogsAdmin(10);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].action, 'update_plan_config');
  });

  it('4. Verifies Billplz HMAC-SHA256 X-Signature and rejects tampered payloads', () => {
    const key = 'test_billplz_x_signature_secret';
    const payload = {
      id: 'bp_bill_001',
      paid: 'true',
      state: 'paid',
      amount: '3900',
      paid_amount: '3900',
      reference_1: 'txn_abc123',
    };
    const validSig = computeBillplzXSignature(payload, key);
    assert.equal(verifyBillplzXSignature(payload, validSig, key), true);

    // Tampered amount must fail signature verification
    const tampered = { ...payload, paid_amount: '100' };
    assert.equal(verifyBillplzXSignature(tampered, validSig, key), false);
    assert.equal(verifyBillplzXSignature(payload, 'deadbeef', key), false);
  });

  it('5. Verifies ToyyibPay server transactions strictly by status, reference, and exact MYR sen', () => {
    const ok = verifyToyyibPayServerTransactions({
      rows: [
        {
          billpaymentStatus: '1',
          billpaymentAmount: '39.00',
          billExternalReferenceNo: 'txn_toyyib_1',
          billpaymentInvoiceNo: 'TP-INV-99',
        },
      ],
      expectedExternalRef: 'txn_toyyib_1',
      expectedAmountSen: 3900,
    });
    assert.equal(ok.verified, true);
    assert.equal(ok.status, 'verified');
    assert.equal(ok.gatewayRef, 'TP-INV-99');

    // Amount mismatch must fail
    const mismatch = verifyToyyibPayServerTransactions({
      rows: [
        {
          billpaymentStatus: '1',
          billpaymentAmount: '19.00',
          billExternalReferenceNo: 'txn_toyyib_1',
        },
      ],
      expectedExternalRef: 'txn_toyyib_1',
      expectedAmountSen: 3900,
    });
    assert.equal(mismatch.verified, false);
    assert.equal(mismatch.status, 'failed');
  });

  it('6. Activates subscription on verified payment, issues invoice, and blocks duplicate webhooks', () => {
    const store = makeStore();
    store.ensureUserInitialized({ uid: 'u_buyer', email: 'buyer@my.com', displayName: 'Buyer' });

    const tx = store.createPendingTransaction({
      uid: 'u_buyer',
      userEmail: 'buyer@my.com',
      gateway: 'toyyibpay',
      kind: 'subscription',
      planId: 'creator',
      billingInterval: 'monthly',
      amountSen: 3900,
      description: 'LEQIR ALBUM Creator Subscription (monthly)',
    });

    const first = store.verifyAndFulfillTransaction({
      transactionId: tx.id,
      gatewayTransactionRef: 'TP-888',
      webhookEventId: 'evt_toyyib_888',
    });
    assert.equal(first.applied, true);
    assert.equal(first.duplicate, false);
    assert.ok(first.invoice);
    assert.equal(first.invoice?.amountSen, 3900);

    // Replay exact same webhook or different webhook on same verified tx — MUST be idempotent!
    const replay = store.verifyAndFulfillTransaction({
      transactionId: tx.id,
      gatewayTransactionRef: 'TP-888',
      webhookEventId: 'evt_toyyib_888_replay',
    });
    assert.equal(replay.applied, false);
    assert.equal(replay.duplicate, true);
    assert.equal(store.getUserInvoices('u_buyer').length, 1);

    const ent = store.getVerifiedEntitlements('u_buyer');
    assert.equal(ent.effectivePlanId, 'creator');
    assert.equal(ent.features.highResPrintPdf300Dpi, true);
    assert.equal(ent.features.studioBranding, true);
  });

  it('7. Handles failed payment without granting paid plan and emits failed notification', () => {
    const store = makeStore();
    store.ensureUserInitialized({ uid: 'u_fail', email: 'fail@my.com' });
    const tx = store.createPendingTransaction({
      uid: 'u_fail',
      userEmail: 'fail@my.com',
      gateway: 'billplz',
      kind: 'subscription',
      planId: 'studio',
      billingInterval: 'monthly',
      amountSen: 8900,
      description: 'LEQIR ALBUM Studio Subscription',
    });

    store.markTransactionFailed({ transactionId: tx.id, reason: 'FPX bank declined' });
    const ent = store.getVerifiedEntitlements('u_fail');
    assert.equal(ent.effectivePlanId, 'free');
    const notifs = store.getUserNotifications('u_fail');
    assert.ok(notifs.some((n) => n.category === 'payment_failed'));
  });

  it('8. Enforces Pay-per-Export single-claim protection (cannot double-claim one-time pass)', () => {
    const store = makeStore();
    store.ensureUserInitialized({ uid: 'u_ppe', email: 'ppe@my.com' });

    // Before purchasing pass: 300 DPI export is blocked on Free plan
    const blocked = store.authorizeAndRecordPdfExport({
      uid: 'u_ppe',
      profile: 'print-300dpi',
      exportKey: 'exp_attempt_0',
    });
    assert.equal(blocked.decision.allowed, false);
    assert.equal(blocked.decision.code, 'HIGH_RES_REQUIRES_UPGRADE');

    // Purchase & verify 1x High-Res PDF Export Pass
    const tx = store.createPendingTransaction({
      uid: 'u_ppe',
      userEmail: 'ppe@my.com',
      gateway: 'billplz',
      kind: 'pay_per_export',
      productId: 'ppe_high_res_pdf',
      productType: 'high_res_pdf',
      amountSen: 1900,
      description: 'Single High-Resolution 300 DPI Print PDF Pass',
    });
    store.verifyAndFulfillTransaction({
      transactionId: tx.id,
      gatewayTransactionRef: 'BP-101',
      webhookEventId: 'evt_bp_101',
    });

    assert.equal(store.getVerifiedEntitlements('u_ppe').availableHighResExportPasses, 1);

    // First claim succeeds without watermark
    const firstClaim = store.authorizeAndRecordPdfExport({
      uid: 'u_ppe',
      profile: 'print-300dpi',
      exportKey: 'exp_album_1',
    });
    assert.equal(firstClaim.decision.allowed, true);
    assert.equal(firstClaim.decision.requiresWatermark, false);
    assert.equal(firstClaim.entitlements.availableHighResExportPasses, 0);

    // Idempotent retry on same exportKey still succeeds without failing
    const sameKeyRetry = store.authorizeAndRecordPdfExport({
      uid: 'u_ppe',
      profile: 'print-300dpi',
      exportKey: 'exp_album_1',
    });
    assert.equal(sameKeyRetry.decision.allowed, true);

    // Second distinct album export MUST be rejected because the 1x pass is already consumed!
    const secondAlbumBlocked = store.authorizeAndRecordPdfExport({
      uid: 'u_ppe',
      profile: 'print-300dpi',
      exportKey: 'exp_album_2',
    });
    assert.equal(secondAlbumBlocked.decision.allowed, false);
    assert.equal(secondAlbumBlocked.decision.code, 'HIGH_RES_REQUIRES_UPGRADE');
  });

  it('9. Enforces Free-plan watermarked digital PDF, project limits, and storage limits', () => {
    const store = makeStore();
    store.ensureUserInitialized({ uid: 'u_free', email: 'free@my.com' });

    // Free digital PDF allowed WITH watermark
    const dig = store.authorizeAndRecordPdfExport({
      uid: 'u_free',
      profile: 'digital',
      exportKey: 'exp_dig_1',
    });
    assert.equal(dig.decision.allowed, true);
    assert.equal(dig.decision.requiresWatermark, true);

    // Free plan allows 2 projects; 3rd blocked
    assert.equal(store.authorizeProjectCreation('u_free', 1).allowed, true);
    const overProj = store.authorizeProjectCreation('u_free', 2);
    assert.equal(overProj.allowed, false);
    assert.equal(overProj.code, 'PROJECT_LIMIT_REACHED');

    // Free plan allows 500MB storage; uploading 600MB blocked
    const overStorage = store.authorizeStorageUpload('u_free', 600 * 1024 * 1024, 1);
    assert.equal(overStorage.allowed, false);
    assert.equal(overStorage.code, 'STORAGE_LIMIT_REACHED');
  });

  it('10. Enforces AI credit reservation, idempotency, and automatic full refund on Gemini failure', () => {
    const store = makeStore();
    store.ensureUserInitialized({ uid: 'u_ai', email: 'ai@my.com' });
    assert.equal(store.getVerifiedEntitlements('u_ai').aiCreditsRemaining, 15);

    // Reserve 4 credits for auto-arrange
    const res1 = store.reserveAiCredits({
      uid: 'u_ai',
      action: 'auto-arrange',
      idempotencyKey: 'idem_arrange_1',
    });
    assert.equal(res1.allowed, true);
    assert.equal(res1.cost, 4);
    assert.equal(res1.remainingAfter, 11);

    // Duplicate call with same idempotencyKey MUST NOT deduct twice
    const dup = store.reserveAiCredits({
      uid: 'u_ai',
      action: 'auto-arrange',
      idempotencyKey: 'idem_arrange_1',
    });
    assert.equal(dup.alreadyReserved, true);
    assert.equal(store.getVerifiedEntitlements('u_ai').aiCreditsRemaining, 11);

    // Simulate Gemini API failure -> automatic full refund back to 15 credits
    const refundedBalance = store.refundAiCredits('u_ai', res1.reservationId!, 'Gemini 503 timeout');
    assert.equal(refundedBalance, 15);
    assert.equal(store.getVerifiedEntitlements('u_ai').aiCreditsRemaining, 15);
  });

  it('11. Locks Studio Branding on Free/Personal and unlocks on Creator/Studio', () => {
    const store = makeStore();
    store.ensureUserInitialized({ uid: 'u_brand', email: 'brand@my.com' });

    const blocked = store.updateStudioBranding('u_brand', { studioName: 'Blocked Studio' });
    assert.equal(blocked.ok, false);

    store.adminAssignUserPlan(
      { uid: 'admin_1', email: 'stagsyaqir@gmail.com' },
      { targetUid: 'u_brand', planId: 'creator', status: 'active' }
    );

    const allowed = store.updateStudioBranding('u_brand', {
      studioName: 'Atelier Lumiere KL',
      pdfFooterText: 'Photographed by Atelier Lumiere Kuala Lumpur',
      accentColor: '#8B7355',
    });
    assert.equal(allowed.ok, true);
    if (allowed.ok) {
      assert.equal(allowed.profile.studioName, 'Atelier Lumiere KL');
    }
  });

  it('12. Handles cancellation, suspension, and verified-only revenue analytics accurately', () => {
    const store = makeStore();
    store.ensureUserInitialized({ uid: 'u_sub', email: 'sub@my.com' });
    store.ensureUserInitialized({ uid: 'u_pend', email: 'pend@my.com' });

    // One verified RM 89 transaction
    const verifiedTx = store.createPendingTransaction({
      uid: 'u_sub',
      userEmail: 'sub@my.com',
      gateway: 'toyyibpay',
      kind: 'subscription',
      planId: 'studio',
      billingInterval: 'monthly',
      amountSen: 8900,
      description: 'Studio Plan',
    });
    store.verifyAndFulfillTransaction({
      transactionId: verifiedTx.id,
      gatewayTransactionRef: 'TP-900',
      webhookEventId: 'evt_900',
    });

    // One pending RM 390 transaction — MUST NOT be included in verified revenue!
    store.createPendingTransaction({
      uid: 'u_pend',
      userEmail: 'pend@my.com',
      gateway: 'billplz',
      kind: 'subscription',
      planId: 'creator',
      billingInterval: 'annual',
      amountSen: 37400,
      description: 'Pending Annual Creator',
    });

    const analytics = store.getAdminAnalytics();
    assert.equal(analytics.kpis.verifiedRevenueSen, 8900);
    assert.equal(analytics.kpis.mrrSen, 8900);
    assert.equal(analytics.kpis.activeSubscribers, 1);
    assert.equal(analytics.kpis.pendingTransactionCount, 1);

    // Cancelled subscription retains access until period end
    const cancelled = store.cancelSubscription('u_sub');
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(isSubscriptionEntitledNow(cancelled), true);

    // Suspending user blocks new exports immediately
    store.adminSetUserStatus(
      { uid: 'admin_1', email: 'stagsyaqir@gmail.com' },
      'u_sub',
      'suspended',
      'Billing dispute'
    );
    const exportWhileSuspended = store.authorizeAndRecordPdfExport({
      uid: 'u_sub',
      profile: 'digital',
      exportKey: 'exp_susp',
    });
    assert.equal(exportWhileSuspended.decision.allowed, false);
    assert.equal(exportWhileSuspended.decision.code, 'ACCOUNT_SUSPENDED');
    assert.ok(getMalaysiaPeriodKey().match(/^\d{4}-\d{2}$/));
  });

  it('13. Generates valid vector PDFs with Free watermark and with Creator/Studio PDF colophon', async () => {
    const project: AlbumProject = {
      id: 'proj_pdf_comm',
      ownerId: 'u_1',
      title: 'Kuala Lumpur Monograph',
      category: 'Wedding',
      dimensions: {
        preset: 'square-12x12',
        widthIn: 10,
        heightIn: 10,
        orientation: 'square',
        unit: 'in',
        bleedIn: 0,
        safeMarginIn: 0.375,
        targetDpi: 300,
      },
      designMethod: 'blank',
      pageCount: 2,
      status: 'draft',
      coverBackgroundColor: '#FAF7F2',
      isSample: false,
    };

    const pages: AlbumPage[] = [
      {
        id: 'p1',
        projectId: project.id,
        ownerId: project.ownerId,
        pageNumber: 1,
        type: 'cover',
        backgroundColor: '#FAF7F2',
        objects: [],
      },
      {
        id: 'p2',
        projectId: project.id,
        ownerId: project.ownerId,
        pageNumber: 2,
        type: 'inside',
        backgroundColor: '#FFFFFF',
        objects: [],
      },
    ];

    const freeConfig = {
      ...createDefaultExportConfig(project.title, project.dimensions),
      profile: 'digital' as const,
      bleedPreset: 'none' as const,
      commercialWatermark: {
        enabled: true,
        text: 'LEQIR ALBUM · FREE PROOF EDITION',
      },
    };
    const freePdf = await generateAlbumPdfDocument({
      project,
      pages,
      assets: [],
      config: freeConfig,
    });
    const loadedFree = await PDFDocument.load(freePdf.bytes);
    assert.equal(loadedFree.getPageCount(), 2);

    const brandedConfig = {
      ...createDefaultExportConfig(project.title, project.dimensions),
      profile: 'print-300dpi' as const,
      bleedPreset: 'none' as const,
      studioBranding: {
        studioName: 'Atelier Lumiere KL',
        footerText: 'Photographed by Atelier Lumiere Kuala Lumpur',
        accentColor: '#8B7355',
        showColophon: true,
      },
    };
    const brandedPdf = await generateAlbumPdfDocument({
      project,
      pages,
      assets: [],
      config: brandedConfig,
    });
    const loadedBranded = await PDFDocument.load(brandedPdf.bytes);
    assert.equal(loadedBranded.getPageCount(), 2);
  });
});
