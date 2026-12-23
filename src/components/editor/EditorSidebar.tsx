import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Circle,
  Copy,
  ExternalLink,
  Heart,
  Images,
  Layers,
  LayoutGrid,
  Minus as LineIcon,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shapes,
  Sparkles,
  Square,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { useEditorStore, type EditorLeftTab } from '../../store/editorStore';
import { useAssetLibraryStore } from '../../store/assetLibraryStore';
import { computeAssetUsageIndex } from '../../features/assets/usageTracker';
import { EDITORIAL_TEXT_PRESETS } from '../../features/editor/objectFactory';
import { LAYOUT_PRESETS } from '../../features/templates/layoutPresets';
import {
  layoutPresetToTemplatePage,
  parsePersonalTemplatePayload,
} from '../../features/templates/templateEngine';
import type { StudioPhotoItem } from '../../features/editor/demoAlbum';
import type { AssetRecord } from '../../types/asset';
import type { TemplateLayoutGroup } from '../../types/template';
import { TemplatePageRenderer } from '../templates/TemplatePageRenderer';
import { EditorLayerPanel } from './EditorLayerPanel';

const LEFT_TABS: { id: EditorLeftTab; label: string; icon: typeof Upload }[] = [
  { id: 'uploads', label: 'Uploads', icon: Upload },
  { id: 'photos', label: 'Photos', icon: Images },
  { id: 'layouts', label: 'Layouts', icon: LayoutGrid },
  { id: 'backgrounds', label: 'Paper', icon: Palette },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'elements', label: 'Elements', icon: Shapes },
  { id: 'layers', label: 'Layers', icon: Layers },
];

type LayoutDrawerFilter = 'all' | TemplateLayoutGroup | 'saved';

const LAYOUT_FILTER_TABS: Array<{ id: LayoutDrawerFilter; label: string }> = [
  { id: 'all', label: 'All (27)' },
  { id: 'single-image', label: 'Single' },
  { id: 'two-image', label: 'Two' },
  { id: 'three-image', label: 'Three' },
  { id: 'four-image', label: 'Four' },
  { id: 'multi-image', label: 'Multi' },
  { id: 'special', label: 'Special' },
  { id: 'saved', label: 'My Saved' },
];

const EDITORIAL_PAPER_SWATCHES = [
  { name: 'Pure White', hex: '#FFFFFF' },
  { name: 'Warm Ivory', hex: '#F7F4EF' },
  { name: 'Soft Beige', hex: '#E8E0D6' },
  { name: 'Warm Grey', hex: '#A9A39B' },
  { name: 'Charcoal', hex: '#292826' },
  { name: 'Chantilly Cream', hex: '#F2ECE4' },
  { name: 'Stone Linen', hex: '#DDD5C9' },
  { name: 'Muted Slate', hex: '#66615A' },
];

