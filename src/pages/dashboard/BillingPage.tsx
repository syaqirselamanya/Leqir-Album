import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { BillingInterval, InvoiceRecord, PaymentGatewayId } from '../../types/commerce';
import { useCommerceStore } from '../../store/commerceStore';
import {
  cancelUserSubscription,
  downgradeUserToFree,
  startGatewayCheckout,
  verifyGatewayTransactionOnServer,
} from '../../services/commerceApiClient';
import {
  formatMalaysiaDateTime,
  formatMyr,
  formatStorageBytes,
  getEffectivePlanPriceSen,
} from '../../features/commerce/entitlementEngine';

export function BillingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { me, plans, products, gateways, systemSettings, fetchCommerceMe, fetchPublicCatalog } =
    useCommerceStore();

  const [interval, setInterval] = useState<BillingInterval>(
    searchParams.get('interval') === 'annual' ? 'annual' : 'monthly'
  );
  const [selectedGateway, setSelectedGateway] = useState<PaymentGatewayId>('toyyibpay');
  const [customerPhone, setCustomerPhone] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecord | null>(null);

  useEffect(() => {
    void fetchPublicCatalog();
    void fetchCommerceMe();
  }, [fetchPublicCatalog, fetchCommerceMe]);

  // Server-side verification when returning from ToyyibPay / Billplz redirect
  // NEVER trusts URL query parameters as proof of payment!
  useEffect(() => {
    const returnTxId = searchParams.get('tx');
    if (!returnTxId) return;

    let cancelled = false;
    setBanner({
      kind: 'info',
      text: 'Verifying payment directly with the Malaysian payment gateway server…',
    });

    verifyGatewayTransactionOnServer(returnTxId)
      .then(async (res) => {
        if (cancelled) return;
        await fetchCommerceMe();
        if (res.status === 'verified') {
          setBanner({
            kind: 'success',
            text: 'Payment verified directly with the payment gateway. Your subscription or pass is now active.',
          });
        } else if (res.status === 'failed') {
          setBanner({
            kind: 'error',
            text: res.message || 'Payment could not be completed. No entitlement was granted.',
          });
        } else {
          setBanner({
            kind: 'info',
            text: res.message || 'Payment is still pending gateway confirmation.',
          });
        }
        setSearchParams({}, { replace: true });
      })
      .catch((err) => {
        if (cancelled) return;
        setBanner({
          kind: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Unable to verify payment status with gateway server.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams, fetchCommerceMe]);

  const effectiveSettings = me?.systemSettings ?? systemSettings;
  const isPaymentOnHold =
    effectiveSettings?.paymentGatewayMode === 'hold' || effectiveSettings?.checkoutEnabled === false;

  const activeGatewayStatus =
    gateways.find((g) => g.id === selectedGateway) ?? gateways[0] ?? null;

  const handleStartSubscriptionCheckout = async (planId: string) => {
    setBusyKey(`plan_${planId}`);
    setBanner(null);
    try {
      const res = await startGatewayCheckout({
        gateway: selectedGateway,
        kind: 'subscription',
        planId,
        billingInterval: interval,
        customerPhone: customerPhone.trim() || undefined,
      });
      await fetchCommerceMe();
      setBanner({
        kind: 'info',
        text: `Checkout bill created (${res.billCode}). Redirecting to ${selectedGateway.toUpperCase()}…`,
      });
      window.location.assign(res.paymentUrl);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to start payment checkout.',
      });
      await fetchCommerceMe();
    } finally {
      setBusyKey(null);
    }
  };

  const handleStartProductCheckout = async (productId: string) => {
    setBusyKey(`prod_${productId}`);
    setBanner(null);
    try {
      const res = await startGatewayCheckout({
        gateway: selectedGateway,
        kind: 'pay_per_export',
        productId,
        customerPhone: customerPhone.trim() || undefined,
      });
      await fetchCommerceMe();
      setBanner({
        kind: 'info',
        text: `Checkout bill created (${res.billCode}). Redirecting to ${selectedGateway.toUpperCase()}…`,
      });
      window.location.assign(res.paymentUrl);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to start one-time checkout.',
      });
      await fetchCommerceMe();
    } finally {
      setBusyKey(null);
    }
  };

  const handleCancelSubscription = async () => {
    setBusyKey('cancel');
    setBanner(null);
    try {
      await cancelUserSubscription();
      await fetchCommerceMe();
      setBanner({
        kind: 'info',
        text: 'Subscription cancellation scheduled. Your paid benefits remain active until the end of the current period.',
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to cancel subscription.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDowngradeFree = async () => {
    setBusyKey('downgrade');
    setBanner(null);
    try {
      await downgradeUserToFree();
      await fetchCommerceMe();
      setBanner({
        kind: 'info',
        text: 'Account switched to the Free plan. All existing album projects remain safely accessible.',
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to switch to Free plan.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleReverifyTx = async (txId: string) => {
    setBusyKey(`verify_${txId}`);
    setBanner(null);
    try {
      const res = await verifyGatewayTransactionOnServer(txId);
      await fetchCommerceMe();
      setBanner({
        kind: res.status === 'verified' ? 'success' : res.status === 'failed' ? 'error' : 'info',
        text:
          res.status === 'verified'
            ? 'Payment verified directly with the payment gateway.'
            : res.message || `Current gateway status: ${res.status}`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to verify transaction.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const ent = me?.entitlements;
  const sub = me?.subscription;

  return (
    <div className="space-y-12">
      {/* Header */}
      <div className="pb-8 border-b border-[#E8E0D6] flex flex-col sm:flex-row sm:items-end justify-between gap-6">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">
            Commercial Subscription & Pay-per-Export · MYR
          </p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">Billing & Plans</h1>
        </div>

        <div
          role="group"
          aria-label="Billing interval"
          className="inline-flex items-center border border-[#E8E0D6] bg-white p-1 self-start"
        >
          <button
            type="button"
            onClick={() => setInterval('monthly')}
            className={`px-4 py-2 text-xs cursor-pointer ${
              interval === 'monthly' ? 'bg-[#292826] text-white' : 'text-[#66615A]'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setInterval('annual')}
            className={`px-4 py-2 text-xs cursor-pointer ${
              interval === 'annual' ? 'bg-[#292826] text-white' : 'text-[#66615A]'
            }`}
          >
            Annual (~20% Off)
          </button>
        </div>
      </div>

      {banner && (
        <div
          role="alert"
          className={`p-4 border text-xs leading-relaxed flex items-start gap-2.5 ${
            banner.kind === 'success'
              ? 'bg-[#F4F8F4] border-[#2E6B47]/40 text-[#2E6B47]'
              : banner.kind === 'error'
              ? 'bg-[#FDF4F3] border-[#8F352E]/40 text-[#8F352E]'
              : 'bg-white border-[#8B7355]/40 text-[#292826]'
          }`}
        >
          {banner.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Current Subscription Summary */}
      {ent && sub && (
        <section className="bg-white border border-[#E8E0D6] p-6 md:p-8">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-1">
                Current Entitlement
              </p>
              <div className="flex flex-wrap items-baseline gap-2.5 mb-1">
                <h2 className="font-serif text-3xl text-[#292826]">
                  {ent.effectivePlanName} Plan
                </h2>
                <span className="font-mono text-xs uppercase text-[#66615A]">
                  ({ent.subscriptionStatus})
                </span>
                {sub.isTestSubscription && (
                  <span className="px-2 py-0.5 bg-[#FAF6EE] border border-[#8B7355] font-mono text-[10px] uppercase tracking-[0.1em] text-[#8B7355]">
                    TEST Subscription — Not a Verified Payment
                  </span>
                )}
                {!sub.isTestSubscription && sub.grantType === 'admin_complimentary' && (
                  <span className="px-2 py-0.5 bg-[#F4F8F4] border border-[#2E6B47]/40 font-mono text-[10px] uppercase tracking-[0.1em] text-[#2E6B47]">
                    Complimentary Studio Grant
                  </span>
                )}
                {ent.hasManualOverride && (
                  <span className="px-2 py-0.5 bg-[#F7F4EF] border border-[#292826]/30 font-mono text-[10px] uppercase tracking-[0.1em] text-[#292826]">
                    Custom Quota Override Active
                  </span>
                )}
              </div>
              <p className="text-xs text-[#66615A]">
                Started {formatMalaysiaDateTime(sub.startedAt)}
                {sub.currentPeriodEnd
                  ? ` · Current period ends ${formatMalaysiaDateTime(sub.currentPeriodEnd)}`
                  : ' · No recurring billing'}
                {typeof sub.priceVersion === 'number' ? ` · Plan v${sub.priceVersion}` : ''}
              </p>
            </div>

            {ent.isPaidPlan && (
              <div className="flex flex-wrap items-center gap-2">
                {sub.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={handleCancelSubscription}
                    disabled={busyKey === 'cancel'}
                    className="px-4 py-2 border border-[#E8E0D6] text-xs text-[#292826] hover:border-[#292826] cursor-pointer disabled:opacity-50"
                  >
                    {busyKey === 'cancel' ? 'Updating…' : 'Cancel at Period End'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDowngradeFree}
                  disabled={busyKey === 'downgrade'}
                  className="px-4 py-2 border border-[#8F352E]/40 text-xs text-[#8F352E] hover:bg-[#FDF4F3] cursor-pointer disabled:opacity-50"
                >
                  Downgrade to Free
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 mt-6 pt-6 border-t border-[#E8E0D6] text-xs">
            <div>
              <p className="text-[#66615A] mb-1">AI Credits Balance</p>
              <p className="font-mono text-xl tabular-nums text-[#292826]">
                {ent.aiCreditsRemaining} / {ent.aiCreditsTotalPool}
              </p>
            </div>
            <div>
              <p className="text-[#66615A] mb-1">Storage Used</p>
              <p className="font-mono text-xl tabular-nums text-[#292826]">
                {formatStorageBytes(ent.usage.storageBytesUsed)}
              </p>
              <p className="text-[11px] text-[#66615A]">
                of {formatStorageBytes(ent.quotas.maxStorageBytes)}
              </p>
            </div>
            <div>
              <p className="text-[#66615A] mb-1">Unused Digital Passes</p>
              <p className="font-mono text-xl tabular-nums text-[#292826]">
                {ent.availableDigitalExportPasses}
              </p>
            </div>
            <div>
              <p className="text-[#66615A] mb-1">Unused 300 DPI Passes</p>
              <p className="font-mono text-xl tabular-nums text-[#292826]">
                {ent.availableHighResExportPasses}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Payment Gateway Status: Clean HOLD Mode Banner vs Live Gateway Selector */}
      {isPaymentOnHold ? (
        <section
          data-testid="billing-payment-hold-section"
          className="bg-white border border-[#E8E0D6] border-l-2 border-l-[#8B7355] p-6 md:p-8 flex items-start gap-4"
        >
          <Clock className="w-5 h-5 text-[#8B7355] shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#8B7355]">
              Payment Gateway Integration On Hold
            </p>
            <h2 className="font-serif text-2xl text-[#292826]">
              Online Self-Checkout Is Temporarily Paused
            </h2>
            <p className="text-xs text-[#66615A] leading-relaxed max-w-3xl">
              {effectiveSettings?.paymentHoldNotice ||
                'Online payment checkout is temporarily on hold while payment gateway integration is pending. Please contact the LEQIR ALBUM studio owner for complimentary or manual subscription activation.'}
            </p>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-[#E8E0D6] p-6 md:p-8 space-y-5">
          <div>
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-1">
              Malaysia Payment Gateways (MYR · Server Verified)
            </p>
            <h2 className="font-serif text-2xl text-[#292826]">Select Checkout Provider</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {gateways.map((gw) => {
              const active = selectedGateway === gw.id;
              return (
                <button
                  key={gw.id}
                  type="button"
                  onClick={() => setSelectedGateway(gw.id)}
                  className={`p-5 border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[#292826] bg-[#FAF7F2]'
                      : 'border-[#E8E0D6] bg-white hover:border-[#A9A39B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <p className="text-sm font-medium text-[#292826]">{gw.label}</p>
                    <span
                      className={`font-mono text-[10px] uppercase ${
                        gw.configured ? 'text-[#2E6B47]' : 'text-[#8B7355]'
                      }`}
                    >
                      {gw.configured ? `Ready (${gw.environment})` : 'Awaiting Credentials'}
                    </span>
                  </div>
                  <p className="text-xs text-[#66615A] mb-2">
                    {gw.supportedMethods.join(' · ')}
                  </p>
                  {!gw.configured && gw.missingEnvVars.length > 0 && (
                    <p className="text-[11px] text-[#8B7355] leading-relaxed">
                      Missing server Secrets:{' '}
                      <span className="font-mono">{gw.missingEnvVars.join(', ')}</span>
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {activeGatewayStatus && !activeGatewayStatus.configured && (
            <div className="p-4 bg-[#FAF6EE] border border-[#8B7355]/40 text-xs text-[#292826] space-y-1">
              <p className="font-medium">Live Gateway Credentials Required</p>
              <p className="text-[#66615A] leading-relaxed">
                {activeGatewayStatus.setupInstructions} LEQIR ALBUM never simulates fake paid
                transactions — real subscriptions activate only after server-verified gateway
                confirmation.
              </p>
            </div>
          )}

          <div className="max-w-sm">
            <label htmlFor="billing-phone" className="block text-xs text-[#66615A] mb-1.5">
              Malaysian Mobile Number (Required by ToyyibPay FPX receipt)
            </label>
            <input
              id="billing-phone"
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="e.g., 0123456789"
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2 text-xs text-[#292826] focus:border-[#292826] outline-none"
            />
          </div>
        </section>
      )}

      {/* Subscription Plan Selection */}
      <section>
        <h2 className="font-serif text-2xl text-[#292826] mb-5">Subscription Plans</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {plans
            .filter((p) => p.isActive)
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((plan) => {
              const isCurrent = ent?.effectivePlanId === plan.id;
              const effective = getEffectivePlanPriceSen(plan, interval);
              const isFree = effective.activePriceSen === 0 && effective.standardPriceSen === 0;

              return (
                <div
                  key={plan.id}
                  className={`border p-6 flex flex-col justify-between ${
                    isCurrent
                      ? 'bg-[#292826] text-white border-[#292826]'
                      : 'bg-white text-[#292826] border-[#E8E0D6]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h3 className="font-serif text-2xl">{plan.name}</h3>
                      {isCurrent && (
                        <span className="font-mono text-[10px] uppercase text-[#E8E0D6]">
                          Current
                        </span>
                      )}
                    </div>
                    {effective.isPromoActive && effective.standardPriceSen > effective.activePriceSen && (
                      <p className="font-mono text-[11px] line-through opacity-65 tabular-nums">
                        {formatMyr(effective.standardPriceSen)}
                      </p>
                    )}
                    <p
                      className={`font-mono text-2xl tabular-nums mb-4 ${
                        isCurrent ? 'text-white' : 'text-[#292826]'
                      }`}
                    >
                      {isFree ? 'RM 0' : formatMyr(effective.activePriceSen)}
                      {!isFree && (
                        <span className="text-[11px] font-sans opacity-75 ml-1">
                          / {interval === 'annual' ? 'year' : 'month'}
                        </span>
                      )}
                    </p>
                    <ul className="space-y-2 mb-6">
                      {plan.deliverables.map((d) => (
                        <li key={d} className="flex items-start gap-2 text-xs">
                          <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span className={isCurrent ? 'text-[#F7F4EF]' : 'text-[#66615A]'}>
                            {d}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {isCurrent ? (
                    <div className="py-2.5 text-center text-xs border border-white/25 text-[#E8E0D6]">
                      Active Plan
                    </div>
                  ) : isFree ? (
                    <button
                      type="button"
                      onClick={handleDowngradeFree}
                      disabled={busyKey === 'downgrade'}
                      className="w-full py-2.5 border border-[#292826] text-xs text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
                    >
                      Switch to Free
                    </button>
                  ) : isPaymentOnHold ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 border border-[#E8E0D6] bg-[#F7F4EF] text-[#8B7355] text-xs cursor-not-allowed"
                    >
                      Checkout Currently On Hold
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleStartSubscriptionCheckout(plan.id)}
                      disabled={busyKey === `plan_${plan.id}`}
                      className="w-full py-2.5 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-1.5"
                    >
                      {busyKey === `plan_${plan.id}` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ExternalLink className="w-3.5 h-3.5" />
                      )}
                      <span>
                        Checkout via {selectedGateway === 'billplz' ? 'Billplz' : 'ToyyibPay'}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
        </div>
      </section>

      {/* Pay-per-Export One-Time Store */}
      <section>
        <h2 className="font-serif text-2xl text-[#292826] mb-2">Pay-per-Export & Add-On Passes</h2>
        <p className="text-xs text-[#66615A] mb-5">
          One-time purchases credited immediately upon verified payment with single-claim protection.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {products
            .filter((p) => p.isActive)
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((product) => (
              <div
                key={product.id}
                className="bg-white border border-[#E8E0D6] p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <h3 className="font-serif text-xl text-[#292826]">{product.name}</h3>
                    <span className="font-mono text-base tabular-nums text-[#292826] shrink-0">
                      {formatMyr(product.priceSen)}
                    </span>
                  </div>
                  <p className="text-xs text-[#66615A] leading-relaxed mb-5">
                    {product.description}
                  </p>
                </div>
                {isPaymentOnHold ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2.5 border border-[#E8E0D6] bg-[#F7F4EF] text-[#8B7355] text-xs cursor-not-allowed"
                  >
                    Checkout Currently On Hold
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleStartProductCheckout(product.id)}
                    disabled={busyKey === `prod_${product.id}`}
                    className="w-full py-2.5 border border-[#292826] text-xs text-[#292826] hover:bg-[#292826] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {busyKey === `prod_${product.id}`
                      ? 'Creating Bill…'
                      : `Buy One-Time (${formatMyr(product.priceSen)})`}
                  </button>
                )}
              </div>
            ))}
        </div>
      </section>

      {/* Invoices & Payment Transactions */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white border border-[#E8E0D6] p-6">
          <h2 className="font-serif text-2xl text-[#292826] mb-4">Payment & Grant History</h2>
          {!me || me.transactions.length === 0 ? (
            <p className="text-xs text-[#66615A]">No payment or grant transactions recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#E8E0D6]">
              {me.transactions.map((tx) => (
                <div key={tx.id} className="py-3.5 flex items-start justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[#292826] truncate">{tx.description}</p>
                    <p className="font-mono text-[11px] text-[#66615A]">
                      {tx.gateway.toUpperCase()} · {formatMalaysiaDateTime(tx.createdAt)}
                    </p>
                    {tx.failureReason && (
                      <p className="text-[11px] text-[#8F352E] mt-0.5">{tx.failureReason}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <p className="font-mono tabular-nums text-[#292826]">
                      {formatMyr(tx.amountSen)}
                    </p>
                    <p
                      className={`font-mono text-[10px] uppercase ${
                        tx.status === 'verified'
                          ? 'text-[#2E6B47]'
                          : tx.status === 'failed'
                          ? 'text-[#8F352E]'
                          : 'text-[#8B7355]'
                      }`}
                    >
                      {tx.status}
                    </p>
                    {tx.status === 'pending' && tx.gatewayBillCode && !isPaymentOnHold && (
                      <button
                        type="button"
                        onClick={() => void handleReverifyTx(tx.id)}
                        disabled={busyKey === `verify_${tx.id}`}
                        className="inline-flex items-center gap-1 text-[11px] underline text-[#292826] cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Re-verify
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E8E0D6] p-6">
          <h2 className="font-serif text-2xl text-[#292826] mb-4">Official Invoices</h2>
          {!me || me.invoices.length === 0 ? (
            <p className="text-xs text-[#66615A]">
              Official MYR invoices appear automatically once a payment is verified.
            </p>
          ) : (
            <div className="divide-y divide-[#E8E0D6]">
              {me.invoices.map((inv) => (
                <div key={inv.id} className="py-3.5 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <p className="font-mono font-medium text-[#292826]">{inv.invoiceNumber}</p>
                    <p className="text-[#66615A]">{inv.description}</p>
                    <p className="text-[11px] text-[#66615A]">
                      {formatMalaysiaDateTime(inv.issuedAt)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums text-[#292826] mb-1">
                      {formatMyr(inv.amountSen)}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveInvoice(inv)}
                      className="inline-flex items-center gap-1 text-[11px] underline text-[#292826] cursor-pointer"
                    >
                      <FileText className="w-3 h-3" />
                      View Receipt
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* AI Credit Transaction Ledger */}
      {me && me.aiLedger.length > 0 && (
        <section className="bg-white border border-[#E8E0D6] p-6">
          <h2 className="font-serif text-2xl text-[#292826] mb-4">AI Credit Ledger</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E8E0D6] text-[11px] text-[#66615A]">
                  <th className="py-2.5 pr-4 font-medium">Date (MYT)</th>
                  <th className="py-2.5 px-3 font-medium">Action</th>
                  <th className="py-2.5 px-3 font-medium">Credits</th>
                  <th className="py-2.5 px-3 font-medium">Balance</th>
                  <th className="py-2.5 pl-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E0D6]">
                {me.aiLedger.slice(0, 15).map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-[#66615A]">
                      {formatMalaysiaDateTime(entry.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 text-[#292826]">{entry.note}</td>
                    <td
                      className={`py-2.5 px-3 font-mono tabular-nums ${
                        entry.deltaCredits > 0 ? 'text-[#2E6B47]' : 'text-[#292826]'
                      }`}
                    >
                      {entry.deltaCredits > 0 ? `+${entry.deltaCredits}` : entry.deltaCredits}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[#66615A]">
                      {entry.balanceAfter}
                    </td>
                    <td className="py-2.5 pl-3 font-mono uppercase text-[10px] text-[#66615A]">
                      {entry.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Invoice Receipt Modal */}
      {activeInvoice && (
        <div
          className="fixed inset-0 bg-[#292826]/60 z-50 flex items-center justify-center p-4"
          onClick={() => setActiveInvoice(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#E8E0D6] p-8 space-y-6"
          >
            <div className="flex items-start justify-between border-b border-[#E8E0D6] pb-4">
              <div>
                <p className="font-serif text-xl tracking-[0.14em] text-[#292826]">LEQIR ALBUM</p>
                <p className="text-xs text-[#66615A] mt-1">Official Digital Publishing Receipt</p>
              </div>
              <div className="text-right font-mono text-xs">
                <p className="font-medium text-[#292826]">{activeInvoice.invoiceNumber}</p>
                <p className="text-[#2E6B47] uppercase">{activeInvoice.status}</p>
              </div>
            </div>
            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-[#66615A]">Billed To</dt>
                <dd className="text-[#292826] font-medium">
                  {activeInvoice.studioName || activeInvoice.customerName}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#66615A]">Email</dt>
                <dd className="text-[#292826]">{activeInvoice.customerEmail}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#66615A]">Issued (Malaysia Time)</dt>
                <dd className="font-mono text-[#292826]">
                  {formatMalaysiaDateTime(activeInvoice.issuedAt)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#66615A]">Gateway</dt>
                <dd className="uppercase font-mono text-[#292826]">{activeInvoice.gateway}</dd>
              </div>
              <div className="flex justify-between pt-3 border-t border-[#E8E0D6]">
                <dt className="text-[#292826] font-medium">{activeInvoice.description}</dt>
                <dd className="font-mono text-base tabular-nums text-[#292826]">
                  {formatMyr(activeInvoice.amountSen)}
                </dd>
              </div>
            </dl>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 border border-[#292826] text-xs text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
              >
                Print Receipt
              </button>
              <button
                type="button"
                onClick={() => setActiveInvoice(null)}
                className="px-4 py-2 bg-[#292826] text-white text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
