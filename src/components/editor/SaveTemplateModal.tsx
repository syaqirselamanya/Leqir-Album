import React, { useState } from 'react';
import { BookmarkPlus, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useEditorStore } from '../../store/editorStore';
import { ALBUM_CATEGORIES, type AlbumCategory } from '../../types/album';
import { getVisibleSpreadPages } from '../../features/editor/coordinates';

const STYLE_OPTIONS = [
  'Minimalist',
  'Fine Art',
  'Classic',
  'Modern Editorial',
  'Cinematic',
  'Luxury',
  'Warm Personal',
  'Documentary',
];

export function SaveTemplateModal() {
  const { user } = useAuth();
  const {
    project,
    pages,
    activePageId,
    viewMode,
    isDemoMode,
    saveTemplateModalOpen,
    setSaveTemplateModalOpen,
    saveCurrentAsPersonalTemplate,
  } = useEditorStore();

  const [scope, setScope] = useState<'page' | 'spread' | 'album'>('page');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<AlbumCategory>(project?.category ?? 'Wedding');
  const [style, setStyle] = useState('Minimalist');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!saveTemplateModalOpen || !project) return null;

  const { leftPage, rightPage } = getVisibleSpreadPages(pages, activePageId, viewMode);
  const spreadCount = leftPage && rightPage ? 2 : 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a name for your personal template.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveCurrentAsPersonalTemplate({
        name: name.trim(),
        category,
        style,
        description:
          description.trim() ||
          `Saved ${scope} template from ${project.title}`,
        scope,
        uid: user?.uid,
      });
      setName('');
      setDescription('');
      setSaveTemplateModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save template.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1E1D1B]/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-template-title"
      data-testid="save-template-modal"
    >
      <div className="bg-white border border-[#E8E0D6] max-w-lg w-full overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.28)]">
        <div className="px-6 py-4 bg-[#FAF8F5] border-b border-[#E8E0D6] flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-[#66615A] mb-1">
              Personal Template Library
            </p>
            <h2 id="save-template-title" className="font-serif text-2xl text-[#292826]">
              Save Reusable Template
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setSaveTemplateModalOpen(false)}
            aria-label="Close save template modal"
            className="p-1.5 border border-[#E8E0D6] bg-white text-[#292826] hover:border-[#292826] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Scope Picker */}
          <div>
            <span className="block text-[11px] font-medium text-[#292826] mb-1.5">
              What to Save
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'page', label: 'Current Page', sub: '1 layout' },
                  { id: 'spread', label: 'Current Spread', sub: `${spreadCount} page${spreadCount > 1 ? 's' : ''}` },
                  { id: 'album', label: 'Entire Album', sub: `${pages.length} pages` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`save-scope-${opt.id}`}
                  onClick={() => setScope(opt.id)}
                  className={`p-2.5 border text-left transition-colors cursor-pointer ${
                    scope === opt.id
                      ? 'border-[#292826] bg-[#292826] text-white'
                      : 'border-[#E8E0D6] bg-white text-[#292826] hover:border-[#292826]'
                  }`}
                >
                  <p className="text-xs font-medium">{opt.label}</p>
                  <p
                    className={`text-[10px] font-mono mt-0.5 ${
                      scope === opt.id ? 'text-[#E8E0D6]' : 'text-[#66615A]'
                    }`}
                  >
                    {opt.sub}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="block text-[11px] font-medium text-[#292826] mb-1">
              Template Name
            </span>
            <input
              type="text"
              data-testid="save-template-name-input"
              maxLength={100}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Signature Ceremony Triptych"
              className="w-full px-3 py-2 text-xs border border-[#E8E0D6] focus:border-[#292826] outline-none bg-white"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[11px] font-medium text-[#292826] mb-1">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AlbumCategory)}
                className="w-full px-3 py-2 text-xs border border-[#E8E0D6] bg-white"
              >
                {ALBUM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-[11px] font-medium text-[#292826] mb-1">
                Design Style
              </span>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E8E0D6] bg-white"
              >
                {STYLE_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="block text-[11px] font-medium text-[#292826] mb-1">
              Description (optional)
            </span>
            <textarea
              rows={2}
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Notes about margins, frame ratios, or typography rhythm..."
              className="w-full px-3 py-2 text-xs border border-[#E8E0D6] focus:border-[#292826] outline-none resize-none"
            />
          </label>

          <p className="text-[11px] text-[#66615A] bg-[#FAF8F5] border border-[#E8E0D6] p-2.5 leading-relaxed">
            {isDemoMode
              ? 'Stored locally in your browser studio templates. Sign in to sync personal templates across devices via Cloud Firestore.'
              : 'Saved privately to your LEQIR ALBUM account in Cloud Firestore. Image frames are saved as clean editable placeholders ready for future albums.'}
          </p>

          {error && (
            <p role="alert" className="text-xs text-[#8F352E]">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setSaveTemplateModalOpen(false)}
              className="px-4 py-2 border border-[#E8E0D6] text-xs text-[#292826] hover:border-[#292826] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              data-testid="btn-confirm-save-template"
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] disabled:opacity-50 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              {saving ? 'Saving…' : 'Save Template'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
