import { useEffect, useState } from 'react';
import type { AdminAuditLogRecord, PaymentStatus, TransactionRecord } from '../../types/commerce';
import {
  fetchAdminAuditLogsApi,
  fetchAdminTransactionsApi,
} from '../../services/commerceApiClient';
import { formatMalaysiaDateTime, formatMyr } from '../../features/commerce/entitlementEngine';

export function AdminTransactionsPage() {
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchAdminTransactionsApi(), fetchAdminAuditLogsApi()])
      .then(([txRes, logRes]) => {
        setTransactions(txRes.transactions);
        setAuditLogs(logRes.auditLogs);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to load transactions and audit logs.')
      )
      .finally(() => setLoading(false));
  }, []);

  const visibleTx = transactions.filter((t) =>
    statusFilter === 'all' ? true : t.status === statusFilter
  );

  return (
    <div className="space-y-12">
      <div className="pb-8 border-b border-[#E8E0D6] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">Financial Ledger & Governance</p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">
            Transactions & Audit Trail
          </h1>
        </div>

        <div className="inline-flex border border-[#E8E0D6] bg-white p-1 self-start">
          {(['all', 'verified', 'pending', 'failed', 'refunded'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs capitalize cursor-pointer ${
                statusFilter === st ? 'bg-[#292826] text-white' : 'text-[#66615A]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 bg-white border border-[#8F352E]/40 text-xs text-[#8F352E]">
          {error}
        </div>
      )}

      {/* Transactions Table */}
      <section className="space-y-4">
        <h2 className="font-serif text-2xl text-[#292826]">
          Payment Transactions ({visibleTx.length})
        </h2>
        {loading ? (
          <p className="text-xs text-[#66615A]">Loading transaction records…</p>
        ) : visibleTx.length === 0 ? (
          <div className="bg-white border border-[#E8E0D6] p-8 text-xs text-[#66615A]">
            No payment transactions recorded for this filter.
          </div>
        ) : (
          <div className="bg-white border border-[#E8E0D6] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E8E0D6] text-[11px] text-[#66615A] bg-[#FAF7F2]">
                  <th className="py-3 px-4 font-medium">Date (MYT)</th>
                  <th className="py-3 px-3 font-medium">Customer</th>
                  <th className="py-3 px-3 font-medium">Item</th>
                  <th className="py-3 px-3 font-medium">Gateway / Bill</th>
                  <th className="py-3 px-3 font-medium">Amount</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E0D6]">
                {visibleTx.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#66615A]">
                      {formatMalaysiaDateTime(tx.createdAt)}
                    </td>
                    <td className="py-3 px-3 text-[#292826]">{tx.userEmail}</td>
                    <td className="py-3 px-3 text-[#292826]">{tx.description}</td>
                    <td className="py-3 px-3 font-mono text-[11px] text-[#66615A]">
                      {tx.gateway.toUpperCase()}
                      {tx.gatewayBillCode ? ` · ${tx.gatewayBillCode}` : ''}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[#292826]">
                      {formatMyr(tx.amountSen)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-mono text-[10px] uppercase ${
                          tx.status === 'verified'
                            ? 'text-[#2E6B47]'
                            : tx.status === 'failed'
                            ? 'text-[#8F352E]'
                            : 'text-[#8B7355]'
                        }`}
                      >
                        {tx.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Immutable Admin Audit Trail */}
      <section className="space-y-4">
        <h2 className="font-serif text-2xl text-[#292826]">
          Admin Audit Logs ({auditLogs.length})
        </h2>
        {auditLogs.length === 0 ? (
          <div className="bg-white border border-[#E8E0D6] p-8 text-xs text-[#66615A]">
            No administrative actions logged yet.
          </div>
        ) : (
          <div className="bg-white border border-[#E8E0D6] divide-y divide-[#E8E0D6]">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-medium text-[#292826]">{log.summary}</p>
                  <p className="font-mono text-[11px] text-[#66615A]">
                    {log.adminEmail} · {log.action} · target {log.targetId}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-[#66615A] shrink-0">
                  {formatMalaysiaDateTime(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