export function EditorSidebar() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [layoutFilter, setLayoutFilter] = useState<LayoutDrawerFilter>('all');
  const [renamingTplId, setRenamingTplId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [photoSearch, setPhotoSearch] = useState('');
  const [photoUsageFilter, setPhotoUsageFilter] = useState<'all' | 'unused' | 'used' | 'favorites'>('all');
  const [photoFolderFilter, setPhotoFolderFilter] = useState<string>('all');

  const {
    project,
    isDemoMode,
    pages,
    activePageId,
    selectedPageIds,
    selectedObjectIds,
    activeLeftTab,
    personalTemplates,
    setActiveLeftTab,
    setActivePageId,
    selectObject,
    addImageObject,
    replaceImageSrc,
    addTextPreset,
    addShapeObject,
    requestApplyLayout,
    setSaveTemplateModalOpen,
    renamePersonalTemplate,
    deletePersonalTemplate,
    clearMultiSelectedPages,
    updatePageBackground,
    updatePageBackgroundImage,
  } = useEditorStore();

  const libraryAssets = useAssetLibraryStore((s) => s.assets);
  const libraryFolders = useAssetLibraryStore((s) => s.folders);
  const uploadQueue = useAssetLibraryStore((s) => s.uploadQueue);
  const skipExactDuplicates = useAssetLibraryStore((s) => s.skipExactDuplicates);
  const setSkipExactDuplicates = useAssetLibraryStore((s) => s.setSkipExactDuplicates);
  const enqueueFilesForUpload = useAssetLibraryStore((s) => s.enqueueFilesForUpload);
  const cancelUploadItem = useAssetLibraryStore((s) => s.cancelUploadItem);
  const retryUploadItem = useAssetLibraryStore((s) => s.retryUploadItem);
  const clearUploadQueue = useAssetLibraryStore((s) => s.clearUploadQueue);

  const activePage = pages.find((p) => p.id === activePageId);
  const orientation = project?.dimensions.orientation ?? 'square';

  const selectedImageObject = useMemo(() => {
    if (!activePage || selectedObjectIds.length !== 1) return null;
    const obj = activePage.objects.find((o) => o.id === selectedObjectIds[0]);
    return obj?.type === 'image' ? obj : null;
  }, [activePage, selectedObjectIds]);

  const usageIndex = useMemo(
    () =>
      computeAssetUsageIndex(
        libraryAssets,
        project ? [{ projectId: project.id, projectTitle: project.title, pages }] : []
      ),
    [libraryAssets, project, pages]
  );

  const activeLibraryAssets = useMemo(
    () => libraryAssets.filter((a) => !a.isTrashed),
    [libraryAssets]
  );

  const filteredPhotos = useMemo(() => {
    const q = photoSearch.trim().toLowerCase();
    return activeLibraryAssets.filter((asset) => {
      if (photoUsageFilter === 'used' && !usageIndex.usedAssetIds.has(asset.id)) return false;
      if (photoUsageFilter === 'unused' && !usageIndex.unusedAssetIds.has(asset.id)) return false;
      if (photoUsageFilter === 'favorites' && !asset.isFavorite) return false;
      if (photoFolderFilter !== 'all' && asset.folderId !== photoFolderFilter) return false;
      if (q) {
        const hay = `${asset.fileName} ${(asset.tags ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeLibraryAssets, photoUsageFilter, photoFolderFilter, photoSearch, usageIndex]);

  const assetToStudioPhoto = (asset: AssetRecord): StudioPhotoItem => ({
    id: asset.id,
    name: asset.fileName,
    src: asset.previewUrl || asset.originalUrl || asset.thumbnailUrl || '',
    thumbnailUrl: asset.thumbnailUrl || asset.previewUrl || asset.originalUrl || '',
    widthPx: asset.widthPx,
    heightPx: asset.heightPx,
    source: asset.id.startsWith('sample_') ? 'studio-sample' : 'uploaded',
  });

  const visiblePresets = useMemo(() => {
    if (layoutFilter === 'saved') return [];
    if (layoutFilter === 'all') return LAYOUT_PRESETS;
    return LAYOUT_PRESETS.filter((p) => p.group === layoutFilter);
  }, [layoutFilter]);

  const handlePhotoDragStart = (e: React.DragEvent, asset: AssetRecord) => {
    e.dataTransfer.setData('application/x-leqir-photo', JSON.stringify(assetToStudioPhoto(asset)));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void enqueueFilesForUpload(Array.from(e.target.files), {
        projectId: project?.id,
      });
      e.target.value = '';
    }
  };

  const commitRename = async (id: string) => {
    if (renameDraft.trim()) {
      await renamePersonalTemplate(id, renameDraft.trim());
    }
    setRenamingTplId(null);
    setRenameDraft('');
  };

  const fullLibraryPath = isDemoMode ? '/library/demo' : '/dashboard/library';

  return (
    <aside className="hidden md:flex shrink-0 bg-white border-r border-[#E8E0D6] z-10">
      {/* Vertical 7-Tab Navigation Rail */}
      <nav
        aria-label="Editor tools"
        className="w-[68px] border-r border-[#E8E0D6] py-2.5 flex flex-col items-center gap-1 bg-[#FAF8F5]"
      >
        {LEFT_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeLeftTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`tab-${tab.id}`}
              onClick={() => setActiveLeftTab(tab.id)}
              className={`w-14 py-2 flex flex-col items-center gap-1 text-[10px] transition-colors cursor-pointer ${
                active
                  ? 'bg-[#292826] text-white'
                  : 'text-[#66615A] hover:text-[#292826] hover:bg-[#E8E0D6]/50'
              }`}
            >
              <Icon className="w-4 h-4" strokeWidth={1.5} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Drawer Content */}
      <div className="w-72 p-4 overflow-y-auto bg-white">
        {/* 1. UPLOADS TAB (PHASE 4 BULK UPLOAD ENGINE) */}
        {activeLeftTab === 'uploads' && (
          <div className="space-y-3.5" data-testid="uploads-drawer">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#292826]">Bulk Upload Photographs</p>
                <p className="text-[11px] text-[#66615A] mt-0.5 leading-relaxed">
                  JPEG, PNG, WebP, or TIFF up to 100 MB. Originals remain untouched for export.
                </p>
              </div>
              <Link
                to={fullLibraryPath}
                title="Open Full Image Library"
                className="text-[10px] text-[#292826] underline underline-offset-2 shrink-0 flex items-center gap-0.5"
              >
                Library
                <ExternalLink className="w-2.5 h-2.5" />
              </Link>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              aria-label="Upload photographs into album"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files?.length) {
                  void enqueueFilesForUpload(Array.from(e.dataTransfer.files), {
                    projectId: project?.id,
                  });
                }
              }}
              className="w-full border border-dashed border-[#A9A39B] hover:border-[#292826] bg-[#F7F4EF] py-5 px-3 text-center transition-colors cursor-pointer"
            >
              <Upload className="w-5 h-5 text-[#292826] mx-auto mb-1.5" strokeWidth={1.5} />
              <p className="text-xs font-medium text-[#292826]">Choose or Drop Photos</p>
              <p className="text-[10px] text-[#66615A] mt-1">
                Multi-file · SHA-256 duplicate check
              </p>
            </button>

            <label className="flex items-center gap-2 text-[11px] text-[#66615A] cursor-pointer">
              <input
                type="checkbox"
                checked={skipExactDuplicates}
                onChange={(e) => setSkipExactDuplicates(e.target.checked)}
                className="accent-[#292826]"
              />
              <span>Skip exact duplicates (SHA-256)</span>
            </label>

            {uploadQueue.length > 0 && (
              <div className="border border-[#E8E0D6] bg-white">
                <div className="px-2.5 py-2 bg-[#F7F4EF] border-b border-[#E8E0D6] flex items-center justify-between">
                  <span className="font-mono text-[10px] text-[#292826]">
                    Queue ({uploadQueue.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => clearUploadQueue(false)}
                    className="text-[10px] text-[#66615A] hover:text-[#292826] underline"
                  >
                    Clear
                  </button>
                </div>
                <div className="divide-y divide-[#E8E0D6] max-h-56 overflow-y-auto">
                  {uploadQueue.map((u) => {
                    const isRunning = ['queued', 'validating', 'processing', 'uploading'].includes(
                      u.status
                    );
                    return (
                      <div key={u.id} className="p-2 text-[11px] space-y-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-[#292826] font-medium">{u.fileName}</span>
                          {isRunning ? (
                            <button
                              type="button"
                              onClick={() => cancelUploadItem(u.id)}
                              className="text-[10px] text-[#8F352E] shrink-0"
                            >
                              Cancel
                            </button>
                          ) : u.status === 'failed' && u.file ? (
                            <button
                              type="button"
                              onClick={() => void retryUploadItem(u.id, { projectId: project?.id })}
                              className="text-[10px] text-[#292826] inline-flex items-center gap-0.5 shrink-0"
                            >
                              <RefreshCw className="w-2.5 h-2.5" />
                              Retry
                            </button>
                          ) : (
                            <span className="font-mono text-[10px] text-[#66615A] shrink-0">
                              {u.progress}%
                            </span>
                          )}
                        </div>
                        {isRunning && (
                          <div className="h-1 bg-[#E8E0D6] w-full">
                            <div
                              className="h-full bg-[#292826] transition-all"
                              style={{ width: `${u.progress}%` }}
                            />
                          </div>
                        )}
                        {u.status === 'completed' && (
                          <p className="text-[10px] text-[#2F5E45] flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" />
                            <span>Ready in library</span>
                          </p>
                        )}
                        {u.status === 'duplicate-skipped' && (
                          <p className="text-[10px] text-[#7A541C] flex items-center gap-1">
                            <Copy className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{u.error}</span>
                          </p>
                        )}
                        {u.status === 'failed' && (
                          <p role="alert" className="text-[10px] text-[#8F352E] leading-snug">
                            {u.error}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeLibraryAssets.filter((a) => !a.id.startsWith('sample_')).length > 0 && (
              <div>
                <p className="text-[10px] uppercase tracking-[0.14em] text-[#66615A] mb-2">
                  Uploaded ({activeLibraryAssets.filter((a) => !a.id.startsWith('sample_')).length})
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {activeLibraryAssets
                    .filter((a) => !a.id.startsWith('sample_'))
                    .map((asset) => {
                      const usageCount = usageIndex.byAssetId[asset.id]?.usageCount ?? 0;
                      return (
                        <button
                          key={asset.id}
                          type="button"
                          draggable
                          onDragStart={(e) => handlePhotoDragStart(e, asset)}
                          onClick={() => addImageObject(assetToStudioPhoto(asset))}
                          title={`Click or drag "${asset.fileName}" onto page`}
                          className="group relative aspect-[4/3] overflow-hidden border border-[#E8E0D6] hover:border-[#292826] bg-[#F7F4EF] cursor-grab active:cursor-grabbing"
                        >
                          <img
                            src={asset.thumbnailUrl || asset.previewUrl || asset.originalUrl}
                            alt={asset.fileName}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                          />
                          <span className="absolute top-1 left-1 px-1 py-0.5 bg-[#292826]/85 text-white font-mono text-[9px]">
                            {usageCount > 0 ? `×${usageCount}` : 'New'}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. PHOTOS TAB (PHASE 4 INTEGRATED ASSET LIBRARY) */}
        {activeLeftTab === 'photos' && (
          <div className="space-y-3" data-testid="photos-drawer">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#292826]">Photo Library</p>
                <p className="font-mono text-[10px] text-[#66615A]">
                  {usageIndex.totalUsedAssets} used · {usageIndex.totalUnusedAssets} unused
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveLeftTab('uploads')}
                  className="text-[11px] text-[#292826] underline underline-offset-2 cursor-pointer"
                >
                  Upload
                </button>
                <Link
                  to={fullLibraryPath}
                  title="Open Full Asset Library"
                  className="text-[11px] text-[#66615A] hover:text-[#292826]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* Missing Assets Alert Banner */}
            {usageIndex.missingReferences.length > 0 && (
              <div
                role="alert"
                data-testid="missing-assets-banner"
                className="p-2.5 bg-[#FDF4F3] border border-[#8F352E]/40 text-[11px] space-y-1.5"
              >
                <p className="font-medium text-[#8F352E] flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {usageIndex.missingReferences.length} Missing / Trashed{' '}
                    {usageIndex.missingReferences.length === 1 ? 'Asset' : 'Assets'}
                  </span>
                </p>
                <div className="space-y-1">
                  {usageIndex.missingReferences.slice(0, 3).map((ref) => (
                    <button
                      key={`${ref.pageId}_${ref.objectId}`}
                      type="button"
                      onClick={() => {
                        setActivePageId(ref.pageId);
                        selectObject(ref.objectId, ref.pageId, false);
                      }}
                      className="w-full text-left px-2 py-1 bg-white border border-[#8F352E]/30 text-[10px] text-[#292826] hover:border-[#8F352E] flex items-center justify-between"
                    >
                      <span className="truncate">{ref.objectLabel}</span>
                      <span className="font-mono text-[#8F352E] shrink-0">
                        Pg {ref.pageNumber} → Fix
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Search & Filters */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#66615A] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="Search album photos"
                  value={photoSearch}
                  onChange={(e) => setPhotoSearch(e.target.value)}
                  placeholder="Search filename or tag…"
                  className="w-full h-8 pl-7 pr-2 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
                />
              </div>

              <div className="grid grid-cols-4 border border-[#E8E0D6]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'unused', label: 'Unused' },
                    { id: 'used', label: 'Used' },
                    { id: 'favorites', label: 'Favs' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`photos-filter-${item.id}`}
                    onClick={() => setPhotoUsageFilter(item.id)}
                    className={`py-1 text-[10px] cursor-pointer ${
                      photoUsageFilter === item.id
                        ? 'bg-[#292826] text-white'
                        : 'bg-white text-[#66615A] hover:text-[#292826]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {libraryFolders.length > 0 && (
                <select
                  aria-label="Filter photos by folder"
                  value={photoFolderFilter}
                  onChange={(e) => setPhotoFolderFilter(e.target.value)}
                  className="w-full h-7 px-2 bg-white border border-[#E8E0D6] text-[11px] text-[#292826]"
                >
                  <option value="all">Folder: All Folders</option>
                  {libraryFolders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {filteredPhotos.length === 0 ? (
              <p className="text-xs text-[#66615A] py-6 text-center border border-dashed border-[#E8E0D6]">
                No photographs match this filter.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {filteredPhotos.map((asset, index) => {
                  const usageCount = usageIndex.byAssetId[asset.id]?.usageCount ?? 0;
                  const studioItem = assetToStudioPhoto(asset);
                  return (
                    <div
                      key={asset.id}
                      className="group relative aspect-[4/3] overflow-hidden border border-[#E8E0D6] hover:border-[#292826] bg-[#F7F4EF]"
                    >
                      <button
                        type="button"
                        data-testid={`photo-tile-${index}`}
                        draggable
                        onDragStart={(e) => handlePhotoDragStart(e, asset)}
                        onClick={() => addImageObject(studioItem)}
                        title={`Click to add or drag "${asset.fileName}" onto canvas`}
                        className="w-full h-full block cursor-grab active:cursor-grabbing text-left"
                      >
                        <img
                          src={studioItem.thumbnailUrl}
                          alt={asset.fileName}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform"
                        />
                      </button>

                      {/* Live Usage Badge */}
                      <span
                        data-testid={`photo-usage-${asset.id}`}
                        className={`absolute top-1 left-1 px-1 py-0.5 font-mono text-[9px] pointer-events-none ${
                          usageCount > 0
                            ? 'bg-[#292826]/90 text-white'
                            : 'bg-white/90 text-[#66615A] border border-[#E8E0D6]'
                        }`}
                      >
                        {usageCount > 0 ? `Used ×${usageCount}` : 'Unused'}
                      </span>

                      {asset.isFavorite && (
                        <Heart
                          className={`w-3 h-3 text-white fill-white drop-shadow absolute top-1.5 right-1.5 pointer-events-none ${
                            selectedImageObject ? 'group-hover:opacity-0 transition-opacity' : ''
                          }`}
                        />
                      )}

                      {/* Quick Replace Selected Frame Action (top-right so bottom filename never collides) */}
                      {selectedImageObject && activePage && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            replaceImageSrc(selectedImageObject.id, studioItem, activePage.id);
                          }}
                          className="absolute top-1 right-1 px-1.5 py-0.5 bg-[#292826] text-white text-[9px] uppercase tracking-[0.08em] opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer z-10"
                        >
                          Replace
                        </button>
                      )}

                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#292826]/80 to-transparent px-1.5 py-1 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                        <p className="text-[10px] text-white truncate">{asset.fileName}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 3. LAYOUTS & PERSONAL TEMPLATES TAB (PHASE 3) */}
        {activeLeftTab === 'layouts' && (
          <div className="space-y-3.5" data-testid="layouts-drawer">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#292826]">Layout Presets & Saved</p>
                <p className="text-[11px] text-[#66615A] mt-0.5 leading-relaxed">
                  Apply to active page or insert as a new editable page.
                </p>
              </div>
            </div>

            {/* Save Current as Personal Template CTA */}
            <button
              type="button"
              data-testid="btn-open-save-template"
              onClick={() => setSaveTemplateModalOpen(true)}
              className="w-full py-2 px-3 bg-[#F7F4EF] border border-[#292826]/30 hover:border-[#292826] text-xs text-[#292826] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Save Current as Template
            </button>

            {/* Multi-Page Selection Notice */}
            {selectedPageIds.length > 0 && (
              <div className="bg-[#292826] text-white px-3 py-2 text-[11px] flex items-center justify-between gap-2">
                <span>
                  Target: {selectedPageIds.length}{' '}
                  {selectedPageIds.length === 1 ? 'selected page' : 'selected pages'}
                </span>
                <button
                  type="button"
                  onClick={clearMultiSelectedPages}
                  className="underline text-[#E8E0D6] hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Group Filter Buttons */}
            <div className="flex flex-wrap gap-1">
              {LAYOUT_FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`layout-group-${tab.id}`}
                  onClick={() => setLayoutFilter(tab.id)}
                  className={`px-2 py-1 text-[10px] border transition-colors cursor-pointer ${
                    layoutFilter === tab.id
                      ? 'bg-[#292826] text-white border-[#292826]'
                      : 'bg-white text-[#66615A] border-[#E8E0D6] hover:border-[#292826] hover:text-[#292826]'
                  }`}
                >
                  {tab.id === 'saved' ? `My Saved (${personalTemplates.length})` : tab.label}
                </button>
              ))}
            </div>

            {/* Personal Saved Templates List */}
            {layoutFilter === 'saved' ? (
              <div className="space-y-2.5" data-testid="saved-templates-list">
                {personalTemplates.length === 0 ? (
                  <div className="border border-dashed border-[#E8E0D6] bg-[#FAF8F5] p-5 text-center">
                    <p className="text-xs font-medium text-[#292826] mb-1">
                      No saved personal templates yet
                    </p>
                    <p className="text-[11px] text-[#66615A] leading-relaxed mb-3">
                      Save your current page, spread, or entire album to reuse its exact layout in
                      future projects.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSaveTemplateModalOpen(true)}
                      className="px-3 py-1.5 bg-[#292826] text-white text-[11px] cursor-pointer"
                    >
                      Save Current Page
                    </button>
                  </div>
                ) : (
                  personalTemplates.map((tpl) => {
                    const parsed = parsePersonalTemplatePayload(tpl.pagesJson);
                    const previewPage = parsed?.pages[0];
                    const isRenaming = renamingTplId === tpl.id;

                    return (
                      <div
                        key={tpl.id}
                        data-testid={`personal-tpl-${tpl.id}`}
                        className="border border-[#E8E0D6] bg-white p-2.5 space-y-2"
                      >
                        {previewPage && (
                          <div className="bg-[#F7F4EF] p-2 flex justify-center">
                            <div className="w-28">
                              <TemplatePageRenderer
                                page={previewPage}
                                orientation={tpl.orientation}
                                showPhotos={false}
                                compact={true}
                              />
                            </div>
                          </div>
                        )}

                        {isRenaming ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void commitRename(tpl.id);
                                if (e.key === 'Escape') setRenamingTplId(null);
                              }}
                              className="flex-1 px-2 py-1 text-xs border border-[#292826] outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => void commitRename(tpl.id)}
                              aria-label="Confirm rename"
                              className="p-1 bg-[#292826] text-white cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingTplId(null)}
                              aria-label="Cancel rename"
                              className="p-1 border border-[#E8E0D6] text-[#66615A] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-1">
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-[#292826] truncate">
                                {tpl.name}
                              </p>
                              <p className="text-[10px] text-[#66615A] font-mono">
                                {tpl.templateScope ?? 'page'} · {tpl.category} ·{' '}
                                {parsed?.pages.length ?? 1}p
                              </p>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                title="Rename template"
                                onClick={() => {
                                  setRenamingTplId(tpl.id);
                                  setRenameDraft(tpl.name);
                                }}
                                className="p-1 text-[#66615A] hover:text-[#292826] cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                title="Delete template"
                                onClick={() => void deletePersonalTemplate(tpl.id)}
                                className="p-1 text-[#66615A] hover:text-[#8F352E] cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        )}

                        {previewPage && (
                          <div className="grid grid-cols-2 gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                requestApplyLayout(previewPage, {
                                  sourceOrientation: tpl.orientation,
                                })
                              }
                              className="py-1.5 bg-[#292826] text-white text-[11px] hover:bg-[#3f3d3a] cursor-pointer"
                            >
                              Apply
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                requestApplyLayout(previewPage, {
                                  forceInsertNew: true,
                                  sourceOrientation: tpl.orientation,
                                })
                              }
                              className="py-1.5 border border-[#E8E0D6] text-[11px] text-[#292826] hover:border-[#292826] inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              New Page
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              /* 27 Built-in Structured Layout Presets */
              <div className="grid grid-cols-2 gap-2" data-testid="layout-presets-grid">
                {visiblePresets.map((preset) => {
                  const pageDef = layoutPresetToTemplatePage(preset);
                  const isCurrent = activePage?.layoutId === preset.id;
                  return (
                    <div
                      key={preset.id}
                      data-testid={`layout-preset-${preset.id}`}
                      className={`border p-2 flex flex-col justify-between transition-colors ${
                        isCurrent
                          ? 'border-[#292826] bg-[#F7F4EF]'
                          : 'border-[#E8E0D6] bg-white hover:border-[#A9A39B]'
                      }`}
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => requestApplyLayout(pageDef)}
                          title={`Apply "${preset.name}" — ${preset.description}`}
                          className="w-full mb-2 cursor-pointer"
                        >
                          <TemplatePageRenderer
                            page={pageDef}
                            orientation={orientation}
                            showPhotos={false}
                            compact={true}
                          />
                        </button>
                        <p className="text-[11px] font-medium text-[#292826] leading-tight truncate">
                          {preset.name}
                        </p>
                        <p className="text-[9px] font-mono text-[#66615A] mt-0.5">
                          {preset.imageSlotCount} {preset.imageSlotCount === 1 ? 'frame' : 'frames'}
                        </p>
                      </div>

                      <div className="mt-2 pt-1.5 border-t border-[#E8E0D6] flex items-center justify-between gap-1">
                        <button
                          type="button"
                          data-testid={`apply-preset-${preset.id}`}
                          onClick={() => requestApplyLayout(pageDef)}
                          className="text-[10px] font-medium text-[#292826] hover:underline cursor-pointer"
                        >
                          Apply
                        </button>
                        <button
                          type="button"
                          data-testid={`insert-preset-${preset.id}`}
                          onClick={() => requestApplyLayout(pageDef, { forceInsertNew: true })}
                          title={`Insert new page with ${preset.name}`}
                          className="text-[10px] text-[#66615A] hover:text-[#292826] inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Plus className="w-2.5 h-2.5" />
                          Page
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 4. BACKGROUNDS TAB */}
        {activeLeftTab === 'backgrounds' && (
          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium text-[#292826]">Paper Ground</p>
              <p className="text-[11px] text-[#66615A] mt-0.5">
                Choose archival paper tones for the active page.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {EDITORIAL_PAPER_SWATCHES.map((swatch) => {
                const isCurrent =
                  activePage?.backgroundColor?.toLowerCase() === swatch.hex.toLowerCase() &&
                  !activePage?.backgroundImageUrl;
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => updatePageBackground(swatch.hex)}
                    className={`flex items-center gap-2 p-2 border text-left cursor-pointer ${
                      isCurrent
                        ? 'border-[#292826] bg-[#F7F4EF]'
                        : 'border-[#E8E0D6] hover:border-[#A9A39B]'
                    }`}
                  >
                    <span
                      className="w-5 h-5 border border-[#292826]/20 shrink-0"
                      style={{ backgroundColor: swatch.hex }}
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#292826] truncate">{swatch.name}</p>
                      <p className="font-mono text-[9px] text-[#66615A]">{swatch.hex}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[#E8E0D6]">
              <label
                htmlFor="custom-bg-color"
                className="block text-[11px] text-[#66615A] mb-1.5"
              >
                Custom Colour
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="custom-bg-color"
                  type="color"
                  value={activePage?.backgroundColor || '#FFFFFF'}
                  onChange={(e) => updatePageBackground(e.target.value)}
                  className="w-9 h-8 border border-[#E8E0D6] cursor-pointer bg-white"
                />
                <span className="font-mono text-xs text-[#292826]">
                  {activePage?.backgroundColor || '#FFFFFF'}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-[#E8E0D6] space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[#292826]">Full-Bleed Photo Backdrop</p>
                {activePage?.backgroundImageUrl && (
                  <button
                    type="button"
                    onClick={() => updatePageBackgroundImage('')}
                    className="text-[11px] text-[#8F352E] underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {activeLibraryAssets.slice(0, 6).map((asset) => {
                  const photo = assetToStudioPhoto(asset);
                  return (
                    <button
                      key={`bg_${photo.id}`}
                      type="button"
                      onClick={() => updatePageBackgroundImage(photo.src)}
                      title={`Use "${photo.name}" as page backdrop`}
                      className="aspect-square overflow-hidden border border-[#E8E0D6] hover:border-[#292826] cursor-pointer"
                    >
                      <img
                        src={photo.thumbnailUrl}
                        alt={photo.name}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* 5. TEXT TAB */}
        {activeLeftTab === 'text' && (
          <div className="space-y-3">
            <div>
              <p className="text-xs font-medium text-[#292826]">Editorial Typography</p>
              <p className="text-[11px] text-[#66615A] mt-0.5">
                Click any style to insert, then double-click on canvas to edit inline.
              </p>
            </div>

            <div className="space-y-2">
              {EDITORIAL_TEXT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`text-preset-${preset.id}`}
                  onClick={() => addTextPreset(preset)}
                  className="w-full text-left p-3 border border-[#E8E0D6] hover:border-[#292826] bg-white hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                >
                  <p className="text-[10px] uppercase tracking-[0.14em] text-[#66615A] mb-1">
                    {preset.title}
                  </p>
                  <p
                    style={{
                      fontFamily: preset.fontFamily,
                      fontStyle: preset.fontStyle,
                      letterSpacing: `${Math.min(0.16, preset.letterSpacingEm)}em`,
                    }}
                    className="text-sm text-[#292826] truncate"
                  >
                    {preset.preview}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 6. ELEMENTS TAB */}
        {activeLeftTab === 'elements' && (
          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium text-[#292826]">Geometric Forms</p>
              <p className="text-[11px] text-[#66615A] mt-0.5">
                Matte blocks, framing circles, and editorial hairline rules.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                data-testid="add-shape-rectangle"
                onClick={() => addShapeObject('rectangle')}
                className="flex flex-col items-center gap-1.5 p-3 border border-[#E8E0D6] hover:border-[#292826] bg-[#FAF8F5] text-[11px] text-[#292826] cursor-pointer"
              >
                <Square className="w-5 h-5" strokeWidth={1.3} />
                Matte
              </button>
              <button
                type="button"
                data-testid="add-shape-circle"
                onClick={() => addShapeObject('circle')}
                className="flex flex-col items-center gap-1.5 p-3 border border-[#E8E0D6] hover:border-[#292826] bg-[#FAF8F5] text-[11px] text-[#292826] cursor-pointer"
              >
                <Circle className="w-5 h-5" strokeWidth={1.3} />
                Circle
              </button>
              <button
                type="button"
                data-testid="add-shape-line"
                onClick={() => addShapeObject('line')}
                className="flex flex-col items-center gap-1.5 p-3 border border-[#E8E0D6] hover:border-[#292826] bg-[#FAF8F5] text-[11px] text-[#292826] cursor-pointer"
              >
                <LineIcon className="w-5 h-5" strokeWidth={1.3} />
                Rule
              </button>
            </div>

            <div className="pt-3 border-t border-[#E8E0D6] space-y-2">
              <p className="text-xs font-medium text-[#292826]">Editorial Ornaments</p>
              <button
                type="button"
                onClick={() => addShapeObject('decorative', 'monogram-frame')}
                className="w-full flex items-center gap-2.5 p-2.5 border border-[#E8E0D6] hover:border-[#292826] text-left text-xs text-[#292826] cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#66615A]" strokeWidth={1.4} />
                <div>
                  <p className="font-medium">Monogram Seal</p>
                  <p className="text-[10px] text-[#66615A]">Double-ring cover crest</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => addShapeObject('decorative', 'editorial-divider')}
                className="w-full flex items-center gap-2.5 p-2.5 border border-[#E8E0D6] hover:border-[#292826] text-left text-xs text-[#292826] cursor-pointer"
              >
                <LineIcon className="w-4 h-4 text-[#66615A]" strokeWidth={1.4} />
                <div>
                  <p className="font-medium">Diamond Rule Divider</p>
                  <p className="text-[10px] text-[#66615A]">Centered chapter flourish</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => addShapeObject('decorative', 'arch-frame')}
                className="w-full flex items-center gap-2.5 p-2.5 border border-[#E8E0D6] hover:border-[#292826] text-left text-xs text-[#292826] cursor-pointer"
              >
                <Square className="w-4 h-4 text-[#66615A]" strokeWidth={1.4} />
                <div>
                  <p className="font-medium">Arch Frame Outline</p>
                  <p className="text-[10px] text-[#66615A]">Architectural wedding frame</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => addShapeObject('decorative', 'corner-ornament')}
                className="w-full flex items-center gap-2.5 p-2.5 border border-[#E8E0D6] hover:border-[#292826] text-left text-xs text-[#292826] cursor-pointer"
              >
                <Shapes className="w-4 h-4 text-[#66615A]" strokeWidth={1.4} />
                <div>
                  <p className="font-medium">Corner Brackets</p>
                  <p className="text-[10px] text-[#66615A]">Minimal gallery corners</p>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* 7. LAYERS TAB */}
        {activeLeftTab === 'layers' && <EditorLayerPanel />}
      </div>
    </aside>
  );
}
