import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Eye, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  createAlbumProject,
  listUserCustomTemplates,
  listUserProjects,
} from '../../services/firestoreService';
import {
  authorizeProjectCreationOnServer,
  CommerceApiError,
} from '../../services/commerceApiClient';
import { useCommerceStore } from '../../store/commerceStore';
import {
  ALBUM_CATEGORIES,
  type AlbumCategory,
  type AlbumDimensionPreset,
  type CustomTemplateRecord,
  type DesignMethod,
  type MeasurementUnit,
} from '../../types/album';
import {
  computeSpreadGeometry,
  DIMENSION_PRESETS,
  inchesToMm,
  inferOrientation,
  mmToInches,
} from '../../utils/albumGeometry';
import { validateAlbumWizardDraft, type AlbumWizardDraft } from '../../utils/validation';
import {
  EDITORIAL_TEMPLATES,
  getEditorialTemplateById,
} from '../../features/templates/templateCatalog';
import {
  assessTemplateCompatibility,
  parsePersonalTemplatePayload,
} from '../../features/templates/templateEngine';
import { TemplatePageRenderer } from '../../components/templates/TemplatePageRenderer';
import { TemplatePreviewModal } from '../../components/templates/TemplatePreviewModal';
import type { EditorialTemplate } from '../../types/template';

const STEPS = [
  { id: 1, title: 'Album Details' },
  { id: 2, title: 'Physical Dimensions' },
  { id: 3, title: 'Design Method' },
  { id: 4, title: 'Review & Open' },
] as const;

