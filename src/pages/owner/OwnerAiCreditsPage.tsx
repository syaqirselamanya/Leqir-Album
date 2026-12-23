import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import type {
  AiCreditActionType,
  AiCreditTransactionRecord,
  CommercialUserSummary,
} from '../../types/commerce';
import {
  fetchOwnerAiCreditsApi,
  ownerAdjustAiCreditsApi,
} from '../../services/commerceApiClient';
import { formatMalaysiaDateTime } from '../../features/commerce/entitlementEngine';

export function OwnerAiCreditsPage() {
  const [actionCosts, setActionCosts] = useState<Record<AiCreditActionType, number> | null>(null);
  const [customers, setCustomers] = useState<CommercialUserSummary[]>([]);
  const [ledger, setLedger] = useState<AiCreditTransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [targetUid, setTargetUid] = useState('');
  const [deltaCredits, setDeltaCredits] = useState(25);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchOwnerAiCreditsApi();
      setActionCosts(res.actionCosts);
      setCustomers(res.customers);
      setLedger(res.ledger);
      if (!targetUid && res.customers[0]) {
        setTargetUid(res.customers[0].uid);
      }
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load AI credit ledger.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAdjustCredits = async () => {
    if (!targetUid || deltaCredits === 0) return;
    setSubmitting(true);
    setBanner(null);
    try {
      const res = await ownerAdjustAiCreditsApi({
        uid: targetUid,
        deltaCredits,
        note: note.trim() || 'Owner manual AI credit adjustment',
      });
      await load();
      setNote('');
      setBanner({
        kind: 'success',
        text: `Adjusted AI credits by ${deltaCredits > 0 ? `+${deltaCredits}` : deltaCredits}. New balance: ${
          res.entitlements.aiCreditsRemaining
        } credits.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to adjust AI credits.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center gap-3 text-sm text-[#66615A]">
        <Loader2 className="w-5 h-5 animate-spin text-[#8B7355]" />
        <span>Loading AI Credit Management…</span>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#E8E0D6]">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8B7355] mb-1.5">
          AI Smart Album Assistant · Credit Pools &amp; Atomic Refund Ledger
        </p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">AI Credit Management</h1>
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

      {/* Manual Credit Adjustment + Action Costs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-[#E8E0D6] p-6 space-y-4 text-xs">
          <h2 className="font-serif text-2xl text-[#292826]">Adjust Customer AI Credits</h2>
          <p className="text-[#66615A]">
            Grant complimentary bonus AI credits (positive number) or deduct credits (negative
            number). Every adjustment is logged to both the AI credit ledger and Owner audit log.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[#66615A] mb-1">Customer Account</label>
              <select
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2"
              >
                {customers.map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {c.displayName} ({c.email}) — {c.aiCreditsRemaining} cr left
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[#66615A] mb-1">Credit Delta (+ / -)</label>
              <input
                type="number"
                value={deltaCredits}
                onChange={(e) => setDeltaCredits(Math.round(Number(e.target.value) || 0))}
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[#66615A] mb-1">Audit Note</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Goodwill AI credits for wedding season launch"
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleAdjustCredits()}
            disabled={submitting || !targetUid || deltaCredits === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#292826] text-white hover:bg-[#3f3d3a] disabled:opacity-40 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {submitting
                ? 'Applying…'
                : `Apply ${deltaCredits > 0 ? `+${deltaCredits}` : deltaCredits} AI Credits`}
            </span>
          </button>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E8E0D6] p-6 space-y-3">
          <h2 className="font-serif text-2xl text-[#292826]">AI Operation Credit Costs</h2>
          <p className="text-xs text-[#66615A]">
            Credits are atomically reserved before Gemini execution and refunded automatically if an
            operation fails.
          </p>
          {actionCosts && (
            <dl className="divide-y divide-[#E8E0D6] text-xs pt-2">
              {(Object.entries(actionCosts) as Array<[AiCreditActionType, number]>).map(
                ([action, cost]) => (
                  <div key={action} className="py-2 flex items-center justify-between">
                    <dt className="font-mono text-[#66615A]">{action}</dt>
                    <dd className="font-mono text-[#292826] font-medium">{cost} credits</dd>
                  </div>
                )
              )}
            </dl>
          )}
        </section>
      </div>

      {/* Platform-Wide AI Ledger */}
      <section className="bg-white border border-[#E8E0D6] p-6">
        <h2 className="font-serif text-2xl text-[#292826] mb-4">Platform AI Credit Ledger</h2>
        {ledger.length === 0 ? (
          <p className="text-xs text-[#66615A]">No AI credit transactions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E8E0D6] text-[11px] text-[#66615A]">
                  <th className="py-2.5 pr-4 font-medium">Timestamp (MYT)</th>
                  <th className="py-2.5 px-3 font-medium">User UID</th>
                  <th className="py-2.5 px-3 font-medium">Action &amp; Note</th>
                  <th className="py-2.5 px-3 font-medium">Delta</th>
                  <th className="py-2.5 px-3 font-medium">Balance</th>
                  <th className="py-2.5 pl-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E0D6]">
                {ledger.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-[#66615A]">
                      {formatMalaysiaDateTime(row.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#66615A]">{row.uid}</td>
                    <td className="py-2.5 px-3 text-[#292826]">{row.note}</td>
                    <td
                      className={`py-2.5 px-3 font-mono tabular-nums ${
                        row.deltaCredits > 0 ? 'text-[#2E6B47]' : 'text-[#292826]'
                      }`}
                    >
                      {row.deltaCredits > 0 ? `+${row.deltaCredits}` : row.deltaCredits}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[#66615A]">
                      {row.balanceAfter}
                    </td>
                    <td className="py-2.5 pl-3 font-mono text-[10px] uppercase text-[#8B7355]">
                      {row.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
