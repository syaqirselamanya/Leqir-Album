import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Clock, Loader2, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCommerceStore } from '../../store/commerceStore';
import {
  formatMyr,
  formatStorageBytes,
  getEffectivePlanPriceSen,
} from '../../features/commerce/entitlementEngine';

export function PricingPage() {
  const { user } = useAuth();
  const { plans, products, systemSettings, catalogLoaded, catalogLoading, fetchPublicCatalog } =
    useCommerceStore();
  const [billing, setBilling] = useState<'monthly' | 'annual'>('monthly');

  useEffect(() => {
    void fetchPublicCatalog();
  }, [fetchPublicCatalog]);

  const activePlans = plans.filter((p) => p.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
  const activeProducts = products
    .filter((p) => p.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const isPaymentOnHold =
    systemSettings?.paymentGatewayMode === 'hold' || systemSettings?.checkoutEnabled === false;

  return (
    <div className="max-w-[1360px] mx-auto px-6 md:px-10 py-14 md:py-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-10">
        <div className="max-w-2xl">
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-3">
            Malaysia Digital Publishing Plans · {systemSettings?.defaultCurrency || 'MYR'}
          </p>
          <h1 className="font-serif text-4xl md:text-6xl font-normal text-[#292826] mb-4">
            Transparent digital publishing, zero print markups
          </h1>
          <p className="text-base text-[#66615A] leading-relaxed">
            Start free, subscribe monthly or annually in Malaysian Ringgit (RM), or unlock a single
            album export via Pay-per-Export. You own every exported PDF master.
          </p>
        </div>

        <div
          role="group"
          aria-label="Billing interval"
          className="inline-flex items-center border border-[#E8E0D6] bg-white p-1 self-start"
        >
          <button
            type="button"
            onClick={() => setBilling('monthly')}
            className={`px-4 py-2 text-xs transition-colors whitespace-nowrap cursor-pointer ${
              billing === 'monthly'
                ? 'bg-[#292826] text-white'
                : 'text-[#66615A] hover:text-[#292826]'
            }`}
          >
            Monthly (RM)
          </button>
          <button
            type="button"
            onClick={() => setBilling('annual')}
            className={`px-4 py-2 text-xs transition-colors whitespace-nowrap cursor-pointer ${
              billing === 'annual'
                ? 'bg-[#292826] text-white'
                : 'text-[#66615A] hover:text-[#292826]'
            }`}
          >
            Annual (Save ~20%)
          </button>
        </div>
      </div>

      {/* Payment Gateway Hold Notice (subtle editorial banner when ON HOLD) */}
      {isPaymentOnHold && (
        <div
          data-testid="payment-hold-banner"
          className="mb-10 bg-white border border-[#E8E0D6] border-l-2 border-l-[#8B7355] px-5 py-4 flex items-start gap-3"
        >
          <Clock className="w-4 h-4 text-[#8B7355] shrink-0 mt-0.5" />
          <div className="text-xs text-[#66615A] leading-relaxed">
            <span className="font-medium text-[#292826] mr-1.5">
              Online Payment Gateway Currently On Hold:
            </span>
            {systemSettings?.paymentHoldNotice ||
              'Automated online checkout is temporarily paused while payment gateway setup is pending. You can start free right away or request studio activation from the LEQIR ALBUM owner.'}
          </div>
        </div>
      )}

      {/* Live Catalog Loading State */}
      {!catalogLoaded && catalogLoading ? (
        <div className="py-24 flex flex-col items-center justify-center text-center border border-[#E8E0D6] bg-white mb-20">
          <Loader2 className="w-6 h-6 animate-spin text-[#8B7355] mb-3" />
          <p className="text-sm text-[#66615A]">Loading live subscription plans…</p>
        </div>
      ) : (
        /* Subscription Plan Grid */
        <div
          data-testid="pricing-plan-grid"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 mb-20"
        >
          {activePlans.map((plan) => {
            const effective = getEffectivePlanPriceSen(plan, billing);
            const displaySen =
              billing === 'annual'
                ? Math.round(effective.activePriceSen / 12)
                : effective.activePriceSen;
            const regularDisplaySen =
              billing === 'annual'
                ? Math.round(effective.standardPriceSen / 12)
                : effective.standardPriceSen;
            const isFree = effective.activePriceSen === 0 && effective.standardPriceSen === 0;
            const ctaHref = user
              ? `/dashboard/billing?selectPlan=${encodeURIComponent(plan.id)}&interval=${billing}`
              : '/auth';

            return (
              <article
                key={plan.id}
                data-testid={`pricing-card-${plan.id}`}
                className={`border p-7 flex flex-col justify-between ${
                  plan.isHighlighted
                    ? 'bg-[#292826] text-white border-[#292826]'
                    : 'bg-white text-[#292826] border-[#E8E0D6]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 min-h-[32px] mb-1">
                    <p
                      className={`text-xs leading-snug ${
                        plan.isHighlighted ? 'text-[#E8E0D6]/80' : 'text-[#66615A]'
                      }`}
                    >
                      {plan.audience}
                    </p>
                    <div className="flex flex-col items-end gap-0.5 shrink-0">
                      {plan.isHighlighted && (
                        <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[#E8E0D6]">
                          Recommended
                        </span>
                      )}
                      {effective.isPromoActive && effective.promoLabel && (
                        <span
                          className={`font-mono text-[10px] tracking-[0.12em] uppercase ${
                            plan.isHighlighted ? 'text-[#D6B88D]' : 'text-[#8B7355]'
                          }`}
                        >
                          {effective.promoLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  <h2 className="font-serif text-3xl font-normal mb-2">{plan.name}</h2>
                  <p
                    className={`text-xs leading-relaxed min-h-[60px] mb-6 ${
                      plan.isHighlighted ? 'text-[#E8E0D6]/85' : 'text-[#66615A]'
                    }`}
                  >
                    {plan.description}
                  </p>

                  <div className="pb-6 mb-6 border-b border-current/15">
                    {effective.isPromoActive && regularDisplaySen > displaySen && (
                      <p
                        className={`font-mono text-xs line-through tabular-nums mb-0.5 ${
                          plan.isHighlighted ? 'text-[#E8E0D6]/60' : 'text-[#A9A39B]'
                        }`}
                      >
                        {formatMyr(regularDisplaySen)} / month
                      </p>
                    )}
                    <p className="font-mono tabular-nums text-3xl">
                      {isFree ? 'RM 0' : formatMyr(displaySen)}
                      {!isFree && (
                        <span
                          className={`text-xs font-sans ml-1.5 ${
                            plan.isHighlighted ? 'text-[#E8E0D6]/75' : 'text-[#66615A]'
                          }`}
                        >
                          / month
                        </span>
                      )}
                    </p>
                    <p
                      className={`text-[11px] font-mono mt-1 min-h-[32px] ${
                        plan.isHighlighted ? 'text-[#E8E0D6]/70' : 'text-[#66615A]'
                      }`}
                    >
                      {isFree
                        ? 'Forever free starter tier'
                        : billing === 'annual'
                        ? `Billed ${formatMyr(effective.activePriceSen)} annually`
                        : isPaymentOnHold
                        ? 'Billed monthly in MYR · Activation via studio owner'
                        : 'Billed monthly in MYR · FPX & Cards'}
                    </p>
                  </div>

                  <div
                    className={`grid grid-cols-2 gap-x-3 gap-y-2.5 pb-5 mb-5 border-b border-current/15 ${
                      plan.isHighlighted ? 'text-[#E8E0D6]' : 'text-[#292826]'
                    }`}
                  >
                    <div>
                      <span className="block text-[10px] tracking-[0.12em] uppercase opacity-65">
                        Projects
                      </span>
                      <span className="font-mono text-xs tabular-nums whitespace-nowrap">
                        {plan.quotas.maxActiveProjects === -1
                          ? 'Unlimited'
                          : plan.quotas.maxActiveProjects}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] tracking-[0.12em] uppercase opacity-65">
                        Storage
                      </span>
                      <span className="font-mono text-xs tabular-nums whitespace-nowrap">
                        {formatStorageBytes(plan.quotas.maxStorageBytes)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] tracking-[0.12em] uppercase opacity-65">
                        AI Credits
                      </span>
                      <span className="font-mono text-xs tabular-nums whitespace-nowrap">
                        {plan.quotas.monthlyAiCredits}/mo
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] tracking-[0.12em] uppercase opacity-65">
                        PDF Exports
                      </span>
                      <span className="font-mono text-xs tabular-nums whitespace-nowrap">
                        {plan.quotas.monthlyPdfExports === -1
                          ? 'Unlimited'
                          : `${plan.quotas.monthlyPdfExports}/mo`}
                      </span>
                    </div>
                  </div>

                  <ul className="space-y-2.5 mb-8">
                    {plan.deliverables.map((item) => (
                      <li key={item} className="flex items-start gap-2.5 text-xs leading-relaxed">
                        <Check
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            plan.isHighlighted ? 'text-[#E8E0D6]' : 'text-[#292826]'
                          }`}
                          strokeWidth={1.6}
                        />
                        <span className={plan.isHighlighted ? 'text-[#F7F4EF]' : 'text-[#292826]'}>
                          {item}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to={ctaHref}
                  className={`block w-full text-center py-3 text-xs font-medium tracking-[0.04em] transition-colors ${
                    plan.isHighlighted
                      ? 'bg-[#F7F4EF] text-[#292826] hover:bg-white'
                      : 'bg-[#292826] text-white hover:bg-[#3f3d3a]'
                  }`}
                >
                  {isFree
                    ? 'Start Free Account'
                    : isPaymentOnHold
                    ? `View ${plan.name} Details`
                    : `Select ${plan.name}`}
                </Link>
              </article>
            );
          })}
        </div>
      )}

      {/* Pay-per-Export & One-Time Add-Ons */}
      {activeProducts.length > 0 && (
        <section className="pt-14 border-t border-[#E8E0D6]">
          <div className="max-w-2xl mb-10">
            <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">
              Flexible One-Time Publishing
            </p>
            <h2 className="font-serif text-3xl md:text-4xl font-normal text-[#292826] mb-3">
              Pay-per-Export & Studio Add-Ons
            </h2>
            <p className="text-sm text-[#66615A] leading-relaxed">
              Publishing an occasional wedding or travel monograph? Purchase a verified one-time
              export pass, AI credit pack, or storage boost with no recurring commitment.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {activeProducts.map((product) => (
              <div
                key={product.id}
                className="bg-white border border-[#E8E0D6] p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-4 mb-2">
                    <h3 className="font-serif text-xl text-[#292826]">{product.name}</h3>
                    <span className="font-mono tabular-nums text-lg text-[#292826] shrink-0">
                      {formatMyr(product.priceSen)}
                    </span>
                  </div>
                  <p className="text-xs text-[#66615A] leading-relaxed mb-6">{product.description}</p>
                </div>
                <Link
                  to={
                    user
                      ? `/dashboard/billing?selectProduct=${encodeURIComponent(product.id)}`
                      : '/auth'
                  }
                  className="inline-flex items-center justify-center gap-2 w-full py-2.5 border border-[#292826] text-xs text-[#292826] hover:bg-[#292826] hover:text-white transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isPaymentOnHold ? 'View Pass Details' : 'Purchase One-Time Pass'}</span>
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
