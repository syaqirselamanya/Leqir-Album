import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Save,
  Sliders,
} from 'lucide-react';
import type {
  CommercialUserSummary,
  CustomerDetailRecord,
  PlanFeatures,
  PlanQuotas,
} from '../../types/commerce';
import {
  fetchOwnerCustomerDetailApi,
  fetchOwnerCustomersApi,
  ownerClearEntitlementOverrideApi,
  ownerSetEntitlementOverrideApi,
} from '../../services/commerceApiClient';
import { formatStorageBytes } from '../../features/commerce/entitlementEngine';

const BYTES_PER_MB = 1024 * 1024;

export function OwnerEntitlementsPage() {
  const [customers, setCustomers] = useState<CommercialUserSummary[]>([]);
  const [selectedUid, setSelectedUid] = useState<string>('');
  const [detail, setDetail] = useState<CustomerDetailRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Override editable fields
  const [quotas, setQuotas] = useState<PlanQuotas | null>(null);
  const [features, setFeatures] = useState<PlanFeatures | null>(null);
  const [watermarkEnabled, setWatermarkEnabled] = useState(true);
  const [allowDigitalPdfExport, setAllowDigitalPdfExport] = useState(true);
  const [note, setNote] = useState('');

  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const hydrateFormFromDetail = (d: CustomerDetailRecord) => {
    setDetail(d);
    setQuotas({
      ...d.entitlements.quotas,
      monthlyAiCredits:
        d.override?.quotas?.monthlyAiCredits ?? d.usage.aiCreditsIncludedMonthly,
    });
    setFeatures({ ...d.entitlements.features });
    setWatermarkEnabled(d.entitlements.watermarkRequiredOnDigitalPdf);
    setAllowDigitalPdfExport(d.entitlements.allowDigitalPdfExport);
    setNote(d.override?.note || '');
  };

  const loadDetail = async (uid: string) => {
    setSelectedUid(uid);
    setLoadingDetail(true);
    try {
      const res = await fetchOwnerCustomerDetailApi(uid);
      hydrateFormFromDetail(res.customer);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load customer entitlements.',
      });
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    fetchOwnerCustomersApi()
      .then((res) => {
        setCustomers(res.customers);
        if (res.customers[0]) {
          void loadDetail(res.customers[0].uid);
        }
      })
      .catch((err) =>
        setBanner({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Unable to load customers.',
        })
      )
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveOverride = async () => {
    if (!selectedUid || !quotas || !features) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await ownerSetEntitlementOverrideApi(selectedUid, {
        quotas,
        features: {
          ...features,
          watermarkFreeDigitalPdf: !watermarkEnabled,
        },
        watermarkEnabled,
        allowDigitalPdfExport,
        note: note.trim() || 'Manual Owner entitlement adjustment',
      });
      if (res.customer) hydrateFormFromDetail(res.customer);
      setBanner({
        kind: 'success',
        text: 'Saved centralized customer entitlement override. Server-side enforcement is active immediately.',
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save entitlement override.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    if (!selectedUid) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await ownerClearEntitlementOverrideApi(
        selectedUid,
        'Reset customer entitlements to plan defaults'
      );
      if (res.customer) hydrateFormFromDetail(res.customer);
      setBanner({
        kind: 'success',
        text: 'Cleared manual overrides. Customer now follows standard plan entitlements.',
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to clear entitlement overrides.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center gap-3 text-sm text-[#66615A]">
        <Loader2 className="w-5 h-5 animate-spin text-[#8B7355]" />
        <span>Loading Centralized Entitlement Engine…</span>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#E8E0D6]">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8B7355] mb-1.5">
          Centralized Entitlement System · Server-Enforced Overrides
        </p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">Features &amp; Quotas</h1>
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

      {/* Customer Picker */}
      <div className="bg-white border border-[#E8E0D6] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-1">
          <Sliders className="w-4 h-4 text-[#8B7355] shrink-0" />
          <label htmlFor="entitlement-customer" className="text-xs text-[#66615A] shrink-0">
            Inspect Customer:
          </label>
          <select
            id="entitlement-customer"
            value={selectedUid}
            onChange={(e) => void loadDetail(e.target.value)}
            className="flex-1 max-w-md bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-xs text-[#292826]"
          >
            {customers.map((c) => (
              <option key={c.uid} value={c.uid}>
                {c.displayName} ({c.email}) — {c.planName}
                {c.hasManualOverride ? ' [Override Active]' : ''}
              </option>
            ))}
          </select>
        </div>
        {detail?.entitlements.hasManualOverride && (
          <button
            type="button"
            onClick={() => void handleResetDefaults()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#8F352E]/40 text-xs text-[#8F352E] hover:bg-[#FDF4F3] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Plan Defaults</span>
          </button>
        )}
      </div>

      {loadingDetail || !detail || !quotas || !features ? (
        <div className="py-12 text-center text-xs text-[#66615A]">
          {loadingDetail ? 'Loading customer entitlements…' : 'Select a customer above.'}
        </div>
      ) : (
        <div className="bg-white border border-[#E8E0D6] p-6 md:p-8 space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E0D6] pb-4">
            <div>
              <h2 className="font-serif text-2xl text-[#292826]">
                {detail.summary.displayName} — {detail.entitlements.effectivePlanName} Plan
              </h2>
              <p className="text-xs text-[#66615A] mt-0.5">
                Current usage: {detail.usage.activeProjectsCount} projects ·{' '}
                {formatStorageBytes(detail.usage.storageBytesUsed)} · {detail.usage.storedFilesCount}{' '}
                files · {detail.entitlements.aiCreditsRemaining} AI credits left
              </p>
            </div>
            <span
              className={`font-mono text-[11px] uppercase px-2.5 py-1 border ${
                detail.entitlements.hasManualOverride
                  ? 'bg-[#FAF6EE] border-[#8B7355] text-[#8B7355]'
                  : 'bg-[#F7F4EF] border-[#E8E0D6] text-[#66615A]'
              }`}
            >
              {detail.entitlements.hasManualOverride ? 'Manual Override Active' : 'Standard Plan'}
            </span>
          </div>

          {/* Quotas Override Grid */}
          <div className="space-y-4">
            <h3 className="font-serif text-xl text-[#292826]">
              Quota Limits (Server-Enforced)
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block text-[#66615A] mb-1">
                  Max Active Projects (-1 = Unlimited)
                </label>
                <input
                  type="number"
                  value={quotas.maxActiveProjects}
                  onChange={(e) =>
                    setQuotas({ ...quotas, maxActiveProjects: Number(e.target.value) })
                  }
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[#66615A] mb-1">Storage Limit (MB)</label>
                <input
                  type="number"
                  min={10}
                  value={Math.round(quotas.maxStorageBytes / BYTES_PER_MB)}
                  onChange={(e) =>
                    setQuotas({
                      ...quotas,
                      maxStorageBytes: Math.max(10, Number(e.target.value) || 10) * BYTES_PER_MB,
                    })
                  }
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[#66615A] mb-1">
                  Max Stored Files (-1 = Unlimited)
                </label>
                <input
                  type="number"
                  value={quotas.maxStoredFiles}
                  onChange={(e) =>
                    setQuotas({ ...quotas, maxStoredFiles: Number(e.target.value) })
                  }
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[#66615A] mb-1">Monthly AI Credits</label>
                <input
                  type="number"
                  min={0}
                  value={quotas.monthlyAiCredits}
                  onChange={(e) =>
                    setQuotas({
                      ...quotas,
                      monthlyAiCredits: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[#66615A] mb-1">
                  Monthly PDF Exports (-1 = Unlimited)
                </label>
                <input
                  type="number"
                  value={quotas.monthlyPdfExports}
                  onChange={(e) =>
                    setQuotas({ ...quotas, monthlyPdfExports: Number(e.target.value) })
                  }
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[#66615A] mb-1">Team Members</label>
                <input
                  type="number"
                  min={1}
                  value={quotas.maxTeamMembers}
                  onChange={(e) =>
                    setQuotas({
                      ...quotas,
                      maxTeamMembers: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                />
              </div>
            </div>
          </div>

          {/* Feature Flags Grid */}
          <div className="pt-6 border-t border-[#E8E0D6] space-y-4">
            <h3 className="font-serif text-xl text-[#292826]">Feature Access Overrides</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowDigitalPdfExport}
                  onChange={(e) => setAllowDigitalPdfExport(e.target.checked)}
                />
                <span>Allow Digital PDF Export</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={watermarkEnabled}
                  onChange={(e) => setWatermarkEnabled(e.target.checked)}
                />
                <span>Require LEQIR Watermark on Digital PDF</span>
              </label>
              {(
                [
                  ['highResPrintPdf300Dpi', '300 DPI High-Res Print PDF'],
                  ['premiumTemplates', 'Premium Templates'],
                  ['studioBranding', 'Studio Branding & PDF Colophon'],
                  ['commercialRights', 'Commercial Rights'],
                  ['clientPresentationMode', 'Client Presentation Mode'],
                  ['teamCollaboration', 'Team Collaboration'],
                  ['prioritySupport', 'Priority Support'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={features[key]}
                    onChange={(e) => setFeatures({ ...features, [key]: e.target.checked })}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Audit Note & Save */}
          <div className="pt-6 border-t border-[#E8E0D6] flex flex-col sm:flex-row gap-4 items-end">
            <div className="flex-1 w-full text-xs">
              <label className="block text-[#66615A] mb-1">
                Audit Reason for Entitlement Override *
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., VIP wedding studio temporary 25 GB storage boost"
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2.5 text-[#292826]"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleSaveOverride()}
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] disabled:opacity-50 cursor-pointer shrink-0"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Save Override</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
