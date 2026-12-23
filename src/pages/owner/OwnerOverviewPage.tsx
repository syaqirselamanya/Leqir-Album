import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type {
  AdminAnalyticsSummary,
  AdminAuditLogRecord,
  SystemSettingsRecord,
} from '../../types/commerce';
import { fetchOwnerOverviewApi } from '../../services/commerceApiClient';
import {
  formatMalaysiaDateTime,
  formatMyr,
  formatStorageBytes,
} from '../../features/commerce/entitlementEngine';

export function OwnerOverviewPage() {
  const [analytics, setAnalytics] = useState<AdminAnalyticsSummary | null>(null);
  const [settings, setSettings] = useState<SystemSettingsRecord | null>(null);
  const [recentLogs, setRecentLogs] = useState<AdminAuditLogRecord[]>([]);
  const [roleCounts, setRoleCounts] = useState({ owners: 0, admins: 0, customers: 0 });
  const [plansMeta, setPlansMeta] = useState({ total: 0, active: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchOwnerOverviewApi();
      setAnalytics(res.analytics);
      setSettings(res.systemSettings);
      setRecentLogs(res.recentAuditLogs);
      setRoleCounts(res.roleCounts);
      setPlansMeta({ total: res.plansCount, active: res.activePlansCount });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Owner overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading && !analytics) {
    return (
      <div className="py-24 flex items-center justify-center gap-3 text-sm text-[#66615A]">
        <Loader2 className="w-5 h-5 animate-spin text-[#8B7355]" />
        <span>Loading Owner Control Center overview…</span>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="pb-6 border-b border-[#E8E0D6] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8B7355] mb-1.5">
            LEQIR ALBUM · Platform Owner Control Center
          </p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">Business Overview</h1>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 border border-[#E8E0D6] bg-white text-xs text-[#292826] hover:border-[#292826] cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Metrics</span>
        </button>
      </div>

      {error && (
        <div className="p-4 bg-[#FDF4F3] border border-[#8F352E]/40 text-xs text-[#8F352E] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Payment Gateway HOLD Mode Status Banner */}
      {settings && (
        <section className="bg-white border border-[#E8E0D6] border-l-2 border-l-[#8B7355] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start gap-3.5">
            <Clock className="w-5 h-5 text-[#8B7355] shrink-0 mt-0.5" />
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B7355] mb-1">
                Payment Gateway Mode: {settings.paymentGatewayMode === 'hold' ? 'ON HOLD' : 'LIVE'}
              </p>
              <h2 className="font-serif text-2xl text-[#292826] mb-1">
                {settings.paymentGatewayMode === 'hold'
                  ? 'Payment Gateway Integration Is Currently On Hold'
                  : 'Live Payment Gateway Checkout Enabled'}
              </h2>
              <p className="text-xs text-[#66615A] max-w-2xl leading-relaxed">
                {settings.paymentGatewayMode === 'hold'
                  ? 'No ToyyibPay or Billplz credentials are required. Pricing plans, customer subscriptions, complimentary grants, internal TEST plans, and entitlement overrides are all 100% operational.'
                  : 'Real gateway checkout is enabled. Subscriptions activate only after verified gateway confirmation.'}
              </p>
            </div>
          </div>
          <Link
            to="/owner/settings"
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#292826] text-xs text-[#292826] hover:bg-[#292826] hover:text-white transition-colors shrink-0 self-start md:self-center"
          >
            <span>Configure Settings</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </section>
      )}

      {/* Primary KPI Grid — Verified Revenue strictly separated from Complimentary & TEST */}
      {analytics && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white border border-[#E8E0D6] p-6">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-2">
              Verified Revenue (MYR)
            </p>
            <p className="font-mono text-3xl tabular-nums text-[#292826]">
              {formatMyr(analytics.kpis.verifiedRevenueSen)}
            </p>
            <p className="text-[11px] text-[#66615A] mt-2">
              MRR: <span className="font-mono text-[#292826]">{formatMyr(analytics.kpis.mrrSen)}</span> ·
              Excludes complimentary &amp; TEST
            </p>
          </div>

          <div className="bg-white border border-[#E8E0D6] p-6">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-2">
              Active Subscribers Breakdown
            </p>
            <p className="font-mono text-3xl tabular-nums text-[#292826]">
              {analytics.kpis.activeSubscribers}
            </p>
            <p className="text-[11px] text-[#66615A] mt-2 font-mono">
              {analytics.kpis.verifiedPaidSubscribers} paid · {analytics.kpis.complimentarySubscribers}{' '}
              comp · {analytics.kpis.testSubscribers} TEST
            </p>
          </div>

          <div className="bg-white border border-[#E8E0D6] p-6">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-2">
              Registered Accounts
            </p>
            <p className="font-mono text-3xl tabular-nums text-[#292826]">
              {analytics.kpis.totalUsers}
            </p>
            <p className="text-[11px] text-[#66615A] mt-2 font-mono">
              {roleCounts.owners} owner · {roleCounts.admins} admin · {roleCounts.customers}{' '}
              customers
            </p>
          </div>

          <div className="bg-white border border-[#E8E0D6] p-6">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-2">
              Platform Resource Consumption
            </p>
            <p className="font-mono text-3xl tabular-nums text-[#292826]">
              {analytics.kpis.totalPdfExportsTracked}{' '}
              <span className="text-sm font-sans text-[#66615A]">PDFs</span>
            </p>
            <p className="text-[11px] text-[#66615A] mt-2 font-mono">
              {formatStorageBytes(analytics.kpis.totalStorageBytesUsed)} stored ·{' '}
              {analytics.kpis.totalAiCreditsUsed} AI cr used
            </p>
          </div>
        </section>
      )}

      {/* Plan Distribution & Quick Control Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-[#E8E0D6] p-6 lg:col-span-2">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="font-serif text-2xl text-[#292826]">Plan Distribution</h2>
              <p className="text-xs text-[#66615A]">
                {plansMeta.active} active plans of {plansMeta.total} total configured
              </p>
            </div>
            <Link
              to="/owner/pricing"
              className="text-xs underline text-[#292826] hover:text-[#8B7355]"
            >
              Manage Pricing &amp; Plans
            </Link>
          </div>

          {analytics && analytics.planDistribution.length > 0 ? (
            <div className="space-y-4">
              {analytics.planDistribution.map((row) => {
                const pct = row.sharePercent;
                return (
                  <div key={row.planId}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-medium text-[#292826]">{row.planName}</span>
                      <span className="font-mono tabular-nums text-[#66615A]">
                        {row.userCount} users ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-[#F7F4EF] border border-[#E8E0D6]">
                      <div
                        className="h-full bg-[#292826] transition-all"
                        style={{ width: `${Math.max(pct, row.userCount > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[#66615A]">No accounts registered yet.</p>
          )}
        </div>

        <div className="bg-white border border-[#E8E0D6] p-6 space-y-3">
          <h2 className="font-serif text-2xl text-[#292826] mb-2">Owner Quick Actions</h2>
          {[
            {
              to: '/owner/pricing',
              title: 'Edit Prices, Promos & New Plans',
              desc: 'Versioned MYR plans with live card preview',
            },
            {
              to: '/owner/subscriptions',
              title: 'Grant Complimentary or TEST Plan',
              desc: 'Assign plans, extend expiry, or suspend',
            },
            {
              to: '/owner/entitlements',
              title: 'Override Customer Quotas & Features',
              desc: 'Adjust storage, projects, AI credits, watermark',
            },
            {
              to: '/owner/ai-credits',
              title: 'Credit or Adjust AI Balance',
              desc: 'Issue bonus credits and audit consumption',
            },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="block p-3.5 border border-[#E8E0D6] hover:border-[#292826] transition-colors bg-[#FBF9F5]"
            >
              <p className="text-xs font-medium text-[#292826]">{item.title}</p>
              <p className="text-[11px] text-[#66615A] mt-0.5">{item.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Recent Owner & Admin Audit Activity */}
      <section className="bg-white border border-[#E8E0D6] p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 className="font-serif text-2xl text-[#292826]">Recent Administrative Audit Log</h2>
          <Link to="/owner/audit-logs" className="text-xs underline text-[#292826]">
            View Full Audit Trail
          </Link>
        </div>

        {recentLogs.length === 0 ? (
          <p className="text-xs text-[#66615A]">No administrative changes recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#E8E0D6]">
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 bg-[#F7F4EF] border border-[#E8E0D6] text-[#8B7355]">
                      {log.actorRole}
                    </span>
                    <span className="font-mono text-[11px] text-[#66615A]">{log.action}</span>
                  </div>
                  <p className="text-[#292826]">{log.summary}</p>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className="font-mono text-[11px] text-[#66615A]">
                    {formatMalaysiaDateTime(log.createdAt)}
                  </p>
                  <p className="text-[11px] text-[#66615A]">{log.adminEmail}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
