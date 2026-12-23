import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Folder,
  FolderPlus,
  Grid2x2,
  Heart,
  Image as ImageIcon,
  Layers,
  List,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  filterAndSortAssets,
  paginateAssets,
} from '../../features/assets/assetFilterEngine';
import { detectDuplicateGroups } from '../../features/assets/duplicateEngine';
import { evaluateAssetAtPrintSize } from '../../features/assets/resolutionEngine';
import { computeAssetUsageIndex } from '../../features/assets/usageTracker';
import { useAssetLibraryStore } from '../../store/assetLibraryStore';
import type {
  AssetFileSizeFilter,
  AssetResolutionTier,
  AssetSidebarSection,
  AssetSortKey,
} from '../../types/asset';
import { AssetInspectorPanel } from './AssetInspectorPanel';
import { BulkUploadModal } from './BulkUploadModal';
import { DuplicateComparisonModal } from './DuplicateComparisonModal';

interface LibraryWorkspaceProps {
  mode: 'demo' | 'firebase';
  uid?: string | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function LibraryWorkspace({ mode, uid }: LibraryWorkspaceProps) {
  const initializeLibrary = useAssetLibraryStore((s) => s.initializeLibrary);
  const loading = useAssetLibraryStore((s) => s.loading);
  const error = useAssetLibraryStore((s) => s.error);
  const notice = useAssetLibraryStore((s) => s.notice);
  const setNotice = useAssetLibraryStore((s) => s.setNotice);

  const assets = useAssetLibraryStore((s) => s.assets);
  const folders = useAssetLibraryStore((s) => s.folders);
  const collections = useAssetLibraryStore((s) => s.collections);
  const projectsWithPages = useAssetLibraryStore((s) => s.projectsWithPages);

  const filter = useAssetLibraryStore((s) => s.filter);
  const setFilter = useAssetLibraryStore((s) => s.setFilter);
  const resetFilters = useAssetLibraryStore((s) => s.resetFilters);
  const viewMode = useAssetLibraryStore((s) => s.viewMode);
  const setViewMode = useAssetLibraryStore((s) => s.setViewMode);
  const selectedAssetIds = useAssetLibraryStore((s) => s.selectedAssetIds);
  const activeAssetId = useAssetLibraryStore((s) => s.activeAssetId);
  const minWarningDpi = useAssetLibraryStore((s) => s.minWarningDpi);
  const duplicateModalGroupId = useAssetLibraryStore((s) => s.duplicateModalGroupId);
  const setDuplicateModalGroupId = useAssetLibraryStore((s) => s.setDuplicateModalGroupId);

  const setActiveAssetId = useAssetLibraryStore((s) => s.setActiveAssetId);
  const toggleSelectAsset = useAssetLibraryStore((s) => s.toggleSelectAsset);
  const selectAllVisible = useAssetLibraryStore((s) => s.selectAllVisible);
  const clearSelection = useAssetLibraryStore((s) => s.clearSelection);

  const createFolder = useAssetLibraryStore((s) => s.createFolder);
  const deleteFolder = useAssetLibraryStore((s) => s.deleteFolder);
  const createCollection = useAssetLibraryStore((s) => s.createCollection);
  const deleteCollection = useAssetLibraryStore((s) => s.deleteCollection);

  const moveAssetsToFolder = useAssetLibraryStore((s) => s.moveAssetsToFolder);
  const assignAssetsToCollection = useAssetLibraryStore((s) => s.assignAssetsToCollection);
  const addTagsToAssets = useAssetLibraryStore((s) => s.addTagsToAssets);
  const toggleFavorite = useAssetLibraryStore((s) => s.toggleFavorite);
  const softDeleteAssets = useAssetLibraryStore((s) => s.softDeleteAssets);
  const restoreAssets = useAssetLibraryStore((s) => s.restoreAssets);
  const permanentlyDeleteAssets = useAssetLibraryStore((s) => s.permanentlyDeleteAssets);
  const emptyTrash = useAssetLibraryStore((s) => s.emptyTrash);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [showNewCollectionInput, setShowNewCollectionInput] = useState(false);
  const [bulkTagDraft, setBulkTagDraft] = useState('');

  useEffect(() => {
    void initializeLibrary({ mode, uid });
  }, [initializeLibrary, mode, uid]);

  const usageIndex = useMemo(
    () => computeAssetUsageIndex(assets, projectsWithPages),
    [assets, projectsWithPages]
  );

  const duplicateGroups = useMemo(() => detectDuplicateGroups(assets), [assets]);

  const assetsById = useMemo(
    () => Object.fromEntries(assets.map((a) => [a.id, a])),
    [assets]
  );

  const folderNameById = useMemo(
    () => Object.fromEntries(folders.map((f) => [f.id, f.name])),
    [folders]
  );

  const filteredAssets = useMemo(
    () =>
      filterAndSortAssets(assets, filter, {
        folders,
        collections,
        usageIndex,
        duplicateGroups,
        minWarningDpi,
      }),
    [assets, filter, folders, collections, usageIndex, duplicateGroups, minWarningDpi]
  );

  const paginated = useMemo(
    () => paginateAssets(filteredAssets, filter.page, filter.pageSize),
    [filteredAssets, filter.page, filter.pageSize]
  );

  const activeAsset = useMemo(
    () => filteredAssets.find((a) => a.id === activeAssetId) ?? paginated.items[0] ?? null,
    [filteredAssets, activeAssetId, paginated.items]
  );

  // Sidebar live counts
  const counts = useMemo(() => {
    const active = assets.filter((a) => !a.isTrashed);
    const trashed = assets.filter((a) => a.isTrashed);
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const now = Date.now();
    const recent = active.filter((a) => {
      if (!a.uploadedAt) return false;
      const t = Date.parse(a.uploadedAt);
      return !Number.isNaN(t) && now - t <= sevenDaysMs;
    });
    const dupIds = new Set<string>();
    duplicateGroups.forEach((g) => g.assetIds.forEach((id) => dupIds.add(id)));

    return {
      all: active.length,
      recent: recent.length,
      favorites: active.filter((a) => a.isFavorite).length,
      used: usageIndex.totalUsedAssets,
      unused: usageIndex.totalUnusedAssets,
      duplicates: dupIds.size,
      trash: trashed.length,
    };
  }, [assets, usageIndex, duplicateGroups]);

  const handleSelectSection = (
    section: AssetSidebarSection,
    extra?: { folderId?: string | null; collectionId?: string | null }
  ) => {
    clearSelection();
    setFilter({
      section,
      activeFolderId: extra?.folderId ?? null,
      activeCollectionId: extra?.collectionId ?? null,
      page: 1,
    });
  };

  const handleCreateFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await createFolder(newFolderName.trim());
    setNewFolderName('');
    setShowNewFolderInput(false);
  };

