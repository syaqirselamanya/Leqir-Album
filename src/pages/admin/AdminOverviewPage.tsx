import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAdminStats } from '../../services/firestoreService';
import { fetchAdminOverviewApi } from '../../services/commerceApiClient';
import type { AdminAnalyticsSummary, PaymentGatewayStatus } from '../../types/commerce';
import { formatMyr, formatStorageBytes } from '../../features/commerce/entitlementEngine';
import { TEMPLATE_CATALOG } from '../../data/templates';

export function AdminOverviewPage() {
  const [fsStats, setFsStats] = useState<{
    totalUsers: number;
    totalProjects: number;
    totalCustomTemplates: number;
    totalExports: number;
  } | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalyticsSummary | null>(null);
  const [gateways, setGateways] = useState<PaymentGatewayStatus[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      getAdminStats().catch(() => null),
      fetchAdminOverviewApi(),
    ])
      .then(([fs, saas]) => {
        if (fs) setFsStats(fs);
        setAnalytics(saas.analytics);
        setGateways(saas.gateways);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to load commercial statistics.')
      );
  }, []);

  const kpis = analytics?.kpis;
  const maxDailyRev = Math.max(
    1,
    ...(analytics?.dailySeries.map((d) => d.verifiedRevenueSen) ?? [1])
  );
  const maxDailyRegs = Math.max(
    1,
    ...(analytics?.dailySeries.map((d) => d.registrations) ?? [1])
  );

  return (
    <div className="space-y-10">
      <div className="pb-8 border-b border-[#E8E0D6] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">
            Commercial SaaS Intelligence · Verified Ledger
          </p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">
            Overview & Analytics
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/plans"
            className="px-4 py-2 border border-[#292826] text-xs text-[#292826] hover:bg-white"
          >
            Configure Plans & Pricing
          </Link>
          <Link
            to="/admin/users"
            className="px-4 py-2 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a]"
          >
            Manage Users
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 bg-white border border-[#8F352E]/40 text-sm text-[#8F352E]">
          {error}
        </div>
      )}

      {/* Primary Financial & Subscriber KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white border border-[#E8E0D6] p-6">
          <p className="text-xs text-[#66615A] mb-2">Verified Revenue (MYR)</p>
          <p className="font-mono tabular-nums text-3xl text-[#292826]">
            {kpis ? formatMyr(kpis.verifiedRevenueSen) : '—'}
          </p>
          <p className="text-[11px] text-[#66615A] mt-1">
            {kpis ? `${kpis.verifiedTransactionCount} verified tx` : 'Verified payments only'}
          </p>
        </div>

        <div className="bg-white border border-[#E8E0D6] p-6">
          <p className="text-xs text-[#66615A] mb-2">Monthly Recurring Revenue</p>
          <p className="font-mono tabular-nums text-3xl text-[#292826]">
            {kpis ? formatMyr(kpis.mrrSen) : '—'}
          </p>
          <p className="text-[11px] text-[#66615A] mt-1">
            {kpis ? `${kpis.activeSubscribers} active paid subscribers` : '—'}
          </p>
        </div>

        <div className="bg-white border border-[#E8E0D6] p-6">
          <p className="text-xs text-[#66615A] mb-2">Registered Users</p>
          <p className="font-mono tabular-nums text-3xl text-[#292826]">
            {Math.max(kpis?.totalUsers ?? 0, fsStats?.totalUsers ?? 0)}
          </p>
          <p className="text-[11px] text-[#66615A] mt-1">
            {kpis ? `${kpis.freeUsers} free · ${kpis.suspendedUsers} suspended` : '—'}
          </p>
        </div>

        <div className="bg-white border border-[#E8E0D6] p-6">
          <p className="text-xs text-[#66615A] mb-2">AI Credits & Storage</p>
          <p className="font-mono tabular-nums text-3xl text-[#292826]">
            {kpis ? kpis.totalAiCreditsUsed : '—'}
          </p>
          <p className="text-[11px] text-[#66615A] mt-1">
            AI cr used · {kpis ? formatStorageBytes(kpis.totalStorageBytesUsed) : '0 B'} stored
          </p>
        </div>
      </div>

      {/* Platform Volume Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-xs text-[#66615A] mb-1">Total Album Projects</p>
          <p className="font-mono tabular-nums text-2xl text-[#292826]">
            {Math.max(fsStats?.totalProjects ?? 0, kpis?.totalProjectsTracked ?? 0)}
          </p>
        </div>
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-xs text-[#66615A] mb-1">PDF Exports Generated</p>
          <p className="font-mono tabular-nums text-2xl text-[#292826]">
            {Math.max(fsStats?.totalExports ?? 0, kpis?.totalPdfExportsTracked ?? 0)}
          </p>
        </div>
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-xs text-[#66615A] mb-1">System + Custom Templates</p>
          <p className="font-mono tabular-nums text-2xl text-[#292826]">
            {TEMPLATE_CATALOG.length + (fsStats?.totalCustomTemplates ?? 0)}
          </p>
        </div>
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-xs text-[#66615A] mb-1">Pending / Failed Payments</p>
          <p className="font-mono tabular-nums text-2xl text-[#292826]">
            {kpis ? `${kpis.pendingTransactionCount} / ${kpis.failedTransactionCount}` : '—'}
          </p>
        </div>
      </div>

      {/* Plan Distribution & 14-Day Revenue / Registration Trends */}
      {analytics && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-[#E8E0D6] p-6 space-y-4">
            <h2 className="font-serif text-2xl text-[#292826]">Plan Distribution</h2>
            <div className="space-y-3.5">
              {analytics.planDistribution.map((row) => (
                <div key={row.planId}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-[#292826] font-medium">{row.planName}</span>
                    <span className="font-mono tabular-nums text-[#66615A]">
                      {row.userCount} users ({row.sharePercent}%)
                    </span>
                  </div>
                  <div className="h-2 bg-[#F7F4EF]">
                    <div
                      className="h-full bg-[#292826]"
                      style={{ width: `${Math.max(row.userCount > 0 ? 4 : 0, row.sharePercent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E8E0D6] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl text-[#292826]">
                14-Day Verified Revenue & Registrations (MYT)
              </h2>
            </div>
            <div className="grid grid-cols-7 sm:grid-cols-14 gap-2 items-end h-36 pt-4">
              {analytics.dailySeries.map((day) => {
                const revPct = Math.round((day.verifiedRevenueSen / maxDailyRev) * 100);
                const regPct = Math.round((day.registrations / maxDailyRegs) * 100);
                return (
                  <div
                    key={day.date}
                    title={`${day.date}: ${day.registrations} signups · ${formatMyr(
                      day.verifiedRevenueSen
                    )} verified`}
                    className="flex flex-col items-center gap-1 h-full justify-end"
                  >
                    <div className="w-full flex items-end justify-center gap-0.5 h-24">
                      <div
                        className="w-2 bg-[#292826]"
                        style={{ height: `${Math.max(day.verifiedRevenueSen > 0 ? 8 : 2, revPct)}%` }}
                      />
                      <div
                        className="w-2 bg-[#8B7355]"
                        style={{ height: `${Math.max(day.registrations > 0 ? 10 : 2, regPct)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[9px] text-[#66615A]">
                      {day.date.slice(8)}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-5 text-[11px] text-[#66615A] pt-2 border-t border-[#E8E0D6]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#292826] inline-block" />
                Verified Revenue (MYR)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#8B7355] inline-block" />
                Daily Registrations
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Malaysian Payment Gateway Readiness */}
      <section className="bg-white border border-[#E8E0D6] p-6 space-y-4">
        <h2 className="font-serif text-2xl text-[#292826]">Payment Gateway Readiness</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {gateways.map((gw) => (
            <div key={gw.id} className="p-4 border border-[#E8E0D6] bg-[#FAF7F2] space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-[#292826]">{gw.label}</p>
                <span
                  className={`font-mono text-[10px] uppercase ${
                    gw.configured ? 'text-[#2E6B47]' : 'text-[#8B7355]'
                  }`}
                >
                  {gw.configured ? `Active (${gw.environment})` : 'Awaiting Credentials'}
                </span>
              </div>
              <p className="text-xs text-[#66615A]">{gw.setupInstructions}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
