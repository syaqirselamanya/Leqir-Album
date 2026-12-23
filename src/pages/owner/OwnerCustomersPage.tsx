import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  Loader2,
  Search,
  Shield,
  ShieldOff,
  UserCheck,
  UserX,
} from 'lucide-react';
import type { CommercialUserSummary } from '../../types/commerce';
import {
  fetchOwnerCustomersApi,
  ownerSetAdminRoleApi,
  ownerUpdateCustomerStatusApi,
} from '../../services/commerceApiClient';
import {
  formatMalaysiaDateTime,
  formatMyr,
  formatStorageBytes,
} from '../../features/commerce/entitlementEngine';

export function OwnerCustomersPage() {
  const [customers, setCustomers] = useState<CommercialUserSummary[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchOwnerCustomersApi({ q: search, status: statusFilter });
      setCustomers(res.customers);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load customers.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const handleToggleAccountStatus = async (c: CommercialUserSummary) => {
    setBusyUid(c.uid);
    setBanner(null);
    const nextStatus = c.accountStatus === 'suspended' ? 'active' : 'suspended';
    try {
      await ownerUpdateCustomerStatusApi(
        c.uid,
        nextStatus,
        nextStatus === 'suspended' ? 'Owner suspended account' : 'Owner reactivated account'
      );
      await load();
      setBanner({
        kind: 'success',
        text: `${nextStatus === 'suspended' ? 'Suspended' : 'Reactivated'} account for ${c.email}.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to update account status.',
      });
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleAdminRole = async (c: CommercialUserSummary) => {
    setBusyUid(c.uid);
    setBanner(null);
    const grantAdmin = c.role !== 'admin';
    try {
      await ownerSetAdminRoleApi(
        c.uid,
        grantAdmin,
        grantAdmin ? 'Granted ordinary Admin access' : 'Revoked ordinary Admin access'
      );
      await load();
      setBanner({
        kind: 'success',
        text: `${grantAdmin ? 'Granted' : 'Revoked'} ordinary Admin privileges for ${c.email}. (Platform Owner access remains strictly isolated.)`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to update role.',
      });
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#E8E0D6]">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8B7355] mb-1.5">
          Accounts · Role Separation · Usage Inspection
        </p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">Customer Management</h1>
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

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 flex items-center bg-white border border-[#E8E0D6] px-3">
          <Search className="w-4 h-4 text-[#66615A] mr-2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void load();
            }}
            placeholder="Search customers by name, email, studio, or UID…"
            className="w-full py-2.5 text-xs bg-transparent outline-none"
          />
          <button type="button" onClick={() => void load()} className="text-xs px-2 cursor-pointer">
            Search
          </button>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-white border border-[#E8E0D6] px-3 py-2.5 text-xs text-[#292826]"
        >
          <option value="all">All Account Statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      <div className="bg-white border border-[#E8E0D6] overflow-x-auto">
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#66615A]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading customer directory…</span>
          </div>
        ) : customers.length === 0 ? (
          <p className="p-8 text-xs text-[#66615A]">No customer accounts found.</p>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E8E0D6] text-[11px] text-[#66615A] bg-[#FBF9F5]">
                <th className="py-3 px-4 font-medium">Customer &amp; Role</th>
                <th className="py-3 px-3 font-medium">Plan &amp; Status</th>
                <th className="py-3 px-3 font-medium">Usage</th>
                <th className="py-3 px-3 font-medium">Verified Spend</th>
                <th className="py-3 px-3 font-medium">Last Active</th>
                <th className="py-3 px-4 font-medium text-right">Owner Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D6]">
              {customers.map((c) => {
                const isOwnerRow = c.role === 'owner';
                return (
                  <tr key={c.uid} className="hover:bg-[#FBF9F5]">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[#292826]">{c.displayName}</span>
                        {c.role === 'owner' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#292826] text-white font-mono text-[10px] uppercase">
                            <Crown className="w-2.5 h-2.5" />
                            Owner
                          </span>
                        )}
                        {c.role === 'admin' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FAF6EE] border border-[#8B7355] text-[#8B7355] font-mono text-[10px] uppercase">
                            <Shield className="w-2.5 h-2.5" />
                            Admin
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#66615A]">{c.email}</p>
                      <p className="font-mono text-[10px] text-[#A9A39B]">{c.uid}</p>
                    </td>
                    <td className="py-3.5 px-3">
                      <p className="font-medium text-[#292826]">
                        {c.planName}
                        {c.hasManualOverride && (
                          <span className="ml-1.5 font-mono text-[10px] text-[#8B7355]">
                            [Override]
                          </span>
                        )}
                      </p>
                      <p
                        className={`font-mono text-[10px] uppercase ${
                          c.accountStatus === 'suspended' ? 'text-[#8F352E]' : 'text-[#2E6B47]'
                        }`}
                      >
                        Account: {c.accountStatus}
                      </p>
                    </td>
                    <td className="py-3.5 px-3 font-mono text-[11px] text-[#66615A]">
                      <p>{c.activeProjectsCount} projects · {c.totalPdfExports} PDFs</p>
                      <p>
                        {formatStorageBytes(c.storageBytesUsed)} · {c.aiCreditsRemaining} AI cr left
                      </p>
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums text-[#292826]">
                      {formatMyr(c.verifiedRevenueSen)}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-[11px] text-[#66615A]">
                      {formatMalaysiaDateTime(c.lastActiveAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Link
                          to="/owner/entitlements"
                          className="px-2.5 py-1 border border-[#E8E0D6] text-[11px] text-[#292826] hover:border-[#292826]"
                        >
                          Quotas
                        </Link>
                        {!isOwnerRow && (
                          <>
                            <button
                              type="button"
                              disabled={busyUid === c.uid}
                              onClick={() => void handleToggleAdminRole(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E0D6] text-[11px] text-[#292826] hover:border-[#292826] cursor-pointer disabled:opacity-40"
                            >
                              {c.role === 'admin' ? (
                                <>
                                  <ShieldOff className="w-3 h-3" />
                                  <span>Revoke Admin</span>
                                </>
                              ) : (
                                <>
                                  <Shield className="w-3 h-3" />
                                  <span>Make Admin</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={busyUid === c.uid}
                              onClick={() => void handleToggleAccountStatus(c)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 border text-[11px] cursor-pointer disabled:opacity-40 ${
                                c.accountStatus === 'suspended'
                                  ? 'border-[#2E6B47]/40 text-[#2E6B47] hover:bg-[#F4F8F4]'
                                  : 'border-[#8F352E]/40 text-[#8F352E] hover:bg-[#FDF4F3]'
                              }`}
                            >
                              {c.accountStatus === 'suspended' ? (
                                <>
                                  <UserCheck className="w-3 h-3" />
                                  <span>Reactivate</span>
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3 h-3" />
                                  <span>Suspend</span>
                                </>
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
