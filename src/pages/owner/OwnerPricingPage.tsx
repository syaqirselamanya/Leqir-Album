import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  History,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
} from 'lucide-react';
import type {
  PayPerExportProductConfig,
  PlanPriceVersionRecord,
  SubscriptionPlanConfig,
} from '../../types/commerce';
import {
  fetchOwnerPricingApi,
  ownerCreatePlanApi,
  ownerSaveProductApi,
  ownerUpdatePlanApi,
} from '../../services/commerceApiClient';
import {
  formatMalaysiaDateTime,
  formatMyr,
  formatStorageBytes,
  getEffectivePlanPriceSen,
} from '../../features/commerce/entitlementEngine';
import { useCommerceStore } from '../../store/commerceStore';

const BYTES_PER_MB = 1024 * 1024;

function createBlankPlanDraft(): SubscriptionPlanConfig {
  const nowIso = new Date().toISOString();
  return {
    id: '',
    name: '',
    tagline: '',
    audience: '',
    description: '',
    currency: 'MYR',
    monthlyPriceSen: 4900,
    annualPriceSen: 49000,
    promo: {
      enabled: false,
      label: 'Launch Promo',
      promoMonthlyPriceSen: 3900,
      promoAnnualPriceSen: 39000,
      startsAt: null,
      endsAt: null,
    },
    version: 1,
    effectiveFrom: nowIso,
    watermarkEnabled: false,
    allowDigitalPdfExport: true,
    isActive: true,
    isHighlighted: false,
    sortOrder: 5,
    quotas: {
      maxActiveProjects: 10,
      maxStorageBytes: 5 * 1024 * 1024 * 1024,
      maxStoredFiles: 2500,
      monthlyAiCredits: 60,
      monthlyPdfExports: 20,
      maxTeamMembers: 1,
    },
    features: {
      watermarkFreeDigitalPdf: true,
      highResPrintPdf300Dpi: true,
      premiumTemplates: true,
      commercialRights: false,
      studioBranding: false,
      clientPresentationMode: false,
      teamCollaboration: false,
      prioritySupport: false,
    },
    deliverables: [
      'Up to 10 active album projects',
      '5 GB original photo cloud storage',
      'Watermark-free digital & 300 DPI PDF exports',
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function OwnerPricingPage() {
  const { fetchPublicCatalog } = useCommerceStore();
  const [plans, setPlans] = useState<SubscriptionPlanConfig[]>([]);
  const [priceVersions, setPriceVersions] = useState<PlanPriceVersionRecord[]>([]);
  const [products, setProducts] = useState<PayPerExportProductConfig[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [draft, setDraft] = useState<SubscriptionPlanConfig | null>(null);
  const [deliverablesText, setDeliverablesText] = useState('');

  // Safe Price Versioning controls
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [applyToExisting, setApplyToExisting] = useState(false);
  const [changeNote, setChangeNote] = useState('');
  const [previewInterval, setPreviewInterval] = useState<'monthly' | 'annual'>('monthly');
  const [showVersionHistory, setShowVersionHistory] = useState(false);

  const [saving, setSaving] = useState(false);
  const [savingProductId, setSavingProductId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const selectPlanForEdit = (plan: SubscriptionPlanConfig) => {
    setIsCreatingNew(false);
    setSelectedPlanId(plan.id);
    setDraft({
      ...plan,
      promo: plan.promo
        ? { ...plan.promo }
        : {
            enabled: false,
            label: 'Limited Promo',
            promoMonthlyPriceSen: plan.monthlyPriceSen,
            promoAnnualPriceSen: plan.annualPriceSen,
            startsAt: null,
            endsAt: null,
          },
      quotas: { ...plan.quotas },
      features: { ...plan.features },
      deliverables: [...plan.deliverables],
    });
    setDeliverablesText(plan.deliverables.join('\n'));
    setEffectiveDate(new Date().toISOString().slice(0, 10));
    setApplyToExisting(false);
    setChangeNote('');
  };

  const load = async (keepPlanId?: string) => {
    setLoading(true);
    try {
      const res = await fetchOwnerPricingApi();
      setPlans(res.plans);
      setPriceVersions(res.priceVersions);
      setProducts(res.products);
      const target =
        (keepPlanId ? res.plans.find((p) => p.id === keepPlanId) : null) ??
        res.plans[0] ??
        null;
      if (target) {
        selectPlanForEdit(target);
      }
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load pricing configuration.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStartNewPlan = () => {
    setIsCreatingNew(true);
    setSelectedPlanId(null);
    const blank = createBlankPlanDraft();
    blank.sortOrder = plans.length + 1;
    setDraft(blank);
    setDeliverablesText(blank.deliverables.join('\n'));
    setEffectiveDate(new Date().toISOString().slice(0, 10));
    setApplyToExisting(false);
    setChangeNote('Initial release of new subscription plan');
    setBanner(null);
  };

  const handlePublishPlan = async () => {
    if (!draft) return;
    setSaving(true);
    setBanner(null);

    const parsedDeliverables = deliverablesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const planPayload: SubscriptionPlanConfig = {
      ...draft,
      deliverables: parsedDeliverables,
      promo: draft.promo?.enabled ? draft.promo : null,
      features: {
        ...draft.features,
        watermarkFreeDigitalPdf: !draft.watermarkEnabled,
      },
    };

    const effectiveFromIso = effectiveDate
      ? new Date(`${effectiveDate}T00:00:00.000Z`).toISOString()
      : new Date().toISOString();

    try {
      if (isCreatingNew) {
        const res = await ownerCreatePlanApi({
          plan: planPayload,
          effectiveFrom: effectiveFromIso,
          applyToExistingSubscribers: false,
          changeNote: changeNote.trim() || `Created plan "${planPayload.name}"`,
        });
        setPlans(res.plans);
        setPriceVersions(res.priceVersions);
        selectPlanForEdit(res.plan);
        await fetchPublicCatalog();
        setBanner({
          kind: 'success',
          text: `Created new plan "${res.plan.name}" (v${res.plan.version}). Live pricing updated immediately.`,
        });
      } else {
        const res = await ownerUpdatePlanApi({
          planId: planPayload.id,
          plan: planPayload,
          effectiveFrom: effectiveFromIso,
          applyToExistingSubscribers: applyToExisting,
          changeNote:
            changeNote.trim() || `Published v${(planPayload.version || 1) + 1} of ${planPayload.name}`,
        });
        setPlans(res.plans);
        setPriceVersions(res.priceVersions);
        selectPlanForEdit(res.plan);
        await fetchPublicCatalog();
        setBanner({
          kind: 'success',
          text: `Published "${res.plan.name}" v${res.plan.version} (${
            applyToExisting
              ? `explicitly migrated ${res.affectedExistingSubscribersCount} existing subscribers`
              : 'applied to new subscribers only — existing subscribers grandfathered'
          }).`,
        });
      }
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to publish subscription plan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProduct = async (product: PayPerExportProductConfig) => {
    setSavingProductId(product.id);
    setBanner(null);
    try {
      const res = await ownerSaveProductApi(product);
      setProducts(res.products);
      await fetchPublicCatalog();
      setBanner({
        kind: 'success',
        text: `Updated Pay-per-Export SKU "${res.product.name}" (${formatMyr(res.product.priceSen)}).`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save product.',
      });
    } finally {
      setSavingProductId(null);
    }
  };

  const previewPlan: SubscriptionPlanConfig | null = draft
    ? {
        ...draft,
        deliverables: deliverablesText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean),
        promo: draft.promo?.enabled ? draft.promo : null,
      }
    : null;

  const previewEffective = previewPlan
    ? getEffectivePlanPriceSen(previewPlan, previewInterval)
    : null;

  const selectedPlanVersions = selectedPlanId
    ? priceVersions.filter((v) => v.planId === selectedPlanId)
    : priceVersions;

  if (loading && !draft) {
    return (
      <div className="py-24 flex items-center justify-center gap-3 text-sm text-[#66615A]">
        <Loader2 className="w-5 h-5 animate-spin text-[#8B7355]" />
        <span>Loading Owner Pricing &amp; Plan Engine…</span>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="pb-6 border-b border-[#E8E0D6] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8B7355] mb-1.5">
            Dynamic Pricing · Safe Price Versioning · Live Preview
          </p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">Pricing &amp; Plans</h1>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowVersionHistory((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 border border-[#E8E0D6] bg-white text-xs text-[#292826] hover:border-[#292826] cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>Price Versions ({priceVersions.length})</span>
          </button>
          <button
            type="button"
            onClick={handleStartNewPlan}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create New Plan</span>
          </button>
        </div>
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

      {/* Plan Selector Strip */}
      <div className="flex flex-wrap gap-2.5">
        {plans.map((p) => {
          const active = !isCreatingNew && selectedPlanId === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPlanForEdit(p)}
              className={`px-4 py-2.5 border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[#292826] text-white border-[#292826]'
                  : 'bg-white text-[#292826] border-[#E8E0D6] hover:border-[#292826]'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium">{p.name}</span>
                <span className="font-mono text-[10px] opacity-70">v{p.version || 1}</span>
                {!p.isActive && (
                  <span className="font-mono text-[10px] uppercase text-[#8F352E] bg-[#FDF4F3] px-1">
                    Disabled
                  </span>
                )}
              </div>
              <p className="font-mono text-[11px] opacity-75 mt-0.5">
                {formatMyr(p.monthlyPriceSen)}/mo · {formatMyr(p.annualPriceSen)}/yr
              </p>
            </button>
          );
        })}
        {isCreatingNew && (
          <div className="px-4 py-2.5 border border-[#8B7355] bg-[#FAF6EE] text-[#292826]">
            <p className="text-xs font-medium">New Subscription Plan (Draft)</p>
            <p className="font-mono text-[11px] text-[#8B7355]">Unpublished</p>
          </div>
        )}
      </div>

      {/* Main Editor + Live Preview Grid */}
      {draft && previewPlan && previewEffective && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
          {/* Left: Full Plan Configurator (7 cols) */}
          <div className="xl:col-span-7 bg-white border border-[#E8E0D6] p-6 md:p-8 space-y-8">
            <div className="flex items-center justify-between border-b border-[#E8E0D6] pb-4">
              <div>
                <h2 className="font-serif text-2xl text-[#292826]">
                  {isCreatingNew ? 'Create Subscription Plan' : `Edit Plan: ${draft.name}`}
                </h2>
                <p className="text-xs text-[#66615A] mt-0.5">
                  All changes persist to the live database — zero hardcoded pricing in the frontend.
                </p>
              </div>
              {!isCreatingNew && (
                <span className="font-mono text-xs text-[#8B7355]">
                  Current Version: v{draft.version || 1}
                </span>
              )}
            </div>

            {/* Identity & Visibility */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-[#66615A] mb-1">
                  Plan ID (slug, lowercase) *
                </label>
                <input
                  type="text"
                  value={draft.id}
                  disabled={!isCreatingNew}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      id: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''),
                    })
                  }
                  placeholder="e.g., boutique_pro"
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono text-[#292826] disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[#66615A] mb-1">Display Name *</label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g., Boutique Studio"
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-[#292826]"
                />
              </div>
              <div>
                <label className="block text-[#66615A] mb-1">Target Audience Label</label>
                <input
                  type="text"
                  value={draft.audience}
                  onChange={(e) => setDraft({ ...draft, audience: e.target.value })}
                  placeholder="e.g., Wedding Photographers"
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-[#292826]"
                />
              </div>
              <div>
                <label className="block text-[#66615A] mb-1">Sort Order</label>
                <input
                  type="number"
                  min={0}
                  value={draft.sortOrder}
                  onChange={(e) =>
                    setDraft({ ...draft, sortOrder: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono text-[#292826]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[#66615A] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-[#292826]"
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.isActive}
                  onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
                />
                <span>Plan Enabled (Visible on Public Pricing Page)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.isHighlighted}
                  onChange={(e) => setDraft({ ...draft, isHighlighted: e.target.checked })}
                />
                <span>Highlight as Recommended Tier</span>
              </label>
            </div>

            {/* Pricing & Promotional Pricing */}
            <div className="pt-6 border-t border-[#E8E0D6] space-y-4">
              <h3 className="font-serif text-xl text-[#292826]">MYR Pricing &amp; Promotions</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-[#66615A] mb-1">Monthly Price (RM)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={(draft.monthlyPriceSen / 100).toFixed(2)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        monthlyPriceSen: Math.max(
                          0,
                          Math.round((parseFloat(e.target.value) || 0) * 100)
                        ),
                      })
                    }
                    className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[#66615A] mb-1">Annual Price (RM / year)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={(draft.annualPriceSen / 100).toFixed(2)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        annualPriceSen: Math.max(
                          0,
                          Math.round((parseFloat(e.target.value) || 0) * 100)
                        ),
                      })
                    }
                    className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="p-4 bg-[#FBF9F5] border border-[#E8E0D6] space-y-3 text-xs">
                <label className="flex items-center gap-2 font-medium text-[#292826] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.promo?.enabled)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        promo: {
                          enabled: e.target.checked,
                          label: draft.promo?.label || 'Limited Promo',
                          promoMonthlyPriceSen:
                            draft.promo?.promoMonthlyPriceSen ?? draft.monthlyPriceSen,
                          promoAnnualPriceSen:
                            draft.promo?.promoAnnualPriceSen ?? draft.annualPriceSen,
                          startsAt: draft.promo?.startsAt ?? null,
                          endsAt: draft.promo?.endsAt ?? null,
                        },
                      })
                    }
                  />
                  <span>Enable Promotional Pricing</span>
                </label>

                {draft.promo?.enabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block text-[#66615A] mb-1">Promo Label</label>
                      <input
                        type="text"
                        value={draft.promo.label}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            promo: { ...draft.promo!, label: e.target.value },
                          })
                        }
                        className="w-full bg-white border border-[#E8E0D6] px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[#66615A] mb-1">Promo Monthly (RM)</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={(draft.promo.promoMonthlyPriceSen / 100).toFixed(2)}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            promo: {
                              ...draft.promo!,
                              promoMonthlyPriceSen: Math.max(
                                0,
                                Math.round((parseFloat(e.target.value) || 0) * 100)
                              ),
                            },
                          })
                        }
                        className="w-full bg-white border border-[#E8E0D6] px-2.5 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[#66615A] mb-1">Promo Annual (RM)</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={(draft.promo.promoAnnualPriceSen / 100).toFixed(2)}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            promo: {
                              ...draft.promo!,
                              promoAnnualPriceSen: Math.max(
                                0,
                                Math.round((parseFloat(e.target.value) || 0) * 100)
                              ),
                            },
                          })
                        }
                        className="w-full bg-white border border-[#E8E0D6] px-2.5 py-1.5 font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Quotas */}
            <div className="pt-6 border-t border-[#E8E0D6] space-y-4">
              <div>
                <h3 className="font-serif text-xl text-[#292826]">Usage Limits &amp; Quotas</h3>
                <p className="text-[11px] text-[#66615A]">
                  Enter <span className="font-mono">-1</span> for Unlimited projects, files, or PDF
                  exports.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block text-[#66615A] mb-1">Max Active Projects</label>
                  <input
                    type="number"
                    value={draft.quotas.maxActiveProjects}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        quotas: { ...draft.quotas, maxActiveProjects: Number(e.target.value) },
                      })
                    }
                    className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[#66615A] mb-1">Storage Limit (MB)</label>
                  <input
                    type="number"
                    min={10}
                    value={Math.round(draft.quotas.maxStorageBytes / BYTES_PER_MB)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        quotas: {
                          ...draft.quotas,
                          maxStorageBytes: Math.max(10, Number(e.target.value) || 10) * BYTES_PER_MB,
                        },
                      })
                    }
                    className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[#66615A] mb-1">Max Stored Files</label>
                  <input
                    type="number"
                    value={draft.quotas.maxStoredFiles}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        quotas: { ...draft.quotas, maxStoredFiles: Number(e.target.value) },
                      })
                    }
                    className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[#66615A] mb-1">Monthly AI Credits</label>
                  <input
                    type="number"
                    min={0}
                    value={draft.quotas.monthlyAiCredits}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        quotas: {
                          ...draft.quotas,
                          monthlyAiCredits: Math.max(0, Number(e.target.value) || 0),
                        },
                      })
                    }
                    className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[#66615A] mb-1">Monthly PDF Exports</label>
                  <input
                    type="number"
                    value={draft.quotas.monthlyPdfExports}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        quotas: { ...draft.quotas, monthlyPdfExports: Number(e.target.value) },
                      })
                    }
                    className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[#66615A] mb-1">Team Seats</label>
                  <input
                    type="number"
                    min={1}
                    value={draft.quotas.maxTeamMembers}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        quotas: {
                          ...draft.quotas,
                          maxTeamMembers: Math.max(1, Number(e.target.value) || 1),
                        },
                      })
                    }
                    className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Feature Access Flags */}
            <div className="pt-6 border-t border-[#E8E0D6] space-y-4">
              <h3 className="font-serif text-xl text-[#292826]">
                Feature Access, Watermark &amp; Studio Branding
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.allowDigitalPdfExport}
                    onChange={(e) =>
                      setDraft({ ...draft, allowDigitalPdfExport: e.target.checked })
                    }
                  />
                  <span>Allow Digital PDF Export</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.watermarkEnabled}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        watermarkEnabled: e.target.checked,
                        features: {
                          ...draft.features,
                          watermarkFreeDigitalPdf: !e.target.checked,
                        },
                      })
                    }
                  />
                  <span>Apply LEQIR Watermark to Digital Exports</span>
                </label>
                {(
                  [
                    ['highResPrintPdf300Dpi', '300 DPI High-Res Print PDF Export'],
                    ['premiumTemplates', 'Premium Template Collection'],
                    ['studioBranding', 'Studio Branding & PDF Colophon'],
                    ['commercialRights', 'Commercial Client Publishing Rights'],
                    ['clientPresentationMode', 'Client Presentation Mode'],
                    ['teamCollaboration', 'Multi-Seat Team Collaboration'],
                    ['prioritySupport', 'Priority Support'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.features[key]}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          features: { ...draft.features, [key]: e.target.checked },
                        })
                      }
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Deliverables */}
            <div className="pt-6 border-t border-[#E8E0D6] space-y-2 text-xs">
              <label className="block font-serif text-xl text-[#292826]">
                Public Feature Bullet List (one per line)
              </label>
              <textarea
                rows={4}
                value={deliverablesText}
                onChange={(e) => setDeliverablesText(e.target.value)}
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 text-[#292826]"
              />
            </div>

            {/* Safe Price Versioning Controls */}
            <div className="pt-6 border-t border-[#E8E0D6] space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#8B7355]" />
                <h3 className="font-serif text-xl text-[#292826]">
                  Safe Price Versioning &amp; Publishing
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-[#66615A] mb-1">Effective Date</label>
                  <input
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[#66615A] mb-1">Audit Change Note</label>
                  <input
                    type="text"
                    value={changeNote}
                    onChange={(e) => setChangeNote(e.target.value)}
                    placeholder="e.g., Adjusted Studio monthly quota for 2026"
                    className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2"
                  />
                </div>
              </div>

              {!isCreatingNew && (
                <div className="p-4 bg-[#FBF9F5] border border-[#E8E0D6] space-y-2.5 text-xs">
                  <p className="font-medium text-[#292826]">Existing Subscribers Policy</p>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="version-policy"
                      checked={!applyToExisting}
                      onChange={() => setApplyToExisting(false)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="text-[#292826]">
                        New subscribers only (Recommended — Grandfather existing subscribers)
                      </strong>
                      <span className="block text-[#66615A] mt-0.5">
                        Existing customers keep their historical agreed price &amp; version
                        snapshot untouched.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="version-policy"
                      checked={applyToExisting}
                      onChange={() => setApplyToExisting(true)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="text-[#292826]">
                        Explicitly migrate existing subscribers on this plan
                      </strong>
                      <span className="block text-[#66615A] mt-0.5">
                        Updates active subscribers on "{draft.name}" to v{(draft.version || 1) + 1},
                        records migration history, and sends an in-app notice.
                      </span>
                    </span>
                  </label>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handlePublishPlan()}
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#292826] text-white text-xs tracking-[0.04em] hover:bg-[#3f3d3a] disabled:opacity-50 cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>
                  {isCreatingNew
                    ? 'Publish New Plan'
                    : `Publish Plan Version v${(draft.version || 1) + 1}`}
                </span>
              </button>
            </div>
          </div>

          {/* Right: Live Public Plan Card Preview (5 cols) */}
          <div className="xl:col-span-5 space-y-5 xl:sticky xl:top-6">
            <div className="bg-white border border-[#E8E0D6] p-6 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#8B7355]" />
                  <h2 className="font-serif text-xl text-[#292826]">Live Plan Preview</h2>
                </div>
                <div className="inline-flex border border-[#E8E0D6] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPreviewInterval('monthly')}
                    className={`px-2.5 py-1 cursor-pointer ${
                      previewInterval === 'monthly' ? 'bg-[#292826] text-white' : 'text-[#66615A]'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewInterval('annual')}
                    className={`px-2.5 py-1 cursor-pointer ${
                      previewInterval === 'annual' ? 'bg-[#292826] text-white' : 'text-[#66615A]'
                    }`}
                  >
                    Annual
                  </button>
                </div>
              </div>

              <div
                className={`border p-6 ${
                  previewPlan.isHighlighted
                    ? 'bg-[#292826] text-white border-[#292826]'
                    : 'bg-[#FBF9F5] text-[#292826] border-[#E8E0D6]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs opacity-75">{previewPlan.audience || 'Audience Label'}</p>
                  {previewEffective.isPromoActive && previewEffective.promoLabel && (
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B7355]">
                      {previewEffective.promoLabel}
                    </span>
                  )}
                </div>
                <h3 className="font-serif text-3xl mb-2">{previewPlan.name || 'Untitled Plan'}</h3>
                <p className="text-xs opacity-80 leading-relaxed mb-5">
                  {previewPlan.description || 'Plan description preview appears here.'}
                </p>

                <div className="pb-5 mb-5 border-b border-current/15">
                  {previewEffective.isPromoActive &&
                    previewEffective.standardPriceSen > previewEffective.activePriceSen && (
                      <p className="font-mono text-xs line-through opacity-60 tabular-nums">
                        {formatMyr(
                          previewInterval === 'annual'
                            ? Math.round(previewEffective.standardPriceSen / 12)
                            : previewEffective.standardPriceSen
                        )}{' '}
                        / month
                      </p>
                    )}
                  <p className="font-mono text-3xl tabular-nums">
                    {previewEffective.activePriceSen === 0
                      ? 'RM 0'
                      : formatMyr(
                          previewInterval === 'annual'
                            ? Math.round(previewEffective.activePriceSen / 12)
                            : previewEffective.activePriceSen
                        )}
                    {previewEffective.activePriceSen > 0 && (
                      <span className="text-xs font-sans opacity-75 ml-1">/ month</span>
                    )}
                  </p>
                  <p className="font-mono text-[11px] opacity-70 mt-1">
                    {previewInterval === 'annual' && previewEffective.activePriceSen > 0
                      ? `Billed ${formatMyr(previewEffective.activePriceSen)} annually`
                      : previewPlan.watermarkEnabled
                      ? 'Includes subtle LEQIR watermark'
                      : 'Watermark-free publishing'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 pb-4 mb-4 border-b border-current/15 text-xs">
                  <div>
                    <span className="block text-[10px] uppercase opacity-65">Projects</span>
                    <span className="font-mono">
                      {previewPlan.quotas.maxActiveProjects === -1
                        ? 'Unlimited'
                        : previewPlan.quotas.maxActiveProjects}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase opacity-65">Storage</span>
                    <span className="font-mono">
                      {formatStorageBytes(previewPlan.quotas.maxStorageBytes)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase opacity-65">AI Credits</span>
                    <span className="font-mono">{previewPlan.quotas.monthlyAiCredits}/mo</span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase opacity-65">PDF Exports</span>
                    <span className="font-mono">
                      {previewPlan.quotas.monthlyPdfExports === -1
                        ? 'Unlimited'
                        : `${previewPlan.quotas.monthlyPdfExports}/mo`}
                    </span>
                  </div>
                </div>

                <ul className="space-y-2">
                  {previewPlan.deliverables.map((d, i) => (
                    <li key={`${d}_${i}`} className="flex items-start gap-2 text-xs">
                      <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{d}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Historical Price Version Log */}
      {showVersionHistory && (
        <section className="bg-white border border-[#E8E0D6] p-6">
          <h2 className="font-serif text-2xl text-[#292826] mb-1">
            Immutable Price Version History
          </h2>
          <p className="text-xs text-[#66615A] mb-4">
            Every published plan update creates an immutable snapshot to protect historical customer
            agreements.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E8E0D6] text-[11px] text-[#66615A]">
                  <th className="py-2.5 pr-4 font-medium">Plan &amp; Ver.</th>
                  <th className="py-2.5 px-3 font-medium">Monthly / Annual</th>
                  <th className="py-2.5 px-3 font-medium">Effective Date</th>
                  <th className="py-2.5 px-3 font-medium">Rollout Policy</th>
                  <th className="py-2.5 px-3 font-medium">Change Note</th>
                  <th className="py-2.5 pl-3 font-medium">Published By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E0D6]">
                {selectedPlanVersions.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2.5 pr-4 font-medium text-[#292826]">
                      {v.planName} <span className="font-mono text-[#8B7355]">v{v.version}</span>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">
                      {formatMyr(v.monthlyPriceSen)} / {formatMyr(v.annualPriceSen)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#66615A]">
                      {v.effectiveFrom.slice(0, 10)}
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">
                      {v.applyToExistingSubscribers
                        ? `Migrated ${v.affectedExistingSubscribersCount} existing`
                        : 'New subscribers only'}
                    </td>
                    <td className="py-2.5 px-3 text-[#66615A]">{v.changeNote}</td>
                    <td className="py-2.5 pl-3 text-[11px] text-[#66615A]">
                      {v.changedByEmail} · {formatMalaysiaDateTime(v.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Pay-per-Export SKU Configuration */}
      <section className="bg-white border border-[#E8E0D6] p-6 space-y-5">
        <div>
          <h2 className="font-serif text-2xl text-[#292826]">
            Pay-per-Export &amp; One-Time Add-On SKUs
          </h2>
          <p className="text-xs text-[#66615A]">
            Adjust one-time MYR pricing and grant quantities without modifying code.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {products.map((prod) => (
            <div key={prod.id} className="border border-[#E8E0D6] p-4 bg-[#FBF9F5] space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#292826]">{prod.name}</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prod.isActive}
                    onChange={(e) =>
                      setProducts((prev) =>
                        prev.map((p) =>
                          p.id === prod.id ? { ...p, isActive: e.target.checked } : p
                        )
                      )
                    }
                  />
                  <span className="text-[11px]">Active</span>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#66615A] mb-1">Price (RM)</label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    value={(prod.priceSen / 100).toFixed(2)}
                    onChange={(e) =>
                      setProducts((prev) =>
                        prev.map((p) =>
                          p.id === prod.id
                            ? {
                                ...p,
                                priceSen: Math.max(
                                  100,
                                  Math.round((parseFloat(e.target.value) || 1) * 100)
                                ),
                              }
                            : p
                        )
                      )
                    }
                    className="w-full bg-white border border-[#E8E0D6] px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#66615A] mb-1">Grant Qty</label>
                  <input
                    type="number"
                    min={1}
                    value={prod.grantQuantity}
                    onChange={(e) =>
                      setProducts((prev) =>
                        prev.map((p) =>
                          p.id === prod.id
                            ? { ...p, grantQuantity: Math.max(1, Number(e.target.value) || 1) }
                            : p
                        )
                      )
                    }
                    className="w-full bg-white border border-[#E8E0D6] px-2.5 py-1.5 font-mono"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveProduct(prod)}
                disabled={savingProductId === prod.id}
                className="w-full py-2 border border-[#292826] text-[#292826] hover:bg-[#292826] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {savingProductId === prod.id ? 'Saving…' : 'Save SKU'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
