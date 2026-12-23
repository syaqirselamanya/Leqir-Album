import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { updateUserProfileSettings } from '../../services/firestoreService';
import type { MeasurementUnit } from '../../types/album';

export function AccountSettingsPage() {
  const { user, profile, refreshProfile } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [studioName, setStudioName] = useState('');
  const [defaultUnit, setDefaultUnit] = useState<MeasurementUnit>('in');
  const [defaultBleedIn, setDefaultBleedIn] = useState(0.125);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setStudioName(profile.studioName || '');
      setDefaultUnit(profile.defaultUnit || 'in');
      setDefaultBleedIn(profile.defaultBleedIn ?? 0.125);
    }
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setSavedMessage(null);
    setError(null);
    try {
      await updateUserProfileSettings(user.uid, {
        displayName,
        studioName,
        defaultUnit,
        defaultBleedIn,
      });
      await refreshProfile();
      setSavedMessage('Your studio preferences have been saved to Cloud Firestore.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl">
      <div className="pb-8 mb-10 border-b border-[#E8E0D6]">
        <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">Studio Preferences</p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">Account Settings</h1>
      </div>

      {savedMessage && (
        <div className="mb-6 p-4 bg-white border border-[#292826]/30 text-sm text-[#292826]">
          {savedMessage}
        </div>
      )}
      {error && (
        <div role="alert" className="mb-6 p-4 bg-white border border-[#8F352E]/40 text-sm text-[#8F352E]">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white border border-[#E8E0D6] p-8 space-y-6">
        <div>
          <label htmlFor="settings-email" className="block text-xs text-[#66615A] mb-1.5">
            Authenticated Google Email
          </label>
          <input
            id="settings-email"
            type="email"
            value={user?.email ?? ''}
            disabled
            className="w-full bg-[#F7F4EF]/70 border border-[#E8E0D6] px-4 py-2.5 text-sm text-[#66615A]"
          />
        </div>

        <div>
          <label htmlFor="settings-display-name" className="block text-xs text-[#66615A] mb-1.5">
            Display Name
          </label>
          <input
            id="settings-display-name"
            type="text"
            required
            maxLength={120}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-4 py-2.5 text-sm text-[#292826]"
          />
        </div>

        <div>
          <label htmlFor="settings-studio-name" className="block text-xs text-[#66615A] mb-1.5">
            Photography Studio / Brand Name (optional)
          </label>
          <input
            id="settings-studio-name"
            type="text"
            maxLength={120}
            value={studioName}
            onChange={(e) => setStudioName(e.target.value)}
            placeholder="e.g., Atelier Utara Photography"
            className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-4 py-2.5 text-sm text-[#292826]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-[#E8E0D6]">
          <div>
            <label htmlFor="settings-unit" className="block text-xs text-[#66615A] mb-1.5">
              Default Measurement Unit
            </label>
            <select
              id="settings-unit"
              value={defaultUnit}
              onChange={(e) => setDefaultUnit(e.target.value as MeasurementUnit)}
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-4 py-2.5 text-sm text-[#292826]"
            >
              <option value="in">Inches (in)</option>
              <option value="mm">Millimetres (mm)</option>
            </select>
          </div>

          <div>
            <label htmlFor="settings-bleed" className="block text-xs text-[#66615A] mb-1.5">
              Default Print Bleed (in)
            </label>
            <input
              id="settings-bleed"
              type="number"
              step={0.025}
              min={0}
              max={0.5}
              value={defaultBleedIn}
              onChange={(e) => setDefaultBleedIn(parseFloat(e.target.value) || 0)}
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-4 py-2.5 font-mono tabular-nums text-sm text-[#292826]"
            />
          </div>
        </div>

        <div className="pt-4 flex items-center justify-between">
          <p className="text-xs text-[#66615A] capitalize">
            Current plan: <strong className="text-[#292826] font-medium">{profile?.plan ?? 'personal'}</strong>
          </p>
          <button
            type="submit"
            disabled={saving}
            className="px-7 py-2.5 bg-[#292826] text-white text-sm hover:bg-[#3f3d3a] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>
    </div>
  );
}
