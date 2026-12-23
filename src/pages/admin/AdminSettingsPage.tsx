import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { getGlobalAppSettings, saveGlobalAppSettings } from '../../services/firestoreService';

export function AdminSettingsPage() {
  const { user } = useAuth();
  const [defaultDpi, setDefaultDpi] = useState(300);
  const [maxPageCount, setMaxPageCount] = useState(120);
  const [defaultBleedIn, setDefaultBleedIn] = useState(0.125);
  const [defaultSafeMarginIn, setDefaultSafeMarginIn] = useState(0.375);
  const [announcement, setAnnouncement] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getGlobalAppSettings()
      .then((cfg) => {
        setDefaultDpi(cfg.defaultDpi);
        setMaxPageCount(cfg.maxPageCount);
        setDefaultBleedIn(cfg.defaultBleedIn);
        setDefaultSafeMarginIn(cfg.defaultSafeMarginIn);
        setAnnouncement(cfg.announcement || '');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load settings.'));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      await saveGlobalAppSettings(user.uid, {
        defaultDpi,
        maxPageCount,
        defaultBleedIn,
        defaultSafeMarginIn,
        announcement,
      });
      setMessage('Global publishing settings saved to Firestore.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl">
      <div className="pb-8 mb-8 border-b border-[#E8E0D6]">
        <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">Configuration</p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">Application Settings</h1>
      </div>

      {message && (
        <div className="mb-6 p-4 bg-white border border-[#292826]/30 text-sm text-[#292826]">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="mb-6 p-4 bg-white border border-[#8F352E]/40 text-sm text-[#8F352E]">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-[#E8E0D6] p-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label htmlFor="admin-dpi" className="block text-xs text-[#66615A] mb-1.5">
              Default Print DPI
            </label>
            <input
              id="admin-dpi"
              type="number"
              min={150}
              max={600}
              value={defaultDpi}
              onChange={(e) => setDefaultDpi(parseInt(e.target.value, 10) || 300)}
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 font-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="admin-max-pages" className="block text-xs text-[#66615A] mb-1.5">
              Max Pages Per Album
            </label>
            <input
              id="admin-max-pages"
              type="number"
              min={20}
              max={200}
              step={2}
              value={maxPageCount}
              onChange={(e) => setMaxPageCount(parseInt(e.target.value, 10) || 120)}
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 font-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="admin-bleed" className="block text-xs text-[#66615A] mb-1.5">
              Default Bleed (in)
            </label>
            <input
              id="admin-bleed"
              type="number"
              step={0.025}
              min={0}
              max={0.5}
              value={defaultBleedIn}
              onChange={(e) => setDefaultBleedIn(parseFloat(e.target.value) || 0)}
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 font-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="admin-safe" className="block text-xs text-[#66615A] mb-1.5">
              Default Safe Margin (in)
            </label>
            <input
              id="admin-safe"
              type="number"
              step={0.05}
              min={0.125}
              max={1.5}
              value={defaultSafeMarginIn}
              onChange={(e) => setDefaultSafeMarginIn(parseFloat(e.target.value) || 0.375)}
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 font-mono text-sm"
            />
          </div>
        </div>

        <div>
          <label htmlFor="admin-announcement" className="block text-xs text-[#66615A] mb-1.5">
            Optional Studio Notice (max 240 chars)
          </label>
          <textarea
            id="admin-announcement"
            rows={3}
            maxLength={240}
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-7 py-2.5 bg-[#292826] text-white text-sm hover:bg-[#3f3d3a] disabled:opacity-50 cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save Application Settings'}
        </button>
      </form>
    </div>
  );
}
