import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import type { PayPerExportProductConfig, SubscriptionPlanConfig } from '../../types/commerce';
import {
  adminSavePlanApi,
  adminSaveProductApi,
  fetchAdminPlansAndProductsApi,
} from '../../services/commerceApiClient';
import { rmToSen, senToRm } from '../../features/commerce/paymentSignatures';

const MB = 1024 * 1024;
const GB = 1024 * MB;

export function AdminPlansPage() {
  const [plans, setPlans] = useState<SubscriptionPlanConfig[]>([]);
  const [products, setProducts] = useState<PayPerExportProductConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminPlansAndProductsApi();
      setPlans(data.plans);
      setProducts(data.products);
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load plan catalog.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const updateLocalPlan = (
    planId: string,
    updater: (plan: SubscriptionPlanConfig) => SubscriptionPlanConfig
  ) => {
    setPlans((prev) => prev.map((p) => (p.id === planId ? updater(p) : p)));
  };

  const updateLocalProduct = (
    productId: string,
    updater: (product: PayPerExportProductConfig) => PayPerExportProductConfig
  ) => {
    setProducts((prev) => prev.map((p) => (p.id === productId ? updater(p) : p)));
  };

  const handleSavePlan = async (plan: SubscriptionPlanConfig) => {
    setSavingId(plan.id);
    setMessage(null);
    try {
      await adminSavePlanApi(plan);
      setMessage({
        kind: 'success',
        text: `Saved "${plan.name}" plan configuration. Live pricing and quotas updated immediately.`,
      });
      await loadAll();
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save plan.',
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveProduct = async (product: PayPerExportProductConfig) => {
    setSavingId(product.id);
    setMessage(null);
    try {
      await adminSaveProductApi(product);
      setMessage({
        kind: 'success',
        text: `Saved Pay-per-Export product "${product.name}".`,
      });
      await loadAll();
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save product.',
      });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-12">
      <div className="pb-8 border-b border-[#E8E0D6]">
        <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">
          Live Commercial Configuration · MYR
        </p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">
          Subscription Plans & Pay-per-Export Pricing
        </h1>
        <p className="text-xs text-[#66615A] mt-2 max-w-2xl">
          Every plan price, quota limit, feature toggle, and one-time export pass is configured
          server-side here and immediately enforced on checkout, PDF exports, and AI Assistant
          calls.
        </p>
      </div>

      {message && (
        <div
          role="alert"
          className={`p-4 border text-xs flex items-center gap-2 ${
            message.kind === 'success'
              ? 'bg-[#F4F8F4] border-[#2E6B47]/40 text-[#2E6B47]'
              : 'bg-[#FDF4F3] border-[#8F352E]/40 text-[#8F352E]'
          }`}
        >
          {message.kind === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#66615A]">Loading plans and products…</p>
      ) : (
        <>
          {/* Subscription Plans */}
          <section className="space-y-6">
            <h2 className="font-serif text-2xl text-[#292826]">Subscription Plans</h2>
            <div className="space-y-6">
              {plans.map((plan) => (
                <div key={plan.id} className="bg-white border border-[#E8E0D6] p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E8E0D6]">
                    <div>
                      <p className="font-mono text-[11px] uppercase text-[#66615A]">ID: {plan.id}</p>
                      <h3 className="font-serif text-2xl text-[#292826]">{plan.name}</h3>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={plan.isActive}
                          onChange={(e) =>
                            updateLocalPlan(plan.id, (p) => ({ ...p, isActive: e.target.checked }))
                          }
                        />
                        <span>Active</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={plan.isHighlighted}
                          onChange={(e) =>
                            updateLocalPlan(plan.id, (p) => ({
                              ...p,
                              isHighlighted: e.target.checked,
                            }))
                          }
                        />
                        <span>Recommended</span>
                      </label>
                      <button
                        type="button"
                        disabled={savingId === plan.id}
                        onClick={() => void handleSavePlan(plan)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] disabled:opacity-50 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingId === plan.id ? 'Saving…' : 'Save Plan'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Pricing & Quotas Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs">
                    <div>
                      <label className="block text-[#66615A] mb-1">Monthly (RM)</label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={senToRm(plan.monthlyPriceSen)}
                        onChange={(e) =>
                          updateLocalPlan(plan.id, (p) => ({
                            ...p,
                            monthlyPriceSen: rmToSen(parseFloat(e.target.value) || 0),
                          }))
                        }
                        className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 font-mono text-[#292826]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#66615A] mb-1">Annual (RM)</label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={senToRm(plan.annualPriceSen)}
                        onChange={(e) =>
                          updateLocalPlan(plan.id, (p) => ({
                            ...p,
                            annualPriceSen: rmToSen(parseFloat(e.target.value) || 0),
                          }))
                        }
                        className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 font-mono text-[#292826]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#66615A] mb-1">Max Projects (-1=∞)</label>
                      <input
                        type="number"
                        min={-1}
                        value={plan.quotas.maxActiveProjects}
                        onChange={(e) =>
                          updateLocalPlan(plan.id, (p) => ({
                            ...p,
                            quotas: {
                              ...p.quotas,
                              maxActiveProjects: parseInt(e.target.value, 10) || 0,
                            },
                          }))
                        }
                        className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 font-mono text-[#292826]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#66615A] mb-1">Storage (GB)</label>
                      <input
                        type="number"
                        min={0.1}
                        step={0.5}
                        value={Number((plan.quotas.maxStorageBytes / GB).toFixed(2))}
                        onChange={(e) =>
                          updateLocalPlan(plan.id, (p) => ({
                            ...p,
                            quotas: {
                              ...p.quotas,
                              maxStorageBytes: Math.round((parseFloat(e.target.value) || 0.5) * GB),
                            },
                          }))
                        }
                        className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 font-mono text-[#292826]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#66615A] mb-1">Monthly AI Credits</label>
                      <input
                        type="number"
                        min={0}
                        value={plan.quotas.monthlyAiCredits}
                        onChange={(e) =>
                          updateLocalPlan(plan.id, (p) => ({
                            ...p,
                            quotas: {
                              ...p.quotas,
                              monthlyAiCredits: parseInt(e.target.value, 10) || 0,
                            },
                          }))
                        }
                        className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 font-mono text-[#292826]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#66615A] mb-1">Monthly PDFs (-1=∞)</label>
                      <input
                        type="number"
                        min={-1}
                        value={plan.quotas.monthlyPdfExports}
                        onChange={(e) =>
                          updateLocalPlan(plan.id, (p) => ({
                            ...p,
                            quotas: {
                              ...p.quotas,
                              monthlyPdfExports: parseInt(e.target.value, 10) || 0,
                            },
                          }))
                        }
                        className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 font-mono text-[#292826]"
                      />
                    </div>
                  </div>

                  {/* Feature Flags */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#E8E0D6] text-xs">
                    {(
                      [
                        ['watermarkFreeDigitalPdf', 'Watermark-Free Digital PDF'],
                        ['highResPrintPdf300Dpi', '300 DPI Print PDF'],
                        ['premiumTemplates', 'Premium Templates'],
                        ['commercialRights', 'Commercial Rights'],
                        ['studioBranding', 'Studio PDF Branding'],
                        ['clientPresentationMode', 'Client Presentation'],
                        ['teamCollaboration', 'Team Collaboration'],
                        ['prioritySupport', 'Priority Support'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={plan.features[key]}
                          onChange={(e) =>
                            updateLocalPlan(plan.id, (p) => ({
                              ...p,
                              features: { ...p.features, [key]: e.target.checked },
                            }))
                          }
                        />
                        <span className="text-[#292826]">{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Pay-per-Export Products */}
          <section className="space-y-4">
            <h2 className="font-serif text-2xl text-[#292826]">Pay-per-Export & Add-On Products</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {products.map((prod) => (
                <div key={prod.id} className="bg-white border border-[#E8E0D6] p-5 space-y-4 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[10px] uppercase text-[#66615A]">{prod.type}</p>
                      <h3 className="font-serif text-xl text-[#292826]">{prod.name}</h3>
                    </div>
                    <button
                      type="button"
                      disabled={savingId === prod.id}
                      onClick={() => void handleSaveProduct(prod)}
                      className="px-3.5 py-1.5 bg-[#292826] text-white text-xs cursor-pointer disabled:opacity-50"
                    >
                      {savingId === prod.id ? 'Saving…' : 'Save'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[#66615A] mb-1">Price (RM)</label>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={senToRm(prod.priceSen)}
                        onChange={(e) =>
                          updateLocalProduct(prod.id, (p) => ({
                            ...p,
                            priceSen: rmToSen(parseFloat(e.target.value) || 1),
                          }))
                        }
                        className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 font-mono text-[#292826]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#66615A] mb-1">
                        {prod.type === 'storage_addon' ? 'Storage Grant (GB)' : 'Grant Quantity'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={
                          prod.type === 'storage_addon'
                            ? Math.max(1, Math.round(prod.grantQuantity / GB))
                            : prod.grantQuantity
                        }
                        onChange={(e) =>
                          updateLocalProduct(prod.id, (p) => ({
                            ...p,
                            grantQuantity:
                              p.type === 'storage_addon'
                                ? Math.max(1, parseInt(e.target.value, 10) || 1) * GB
                                : Math.max(1, parseInt(e.target.value, 10) || 1),
                          }))
                        }
                        className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-2.5 py-2 font-mono text-[#292826]"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prod.isActive}
                      onChange={(e) =>
                        updateLocalProduct(prod.id, (p) => ({ ...p, isActive: e.target.checked }))
                      }
                    />
                    <span className="text-[#292826]">Visible & purchasable in Billing Store</span>
                  </label>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
