import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Loader2, Search } from 'lucide-react';
import type { AdminAuditLogRecord } from '../../types/commerce';
import { fetchOwnerAuditLogsApi } from '../../services/commerceApiClient';
import { formatMalaysiaDateTime } from '../../features/commerce/entitlementEngine';

export function OwnerAuditLogsPage() {
  const [logs, setLogs] = useState<AdminAuditLogRecord[]>([]);
  const [search, setSearch] = useState('');
  const [targetFilter, setTargetFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchOwnerAuditLogsApi()
      .then((res) => setLogs(res.auditLogs))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to load immutable audit logs.')
      )
      .finally(() => setLoading(false));
  }, []);

  const filtered = logs.filter((log) => {
    if (targetFilter !== 'all' && log.targetType !== targetFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        log.summary.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.adminEmail.toLowerCase().includes(q) ||
        log.targetId.toLowerCase().includes(q)
      );
    }
    return true;
  });

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center gap-3 text-sm text-[#66615A]">
        <Loader2 className="w-5 h-5 animate-spin text-[#8B7355]" />
        <span>Loading Immutable Audit Trail…</span>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#E8E0D6]">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8B7355] mb-1.5">
          Immutable Security &amp; Governance Record
        </p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">Audit Logs</h1>
      </div>

      {error && (
        <div className="p-4 bg-[#FDF4F3] border border-[#8F352E]/40 text-xs text-[#8F352E] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 flex items-center bg-white border border-[#E8E0D6] px-3">
          <Search className="w-4 h-4 text-[#66615A] mr-2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by action, actor email, summary, or target ID…"
            className="w-full py-2.5 text-xs bg-transparent outline-none"
          />
        </div>

        <select
          value={targetFilter}
          onChange={(e) => setTargetFilter(e.target.value)}
          className="bg-white border border-[#E8E0D6] px-3 py-2.5 text-xs text-[#292826]"
        >
          <option value="all">All Target Types</option>
          <option value="plan">Pricing &amp; Plans</option>
          <option value="subscription">Subscriptions</option>
          <option value="entitlement">Entitlement Overrides</option>
          <option value="user">Customer Accounts</option>
          <option value="role">Role Changes</option>
          <option value="settings">System Settings</option>
          <option value="product">Pay-per-Export SKUs</option>
        </select>
      </div>

      <div className="bg-white border border-[#E8E0D6] divide-y divide-[#E8E0D6]">
        {filtered.length === 0 ? (
          <p className="p-8 text-xs text-[#66615A]">No audit entries match the current filter.</p>
        ) : (
          filtered.map((log) => {
            const expanded = expandedId === log.id;
            const hasDiff = Boolean(log.beforeSnapshot || log.afterSnapshot);
            return (
              <div key={log.id} className="p-4 text-xs">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 bg-[#292826] text-white">
                        {log.actorRole}
                      </span>
                      <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 bg-[#F7F4EF] border border-[#E8E0D6] text-[#8B7355]">
                        {log.targetType}
                      </span>
                      <span className="font-mono text-[11px] text-[#66615A]">{log.action}</span>
                    </div>
                    <p className="text-[#292826] font-medium">{log.summary}</p>
                    <p className="font-mono text-[11px] text-[#66615A]">
                      Actor: {log.adminEmail} · Target: {log.targetId}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-[11px] text-[#66615A]">
                      {formatMalaysiaDateTime(log.createdAt)}
                    </span>
                    {hasDiff && (
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : log.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 border border-[#E8E0D6] text-[11px] text-[#292826] hover:border-[#292826] cursor-pointer"
                      >
                        {expanded ? (
                          <ChevronDown className="w-3 h-3" />
                        ) : (
                          <ChevronRight className="w-3 h-3" />
                        )}
                        <span>Snapshot</span>
                      </button>
                    )}
                  </div>
                </div>

                {expanded && hasDiff && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3 pt-3 border-t border-[#E8E0D6]">
                    <div className="bg-[#FBF9F5] border border-[#E8E0D6] p-3">
                      <p className="font-mono text-[10px] uppercase text-[#66615A] mb-1">Before</p>
                      <pre className="font-mono text-[11px] text-[#292826] overflow-x-auto whitespace-pre-wrap">
                        {JSON.stringify(log.beforeSnapshot ?? null, null, 2)}
                      </pre>
                    </div>
                    <div className="bg-[#FBF9F5] border border-[#E8E0D6] p-3">
                      <p className="font-mono text-[10px] uppercase text-[#66615A] mb-1">After</p>
                      <pre className="font-mono text-[11px] text-[#292826] overflow-x-auto whitespace-pre-wrap">
                        {JSON.stringify(log.afterSnapshot ?? null, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
