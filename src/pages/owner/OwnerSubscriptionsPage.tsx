import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  FlaskConical,
  Gift,
  Loader2,
  PauseCircle,
  PlayCircle,
  Search,
  XCircle,
} from 'lucide-react';
import type {
  BillingInterval,
  CommercialUserSummary,
  CustomerDetailRecord,
  SubscriptionGrantType,
  SubscriptionPlanConfig,
} from '../../types/commerce';
import {
  fetchOwnerCustomerDetailApi,
  fetchOwnerCustomersApi,
  ownerExtendSubscriptionApi,
  ownerManageSubscriptionApi,
  ownerUpdateSubscriptionLifecycleApi,
} from '../../services/commerceApiClient';
import {
  formatMalaysiaDateTime,
  formatMyr,
  formatStorageBytes,
} from '../../features/commerce/entitlementEngine';

function grantBadge(grantType: SubscriptionGrantType, isTest: boolean) {
  if (isTest || grantType === 'internal_test') {
    return {
      label: 'TEST (Not Verified Payment)',
      className: 'bg-[#FAF6EE] border-[#8B7355] text-[#8B7355]',
    };
  }
  if (grantType === 'admin_complimentary') {
    return {
      label: 'Complimentary Grant',
      className: 'bg-[#F4F8F4] border-[#2E6B47]/40 text-[#2E6B47]',
    };
  }
  if (grantType === 'verified_payment') {
    return {
      label: 'Verified Payment',
      className: 'bg-[#292826] border-[#292826] text-white',
    };
  }
  return {
    label: 'Free Default',
    className: 'bg-[#F7F4EF] border-[#E8E0D6] text-[#66615A]',
  };
}

