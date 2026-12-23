import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import type {
  CommercialUserSummary,
  SubscriptionPlanConfig,
  SubscriptionStatus,
} from '../../types/commerce';
import {
  adminAssignUserPlanApi,
  adminUpdateUserStatusApi,
  fetchAdminPlansAndProductsApi,
  fetchAdminUsersApi,
} from '../../services/commerceApiClient';
import { formatMyr, formatStorageBytes } from '../../features/commerce/entitlementEngine';

export function AdminUsersPage() {
  const [users, setUsers] = useState<CommercialUserSummary[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanConfig[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Plan assignment drawer state
  const [editingUser, setEditingUser] = useState<CommercialUserSummary | null>(null);
  const [targetPlanId, setTargetPlanId] = useState('creator');
  const [targetStatus, setTargetStatus] = useState<SubscriptionStatus>('active');
  const [bonusCredits, setBonusCredits] = useState(0);
  const [auditNote, setAuditNote] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, pRes] = await Promise.all([
        fetchAdminUsersApi(),
        fetchAdminPlansAndProductsApi(),
      ]);
      setUsers(uRes.users);
      setPlans(pRes.plans);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load commercial users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = users.filter((u) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q) ||
      (u.studioName || '').toLowerCase().includes(q) ||
      u.planName.toLowerCase().includes(q)
    );
  });

  const handleToggleSuspend = async (u: CommercialUserSummary) => {
    const nextStatus = u.accountStatus === 'suspended' ? 'active' : 'suspended';
    setBusyUid(u.uid);
    setError(null);
    setNotice(null);
    try {
      await adminUpdateUserStatusApi(
        u.uid,
        nextStatus,
        nextStatus === 'suspended' ? 'Suspended from Admin Console' : 'Reactivated from Admin Console'
      );
      setNotice(
        `${u.email} has been ${nextStatus === 'suspended' ? 'suspended' : 'reactivated'} (logged in Audit Trail).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update account status.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleAssignPlan = async () => {
    if (!editingUser) return;
    setBusyUid(editingUser.uid);
    setError(null);
    setNotice(null);
    try {
      await adminAssignUserPlanApi({
        uid: editingUser.uid,
        planId: targetPlanId,
        status: targetPlanId === 'free' ? 'free' : targetStatus,
        bonusAiCredits: bonusCredits,
        note: auditNote.trim() || undefined,
      });
      setNotice(`Updated plan for ${editingUser.email} to ${targetPlanId} (logged in Audit Trail).`);
      setEditingUser(null);
      setBonusCredits(0);
      setAuditNote('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign user plan.');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="pb-8 border-b border-[#E8E0D6] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">Subscriber Directory</p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">
            Users & Subscriptions
          </h1>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#66615A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search email, name, or plan…"
            className="w-full bg-white border border-[#E8E0D6] pl-9 pr-3 py-2 text-xs text-[#292826] focus:border-[#292826] outline-none"
          />
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 bg-white border border-[#8F352E]/40 text-xs text-[#8F352E]">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-4 bg-[#F4F8F4] border border-[#2E6B47]/40 text-xs text-[#2E6B47]">
          {notice}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#66615A]">Loading commercial user accounts…</p>
      ) : (
        <div className="bg-white border border-[#E8E0D6] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E8E0D6] text-[11px] text-[#66615A] bg-[#FAF7F2]">
                <th className="py-3 px-4 font-medium">User</th>
                <th className="py-3 px-3 font-medium">Plan / Status</th>
                <th className="py-3 px-3 font-medium">Usage</th>
                <th className="py-3 px-3 font-medium">AI Credits</th>
                <th className="py-3 px-3 font-medium">Verified Spend</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D6]">
              {filtered.map((u) => (
                <tr key={u.uid}>
                  <td className="py-3.5 px-4">
                    <p className="font-medium text-[#292826]">{u.displayName}</p>
                    <p className="text-[#66615A]">{u.email}</p>
                    {u.accountStatus === 'suspended' && (
                      <p className="font-mono text-[10px] uppercase text-[#8F352E] mt-0.5">
                        Suspended
                      </p>
                    )}
                  </td>
                  <td className="py-3.5 px-3">
                    <p className="font-medium text-[#292826]">{u.planName}</p>
                    <p className="font-mono text-[10px] uppercase text-[#66615A]">
                      {u.subscriptionStatus}
                    </p>
                  </td>
                  <td className="py-3.5 px-3 font-mono text-[11px] text-[#66615A]">
                    {u.activeProjectsCount} proj · {formatStorageBytes(u.storageBytesUsed)} ·{' '}
                    {u.totalPdfExports} PDFs
                  </td>
                  <td className="py-3.5 px-3 font-mono tabular-nums text-[#292826]">
                    {u.aiCreditsRemaining} left
                  </td>
                  <td className="py-3.5 px-3 font-mono tabular-nums text-[#292826]">
                    {formatMyr(u.verifiedRevenueSen)}
                  </td>
                  <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingUser(u);
                        setTargetPlanId(u.planId);
                        setTargetStatus(u.planId === 'free' ? 'free' : 'active');
                        setBonusCredits(0);
                        setAuditNote('');
                      }}
                      className="px-3 py-1.5 border border-[#292826] text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
                    >
                      Assign Plan
                    </button>
                    <button
                      type="button"
                      disabled={busyUid === u.uid}
                      onClick={() => void handleToggleSuspend(u)}
                      className={`px-3 py-1.5 border cursor-pointer disabled:opacity-40 ${
                        u.accountStatus === 'suspended'
                          ? 'border-[#2E6B47] text-[#2E6B47]'
                          : 'border-[#8F352E]/50 text-[#8F352E]'
                      }`}
                    >
                      {u.accountStatus === 'suspended' ? 'Reactivate' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#66615A]">
                    No users match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Assign Plan Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 bg-[#292826]/60 z-50 flex items-center justify-center p-4"
          onClick={() => setEditingUser(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#E8E0D6] p-6 space-y-5"
          >
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A]">
                Audited Admin Plan Assignment
              </p>
              <h2 className="font-serif text-2xl text-[#292826]">{editingUser.email}</h2>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label htmlFor="assign-plan" className="block text-[#66615A] mb-1">
                  Subscription Plan
                </label>
                <select
                  id="assign-plan"
                  value={targetPlanId}
                  onChange={(e) => setTargetPlanId(e.target.value)}
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-[#292826]"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatMyr(p.monthlyPriceSen)}/mo)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="assign-status" className="block text-[#66615A] mb-1">
                  Subscription Status
                </label>
                <select
                  id="assign-status"
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value as SubscriptionStatus)}
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-[#292826]"
                >
                  <option value="active">Active</option>
                  <option value="trial">Trial</option>
                  <option value="free">Free</option>
                  <option value="past_due">Past Due</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="expired">Expired</option>
                </select>
              </div>

              <div>
                <label htmlFor="assign-credits" className="block text-[#66615A] mb-1">
                  Bonus AI Credits Adjustment (+/-)
                </label>
                <input
                  id="assign-credits"
                  type="number"
                  value={bonusCredits}
                  onChange={(e) => setBonusCredits(parseInt(e.target.value, 10) || 0)}
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono text-[#292826]"
                />
              </div>

              <div>
                <label htmlFor="assign-note" className="block text-[#66615A] mb-1">
                  Audit Reason / Note
                </label>
                <input
                  id="assign-note"
                  type="text"
                  value={auditNote}
                  onChange={(e) => setAuditNote(e.target.value)}
                  placeholder="e.g., Partner studio complimentary upgrade"
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-[#292826]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 border border-[#E8E0D6] text-xs text-[#66615A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyUid === editingUser.uid}
                onClick={() => void handleAssignPlan()}
                className="px-5 py-2 bg-[#292826] text-white text-xs cursor-pointer disabled:opacity-50"
              >
                Save Plan Assignment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
