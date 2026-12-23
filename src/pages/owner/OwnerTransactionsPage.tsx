import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react';
import type { TransactionRecord } from '../../types/commerce';
import { fetchOwnerTransactionsApi } from '../../services/commerceApiClient';
import {
  formatMalaysiaDateTime,
  formatMyr,
} from '../../features/commerce/entitlementEngine';

type TxFilter = 'all' | 'verified' | 'complimentary' | 'test' | 'other';

export function OwnerTransactionsPage() {
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [summary, setSummary] = useState({
    totalRecords: 0,
    verifiedCount: 0,
    verifiedTotalSen: 0,
    complimentaryCount: 0,
    testCount: 0,
  });
  const [filter, setFilter] = useState<TxFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchOwnerTransactionsApi()
      .then((res) => {
        setTransactions(res.transactions);
        setSummary(res.summary);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to load transaction records.')
      )
      .finally(() => setLoading(false));
  }, []);

  const filtered = transactions.filter((tx) => {
    if (filter === 'verified') return tx.status === 'verified' && tx.isVerifiedPayment && !tx.isTestRecord;
    if (filter === 'complimentary') return tx.status === 'complimentary' || tx.kind === 'complimentary_grant';
    if (filter === 'test') return tx.isTestRecord || tx.status === 'test' || tx.kind === 'internal_test_grant';
    if (filter === 'other') return tx.status === 'pending' || tx.status === 'failed' || tx.status === 'cancelled';
    return true;
  });

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center gap-3 text-sm text-[#66615A]">
        <Loader2 className="w-5 h-5 animate-spin text-[#8B7355]" />
        <span>Loading Transaction Records…</span>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#E8E0D6]">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8B7355] mb-1.5">
          Financial Integrity · Verified Payments Strictly Separated from Grants &amp; Tests
        </p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">Transaction Records</h1>
      </div>

      {error && (
        <div className="p-4 bg-[#FDF4F3] border border-[#8F352E]/40 text-xs text-[#8F352E] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Integrity Banner */}
      <div className="bg-white border border-[#E8E0D6] border-l-2 border-l-[#2E6B47] p-5 flex items-start gap-3 text-xs">
        <ShieldCheck className="w-4 h-4 text-[#2E6B47] shrink-0 mt-0.5" />
        <p className="text-[#66615A] leading-relaxed">
          <strong className="text-[#292826]">Accounting Separation Enforced:</strong> Administrative
          complimentary grants and internal <span className="font-mono">TEST</span> subscriptions are
          always recorded at <span className="font-mono">RM 0.00</span> with{' '}
          <span className="font-mono">isVerifiedPayment: false</span> and are never included in
          Verified Revenue or MRR totals.
        </p>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#66615A]">Verified Revenue</p>
          <p className="font-mono text-2xl text-[#292826] mt-1">
            {formatMyr(summary.verifiedTotalSen)}
          </p>
          <p className="text-[11px] text-[#66615A] font-mono mt-1">
            {summary.verifiedCount} verified payments
          </p>
        </div>
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#66615A]">
            Complimentary Grants
          </p>
          <p className="font-mono text-2xl text-[#292826] mt-1">{summary.complimentaryCount}</p>
          <p className="text-[11px] text-[#66615A] mt-1">RM 0 · Excluded from revenue</p>
        </div>
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#66615A]">
            Internal TEST Records
          </p>
          <p className="font-mono text-2xl text-[#8B7355] mt-1">{summary.testCount}</p>
          <p className="text-[11px] text-[#66615A] mt-1">Marked TEST · Excluded from revenue</p>
        </div>
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#66615A]">Total Ledger Rows</p>
          <p className="font-mono text-2xl text-[#292826] mt-1">{summary.totalRecords}</p>
          <p className="text-[11px] text-[#66615A] mt-1">Immutable record trail</p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="inline-flex flex-wrap border border-[#E8E0D6] bg-white p-1 text-xs">
        {(
          [
            ['all', 'All Records'],
            ['verified', 'Verified Payments'],
            ['complimentary', 'Complimentary Grants'],
            ['test', 'Internal TEST'],
            ['other', 'Pending / Failed'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`px-3.5 py-2 cursor-pointer ${
              filter === id ? 'bg-[#292826] text-white' : 'text-[#66615A] hover:text-[#292826]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white border border-[#E8E0D6] overflow-x-auto">
        {filtered.length === 0 ? (
          <p className="p-8 text-xs text-[#66615A]">
            No transaction records match the selected filter.
          </p>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E8E0D6] text-[11px] text-[#66615A] bg-[#FBF9F5]">
                <th className="py-3 px-4 font-medium">Date (MYT)</th>
                <th className="py-3 px-3 font-medium">Customer</th>
                <th className="py-3 px-3 font-medium">Description</th>
                <th className="py-3 px-3 font-medium">Source</th>
                <th className="py-3 px-3 font-medium">Amount</th>
                <th className="py-3 px-4 font-medium">Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D6]">
              {filtered.map((tx) => (
                <tr key={tx.id}>
                  <td className="py-3 px-4 font-mono text-[11px] text-[#66615A]">
                    {formatMalaysiaDateTime(tx.createdAt)}
                  </td>
                  <td className="py-3 px-3 text-[#292826]">{tx.userEmail}</td>
                  <td className="py-3 px-3 text-[#292826]">{tx.description}</td>
                  <td className="py-3 px-3 font-mono text-[11px] uppercase text-[#66615A]">
                    {tx.gateway}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-[#292826]">
                    {formatMyr(tx.amountSen)}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-block px-2 py-0.5 border font-mono text-[10px] uppercase ${
                        tx.isTestRecord || tx.status === 'test'
                          ? 'bg-[#FAF6EE] border-[#8B7355] text-[#8B7355]'
                          : tx.status === 'complimentary'
                          ? 'bg-[#F4F8F4] border-[#2E6B47]/40 text-[#2E6B47]'
                          : tx.status === 'verified'
                          ? 'bg-[#292826] border-[#292826] text-white'
                          : tx.status === 'failed'
                          ? 'bg-[#FDF4F3] border-[#8F352E]/40 text-[#8F352E]'
                          : 'bg-[#F7F4EF] border-[#E8E0D6] text-[#66615A]'
                      }`}
                    >
                      {tx.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
