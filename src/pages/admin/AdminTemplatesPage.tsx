import { useCallback, useEffect, useState } from 'react';
import { Eye, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  createCustomTemplate,
  deleteCustomTemplate,
  listAllTemplatesAdmin,
  updateCustomTemplate,
  uploadUserPhotoAsset,
} from '../../services/firestoreService';
import {
  ALBUM_CATEGORIES,
  type AlbumCategory,
  type AlbumOrientation,
  type CustomTemplateRecord,
} from '../../types/album';
import { EDITORIAL_TEMPLATES } from '../../features/templates/templateCatalog';
import { TemplatePreviewModal } from '../../components/templates/TemplatePreviewModal';
import type { EditorialTemplate, PersonalTemplatePayload } from '../../types/template';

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

export function AdminTemplatesPage() {
  const { user } = useAuth();
  const [customTemplates, setCustomTemplates] = useState<CustomTemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<EditorialTemplate | null>(null);

  // Add / Edit Drawer state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<AlbumCategory>('Wedding');
  const [style, setStyle] = useState('Minimalist');
  const [orientation, setOrientation] = useState<AlbumOrientation>('square');
  const [bgColor, setBgColor] = useState('#F7F4EF');
  const [description, setDescription] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [baseBlueprintId, setBaseBlueprintId] = useState(EDITORIAL_TEMPLATES[0].id);
  const [isPublic, setIsPublic] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);

  const refreshList = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listAllTemplatesAdmin();
      setCustomTemplates(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Firestore templates.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  const openCreateForm = () => {
    setEditingId(null);
    setName('');
    setCategory('Wedding');
    setStyle('Minimalist');
    setOrientation('square');
    setBgColor('#F7F4EF');
    setDescription('');
    setThumbnailUrl('');
    setBaseBlueprintId(EDITORIAL_TEMPLATES[0].id);
    setIsPublic(true);
    setIsActive(true);
    setIsFeatured(false);
    setFormOpen(true);
  };

  const openEditForm = (tpl: CustomTemplateRecord) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setCategory(tpl.category);
    setStyle(tpl.style || 'Minimalist');
    setOrientation(tpl.orientation);
    setBgColor(tpl.defaultBackgroundColor || '#F7F4EF');
    setDescription(tpl.description || '');
    setThumbnailUrl(tpl.thumbnailUrl || '');
    setIsPublic(Boolean(tpl.isPublic));
    setIsActive(Boolean(tpl.isActive));
    setIsFeatured(Boolean(tpl.isFeatured));
    setFormOpen(true);
  };

  const handleThumbUpload = async (file: File | undefined) => {
    if (!file || !user) return;
    setUploadingThumb(true);
    try {
      const res = await uploadUserPhotoAsset({ uid: user.uid, file });
      if (!res.storageFallback && res.downloadUrl.length <= 500) {
        setThumbnailUrl(res.downloadUrl);
      } else {
        setError('Thumbnail uploaded locally; paste an HTTPS URL under 500 chars to persist in Firestore.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thumbnail upload failed.');
    } finally {
      setUploadingThumb(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        await updateCustomTemplate(editingId, {
          name: name.trim(),
          category,
          style,
          orientation,
          defaultBackgroundColor: bgColor,
          description: description.trim() || 'Curated editorial photobook template',
          thumbnailUrl: thumbnailUrl.trim(),
          isPublic,
          isActive,
          isFeatured,
        });
      } else {
        const base =
          EDITORIAL_TEMPLATES.find((t) => t.id === baseBlueprintId) ?? EDITORIAL_TEMPLATES[0];
        const payload: PersonalTemplatePayload = {
          scope: 'album',
          sourceOrientation: orientation,
          sourceWidthIn: orientation === 'landscape' ? 12 : orientation === 'portrait' ? 8 : 12,
          sourceHeightIn: orientation === 'landscape' ? 8 : 12,
          pages: base.pages,
        };
        await createCustomTemplate(user.uid, {
          name: name.trim(),
          category,
          style,
          orientation,
          defaultBackgroundColor: bgColor,
          description: description.trim() || base.description,
          thumbnailUrl: thumbnailUrl.trim() || undefined,
          templateScope: 'album',
          pagesJson: JSON.stringify(payload),
          isPublic,
          isActive,
          isFeatured,
        });
      }
      setFormOpen(false);
      await refreshList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save template.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (tpl: CustomTemplateRecord) => {
    try {
      await updateCustomTemplate(tpl.id, { isActive: !tpl.isActive });
      await refreshList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const handleToggleFeatured = async (tpl: CustomTemplateRecord) => {
    try {
      await updateCustomTemplate(tpl.id, { isFeatured: !tpl.isFeatured });
      await refreshList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update featured flag.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCustomTemplate(id);
      await refreshList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete template.');
    }
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-[#E8E0D6]">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">Catalog Governance</p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">Template Management</h1>
        </div>
        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Firestore Template
        </button>
      </div>

      {error && (
        <div role="alert" className="p-4 bg-white border border-[#8F352E]/40 text-sm text-[#8F352E]">
          {error}
        </div>
      )}

      {/* Add / Edit Admin Template Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#292826]/25 p-6 md:p-8 space-y-6"
        >
          <div className="flex items-center justify-between border-b border-[#E8E0D6] pb-4">
            <h2 className="font-serif text-2xl text-[#292826]">
              {editingId ? 'Edit Template Metadata' : 'Publish New Editorial Template'}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1.5 border border-[#E8E0D6] text-[#292826] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block">
              <span className="block text-xs text-[#66615A] mb-1">Template Name</span>
              <input
                type="text"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Autumn Estate Wedding"
                className="w-full px-3 py-2 text-sm border border-[#E8E0D6] bg-[#F7F4EF]"
              />
            </label>

            <label className="block">
              <span className="block text-xs text-[#66615A] mb-1">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AlbumCategory)}
                className="w-full px-3 py-2 text-sm border border-[#E8E0D6] bg-[#F7F4EF]"
              >
                {ALBUM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs text-[#66615A] mb-1">Design Style</span>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E8E0D6] bg-[#F7F4EF]"
              >
                {STYLE_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs text-[#66615A] mb-1">Orientation</span>
              <select
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as AlbumOrientation)}
                className="w-full px-3 py-2 text-sm border border-[#E8E0D6] bg-[#F7F4EF]"
              >
                <option value="square">Square</option>
                <option value="landscape">Landscape</option>
                <option value="portrait">Portrait</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-xs text-[#66615A] mb-1">Default Background</span>
              <input
                type="color"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                className="w-full h-10 border border-[#E8E0D6] bg-white cursor-pointer"
              />
            </label>

            {!editingId && (
              <label className="block">
                <span className="block text-xs text-[#66615A] mb-1">
                  Starter Layout Blueprint (Editable JSON)
                </span>
                <select
                  value={baseBlueprintId}
                  onChange={(e) => setBaseBlueprintId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E8E0D6] bg-[#F7F4EF]"
                >
                  {EDITORIAL_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.collection})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block">
              <span className="block text-xs text-[#66615A] mb-1">Description</span>
              <textarea
                rows={2}
                maxLength={300}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E8E0D6] bg-[#F7F4EF]"
              />
            </label>

            <div className="space-y-2">
              <label className="block">
                <span className="block text-xs text-[#66615A] mb-1">
                  Preview Thumbnail URL (or Upload to Storage)
                </span>
                <input
                  type="url"
                  maxLength={500}
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-sm border border-[#E8E0D6] bg-[#F7F4EF]"
                />
              </label>
              <input
                type="file"
                accept="image/*"
                disabled={uploadingThumb}
                onChange={(e) => void handleThumbUpload(e.target.files?.[0])}
                className="text-xs text-[#66615A]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-2 text-xs text-[#292826]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
              />
              Public in Catalog
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              Active
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
              />
              Featured Collection
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[#E8E0D6]">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 border border-[#E8E0D6] text-xs text-[#292826] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2 bg-[#292826] text-white text-xs cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Create Template'}
            </button>
          </div>
        </form>
      )}

      {/* Core Editorial Blueprints */}
      <section>
        <h2 className="font-serif text-2xl text-[#292826] mb-4">
          Core Editorial Blueprints ({EDITORIAL_TEMPLATES.length})
        </h2>
        <div className="bg-white border border-[#E8E0D6] overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E8E0D6] text-xs text-[#66615A]">
                <th className="py-3 px-6 font-medium">Template</th>
                <th className="py-3 px-4 font-medium">Collection</th>
                <th className="py-3 px-4 font-medium">Style</th>
                <th className="py-3 px-4 font-medium">Orientation</th>
                <th className="py-3 px-4 font-medium">Pages</th>
                <th className="py-3 px-4 font-medium">Layouts</th>
                <th className="py-3 px-4 font-medium text-right">Preview</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D6]">
              {EDITORIAL_TEMPLATES.map((tpl) => (
                <tr key={tpl.id}>
                  <td className="py-3.5 px-6">
                    <p className="font-serif text-lg text-[#292826]">{tpl.name}</p>
                    <p className="text-[11px] text-[#66615A]">{tpl.subCategory}</p>
                  </td>
                  <td className="py-3.5 px-4 text-[#66615A] text-xs">{tpl.collection}</td>
                  <td className="py-3.5 px-4 text-[#66615A] text-xs">{tpl.style}</td>
                  <td className="py-3.5 px-4 capitalize text-xs">{tpl.orientation}</td>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-xs">
                    {tpl.defaultPageCount}
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-xs">
                    {tpl.pages.length}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setPreviewTemplate(tpl)}
                      className="inline-flex items-center gap-1 text-xs text-[#292826] hover:underline cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Managed Firestore Templates */}
      <section>
        <h2 className="font-serif text-2xl text-[#292826] mb-4">
          Firestore-Managed & User Templates ({customTemplates.length})
        </h2>
        {loading ? (
          <p className="text-sm text-[#66615A]">Loading Firestore templates...</p>
        ) : customTemplates.length === 0 ? (
          <div className="bg-white border border-[#E8E0D6] p-8 text-sm text-[#66615A]">
            No custom or admin templates stored in Firestore yet. Click “Add Firestore Template”
            above to publish one.
          </div>
        ) : (
          <div className="bg-white border border-[#E8E0D6] overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8E0D6] text-xs text-[#66615A]">
                  <th className="py-3 px-6 font-medium">Name</th>
                  <th className="py-3 px-4 font-medium">Category / Style</th>
                  <th className="py-3 px-4 font-medium">Orientation</th>
                  <th className="py-3 px-4 font-medium">Visibility</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E0D6]">
                {customTemplates.map((tpl) => (
                  <tr key={tpl.id}>
                    <td className="py-3.5 px-6">
                      <p className="font-medium text-[#292826]">{tpl.name}</p>
                      <p className="text-[11px] font-mono text-[#66615A]">
                        {tpl.templateScope ?? 'album'} · {tpl.ownerId.slice(0, 10)}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#66615A]">
                      {tpl.category}
                      {tpl.style ? ` · ${tpl.style}` : ''}
                    </td>
                    <td className="py-3.5 px-4 capitalize text-xs">{tpl.orientation}</td>
                    <td className="py-3.5 px-4 text-xs">
                      {tpl.isPublic ? 'Public' : 'Private'}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(tpl)}
                        className={`px-2.5 py-1 border text-[11px] cursor-pointer ${
                          tpl.isActive
                            ? 'border-[#292826] bg-[#292826] text-white'
                            : 'border-[#E8E0D6] bg-white text-[#66615A]'
                        }`}
                      >
                        {tpl.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleFeatured(tpl)}
                          title={tpl.isFeatured ? 'Unfeature' : 'Feature template'}
                          className={`p-1.5 border cursor-pointer ${
                            tpl.isFeatured
                              ? 'border-[#292826] bg-[#F7F4EF] text-[#292826]'
                              : 'border-[#E8E0D6] text-[#66615A] hover:text-[#292826]'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${tpl.isFeatured ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(tpl)}
                          title="Edit metadata"
                          className="p-1.5 border border-[#E8E0D6] text-[#66615A] hover:text-[#292826] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(tpl.id)}
                          title="Delete template"
                          className="p-1.5 border border-[#E8E0D6] text-[#66615A] hover:text-[#8F352E] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <TemplatePreviewModal
        template={previewTemplate}
        onClose={() => setPreviewTemplate(null)}
      />
    </div>
  );
}
