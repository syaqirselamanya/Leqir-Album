import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crown,
  Loader2,
  Save,
  Shield,
} from 'lucide-react';
import type { PaymentGatewayStatus, SystemSettingsRecord } from '../../types/commerce';
import {
  fetchOwnerSettingsApi,
  ownerUpdateSettingsApi,
} from '../../services/commerceApiClient';
import { useCommerceStore } from '../../store/commerceStore';

export function OwnerSettingsPage() {
  const { fetchPublicCatalog } = useCommerceStore();
  const [settings, setSettings] = useState<SystemSettingsRecord | null>(null);
  const [gateways, setGateways] = useState<PaymentGatewayStatus[]>([]);
  const [ownerRegistry, setOwnerRegistry] = useState<{
    bootstrappedOwnerEmail: string;
    envOwnerEmailsConfigured: boolean;
    envOwnerUidsConfigured: boolean;
    trustedOwnerUidsCount: number;
    trustedAdminUidsCount: number;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchOwnerSettingsApi()
      .then((res) => {
        setSettings(res.settings);
        setGateways(res.gateways);
        setOwnerRegistry(res.ownerRegistry);
      })
      .catch((err) =>
        setBanner({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Unable to load Owner system settings.',
        })
      )
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await ownerUpdateSettingsApi({
        paymentGatewayMode: settings.paymentGatewayMode,
        checkoutEnabled: settings.paymentGatewayMode === 'hold' ? false : settings.checkoutEnabled,
        paymentHoldNotice: settings.paymentHoldNotice,
        allowInternalTestSubscriptions: settings.allowInternalTestSubscriptions,
        defaultWatermarkText: settings.defaultWatermarkText,
        maintenanceBanner: settings.maintenanceBanner,
        futureGatewayAdapter: settings.futureGatewayAdapter,
      });
      setSettings(res.settings);
      setGateways(res.gateways);
      await fetchPublicCatalog();
      setBanner({
        kind: 'success',
        text: `System settings saved (Payment Gateway Mode: ${res.settings.paymentGatewayMode.toUpperCase()}). Audit log updated.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save system settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="py-24 flex items-center justify-center gap-3 text-sm text-[#66615A]">
        <Loader2 className="w-5 h-5 animate-spin text-[#8B7355]" />
        <span>Loading Owner System Settings…</span>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#E8E0D6]">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8B7355] mb-1.5">
          Payment Gateway HOLD Mode · Global Controls · Trusted Owner Registry
        </p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">System Settings</h1>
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

      {/* Payment Gateway HOLD Mode Configuration */}
      <section className="bg-white border border-[#E8E0D6] p-6 md:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#E8E0D6] pb-4">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-[#8B7355] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-serif text-2xl text-[#292826]">
                Payment Gateway Integration Mode
              </h2>
              <p className="text-xs text-[#66615A] mt-0.5">
                Keep payment checkout cleanly ON HOLD without requiring ToyyibPay or Billplz
                credentials until you are ready to launch live billing.
              </p>
            </div>
          </div>
          <span
            className={`font-mono text-[11px] uppercase px-2.5 py-1 border shrink-0 ${
              settings.paymentGatewayMode === 'hold'
                ? 'bg-[#FAF6EE] border-[#8B7355] text-[#8B7355]'
                : 'bg-[#F4F8F4] border-[#2E6B47]/40 text-[#2E6B47]'
            }`}
          >
            {settings.paymentGatewayMode === 'hold' ? 'ON HOLD (DEFAULT)' : 'LIVE MODE'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label
            className={`p-4 border cursor-pointer ${
              settings.paymentGatewayMode === 'hold'
                ? 'border-[#292826] bg-[#FBF9F5]'
                : 'border-[#E8E0D6]'
            }`}
          >
            <div className="flex items-center gap-2 font-medium text-[#292826] mb-1">
              <input
                type="radio"
                name="gateway-mode"
                checked={settings.paymentGatewayMode === 'hold'}
                onChange={() =>
                  setSettings({
                    ...settings,
                    paymentGatewayMode: 'hold',
                    checkoutEnabled: false,
                  })
                }
              />
              <span>Payment Gateway HOLD Mode (Recommended)</span>
            </div>
            <p className="text-[#66615A] leading-relaxed pl-5">
              Disables live checkout cleanly (HTTP 503), requires zero gateway credentials, and
              keeps pricing, complimentary grants, internal TEST plans, and entitlement overrides
              100% active.
            </p>
          </label>

          <label
            className={`p-4 border cursor-pointer ${
              settings.paymentGatewayMode === 'live'
                ? 'border-[#292826] bg-[#FBF9F5]'
                : 'border-[#E8E0D6]'
            }`}
          >
            <div className="flex items-center gap-2 font-medium text-[#292826] mb-1">
              <input
                type="radio"
                name="gateway-mode"
                checked={settings.paymentGatewayMode === 'live'}
                onChange={() =>
                  setSettings({
                    ...settings,
                    paymentGatewayMode: 'live',
                    checkoutEnabled: true,
                  })
                }
              />
              <span>Live Payment Gateway Mode (Future Integration)</span>
            </div>
            <p className="text-[#66615A] leading-relaxed pl-5">
              Enables real checkout via configured ToyyibPay or Billplz server secrets. Requires
              server environment credentials before live bills can be issued.
            </p>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block text-[#66615A] mb-1">
              Planned Future Payment Gateway Adapter
            </label>
            <select
              value={settings.futureGatewayAdapter}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  futureGatewayAdapter: e.target.value as SystemSettingsRecord['futureGatewayAdapter'],
                })
              }
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-[#292826]"
            >
              <option value="unselected">Decide Later (On Hold)</option>
              <option value="toyyibpay">ToyyibPay (Malaysia FPX &amp; Cards)</option>
              <option value="billplz">Billplz (Malaysia FPX &amp; DuitNow)</option>
              <option value="stripe">Stripe Malaysia (Future Adapter)</option>
            </select>
          </div>
          <div>
            <label className="block text-[#66615A] mb-1">Default PDF Watermark Text</label>
            <input
              type="text"
              value={settings.defaultWatermarkText}
              onChange={(e) =>
                setSettings({ ...settings, defaultWatermarkText: e.target.value })
              }
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-[#292826]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[#66615A] mb-1">
              Customer-Facing Payment Hold Notice (Shown on Pricing &amp; Billing Pages)
            </label>
            <textarea
              rows={2}
              value={settings.paymentHoldNotice}
              onChange={(e) => setSettings({ ...settings, paymentHoldNotice: e.target.value })}
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-[#292826]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[#66615A] mb-1">
              Optional Global Studio Announcement Banner (Leave blank to hide)
            </label>
            <input
              type="text"
              value={settings.maintenanceBanner}
              onChange={(e) => setSettings({ ...settings, maintenanceBanner: e.target.value })}
              placeholder="e.g., Early access open — contact studio owner for complimentary activation."
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-[#292826]"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={settings.allowInternalTestSubscriptions}
            onChange={(e) =>
              setSettings({
                ...settings,
                allowInternalTestSubscriptions: e.target.checked,
              })
            }
          />
          <span>
            Allow Owner to grant clearly labelled internal <span className="font-mono">TEST</span>{' '}
            subscriptions (excluded from verified revenue)
          </span>
        </label>

        {/* Future Gateway Integration Readiness Summary */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          {gateways.map((gw) => (
            <div key={gw.id} className="p-4 border border-[#E8E0D6] bg-[#FBF9F5] text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-medium text-[#292826]">{gw.label}</span>
                <span className="font-mono text-[10px] uppercase text-[#8B7355]">
                  {gw.status === 'on_hold' ? 'ON HOLD' : gw.configured ? 'READY' : 'NOT CONFIGURED'}
                </span>
              </div>
              <p className="text-[#66615A]">{gw.setupInstructions}</p>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="inline-flex items-center gap-2 px-6 py-3 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] disabled:opacity-50 cursor-pointer"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>Save System Settings</span>
        </button>
      </section>

      {/* Trusted Server-Side Owner Registry Reference */}
      {ownerRegistry && (
        <section className="bg-white border border-[#E8E0D6] p-6 md:p-8 space-y-4 text-xs">
          <div className="flex items-center gap-2">
            <Crown className="w-4 h-4 text-[#8B7355]" />
            <h2 className="font-serif text-2xl text-[#292826]">
              Trusted Platform Owner Security Architecture
            </h2>
          </div>
          <p className="text-[#66615A] leading-relaxed">
            Platform Owner privileges are strictly isolated from ordinary Admin and customer
            accounts and can NEVER be self-assigned from the browser. Additional Owners can only be
            provisioned server-side via environment variables (<span className="font-mono">OWNER_EMAILS</span> /{' '}
            <span className="font-mono">OWNER_UIDS</span>) or Firebase Auth custom claims (
            <span className="font-mono">{'{ role: "owner" }'}</span>).
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div className="p-4 bg-[#FBF9F5] border border-[#E8E0D6]">
              <p className="text-[10px] uppercase tracking-[0.12em] text-[#66615A]">
                Bootstrapped Owner Email
              </p>
              <p className="font-mono text-[#292826] mt-1">{ownerRegistry.bootstrappedOwnerEmail}</p>
            </div>
            <div className="p-4 bg-[#FBF9F5] border border-[#E8E0D6]">
              <p className="text-[10px] uppercase tracking-[0.12em] text-[#66615A]">
                Server Env Overrides
              </p>
              <p className="font-mono text-[#292826] mt-1">
                OWNER_EMAILS: {ownerRegistry.envOwnerEmailsConfigured ? 'Set' : 'Default'} ·
                OWNER_UIDS: {ownerRegistry.envOwnerUidsConfigured ? 'Set' : 'None'}
              </p>
            </div>
            <div className="p-4 bg-[#FBF9F5] border border-[#E8E0D6] flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[0.12em] text-[#66615A]">
                  Delegated Ordinary Admins
                </p>
                <p className="font-mono text-[#292826] mt-1">
                  {ownerRegistry.trustedAdminUidsCount} assigned
                </p>
              </div>
              <Shield className="w-4 h-4 text-[#8B7355]" />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
