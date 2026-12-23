import { useEffect, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Lock, Upload } from 'lucide-react';
import { useCommerceStore } from '../../store/commerceStore';
import { saveStudioBrandingProfile } from '../../services/commerceApiClient';

export function StudioBrandingPage() {
  const { me, fetchCommerceMe } = useCommerceStore();
  const canBrand = Boolean(me?.entitlements.features.studioBranding);

  const [studioName, setStudioName] = useState('');
  const [photographerName, setPhotographerName] = useState('');
  const [tagline, setTagline] = useState('');
  const [website, setWebsite] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [primaryColor, setPrimaryColor] = useState('#292826');
  const [accentColor, setAccentColor] = useState('#8B7355');
  const [pdfFooterText, setPdfFooterText] = useState('');
  const [showColophonInPdf, setShowColophonInPdf] = useState(true);
  const [clientPresentationEnabled, setClientPresentationEnabled] = useState(true);

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!me?.studioBranding) return;
    const b = me.studioBranding;
    setStudioName(b.studioName);
    setPhotographerName(b.photographerName);
    setTagline(b.tagline);
    setWebsite(b.website);
    setContactEmail(b.contactEmail);
    setLogoDataUrl(b.logoDataUrl);
    setPrimaryColor(b.primaryColor);
    setAccentColor(b.accentColor);
    setPdfFooterText(b.pdfFooterText);
    setShowColophonInPdf(b.showColophonInPdf);
    setClientPresentationEnabled(b.clientPresentationEnabled);
  }, [me?.studioBranding]);

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 300 * 1024) {
      setMessage({ kind: 'error', text: 'Studio logo must be under 300 KB (PNG, JPG, or WebP).' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
        setMessage(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await saveStudioBrandingProfile({
        studioName,
        photographerName,
        tagline,
        website,
        contactEmail,
        logoDataUrl,
        primaryColor,
        accentColor,
        pdfFooterText,
        showColophonInPdf,
        clientPresentationEnabled,
      });
      await fetchCommerceMe();
      setMessage({
        kind: 'success',
        text: 'Studio branding saved and verified. Your custom colophon will apply automatically on PDF exports.',
      });
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save studio branding.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl space-y-10">
      <div className="pb-8 border-b border-[#E8E0D6] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">
            Creator & Studio Identity
          </p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">
            Studio Branding & PDF Colophon
          </h1>
        </div>
        {!canBrand && (
          <Link
            to="/dashboard/billing"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] self-start sm:self-auto"
          >
            <Lock className="w-3.5 h-3.5" />
            Unlock with Creator or Studio Plan
          </Link>
        )}
      </div>

      {!canBrand && (
        <div className="p-5 bg-[#FAF6EE] border border-[#8B7355]/40 text-xs text-[#292826] flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-medium mb-1">Server-Verified Creator & Studio Feature</p>
            <p className="text-[#66615A]">
              Custom studio logos, brand color palettes, editorial PDF colophons, and client
              presentation headers require an active Creator (RM 39/mo) or Studio (RM 89/mo) plan.
            </p>
          </div>
          <Link
            to="/dashboard/billing"
            className="px-4 py-2 bg-[#292826] text-white text-xs whitespace-nowrap"
          >
            View Plans
          </Link>
        </div>
      )}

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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Form */}
        <div className="lg:col-span-7 bg-white border border-[#E8E0D6] p-6 md:p-8 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="brand-studio" className="block text-xs text-[#66615A] mb-1.5">
                Studio Name
              </label>
              <input
                id="brand-studio"
                type="text"
                disabled={!canBrand}
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm text-[#292826] disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="brand-photographer" className="block text-xs text-[#66615A] mb-1.5">
                Lead Photographer
              </label>
              <input
                id="brand-photographer"
                type="text"
                disabled={!canBrand}
                value={photographerName}
                onChange={(e) => setPhotographerName(e.target.value)}
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm text-[#292826] disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label htmlFor="brand-tagline" className="block text-xs text-[#66615A] mb-1.5">
              Editorial Tagline
            </label>
            <input
              id="brand-tagline"
              type="text"
              disabled={!canBrand}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm text-[#292826] disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="brand-website" className="block text-xs text-[#66615A] mb-1.5">
                Studio Website
              </label>
              <input
                id="brand-website"
                type="url"
                disabled={!canBrand}
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://yourstudio.my"
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm text-[#292826] disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="brand-email" className="block text-xs text-[#66615A] mb-1.5">
                Client Contact Email
              </label>
              <input
                id="brand-email"
                type="email"
                disabled={!canBrand}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm text-[#292826] disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label htmlFor="brand-footer" className="block text-xs text-[#66615A] mb-1.5">
              Custom PDF Colophon Footer
            </label>
            <input
              id="brand-footer"
              type="text"
              disabled={!canBrand}
              value={pdfFooterText}
              onChange={(e) => setPdfFooterText(e.target.value)}
              placeholder="Photographed & Curated by Atelier Lumiere Kuala Lumpur"
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm text-[#292826] disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="brand-primary" className="block text-xs text-[#66615A] mb-1.5">
                Primary Ink Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="brand-primary"
                  type="color"
                  disabled={!canBrand}
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="h-9 w-12 border border-[#E8E0D6] bg-white cursor-pointer"
                />
                <span className="font-mono text-xs text-[#66615A]">{primaryColor}</span>
              </div>
            </div>
            <div>
              <label htmlFor="brand-accent" className="block text-xs text-[#66615A] mb-1.5">
                Colophon Accent Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="brand-accent"
                  type="color"
                  disabled={!canBrand}
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="h-9 w-12 border border-[#E8E0D6] bg-white cursor-pointer"
                />
                <span className="font-mono text-xs text-[#66615A]">{accentColor}</span>
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs text-[#66615A] mb-2">Studio Logo Mark (PNG / JPG / WebP, max 300 KB)</p>
            <div className="flex items-center gap-3">
              <label
                className={`inline-flex items-center gap-2 px-4 py-2 border border-[#E8E0D6] text-xs ${
                  canBrand
                    ? 'text-[#292826] hover:border-[#292826] cursor-pointer'
                    : 'opacity-50 cursor-not-allowed'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Logo</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={!canBrand}
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              {logoDataUrl && canBrand && (
                <button
                  type="button"
                  onClick={() => setLogoDataUrl(null)}
                  className="text-xs text-[#8F352E] underline cursor-pointer"
                >
                  Remove Logo
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[#E8E0D6] text-xs">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canBrand}
                checked={showColophonInPdf}
                onChange={(e) => setShowColophonInPdf(e.target.checked)}
              />
              <span className="text-[#292826]">
                Imprint custom studio colophon footer on exported PDFs
              </span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canBrand}
                checked={clientPresentationEnabled}
                onChange={(e) => setClientPresentationEnabled(e.target.checked)}
              />
              <span className="text-[#292826]">
                Enable branded client presentation header for album reviews
              </span>
            </label>
          </div>

          <button
            type="button"
            disabled={!canBrand || saving}
            onClick={() => void handleSave()}
            className="px-6 py-3 bg-[#292826] text-white text-xs font-medium hover:bg-[#3f3d3a] disabled:opacity-40 cursor-pointer"
          >
            {saving ? 'Saving Studio Branding…' : 'Save Studio Branding'}
          </button>
        </div>

        {/* Live Editorial Preview */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-[#E8E0D6] p-6">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-4">
              Live Client Presentation & PDF Colophon Preview
            </p>
            <div className="border border-[#E8E0D6] bg-[#FAF7F2] p-8 text-center space-y-4">
              {logoDataUrl ? (
                <img
                  src={logoDataUrl}
                  alt={studioName || 'Studio Logo'}
                  className="h-12 mx-auto object-contain"
                />
              ) : (
                <p
                  className="font-serif text-2xl tracking-[0.12em]"
                  style={{ color: primaryColor }}
                >
                  {(studioName || 'YOUR STUDIO').toUpperCase()}
                </p>
              )}
              <p className="text-xs text-[#66615A]">{tagline || 'Fine Art Editorial Photobooks'}</p>
              <div className="py-12 border-y border-[#E8E0D6]/80">
                <p className="font-serif italic text-xl text-[#292826]">
                  Client Album Spread Preview
                </p>
                <p className="text-[11px] text-[#66615A] mt-1">
                  Curated by {photographerName || 'Lead Photographer'}
                </p>
              </div>
              {showColophonInPdf && (
                <div className="pt-2">
                  <div
                    className="w-24 h-px mx-auto mb-2 opacity-60"
                    style={{ backgroundColor: accentColor }}
                  />
                  <p className="font-serif italic text-xs" style={{ color: accentColor }}>
                    {pdfFooterText || `Crafted by ${studioName || 'Your Studio'}`}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