export function OwnerSubscriptionsPage() {
  const [customers, setCustomers] = useState<CommercialUserSummary[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanConfig[]>([]);
  const [search, setSearch] = useState('');
  const [grantFilter, setGrantFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [detail, setDetail] = useState<CustomerDetailRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Action form state
  const [planId, setPlanId] = useState('creator');
  const [grantType, setGrantType] = useState<'admin_complimentary' | 'internal_test'>(
    'admin_complimentary'
  );
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const [durationDays, setDurationDays] = useState(30);
  const [bonusAiCredits, setBonusAiCredits] = useState(0);
  const [actionNote, setActionNote] = useState('');
  const [extendDays, setExtendDays] = useState(30);

  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const loadList = async () => {
    setLoading(true);
    try {
      const res = await fetchOwnerCustomersApi({ q: search, grantType });
      setCustomers(res.customers);
      setPlans(res.plans);
      if (!selectedUid && res.customers[0]) {
        void loadDetail(res.customers[0].uid);
      }
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load customer subscriptions.',
      });
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (uid: string) => {
    setSelectedUid(uid);
    setLoadingDetail(true);
    try {
      const res = await fetchOwnerCustomerDetailApi(uid);
      setDetail(res.customer);
      setPlanId(res.customer.subscription.planId);
      setBillingInterval(res.customer.subscription.billingInterval);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load customer subscription details.',
      });
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    void loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grantFilter]);

  const handleAssignSubscription = async () => {
    if (!selectedUid) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await ownerManageSubscriptionApi({
        uid: selectedUid,
        planId,
        grantType: planId === 'free' ? 'free_default' : grantType,
        billingInterval,
        durationDays,
        bonusAiCredits: bonusAiCredits || undefined,
        note: actionNote.trim() || undefined,
      });
      if (res.customer) setDetail(res.customer);
      await loadList();
      setActionNote('');
      setBonusAiCredits(0);
      setBanner({
        kind: 'success',
        text:
          grantType === 'internal_test' && planId !== 'free'
            ? `Granted internal TEST subscription (${planId}) — clearly marked TEST and excluded from verified revenue.`
            : `Updated subscription to "${planId}" successfully. Change recorded in audit log.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to update customer subscription.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExtendExpiry = async () => {
    if (!selectedUid) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await ownerExtendSubscriptionApi({
        uid: selectedUid,
        extendDays,
        note: actionNote.trim() || `Extended expiry by +${extendDays} days`,
      });
      if (res.customer) setDetail(res.customer);
      await loadList();
      setBanner({
        kind: 'success',
        text: `Extended subscription expiry by ${extendDays} days.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to extend subscription expiry.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleLifecycle = async (action: 'suspend' | 'reactivate' | 'cancel') => {
    if (!selectedUid) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await ownerUpdateSubscriptionLifecycleApi({
        uid: selectedUid,
        action,
        note: actionNote.trim() || `Owner ${action}ed subscription`,
      });
      if (res.customer) setDetail(res.customer);
      await loadList();
      setBanner({
        kind: 'success',
        text: `Subscription ${action} completed and logged.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : `Unable to ${action} subscription.`,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#E8E0D6]">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8B7355] mb-1.5">
          Complimentary Grants · Internal TEST Plans · Lifecycle Controls
        </p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">Customer Subscriptions</h1>
      </div>

      {banner && (
        <div
          role="alert"
          className={`p-4 border text-xs flex items-start gap-2.5 ${
            banner.kind === 'success'
              ? 'bg-[#F4F8F4] border-[#2E6B47]/40 text-[#2E6B47]'
              : 'bg-[#FDF4F3] border-[#8F352E]/40 text-[#8F352E]'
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

      {/* Search & Grant Type Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 flex items-center bg-white border border-[#E8E0D6] px-3">
          <Search className="w-4 h-4 text-[#66615A] mr-2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void loadList();
            }}
            placeholder="Search by customer email, name, or UID…"
            className="w-full py-2.5 text-xs bg-transparent outline-none"
          />
          <button
            type="button"
            onClick={() => void loadList()}
            className="text-xs text-[#292826] px-2 cursor-pointer"
          >
            Search
          </button>
        </div>

        <select
          value={grantFilter}
          onChange={(e) => setGrantFilter(e.target.value)}
          className="bg-white border border-[#E8E0D6] px-3 py-2.5 text-xs text-[#292826]"
        >
          <option value="all">All Grant Types</option>
          <option value="verified_payment">Verified Paid Only</option>
          <option value="admin_complimentary">Complimentary Grants</option>
          <option value="internal_test">Internal TEST Subscriptions</option>
          <option value="free_default">Free Default</option>
        </select>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Customer Table (7 cols) */}
        <div className="xl:col-span-7 bg-white border border-[#E8E0D6] overflow-x-auto">
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#66615A]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading subscriptions…</span>
            </div>
          ) : customers.length === 0 ? (
            <p className="p-8 text-xs text-[#66615A]">No matching customer subscriptions found.</p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E8E0D6] text-[11px] text-[#66615A] bg-[#FBF9F5]">
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-3 font-medium">Plan &amp; Status</th>
                  <th className="py-3 px-3 font-medium">Grant Type</th>
                  <th className="py-3 px-3 font-medium">Expiry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E0D6]">
                {customers.map((c) => {
                  const badge = grantBadge(c.grantType, c.isTestSubscription);
                  const active = selectedUid === c.uid;
                  return (
                    <tr
                      key={c.uid}
                      onClick={() => void loadDetail(c.uid)}
                      className={`cursor-pointer transition-colors ${
                        active ? 'bg-[#F5EFE6]' : 'hover:bg-[#FBF9F5]'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#292826]">{c.displayName}</p>
                        <p className="text-[11px] text-[#66615A]">{c.email}</p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-medium text-[#292826]">
                          {c.planName}{' '}
                          <span className="font-mono text-[10px] text-[#66615A]">
                            v{c.priceVersion}
                          </span>
                        </p>
                        <p className="font-mono text-[10px] uppercase text-[#66615A]">
                          {c.subscriptionStatus}
                          {c.agreedPriceSen !== null && c.agreedPriceSen > 0
                            ? ` · ${formatMyr(c.agreedPriceSen)}`
                            : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 border font-mono text-[10px] ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-[#66615A]">
                        {c.currentPeriodEnd ? c.currentPeriodEnd.slice(0, 10) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Selected Customer Subscription Controls & History (5 cols) */}
        <div className="xl:col-span-5 bg-white border border-[#E8E0D6] p-6 space-y-6">
          {loadingDetail || !detail ? (
            <p className="text-xs text-[#66615A]">
              {loadingDetail ? 'Loading customer record…' : 'Select a customer to manage.'}
            </p>
          ) : (
            <>
              <div className="border-b border-[#E8E0D6] pb-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B7355]">
                  Selected Customer
                </p>
                <h2 className="font-serif text-2xl text-[#292826] mt-0.5">
                  {detail.summary.displayName}
                </h2>
                <p className="text-xs text-[#66615A]">{detail.summary.email}</p>
                <div className="flex flex-wrap gap-2 mt-3 font-mono text-[10px]">
                  <span className="px-2 py-0.5 bg-[#F7F4EF] border border-[#E8E0D6]">
                    Plan: {detail.entitlements.effectivePlanName} (v{detail.subscription.priceVersion})
                  </span>
                  <span className="px-2 py-0.5 bg-[#F7F4EF] border border-[#E8E0D6] uppercase">
                    Status: {detail.subscription.status}
                  </span>
                  <span className="px-2 py-0.5 bg-[#F7F4EF] border border-[#E8E0D6]">
                    Storage: {formatStorageBytes(detail.usage.storageBytesUsed)} /{' '}
                    {formatStorageBytes(detail.entitlements.quotas.maxStorageBytes)}
                  </span>
                </div>
              </div>

              {/* Assign / Complimentary / TEST Subscription Form */}
              <div className="space-y-3 text-xs">
                <h3 className="font-serif text-lg text-[#292826]">
                  Assign, Upgrade, Complimentary or TEST Grant
                </h3>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#66615A] mb-1">Target Plan</label>
                    <select
                      value={planId}
                      onChange={(e) => setPlanId(e.target.value)}
                      className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatMyr(p.monthlyPriceSen)}/mo)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#66615A] mb-1">Grant Classification</label>
                    <select
                      value={grantType}
                      disabled={planId === 'free'}
                      onChange={(e) =>
                        setGrantType(
                          e.target.value === 'internal_test'
                            ? 'internal_test'
                            : 'admin_complimentary'
                        )
                      }
                      className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 disabled:opacity-50"
                    >
                      <option value="admin_complimentary">Complimentary Grant (RM 0)</option>
                      <option value="internal_test">Internal TEST Plan (Excluded from Revenue)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#66615A] mb-1">Billing Interval</label>
                    <select
                      value={billingInterval}
                      onChange={(e) =>
                        setBillingInterval(e.target.value === 'annual' ? 'annual' : 'monthly')
                      }
                      className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2"
                    >
                      <option value="monthly">Monthly</option>
                      <option value="annual">Annual</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#66615A] mb-1">Duration (Days)</label>
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={durationDays}
                      onChange={(e) => setDurationDays(Math.max(1, Number(e.target.value) || 30))}
                      className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#66615A] mb-1">Bonus AI Credits (Optional)</label>
                    <input
                      type="number"
                      min={0}
                      value={bonusAiCredits}
                      onChange={(e) => setBonusAiCredits(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[#66615A] mb-1">Audit Reason / Note</label>
                    <input
                      type="text"
                      value={actionNote}
                      onChange={(e) => setActionNote(e.target.value)}
                      placeholder="e.g., Partner studio evaluation"
                      className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleAssignSubscription()}
                  disabled={busy}
                  className="w-full py-2.5 bg-[#292826] text-white hover:bg-[#3f3d3a] disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  {grantType === 'internal_test' && planId !== 'free' ? (
                    <FlaskConical className="w-3.5 h-3.5" />
                  ) : (
                    <Gift className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {planId === 'free'
                      ? 'Assign Free Plan'
                      : grantType === 'internal_test'
                      ? 'Grant Internal TEST Subscription'
                      : 'Grant Complimentary Subscription'}
                  </span>
                </button>
              </div>

              {/* Extend Expiry & Lifecycle Controls */}
              <div className="pt-4 border-t border-[#E8E0D6] space-y-3 text-xs">
                <h3 className="font-serif text-lg text-[#292826]">Expiry &amp; Lifecycle</h3>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={extendDays}
                    onChange={(e) => setExtendDays(Math.max(1, Number(e.target.value) || 30))}
                    className="w-24 bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => void handleExtendExpiry()}
                    disabled={busy || detail.subscription.planId === 'free'}
                    className="flex-1 py-2 border border-[#292826] text-[#292826] hover:bg-[#292826] hover:text-white disabled:opacity-40 cursor-pointer inline-flex items-center justify-center gap-1.5"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>Extend Expiry (+{extendDays}d)</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleLifecycle('suspend')}
                    disabled={busy || detail.subscription.status === 'suspended'}
                    className="py-2 border border-[#8F352E]/40 text-[#8F352E] hover:bg-[#FDF4F3] disabled:opacity-40 cursor-pointer inline-flex items-center justify-center gap-1"
                  >
                    <PauseCircle className="w-3.5 h-3.5" />
                    <span>Suspend</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLifecycle('reactivate')}
                    disabled={busy || detail.subscription.status === 'active'}
                    className="py-2 border border-[#2E6B47]/40 text-[#2E6B47] hover:bg-[#F4F8F4] disabled:opacity-40 cursor-pointer inline-flex items-center justify-center gap-1"
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    <span>Reactivate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLifecycle('cancel')}
                    disabled={busy || detail.subscription.status === 'cancelled'}
                    className="py-2 border border-[#E8E0D6] text-[#66615A] hover:border-[#292826] hover:text-[#292826] disabled:opacity-40 cursor-pointer inline-flex items-center justify-center gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                </div>
              </div>

              {/* Subscription History */}
              <div className="pt-4 border-t border-[#E8E0D6] space-y-2.5">
                <h3 className="font-serif text-lg text-[#292826]">Subscription History</h3>
                <div className="max-h-56 overflow-y-auto divide-y divide-[#E8E0D6] text-[11px]">
                  {detail.subscription.history
                    .slice()
                    .reverse()
                    .map((ev) => (
                      <div key={ev.id} className="py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono uppercase text-[#8B7355]">{ev.action}</span>
                          <span className="font-mono text-[#66615A]">
                            {formatMalaysiaDateTime(ev.createdAt)}
                          </span>
                        </div>
                        <p className="text-[#292826] mt-0.5">{ev.note}</p>
                        <p className="text-[#66615A] font-mono">
                          {ev.fromPlanId || 'none'} → {ev.toPlanId} ({ev.toStatus}) · by{' '}
                          {ev.actorEmail}
                        </p>
                      </div>
                    ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