  const handleCreateCollectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCollectionName.trim()) return;
    await createCollection(newCollectionName.trim());
    setNewCollectionName('');
    setShowNewCollectionInput(false);
  };

  const handleBulkTagApply = async (e: React.FormEvent) => {
    e.preventDefault();
    const tags = bulkTagDraft
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (tags.length > 0 && selectedAssetIds.length > 0) {
      await addTagsToAssets(selectedAssetIds, tags);
      setBulkTagDraft('');
    }
  };

  const sectionTitle = (() => {
    switch (filter.section) {
      case 'recent':
        return 'Recent Uploads';
      case 'favorites':
        return 'Favorite Photographs';
      case 'used':
        return 'Used in Albums';
      case 'unused':
        return 'Unused Photographs';
      case 'duplicates':
        return 'Duplicate Review';
      case 'trash':
        return 'Trash';
      case 'folder':
        return folders.find((f) => f.id === filter.activeFolderId)?.name ?? 'Folder';
      case 'collection':
        return collections.find((c) => c.id === filter.activeCollectionId)?.name ?? 'Collection';
      default:
        return 'All Photographs';
    }
  })();

  const sidebarItems: Array<{
    id: AssetSidebarSection;
    label: string;
    count: number;
    icon: typeof ImageIcon;
  }> = [
    { id: 'all', label: 'All Images', count: counts.all, icon: ImageIcon },
    { id: 'recent', label: 'Recent Uploads', count: counts.recent, icon: Clock },
    { id: 'favorites', label: 'Favorites', count: counts.favorites, icon: Heart },
    { id: 'used', label: 'Used Images', count: counts.used, icon: Check },
    { id: 'unused', label: 'Unused Images', count: counts.unused, icon: ImageIcon },
    { id: 'duplicates', label: 'Duplicate Images', count: counts.duplicates, icon: Copy },
    { id: 'trash', label: 'Trash', count: counts.trash, icon: Trash2 },
  ];

  return (
    <div className="flex flex-col lg:flex-row border border-[#E8E0D6] bg-white min-h-[760px]">
      {/* LEFT SIDEBAR */}
      <nav
        aria-label="Image Library Sections"
        className="w-full lg:w-60 shrink-0 bg-[#F7F4EF] border-b lg:border-b-0 lg:border-r border-[#E8E0D6] flex flex-col"
      >
        <div className="p-4 border-b border-[#E8E0D6]">
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="w-full py-2.5 px-4 bg-[#292826] text-white text-xs uppercase tracking-[0.14em] hover:bg-[#3f3d3a] flex items-center justify-center gap-2"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Photos</span>
          </button>
        </div>

        <div className="p-3 space-y-0.5 border-b border-[#E8E0D6]">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const isActive = filter.section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectSection(item.id)}
                className={`w-full px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                  isActive
                    ? 'bg-white text-[#292826] font-medium border border-[#E8E0D6]'
                    : 'text-[#66615A] hover:text-[#292826] hover:bg-white/60 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="font-mono text-[11px]">{item.count}</span>
              </button>
            );
          })}
        </div>

        {/* Folders */}
        <div className="p-3 border-b border-[#E8E0D6]">
          <div className="flex items-center justify-between px-1 mb-2">
            <span className="text-[10px] uppercase tracking-[0.16em] text-[#66615A]">Folders</span>
            <button
              type="button"
              onClick={() => setShowNewFolderInput((v) => !v)}
              aria-label="Create new folder"
              className="p-1 text-[#66615A] hover:text-[#292826]"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          {showNewFolderInput && (
            <form onSubmit={handleCreateFolderSubmit} className="mb-2 flex items-center gap-1">
              <input
                type="text"
                aria-label="New folder name"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Folder name..."
                className="flex-1 min-w-0 h-7 px-2 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
              />
              <button
                type="submit"
                className="h-7 px-2 bg-[#292826] text-white text-[10px] uppercase tracking-[0.1em]"
              >
                Add
              </button>
            </form>
          )}

          <div className="space-y-0.5">
            {folders.map((folder) => {
              const count = assets.filter((a) => !a.isTrashed && a.folderId === folder.id).length;
              const isActive = filter.section === 'folder' && filter.activeFolderId === folder.id;
              return (
                <div
                  key={folder.id}
                  className={`flex items-center justify-between group border ${
                    isActive
                      ? 'bg-white border-[#E8E0D6]'
                      : 'border-transparent hover:bg-white/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSection('folder', { folderId: folder.id })}
                    className={`flex-1 min-w-0 px-2.5 py-1.5 text-left text-xs flex items-center gap-2 ${
                      isActive ? 'text-[#292826] font-medium' : 'text-[#66615A] hover:text-[#292826]'
                    }`}
                  >
                    <Folder className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{folder.name}</span>
                  </button>
                  <div className="flex items-center gap-1 pr-2">
                    <span className="font-mono text-[11px] text-[#66615A]">{count}</span>
                    <button
                      type="button"
                      onClick={() => void deleteFolder(folder.id)}
                      aria-label={`Delete folder ${folder.name}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-[#66615A] hover:text-[#8F352E]"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Collections */}
        <div className="p-3 flex-1">
          <div className="flex items-center justify-between px-1 mb-2">
            <span className="text-[10px] uppercase tracking-[0.16em] text-[#66615A]">
              Collections
            </span>
            <button
              type="button"
              onClick={() => setShowNewCollectionInput((v) => !v)}
              aria-label="Create new collection"
              className="p-1 text-[#66615A] hover:text-[#292826]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {showNewCollectionInput && (
            <form onSubmit={handleCreateCollectionSubmit} className="mb-2 flex items-center gap-1">
              <input
                type="text"
                aria-label="New collection name"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="Collection name..."
                className="flex-1 min-w-0 h-7 px-2 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
              />
              <button
                type="submit"
                className="h-7 px-2 bg-[#292826] text-white text-[10px] uppercase tracking-[0.1em]"
              >
                Add
              </button>
            </form>
          )}

          <div className="space-y-0.5">
            {collections.map((col) => {
              const count = assets.filter(
                (a) => !a.isTrashed && (a.collectionIds ?? []).includes(col.id)
              ).length;
              const isActive =
                filter.section === 'collection' && filter.activeCollectionId === col.id;
              return (
                <div
                  key={col.id}
                  className={`flex items-center justify-between group border ${
                    isActive
                      ? 'bg-white border-[#E8E0D6]'
                      : 'border-transparent hover:bg-white/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSection('collection', { collectionId: col.id })}
                    className={`flex-1 min-w-0 px-2.5 py-1.5 text-left text-xs flex items-center gap-2 ${
                      isActive ? 'text-[#292826] font-medium' : 'text-[#66615A] hover:text-[#292826]'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{col.name}</span>
                  </button>
                  <div className="flex items-center gap-1 pr-2">
                    <span className="font-mono text-[11px] text-[#66615A]">{count}</span>
                    <button
                      type="button"
                      onClick={() => void deleteCollection(col.id)}
                      aria-label={`Delete collection ${col.name}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-[#66615A] hover:text-[#8F352E]"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </nav>

      {/* MAIN CONTENT AREA */}
      <section className="flex-1 min-w-0 flex flex-col bg-white">
        {/* Top Header + Summary */}
        <div className="px-6 py-4 border-b border-[#E8E0D6] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl font-normal text-[#292826]">{sectionTitle}</h2>
            <p className="text-xs text-[#66615A] mt-0.5">
              <span className="font-mono">{filteredAssets.length}</span> shown ·{' '}
              <span className="font-mono">{counts.used}</span> used ·{' '}
              <span className="font-mono">{counts.unused}</span> unused
              {duplicateGroups.length > 0 && (
                <>
                  {' '}
                  · <span className="font-mono text-[#7A541C]">{duplicateGroups.length}</span>{' '}
                  duplicate {duplicateGroups.length === 1 ? 'group' : 'groups'}
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {duplicateGroups.length > 0 && (
              <button
                type="button"
                onClick={() => setDuplicateModalGroupId(duplicateGroups[0].id)}
                className="px-3 py-1.5 border border-[#C99B52]/60 bg-[#FDF8EE] text-[#7A541C] text-xs hover:bg-[#F7EBD3] flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Compare Duplicates ({duplicateGroups.length})</span>
              </button>
            )}

            <div className="flex items-center border border-[#E8E0D6]">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Thumbnail grid view"
                aria-pressed={viewMode === 'grid'}
                className={`p-2 ${
                  viewMode === 'grid'
                    ? 'bg-[#292826] text-white'
                    : 'bg-white text-[#66615A] hover:text-[#292826]'
                }`}
              >
                <Grid2x2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                className={`p-2 ${
                  viewMode === 'list'
                    ? 'bg-[#292826] text-white'
                    : 'bg-white text-[#66615A] hover:text-[#292826]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Feedback banners */}
        {(error || notice) && (
          <div
            role="status"
            className={`px-6 py-2.5 border-b border-[#E8E0D6] text-xs flex items-center justify-between ${
              error ? 'bg-[#FDF4F3] text-[#8F352E]' : 'bg-[#F7F4EF] text-[#292826]'
            }`}
          >
            <span>{error || notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="text-[#66615A] hover:text-[#292826]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Search, Sort & Filter Bar */}
        <div className="px-6 py-3 border-b border-[#E8E0D6] bg-[#F7F4EF]/50 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#66615A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search photographs"
                value={filter.searchQuery}
                onChange={(e) => setFilter({ searchQuery: e.target.value })}
                placeholder="Search file name, tags, folder, collection, camera..."
                className="w-full h-9 pl-8 pr-3 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
              />
            </div>

            <select
              aria-label="Sort photographs"
              value={filter.sortBy}
              onChange={(e) => setFilter({ sortBy: e.target.value as AssetSortKey })}
              className="h-9 px-3 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
            >
              <option value="newest">Sort: Newest First</option>
              <option value="oldest">Sort: Oldest First</option>
              <option value="name-asc">Sort: File Name (A–Z)</option>
              <option value="size-desc">Sort: Largest File Size</option>
              <option value="size-asc">Sort: Smallest File Size</option>
              <option value="resolution-desc">Sort: Highest Resolution</option>
              <option value="resolution-asc">Sort: Lowest Resolution</option>
            </select>

            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              aria-expanded={filtersExpanded}
              className={`h-9 px-3 border text-xs flex items-center gap-1.5 ${
                filtersExpanded
                  ? 'bg-[#292826] text-white border-[#292826]'
                  : 'bg-white text-[#292826] border-[#E8E0D6] hover:bg-[#F7F4EF]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (selectedAssetIds.length === paginated.items.length && paginated.items.length > 0) {
                  clearSelection();
                } else {
                  selectAllVisible(paginated.items.map((a) => a.id));
                }
              }}
              className="h-9 px-3 border border-[#E8E0D6] bg-white text-xs text-[#292826] hover:bg-[#F7F4EF]"
            >
              {selectedAssetIds.length === paginated.items.length && paginated.items.length > 0
                ? 'Clear Selection'
                : 'Select Page'}
            </button>
          </div>

          {filtersExpanded && (
            <div className="pt-2 border-t border-[#E8E0D6] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <select
                aria-label="Filter by format"
                value={filter.formatFilter}
                onChange={(e) =>
                  setFilter({
                    formatFilter: e.target.value as typeof filter.formatFilter,
                  })
                }
                className="h-8 px-2 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
              >
                <option value="all">Format: All</option>
                <option value="jpeg">JPEG</option>
                <option value="png">PNG</option>
                <option value="webp">WebP</option>
                <option value="tiff">TIFF</option>
              </select>

              <select
                aria-label="Filter by orientation"
                value={filter.orientationFilter}
                onChange={(e) =>
                  setFilter({
                    orientationFilter: e.target.value as typeof filter.orientationFilter,
                  })
                }
                className="h-8 px-2 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
              >
                <option value="all">Orientation: All</option>
                <option value="landscape">Landscape</option>
                <option value="portrait">Portrait</option>
                <option value="square">Square</option>
              </select>

              <select
                aria-label="Filter by print resolution"
                value={filter.resolutionFilter}
                onChange={(e) =>
                  setFilter({
                    resolutionFilter: e.target.value as 'all' | AssetResolutionTier,
                  })
                }
                className="h-8 px-2 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
              >
                <option value="all">Resolution: All</option>
                <option value="excellent">Excellent (300+ DPI)</option>
                <option value="good">Good</option>
                <option value="low">Low Resolution</option>
                <option value="insufficient">Insufficient</option>
              </select>

              <select
                aria-label="Filter by file size"
                value={filter.fileSizeFilter}
                onChange={(e) =>
                  setFilter({ fileSizeFilter: e.target.value as AssetFileSizeFilter })
                }
                className="h-8 px-2 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
              >
                <option value="all">Size: All</option>
                <option value="small">Under 2 MB</option>
                <option value="medium">2 MB – 10 MB</option>
                <option value="large">Over 10 MB</option>
              </select>

              <select
                aria-label="Filter by usage status"
                value={filter.usageFilter}
                onChange={(e) =>
                  setFilter({ usageFilter: e.target.value as typeof filter.usageFilter })
                }
                className="h-8 px-2 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
              >
                <option value="all">Usage: All</option>
                <option value="used">Used in Albums</option>
                <option value="unused">Unused Only</option>
              </select>

              <button
                type="button"
                onClick={resetFilters}
                className="h-8 px-2.5 border border-[#E8E0D6] bg-white text-xs text-[#66615A] hover:text-[#292826]"
              >
                Reset Filters
              </button>
            </div>
          )}
        </div>

        {/* Bulk Action Toolbar */}
        {selectedAssetIds.length > 0 && (
          <div
            role="region"
            aria-label="Bulk Actions"
            className="px-6 py-2.5 bg-[#292826] text-white flex flex-wrap items-center gap-2.5 text-xs"
          >
            <span className="font-mono">{selectedAssetIds.length} selected</span>

            {filter.section === 'trash' ? (
              <>
                <button
                  type="button"
                  onClick={() => void restoreAssets(selectedAssetIds)}
                  className="px-2.5 py-1 bg-white text-[#292826] text-[11px] uppercase tracking-[0.1em] flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restore Selected
                </button>
                <button
                  type="button"
                  onClick={() => void permanentlyDeleteAssets(selectedAssetIds)}
                  className="px-2.5 py-1 border border-white/40 text-white text-[11px] uppercase tracking-[0.1em] hover:bg-[#8F352E]"
                >
                  Delete Permanently
                </button>
              </>
            ) : (
              <>
                <select
                  aria-label="Bulk move to folder"
                  defaultValue=""
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__root__') {
                      void moveAssetsToFolder(selectedAssetIds, null);
                    } else if (val) {
                      void moveAssetsToFolder(selectedAssetIds, val);
                    }
                    e.target.value = '';
                  }}
                  className="h-7 px-2 bg-[#3B3936] border border-white/20 text-white text-xs"
                >
                  <option value="">Move to Folder…</option>
                  <option value="__root__">Root Library (Unfiled)</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Bulk add to collection"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      void assignAssetsToCollection(selectedAssetIds, e.target.value, 'add');
                    }
                    e.target.value = '';
                  }}
                  className="h-7 px-2 bg-[#3B3936] border border-white/20 text-white text-xs"
                >
                  <option value="">Add to Collection…</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <form onSubmit={handleBulkTagApply} className="flex items-center gap-1">
                  <input
                    type="text"
                    aria-label="Bulk tag input"
                    value={bulkTagDraft}
                    onChange={(e) => setBulkTagDraft(e.target.value)}
                    placeholder="Bulk tag..."
                    className="h-7 w-28 px-2 bg-[#3B3936] border border-white/20 text-white placeholder:text-white/50 text-xs"
                  />
                  <button
                    type="submit"
                    className="h-7 px-2 bg-white text-[#292826] text-[11px] flex items-center gap-1"
                  >
                    <Tag className="w-3 h-3" />
                    Tag
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => void toggleFavorite(selectedAssetIds)}
                  className="h-7 px-2.5 border border-white/25 hover:bg-white/10 flex items-center gap-1"
                >
                  <Heart className="w-3 h-3" />
                  Favorite
                </button>

                <button
                  type="button"
                  onClick={() => void softDeleteAssets(selectedAssetIds)}
                  className="h-7 px-2.5 border border-white/25 hover:bg-[#8F352E] flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  Trash
                </button>
              </>
            )}

            <button
              type="button"
              onClick={clearSelection}
              className="ml-auto text-white/75 hover:text-white text-[11px]"
            >
              Deselect
            </button>
          </div>
        )}

        {/* Section-specific Action Banners */}
        {filter.section === 'trash' && counts.trash > 0 && (
          <div className="px-6 py-2.5 bg-[#FDF4F3] border-b border-[#E8E0D6] flex items-center justify-between text-xs">
            <span className="text-[#8F352E]">
              Photographs in Trash can be restored or permanently removed.
            </span>
            <button
              type="button"
              onClick={() => void emptyTrash()}
              className="px-3 py-1 border border-[#8F352E] text-[#8F352E] hover:bg-[#8F352E] hover:text-white text-[11px] uppercase tracking-[0.1em]"
            >
              Empty Trash
            </button>
          </div>
        )}

        {/* Asset Grid / List */}
        <div className="flex-1 p-6 overflow-y-auto">
          {loading ? (
            <div className="py-20 text-center text-sm text-[#66615A]">
              Loading your studio photograph library…
            </div>
          ) : paginated.items.length === 0 ? (
            <div className="py-20 text-center border border-dashed border-[#E8E0D6] bg-[#F7F4EF]/40">
              <p className="font-serif text-2xl text-[#292826] mb-1">
                No photographs match this view
              </p>
              <p className="text-xs text-[#66615A] mb-4">
                Adjust your search or filters, or upload new high-resolution photographs.
              </p>
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="px-4 py-2 bg-[#292826] text-white text-xs uppercase tracking-[0.12em]"
              >
                Upload Photographs
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
              {paginated.items.map((asset) => {
                const isSelected = selectedAssetIds.includes(asset.id);
                const isActive = activeAsset?.id === asset.id;
                const usage = usageIndex.byAssetId[asset.id];
                const dpiReport = evaluateAssetAtPrintSize(asset.widthPx, asset.heightPx, 8, 10, {
                  minWarningDpi,
                });
                return (
                  <article
                    key={asset.id}
                    className={`border transition-colors bg-white flex flex-col ${
                      isActive
                        ? 'border-[#292826] ring-1 ring-[#292826]'
                        : isSelected
                          ? 'border-[#292826]'
                          : 'border-[#E8E0D6] hover:border-[#A9A39B]'
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-[#EAE3DA] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setActiveAssetId(asset.id)}
                        aria-label={`Inspect ${asset.fileName}`}
                        className="w-full h-full block focus:outline-none"
                      >
                        <img
                          src={asset.thumbnailUrl || asset.previewUrl || asset.originalUrl}
                          alt={asset.fileName}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </button>

                      {/* Selection checkbox */}
                      <label className="absolute top-2 left-2 w-5 h-5 bg-white/95 border border-[#292826]/40 flex items-center justify-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectAsset(asset.id)}
                          aria-label={`Select ${asset.fileName}`}
                          className="accent-[#292826] w-3.5 h-3.5"
                        />
                      </label>

                      {/* Favorite toggle */}
                      <button
                        type="button"
                        onClick={() => void toggleFavorite([asset.id])}
                        aria-label={
                          asset.isFavorite
                            ? `Unfavorite ${asset.fileName}`
                            : `Favorite ${asset.fileName}`
                        }
                        className={`absolute top-2 right-2 w-6 h-6 flex items-center justify-center border ${
                          asset.isFavorite
                            ? 'bg-[#292826] border-[#292826] text-white'
                            : 'bg-white/90 border-[#E8E0D6] text-[#66615A] hover:text-[#292826]'
                        }`}
                      >
                        <Heart className={`w-3 h-3 ${asset.isFavorite ? 'fill-current' : ''}`} />
                      </button>

                      {/* Usage & DPI overlay chips (sharp editorial boxes, zero pills) */}
                      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1 pointer-events-none">
                        <span
                          className={`px-1.5 py-0.5 font-mono text-[10px] border ${
                            usage && usage.usageCount > 0
                              ? 'bg-[#292826]/90 text-white border-[#292826]'
                              : 'bg-white/90 text-[#66615A] border-[#E8E0D6]'
                          }`}
                        >
                          {usage && usage.usageCount > 0 ? `Used ×${usage.usageCount}` : 'Unused'}
                        </span>

                        {dpiReport.isBelowWarningThreshold && (
                          <span className="px-1.5 py-0.5 bg-[#FDF4F3] text-[#8F352E] border border-[#8F352E]/50 font-mono text-[10px] flex items-center gap-0.5">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            Low DPI
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveAssetId(asset.id)}
                      className="p-2.5 text-left space-y-1 flex-1"
                    >
                      <p className="text-xs font-medium text-[#292826] truncate">
                        {asset.fileName}
                      </p>
                      <div className="flex items-center justify-between font-mono text-[10px] text-[#66615A]">
                        <span>
                          {asset.widthPx}×{asset.heightPx}
                        </span>
                        <span>{formatBytes(asset.fileSizeBytes)}</span>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>
          ) : (
            /* LIST VIEW */
            <div className="border border-[#E8E0D6] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F4EF] border-b border-[#E8E0D6] text-[10px] uppercase tracking-[0.14em] text-[#66615A]">
                    <th className="p-2.5 w-8">Sel</th>
                    <th className="p-2.5">Photograph</th>
                    <th className="p-2.5">Dimensions</th>
                    <th className="p-2.5">Size</th>
                    <th className="p-2.5">Folder</th>
                    <th className="p-2.5">Usage</th>
                    <th className="p-2.5">Print Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E0D6]">
                  {paginated.items.map((asset) => {
                    const isSelected = selectedAssetIds.includes(asset.id);
                    const isActive = activeAsset?.id === asset.id;
                    const usage = usageIndex.byAssetId[asset.id];
                    const dpiReport = evaluateAssetAtPrintSize(
                      asset.widthPx,
                      asset.heightPx,
                      8,
                      10,
                      { minWarningDpi }
                    );
                    return (
                      <tr
                        key={asset.id}
                        className={
                          isActive ? 'bg-[#F7F4EF]' : 'bg-white hover:bg-[#F7F4EF]/50'
                        }
                      >
                        <td className="p-2.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectAsset(asset.id)}
                            aria-label={`Select ${asset.fileName}`}
                            className="accent-[#292826]"
                          />
                        </td>
                        <td className="p-2.5">
                          <button
                            type="button"
                            onClick={() => setActiveAssetId(asset.id)}
                            className="flex items-center gap-2.5 text-left"
                          >
                            <img
                              src={asset.thumbnailUrl || asset.previewUrl || asset.originalUrl}
                              alt={asset.fileName}
                              loading="lazy"
                              className="w-10 h-10 object-cover border border-[#E8E0D6] shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-[#292826] truncate max-w-[200px]">
                                {asset.fileName}
                              </p>
                              {(asset.tags ?? []).length > 0 && (
                                <p className="text-[10px] text-[#66615A] truncate max-w-[200px]">
                                  {(asset.tags ?? []).join(', ')}
                                </p>
                              )}
                            </div>
                          </button>
                        </td>
                        <td className="p-2.5 font-mono text-[11px] text-[#292826]">
                          {asset.widthPx} × {asset.heightPx}
                        </td>
                        <td className="p-2.5 font-mono text-[11px] text-[#66615A]">
                          {formatBytes(asset.fileSizeBytes)}
                        </td>
                        <td className="p-2.5 text-[#66615A]">
                          {asset.folderId ? folderNameById[asset.folderId] ?? '—' : 'Root'}
                        </td>
                        <td className="p-2.5 font-mono text-[11px] text-[#292826]">
                          {usage && usage.usageCount > 0 ? `Used ×${usage.usageCount}` : 'Unused'}
                        </td>
                        <td className="p-2.5 font-mono text-[11px]">
                          <span
                            className={
                              dpiReport.isBelowWarningThreshold
                                ? 'text-[#8F352E]'
                                : 'text-[#2F5E45]'
                            }
                          >
                            {dpiReport.effectiveDpi} DPI ({dpiReport.label})
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pagination Footer */}
        <div className="px-6 py-3 border-t border-[#E8E0D6] bg-[#F7F4EF] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 text-[#66615A]">
            <span className="font-mono">
              Page {paginated.page} of {paginated.totalPages} ({paginated.totalItems} total)
            </span>
            <select
              aria-label="Items per page"
              value={filter.pageSize}
              onChange={(e) => setFilter({ pageSize: Number(e.target.value), page: 1 })}
              className="h-7 px-2 bg-white border border-[#E8E0D6] text-xs text-[#292826]"
            >
              <option value={12}>12 / page</option>
              <option value={24}>24 / page</option>
              <option value={48}>48 / page</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={paginated.page <= 1}
              onClick={() => setFilter({ page: paginated.page - 1 })}
              className="px-3 py-1 border border-[#E8E0D6] bg-white text-[#292826] disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={paginated.page >= paginated.totalPages}
              onClick={() => setFilter({ page: paginated.page + 1 })}
              className="px-3 py-1 border border-[#E8E0D6] bg-white text-[#292826] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {/* RIGHT INSPECTOR */}
      <AssetInspectorPanel
        asset={activeAsset}
        usage={activeAsset ? usageIndex.byAssetId[activeAsset.id] : undefined}
      />

      {/* MODALS */}
      <BulkUploadModal isOpen={uploadOpen} onClose={() => setUploadOpen(false)} />
      <DuplicateComparisonModal
        groups={duplicateGroups}
        activeGroupId={duplicateModalGroupId}
        assetsById={assetsById}
        usageIndex={usageIndex}
        onSelectGroup={setDuplicateModalGroupId}
        onTrashAsset={(id) => softDeleteAssets([id])}
      />
    </div>
  );
}
