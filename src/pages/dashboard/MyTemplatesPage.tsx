import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Eye, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  createCustomTemplate,
  deleteCustomTemplate,
  listUserCustomTemplates,
  updateCustomTemplate,
} from '../../services/firestoreService';
import {
  ALBUM_CATEGORIES,
  type AlbumCategory,
  type AlbumOrientation,
  type CustomTemplateRecord,
} from '../../types/album';
import { EDITORIAL_TEMPLATES } from '../../features/templates/templateCatalog';
import { parsePersonalTemplatePayload } from '../../features/templates/templateEngine';
import { TemplatePageRenderer } from '../../components/templates/TemplatePageRenderer';
import { TemplatePreviewModal } from '../../components/templates/TemplatePreviewModal';
import type { EditorialTemplate } from '../../types/template';

export function MyTemplatesPage() {
  const { user } = useAuth();
  const [customTemplates, setCustomTemplates] = useState<CustomTemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<EditorialTemplate | null>(null);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [name, setName] = useState('');
  const [category, setCategory] = useState<AlbumCategory>('Wedding');
  const [orientation, setOrientation] = useState<AlbumOrientation>('square');
  const [description, setDescription] = useState('');
  const [bgColor, setBgColor] = useState('#F7F4EF');

  const loadTemplates = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const list = await listUserCustomTemplates(user.uid);
      setCustomTemplates(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load custom templates.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const handleSaveCustomTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) {
      setError('Please enter a template name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createCustomTemplate(user.uid, {
        name: name.trim(),
        category,
        description: description.trim() || 'Custom studio monograph template',
        orientation,
        defaultBackgroundColor: bgColor,
        templateScope: 'album',
      });
      setName('');
      setDescription('');
      setShowCreateForm(false);
      await loadTemplates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save template.');
    } finally {
      setSaving(false);
    }
  };

  const handleRename = async (id: string) => {
    if (!renameDraft.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      await updateCustomTemplate(id, { name: renameDraft.trim() });
      setRenamingId(null);
      await loadTemplates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to rename template.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCustomTemplate(id);
      await loadTemplates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete template.');
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-8 mb-10 border-b border-[#E8E0D6]">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">Editorial Blueprints</p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">My Templates</h1>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#292826] text-white text-sm hover:bg-[#3f3d3a] cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          {showCreateForm ? 'Close Form' : 'New Studio Template'}
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-6 p-4 bg-white border border-[#8F352E]/40 text-sm text-[#8F352E]">
          {error}
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={handleSaveCustomTemplate}
          className="bg-white border border-[#E8E0D6] p-8 mb-10 space-y-6"
        >
          <h2 className="font-serif text-2xl text-[#292826]">Save Reusable Studio Preset</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label htmlFor="tpl-name" className="block text-xs text-[#66615A] mb-1.5">
                Template Name
              </label>
              <input
                id="tpl-name"
                type="text"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Studio Ivory Monograph"
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm text-[#292826]"
              />
            </div>

            <div>
              <label htmlFor="tpl-category" className="block text-xs text-[#66615A] mb-1.5">
                Category
              </label>
              <select
                id="tpl-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as AlbumCategory)}
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm text-[#292826]"
              >
                {ALBUM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tpl-orientation" className="block text-xs text-[#66615A] mb-1.5">
                Default Orientation
              </label>
              <select
                id="tpl-orientation"
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as AlbumOrientation)}
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm text-[#292826]"
              >
                <option value="square">Square</option>
                <option value="landscape">Landscape</option>
                <option value="portrait">Portrait</option>
              </select>
            </div>

            <div>
              <label htmlFor="tpl-bg" className="block text-xs text-[#66615A] mb-1.5">
                Default Paper Ground
              </label>
              <select
                id="tpl-bg"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm text-[#292826]"
              >
                <option value="#F7F4EF">Warm Ivory (#F7F4EF)</option>
                <option value="#FFFFFF">Pure Cotton White (#FFFFFF)</option>
                <option value="#E8E0D6">Soft Beige (#E8E0D6)</option>
                <option value="#A9A39B">Warm Grey (#A9A39B)</option>
                <option value="#292826">Charcoal (#292826)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tpl-desc" className="block text-xs text-[#66615A] mb-1.5">
              Notes / Editorial Direction
            </label>
            <textarea
              id="tpl-desc"
              rows={2}
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe pacing, typography pairing, or intended client collection..."
              className="w-full bg-[#F7F4EF] border border-[#E8E0D6] px-3.5 py-2.5 text-sm text-[#292826]"
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-5 py-2 border border-[#E8E0D6] text-xs text-[#292826] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2 bg-[#292826] text-white text-xs cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Template'}
            </button>
          </div>
        </form>
      )}

      {/* Saved Studio Templates */}
      <section className="mb-14">
        <h2 className="font-serif text-2xl text-[#292826] mb-5">Your Saved Personal Templates</h2>
        {loading ? (
          <p className="text-sm text-[#66615A]">Loading personal templates...</p>
        ) : customTemplates.length === 0 ? (
          <div className="bg-white border border-[#E8E0D6] p-8 text-sm text-[#66615A]">
            You haven’t saved any personal templates yet. Click “Save Template” inside the Album
            Editor or use “New Studio Template” above to store reusable presets in Cloud Firestore.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {customTemplates.map((tpl) => {
              const parsed = parsePersonalTemplatePayload(tpl.pagesJson);
              const isRenaming = renamingId === tpl.id;
              return (
                <div
                  key={tpl.id}
                  className="bg-white border border-[#E8E0D6] p-6 flex flex-col justify-between"
                >
                  <div>
                    {parsed?.pages[0] && (
                      <div className="bg-[#F7F4EF] border border-[#E8E0D6]/80 p-4 mb-4 flex justify-center">
                        <div className="w-32">
                          <TemplatePageRenderer
                            page={parsed.pages[0]}
                            orientation={tpl.orientation}
                            showPhotos={false}
                            compact={true}
                          />
                        </div>
                      </div>
                    )}
                    <p className="text-[11px] uppercase tracking-[0.12em] text-[#66615A] mb-1">
                      {tpl.templateScope ?? 'album'} · {tpl.category} · {tpl.orientation}
                      {parsed ? ` · ${parsed.pages.length}p` : ''}
                    </p>

                    {isRenaming ? (
                      <div className="flex items-center gap-1.5 my-2">
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleRename(tpl.id);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="flex-1 px-2.5 py-1.5 text-sm border border-[#292826] outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => void handleRename(tpl.id)}
                          aria-label="Save name"
                          className="p-1.5 bg-[#292826] text-white cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          aria-label="Cancel rename"
                          className="p-1.5 border border-[#E8E0D6] text-[#66615A] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <h3 className="font-serif text-2xl text-[#292826] mb-2">{tpl.name}</h3>
                    )}

                    <p className="text-xs text-[#66615A] leading-relaxed mb-6">{tpl.description}</p>
                  </div>

                  <div className="pt-4 border-t border-[#E8E0D6] flex items-center justify-between">
                    <Link
                      to={`/dashboard/new?personalTemplate=${tpl.id}&category=${tpl.category}`}
                      className="text-xs font-medium text-[#292826] hover:underline"
                    >
                      Use in New Album
                    </Link>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(tpl.id);
                          setRenameDraft(tpl.name);
                        }}
                        aria-label={`Rename ${tpl.name}`}
                        className="p-1.5 text-[#66615A] hover:text-[#292826] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(tpl.id)}
                        aria-label={`Delete ${tpl.name}`}
                        className="p-1.5 text-[#66615A] hover:text-[#8F352E] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Signature Starter Catalog */}
      <section>
        <h2 className="font-serif text-2xl text-[#292826] mb-5">
          LEQIR ALBUM Signature Collection ({EDITORIAL_TEMPLATES.length})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {EDITORIAL_TEMPLATES.map((tpl) => (
            <div key={tpl.id} className="bg-white border border-[#E8E0D6] p-5 flex flex-col justify-between">
              <div>
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(tpl)}
                  className="w-full bg-[#F7F4EF] p-5 mb-4 flex justify-center cursor-pointer"
                >
                  <div className="w-36">
                    <TemplatePageRenderer
                      page={tpl.coverDesign}
                      orientation={tpl.orientation}
                      previewPhotos={tpl.previewPhotos}
                      showPhotos={true}
                      compact={true}
                    />
                  </div>
                </button>
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#66615A] mb-1">
                  {tpl.collection} · {tpl.style} · {tpl.defaultPageCount}p
                </p>
                <h3 className="font-serif text-xl text-[#292826] mb-1">{tpl.name}</h3>
                <p className="text-xs text-[#66615A] mb-4">{tpl.tagline}</p>
              </div>
              <div className="pt-3 border-t border-[#E8E0D6] flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(tpl)}
                  className="inline-flex items-center gap-1 text-xs text-[#66615A] hover:text-[#292826] cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview ({tpl.pages.length})
                </button>
                <Link
                  to={`/dashboard/new?template=${tpl.id}&category=${tpl.category}`}
                  className="text-xs font-medium text-[#292826] hover:underline underline-offset-4"
                >
                  Use in New Album
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      <TemplatePreviewModal
        template={previewTemplate}
        onClose={() => setPreviewTemplate(null)}
      />
    </div>
  );
}