export function CreateAlbumPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const preselectedCategory = searchParams.get('category') as AlbumCategory | null;
  const preselectedTemplateId = searchParams.get('template') || '';
  const preselectedPersonalId = searchParams.get('personalTemplate') || '';
  const preselectedTemplate = getEditorialTemplateById(preselectedTemplateId);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [personalTemplates, setPersonalTemplates] = useState<CustomTemplateRecord[]>([]);
  const [templateSourceTab, setTemplateSourceTab] = useState<'starter' | 'personal'>(
    preselectedPersonalId ? 'personal' : 'starter'
  );
  const [selectedPersonalId, setSelectedPersonalId] = useState<string>(preselectedPersonalId);
  const [previewModalTpl, setPreviewModalTpl] = useState<EditorialTemplate | null>(null);

  const [draft, setDraft] = useState<AlbumWizardDraft>(() => {
    const preset: AlbumDimensionPreset = preselectedTemplate?.recommendedPreset ?? 'square-12x12';
    const presetConfig = DIMENSION_PRESETS.find((p) => p.id === preset) ?? DIMENSION_PRESETS[0];
    return {
      title: '',
      category:
        preselectedCategory && ALBUM_CATEGORIES.includes(preselectedCategory)
          ? preselectedCategory
          : preselectedTemplate?.category ?? 'Wedding',
      preset,
      widthIn: presetConfig.widthIn,
      heightIn: presetConfig.heightIn,
      unit: profile?.defaultUnit ?? 'in',
      bleedIn: profile?.defaultBleedIn ?? 0.125,
      safeMarginIn: 0.375,
      targetDpi: 300,
      pageCount: preselectedTemplate?.defaultPageCount ?? 24,
      designMethod: 'template',
      templateId: preselectedTemplate?.id ?? EDITORIAL_TEMPLATES[0].id,
    };
  });

  useEffect(() => {
    if (!user) return;
    listUserCustomTemplates(user.uid)
      .then((list) => {
        setPersonalTemplates(list);
        if (preselectedPersonalId) {
          const found = list.find((t) => t.id === preselectedPersonalId);
          if (found) {
            setSelectedPersonalId(found.id);
            setTemplateSourceTab('personal');
            setDraft((d) => ({
              ...d,
              designMethod: 'template',
              templateId: found.id,
              category: found.category,
            }));
          }
        }
      })
      .catch(() => {
        // Optional personal templates
      });
  }, [user, preselectedPersonalId]);

  const targetDimensions = useMemo(
    () => ({
      preset: draft.preset,
      widthIn: draft.widthIn,
      heightIn: draft.heightIn,
      orientation: inferOrientation(draft.widthIn, draft.heightIn),
      unit: draft.unit,
      bleedIn: draft.bleedIn,
      safeMarginIn: draft.safeMarginIn,
      targetDpi: draft.targetDpi,
    }),
    [draft]
  );

  const spreadGeometry = useMemo(
    () => computeSpreadGeometry(targetDimensions),
    [targetDimensions]
  );

  const selectedStarterTemplate = getEditorialTemplateById(draft.templateId);
  const selectedPersonalTemplate = personalTemplates.find((t) => t.id === selectedPersonalId);

  const activeCompatibility = useMemo(() => {
    if (draft.designMethod !== 'template') return null;
    if (templateSourceTab === 'personal' && selectedPersonalTemplate) {
      return assessTemplateCompatibility(selectedPersonalTemplate.orientation, targetDimensions);
    }
    if (selectedStarterTemplate) {
      return assessTemplateCompatibility(selectedStarterTemplate.orientation, targetDimensions);
    }
    return null;
  }, [draft.designMethod, templateSourceTab, selectedPersonalTemplate, selectedStarterTemplate, targetDimensions]);

  const selectPreset = (presetId: AlbumDimensionPreset) => {
    if (presetId === 'custom') {
      setDraft((d) => ({ ...d, preset: 'custom' }));
      return;
    }
    const found = DIMENSION_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setDraft((d) => ({
      ...d,
      preset: found.id,
      widthIn: found.widthIn,
      heightIn: found.heightIn,
    }));
  };

  const handleDimensionInput = (axis: 'widthIn' | 'heightIn', raw: string) => {
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) return;
    const valInInches = draft.unit === 'mm' ? mmToInches(parsed) : parsed;
    setDraft((d) => ({
      ...d,
      preset: 'custom',
      [axis]: valInInches,
    }));
  };

  const validateCurrentStep = (): boolean => {
    const full = validateAlbumWizardDraft(draft);
    if (step === 1) {
      const relevant: Record<string, string> = {};
      if (full.errors.title) relevant.title = full.errors.title;
      if (full.errors.category) relevant.category = full.errors.category;
      if (full.errors.pageCount) relevant.pageCount = full.errors.pageCount;
      setFieldErrors(relevant);
      return Object.keys(relevant).length === 0;
    }
    if (step === 2) {
      const relevant: Record<string, string> = {};
      if (full.errors.widthIn) relevant.widthIn = full.errors.widthIn;
      if (full.errors.heightIn) relevant.heightIn = full.errors.heightIn;
      if (full.errors.bleedIn) relevant.bleedIn = full.errors.bleedIn;
      if (full.errors.safeMarginIn) relevant.safeMarginIn = full.errors.safeMarginIn;
      setFieldErrors(relevant);
      return Object.keys(relevant).length === 0;
    }
    if (step === 3) {
      const relevant: Record<string, string> = {};
      if (full.errors.templateId) relevant.templateId = full.errors.templateId;
      setFieldErrors(relevant);
      return Object.keys(relevant).length === 0;
    }
    setFieldErrors(full.errors);
    return full.valid;
  };

  const handleNext = () => {
    if (!validateCurrentStep()) return;
    setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s));
  };

  const handleCreate = async () => {
    if (!user) return;
    const result = validateAlbumWizardDraft(draft);
    if (!result.valid) {
      setFieldErrors(result.errors);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    setQuotaBlocked(false);
    try {
      // Server-side quota enforcement before creating a new album project
      const existingProjects = await listUserProjects(user.uid);
      const activeCount = existingProjects.filter((p) => p.status !== 'archived').length;
      try {
        await authorizeProjectCreationOnServer(activeCount);
      } catch (quotaErr) {
        if (quotaErr instanceof CommerceApiError) {
          setQuotaBlocked(true);
          setSubmitError(quotaErr.message);
          return;
        }
        throw quotaErr;
      }

      const personalPayload =
        draft.designMethod === 'template' && templateSourceTab === 'personal' && selectedPersonalTemplate
          ? parsePersonalTemplatePayload(selectedPersonalTemplate.pagesJson)
          : null;

      const created = await createAlbumProject(user.uid, draft, {
        personalTemplate: personalPayload,
      });
      void useCommerceStore.getState().syncUsage({ activeProjectsCount: activeCount + 1 });
      navigate(`/editor/${created.id}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to create album project.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayWidth =
    draft.unit === 'mm' ? Math.round(inchesToMm(draft.widthIn)) : Number(draft.widthIn.toFixed(2));
  const displayHeight =
    draft.unit === 'mm'
      ? Math.round(inchesToMm(draft.heightIn))
      : Number(draft.heightIn.toFixed(2));

  return (
    <div className="max-w-4xl">
      <div className="pb-8 mb-8 border-b border-[#E8E0D6]">
        <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">New Monograph</p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">Create New Album</h1>
      </div>

      {/* Stepper */}
      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-10">
        {STEPS.map((s) => {
          const isCurrent = s.id === step;
          const isDone = s.id < step;
          return (
            <li
              key={s.id}
              className={`border-t-2 pt-3 ${
                isCurrent
                  ? 'border-[#292826] text-[#292826]'
                  : isDone
                  ? 'border-[#A9A39B] text-[#292826]'
                  : 'border-[#E8E0D6] text-[#66615A]'
              }`}
            >
              <span className="font-mono text-xs block mb-0.5">0{s.id}</span>
              <span className="text-xs font-medium">{s.title}</span>
            </li>
          );
        })}
      </ol>

      {submitError && (
        <div role="alert" className="mb-6 p-4 bg-white border border-[#8F352E]/40 text-sm text-[#8F352E] flex flex-wrap items-center justify-between gap-4">
          <span>{submitError}</span>
          {quotaBlocked && (
            <Link
              to="/dashboard/billing"
              className="px-4 py-2 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] whitespace-nowrap"
            >
              Upgrade Plan
            </Link>
          )}
        </div>
      )}

      {/* STEP 1: Album Details */}
      {step === 1 && (
        <div className="bg-white border border-[#E8E0D6] p-8 space-y-8">
          <div>
            <label htmlFor="album-title" className="block text-sm font-medium text-[#292826] mb-2">
              Album Title
            </label>
            <input
              id="album-title"
              type="text"
              value={draft.title}
              maxLength={120}
              onChange={(e) => {
                setDraft((d) => ({ ...d, title: e.target.value }));
                if (fieldErrors.title) setFieldErrors((fe) => ({ ...fe, title: '' }));
              }}
              placeholder="e.g., Amina & Daniel — Kyoto Monograph"
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-4 py-3 text-base text-[#292826] placeholder:text-[#A9A39B] focus:border-[#292826] outline-none"
            />
            {fieldErrors.title && (
              <p className="text-xs text-[#8F352E] mt-2">{fieldErrors.title}</p>
            )}
          </div>

          <div>
            <p className="text-sm font-medium text-[#292826] mb-3">Album Category</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ALBUM_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, category }))}
                  className={`py-3 px-4 border text-sm text-left transition-colors cursor-pointer ${
                    draft.category === category
                      ? 'bg-[#292826] text-white border-[#292826]'
                      : 'bg-[#F7F4EF] text-[#292826] border-[#E8E0D6] hover:border-[#292826]/40'
                  }`}
                >
                  {category}
                </button>
              ))}
            </div>
          </div>

          <div className="max-w-xs">
            <label
              htmlFor="starting-page-count"
              className="block text-sm font-medium text-[#292826] mb-2"
            >
              Starting Page Count
            </label>
            <input
              id="starting-page-count"
              type="number"
              min={4}
              max={200}
              step={2}
              value={draft.pageCount}
              onChange={(e) =>
                setDraft((d) => ({ ...d, pageCount: parseInt(e.target.value, 10) || 0 }))
              }
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-4 py-2.5 font-mono tabular-nums text-sm text-[#292826] focus:border-[#292826] outline-none"
            />
            <p className="text-xs text-[#66615A] mt-2">
              Even numbers only (includes cover and back cover). You can add or remove pages later.
            </p>
            {fieldErrors.pageCount && (
              <p className="text-xs text-[#8F352E] mt-1">{fieldErrors.pageCount}</p>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: Album Dimensions */}
      {step === 2 && (
        <div className="bg-white border border-[#E8E0D6] p-8 space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-2xl text-[#292826]">Physical Book Dimensions</h2>
              <p className="text-xs text-[#66615A] mt-1">
                Stored independently of screen resolution for exact 300 DPI PDF publishing.
              </p>
            </div>
            <div className="inline-flex border border-[#E8E0D6] bg-[#F7F4EF] p-1">
              {(['in', 'mm'] as MeasurementUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, unit: u }))}
                  className={`px-3.5 py-1.5 text-xs font-mono cursor-pointer ${
                    draft.unit === u ? 'bg-[#292826] text-white' : 'text-[#66615A]'
                  }`}
                >
                  {u === 'in' ? 'Inches (in)' : 'Millimetres (mm)'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {DIMENSION_PRESETS.map((p) => {
              const selected = draft.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectPreset(p.id)}
                  className={`p-5 border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#292826] text-white border-[#292826]'
                      : 'bg-[#F7F4EF] text-[#292826] border-[#E8E0D6] hover:border-[#292826]/40'
                  }`}
                >
                  <p className="font-mono tabular-nums text-xs opacity-75 mb-1">
                    {draft.unit === 'mm'
                      ? `${Math.round(inchesToMm(p.widthIn))} × ${Math.round(inchesToMm(p.heightIn))} mm`
                      : `${p.widthIn} × ${p.heightIn} in`}
                  </p>
                  <p className="font-serif text-xl mb-1">{p.name}</p>
                  <p className={`text-xs ${selected ? 'text-[#E8E0D6]' : 'text-[#66615A]'}`}>
                    {p.subtitle}
                  </p>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => selectPreset('custom')}
              className={`p-5 border text-left transition-colors cursor-pointer ${
                draft.preset === 'custom'
                  ? 'bg-[#292826] text-white border-[#292826]'
                  : 'bg-[#F7F4EF] text-[#292826] border-[#E8E0D6] hover:border-[#292826]/40'
              }`}
            >
              <p className="font-mono text-xs opacity-75 mb-1">4–24 in</p>
              <p className="font-serif text-xl mb-1">Custom Size</p>
              <p className={`text-xs ${draft.preset === 'custom' ? 'text-[#E8E0D6]' : 'text-[#66615A]'}`}>
                Match any bespoke bindery spec
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pt-6 border-t border-[#E8E0D6]">
            <div className="md:col-span-7 grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="dim-width" className="block text-xs text-[#66615A] mb-1.5">
                  Trim Width ({draft.unit})
                </label>
                <input
                  id="dim-width"
                  type="number"
                  step={draft.unit === 'mm' ? 1 : 0.5}
                  value={displayWidth}
                  onChange={(e) => handleDimensionInput('widthIn', e.target.value)}
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2.5 font-mono tabular-nums text-sm text-[#292826]"
                />
                {fieldErrors.widthIn && (
                  <p className="text-xs text-[#8F352E] mt-1">{fieldErrors.widthIn}</p>
                )}
              </div>

              <div>
                <label htmlFor="dim-height" className="block text-xs text-[#66615A] mb-1.5">
                  Trim Height ({draft.unit})
                </label>
                <input
                  id="dim-height"
                  type="number"
                  step={draft.unit === 'mm' ? 1 : 0.5}
                  value={displayHeight}
                  onChange={(e) => handleDimensionInput('heightIn', e.target.value)}
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2.5 font-mono tabular-nums text-sm text-[#292826]"
                />
                {fieldErrors.heightIn && (
                  <p className="text-xs text-[#8F352E] mt-1">{fieldErrors.heightIn}</p>
                )}
              </div>

              <div>
                <label htmlFor="dim-bleed" className="block text-xs text-[#66615A] mb-1.5">
                  Print Bleed (in)
                </label>
                <input
                  id="dim-bleed"
                  type="number"
                  step={0.025}
                  min={0}
                  max={0.5}
                  value={draft.bleedIn}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, bleedIn: parseFloat(e.target.value) || 0 }))
                  }
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2.5 font-mono tabular-nums text-sm text-[#292826]"
                />
              </div>

              <div>
                <label htmlFor="dim-safe" className="block text-xs text-[#66615A] mb-1.5">
                  Safe Margin (in)
                </label>
                <input
                  id="dim-safe"
                  type="number"
                  step={0.05}
                  min={0.125}
                  max={1.5}
                  value={draft.safeMarginIn}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, safeMarginIn: parseFloat(e.target.value) || 0.375 }))
                  }
                  className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3 py-2.5 font-mono tabular-nums text-sm text-[#292826]"
                />
              </div>
            </div>

            {/* Live Technical Output Summary */}
            <div className="md:col-span-5 bg-[#F7F4EF] border border-[#E8E0D6] p-5 space-y-2.5 text-xs">
              <p className="font-medium text-[#292826] mb-2">PDF Print Geometry</p>
              <div className="flex justify-between">
                <span className="text-[#66615A]">Orientation</span>
                <span className="capitalize font-medium text-[#292826]">
                  {targetDimensions.orientation}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#66615A]">Spread Trim Width</span>
                <span className="font-mono tabular-nums text-[#292826]">
                  {spreadGeometry.spreadTrimWidthIn.toFixed(2)} in
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#66615A]">PDF Media Box (72 pt/in)</span>
                <span className="font-mono tabular-nums text-[#292826]">
                  {spreadGeometry.pdfWidthPt} × {spreadGeometry.pdfHeightPt} pt
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#66615A]">300 DPI Target Canvas</span>
                <span className="font-mono tabular-nums text-[#292826]">
                  {spreadGeometry.printWidthPx} × {spreadGeometry.printHeightPx} px
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Choose Design Method */}
      {step === 3 && (
        <div className="bg-white border border-[#E8E0D6] p-8 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(
              [
                {
                  id: 'template',
                  title: 'Choose Template',
                  desc: 'Start with an editable editorial layout sequence tailored to your aesthetic.',
                },
                {
                  id: 'blank',
                  title: 'Start From Blank',
                  desc: 'Clean ivory cover and white inside pages ready for bespoke art direction.',
                },
                {
                  id: 'auto-arrange',
                  title: 'Auto Arrange Photos',
                  desc: 'Pre-populates alternating editorial spreads ready for batch photo placement.',
                },
              ] as { id: DesignMethod; title: string; desc: string }[]
            ).map((method) => {
              const active = draft.designMethod === method.id;
              return (
                <button
                  key={method.id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, designMethod: method.id }))}
                  className={`p-5 border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#292826] text-white border-[#292826]'
                      : 'bg-[#F7F4EF] text-[#292826] border-[#E8E0D6] hover:border-[#292826]/40'
                  }`}
                >
                  <p className="font-serif text-xl mb-1.5">{method.title}</p>
                  <p className={`text-xs leading-relaxed ${active ? 'text-[#E8E0D6]' : 'text-[#66615A]'}`}>
                    {method.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {draft.designMethod === 'template' && (
            <div className="pt-6 border-t border-[#E8E0D6] space-y-5">
              {/* Source Switcher: Starter vs Personal */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="inline-flex border border-[#E8E0D6] bg-[#F7F4EF] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTemplateSourceTab('starter');
                      if (!selectedStarterTemplate) {
                        setDraft((d) => ({ ...d, templateId: EDITORIAL_TEMPLATES[0].id }));
                      }
                    }}
                    className={`px-4 py-1.5 text-xs cursor-pointer ${
                      templateSourceTab === 'starter'
                        ? 'bg-[#292826] text-white'
                        : 'text-[#66615A] hover:text-[#292826]'
                    }`}
                  >
                    Signature Collection ({EDITORIAL_TEMPLATES.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTemplateSourceTab('personal')}
                    className={`px-4 py-1.5 text-xs cursor-pointer ${
                      templateSourceTab === 'personal'
                        ? 'bg-[#292826] text-white'
                        : 'text-[#66615A] hover:text-[#292826]'
                    }`}
                  >
                    My Saved Templates ({personalTemplates.length})
                  </button>
                </div>

                {activeCompatibility && (
                  <span className="text-xs text-[#66615A] inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#292826]" />
                    {activeCompatibility.status === 'exact'
                      ? 'Exact aspect-ratio match'
                      : 'Smart proportional adaptation active'}
                  </span>
                )}
              </div>

              {/* Aspect-ratio compatibility advisory */}
              {activeCompatibility && activeCompatibility.status !== 'exact' && (
                <div className="bg-[#F7F4EF] border border-[#E8E0D6] p-3.5 text-xs text-[#292826] flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-[#66615A] shrink-0 mt-0.5" />
                  <span>{activeCompatibility.message}</span>
                </div>
              )}

              {fieldErrors.templateId && (
                <p className="text-xs text-[#8F352E]">{fieldErrors.templateId}</p>
              )}

              {templateSourceTab === 'starter' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 max-h-[460px] overflow-y-auto pr-1">
                  {EDITORIAL_TEMPLATES.map((tpl) => {
                    const selected = draft.templateId === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        className={`p-4 border transition-colors flex flex-col justify-between ${
                          selected
                            ? 'border-[#292826] bg-[#F7F4EF]'
                            : 'border-[#E8E0D6] bg-white hover:border-[#A9A39B]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPersonalId('');
                            setDraft((d) => ({ ...d, templateId: tpl.id }));
                          }}
                          className="text-left w-full cursor-pointer"
                        >
                          <div className="mb-3 flex justify-center bg-[#E8E0D6]/35 p-3">
                            <div className="w-32">
                              <TemplatePageRenderer
                                page={tpl.coverDesign}
                                orientation={targetDimensions.orientation}
                                previewPhotos={tpl.previewPhotos}
                                showPhotos={true}
                                compact={true}
                                titleOverride={draft.title || tpl.name}
                              />
                            </div>
                          </div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-[10px] uppercase tracking-[0.12em] text-[#66615A]">
                                {tpl.collection} · {tpl.style}
                              </p>
                              <p className="font-serif text-lg text-[#292826]">{tpl.name}</p>
                            </div>
                            {selected && <Check className="w-4 h-4 text-[#292826] shrink-0 mt-1" />}
                          </div>
                        </button>

                        <div className="mt-3 pt-2 border-t border-[#E8E0D6] flex items-center justify-between text-[11px]">
                          <span className="font-mono text-[#66615A] capitalize">
                            {tpl.orientation} · {tpl.pages.length} layouts
                          </span>
                          <button
                            type="button"
                            onClick={() => setPreviewModalTpl(tpl)}
                            className="inline-flex items-center gap-1 text-[#292826] hover:underline cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            Preview
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : personalTemplates.length === 0 ? (
                <div className="bg-[#FAF8F5] border border-dashed border-[#E8E0D6] p-10 text-center">
                  <p className="font-serif text-xl text-[#292826] mb-1">
                    No personal templates saved yet
                  </p>
                  <p className="text-xs text-[#66615A]">
                    Design a page, spread, or album inside the studio and click “Save Template” to
                    reuse it here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 max-h-[420px] overflow-y-auto pr-1">
                  {personalTemplates.map((tpl) => {
                    const parsed = parsePersonalTemplatePayload(tpl.pagesJson);
                    const selected = selectedPersonalId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setSelectedPersonalId(tpl.id);
                          setDraft((d) => ({ ...d, templateId: tpl.id }));
                        }}
                        className={`p-4 border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#292826] bg-[#F7F4EF]'
                            : 'border-[#E8E0D6] bg-white hover:border-[#A9A39B]'
                        }`}
                      >
                        {parsed?.pages[0] && (
                          <div className="mb-3 flex justify-center bg-[#E8E0D6]/35 p-3">
                            <div className="w-28">
                              <TemplatePageRenderer
                                page={parsed.pages[0]}
                                orientation={tpl.orientation}
                                showPhotos={false}
                                compact={true}
                              />
                            </div>
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[10px] uppercase tracking-[0.12em] text-[#66615A]">
                              {tpl.templateScope ?? 'album'} · {tpl.category}
                            </p>
                            <p className="font-serif text-lg text-[#292826]">{tpl.name}</p>
                          </div>
                          {selected && <Check className="w-4 h-4 text-[#292826] shrink-0 mt-1" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* STEP 4: Review & Create */}
      {step === 4 && (
        <div className="bg-white border border-[#E8E0D6] p-8 space-y-6">
          <h2 className="font-serif text-3xl text-[#292826]">Review Project Configuration</h2>
          <p className="text-sm text-[#66615A]">
            Confirm your physical specifications below. LEQIR ALBUM will persist your project and
            generate {draft.pageCount} structured editable pages in Cloud Firestore.
          </p>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-[#E8E0D6] text-sm">
            <div>
              <dt className="text-xs text-[#66615A] mb-1">Album Title</dt>
              <dd className="font-serif text-2xl text-[#292826]">{draft.title}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#66615A] mb-1">Category</dt>
              <dd className="text-[#292826] font-medium">{draft.category}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#66615A] mb-1">Physical Trim Size</dt>
              <dd className="font-mono tabular-nums text-[#292826]">
                {displayWidth} × {displayHeight} {draft.unit} ({targetDimensions.orientation})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#66615A] mb-1">Pages & Print Resolution</dt>
              <dd className="font-mono tabular-nums text-[#292826]">
                {draft.pageCount} pages · {draft.targetDpi} DPI · {draft.bleedIn} in bleed
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#66615A] mb-1">Design Method</dt>
              <dd className="text-[#292826] capitalize">
                {draft.designMethod === 'template'
                  ? templateSourceTab === 'personal' && selectedPersonalTemplate
                    ? `Personal Template — ${selectedPersonalTemplate.name}`
                    : `Template — ${selectedStarterTemplate?.name ?? draft.templateId}`
                  : draft.designMethod.replace('-', ' ')}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#66615A] mb-1">Print Canvas at 300 DPI</dt>
              <dd className="font-mono tabular-nums text-[#292826]">
                {spreadGeometry.printWidthPx} × {spreadGeometry.printHeightPx} px per page
              </dd>
            </div>
          </dl>
        </div>
      )}

      {/* Navigation Controls */}
      <div className="mt-8 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
          disabled={step === 1 || submitting}
          className="inline-flex items-center gap-2 px-5 py-2.5 border border-[#292826]/20 text-sm text-[#292826] hover:border-[#292826] disabled:opacity-40 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        {step < 4 ? (
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-2 px-7 py-3 bg-[#292826] text-white text-sm hover:bg-[#3f3d3a] transition-colors cursor-pointer"
          >
            Continue
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCreate}
            disabled={submitting}
            className="inline-flex items-center gap-2 px-8 py-3 bg-[#292826] text-white text-sm hover:bg-[#3f3d3a] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Creating Project in Firestore...' : 'Create Album & Open Editor'}
          </button>
        )}
      </div>

      {/* Inline Template Preview Modal */}
      <TemplatePreviewModal
        template={previewModalTpl}
        compatibility={
          previewModalTpl
            ? assessTemplateCompatibility(previewModalTpl.orientation, targetDimensions)
            : null
        }
        onClose={() => setPreviewModalTpl(null)}
        onUseTemplate={(tpl) => {
          setTemplateSourceTab('starter');
          setSelectedPersonalId('');
          setDraft((d) => ({ ...d, designMethod: 'template', templateId: tpl.id }));
        }}
      />
    </div>
  );
}
