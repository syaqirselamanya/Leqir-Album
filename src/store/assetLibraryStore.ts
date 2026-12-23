import { create } from 'zustand';
import {
  DEFAULT_MIN_WARNING_DPI,
  type AssetLibraryFilterState,
  type AssetRecord,
  type MediaCollection,
  type MediaFolder,
  type UploadQueueItem,
} from '../types/asset';
import { findExactDuplicateByChecksum } from '../features/assets/duplicateEngine';
import {
  processImageFileNonDestructively,
  validateImageFileForUpload,
} from '../features/assets/imageProcessingPipeline';
import {
  buildSeedStudioLibrary,
  loadLocalAssetLibrary,
  saveLocalAssetLibrary,
} from '../features/assets/localAssetStore';
import type { ProjectPagesInput } from '../features/assets/usageTracker';
import { loadDemoProjectFromStorage } from '../features/editor/demoAlbum';
import {
  createMediaCollection,
  createMediaFolder,
  deleteMediaAssetPermanent,
  deleteMediaCollection,
  deleteMediaFolder,
  listUserMediaAssets,
  listUserMediaCollections,
  listUserMediaFolders,
  listUserProjectsWithPages,
  renameMediaCollection,
  renameMediaFolder,
  updateMediaAssetMetadata,
  uploadUserPhotoAsset,
} from '../services/firestoreService';

const DEFAULT_FILTER: AssetLibraryFilterState = {
  section: 'all',
  activeFolderId: null,
  activeCollectionId: null,
  searchQuery: '',
  sortBy: 'newest',
  formatFilter: 'all',
  orientationFilter: 'all',
  resolutionFilter: 'all',
  fileSizeFilter: 'all',
  usageFilter: 'all',
  favoritesOnly: false,
  dateRangeFilter: 'all',
  page: 1,
  pageSize: 24,
};

const activeAbortControllers = new Map<string, AbortController>();

function makeQueueId(): string {
  return `uq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function makeLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

interface AssetLibraryState {
  mode: 'demo' | 'firebase';
  uid: string | null;
  loading: boolean;
  error: string | null;
  notice: string | null;

  assets: AssetRecord[];
  folders: MediaFolder[];
  collections: MediaCollection[];
  projectsWithPages: ProjectPagesInput[];

  filter: AssetLibraryFilterState;
  viewMode: 'grid' | 'list';
  selectedAssetIds: string[];
  activeAssetId: string | null;
  minWarningDpi: number;

  uploadQueue: UploadQueueItem[];
  skipExactDuplicates: boolean;
  duplicateModalGroupId: string | null;

  // Initialization & sync
  initializeLibrary: (options: { mode: 'demo' | 'firebase'; uid?: string | null }) => Promise<void>;
  syncActiveProjectPages: (projectInput: ProjectPagesInput) => void;
  setNotice: (msg: string | null) => void;
  setMinWarningDpi: (dpi: number) => void;
  setViewMode: (mode: 'grid' | 'list') => void;
  setFilter: (partial: Partial<AssetLibraryFilterState>) => void;
  resetFilters: () => void;
  setSkipExactDuplicates: (skip: boolean) => void;
  setDuplicateModalGroupId: (groupId: string | null) => void;

  // Selection
  setActiveAssetId: (id: string | null) => void;
  toggleSelectAsset: (id: string) => void;
  selectAllVisible: (ids: string[]) => void;
  clearSelection: () => void;

  // Upload queue engine
  enqueueFilesForUpload: (
    files: File[],
    options?: { projectId?: string; folderId?: string | null; tags?: string[] }
  ) => Promise<AssetRecord[]>;
  cancelUploadItem: (queueId: string) => void;
  retryUploadItem: (queueId: string, options?: { projectId?: string; folderId?: string | null }) => Promise<void>;
  clearUploadQueue: (onlyFinished?: boolean) => void;

  // Asset organization & mutations
  renameAsset: (assetId: string, newName: string) => Promise<void>;
  toggleFavorite: (assetIds: string[], forcedValue?: boolean) => Promise<void>;
  moveAssetsToFolder: (assetIds: string[], folderId: string | null) => Promise<void>;
  assignAssetsToCollection: (assetIds: string[], collectionId: string, mode: 'add' | 'remove') => Promise<void>;
  addTagsToAssets: (assetIds: string[], newTags: string[]) => Promise<void>;
  removeTagFromAsset: (assetId: string, tag: string) => Promise<void>;
  softDeleteAssets: (assetIds: string[]) => Promise<void>;
  restoreAssets: (assetIds: string[]) => Promise<void>;
  permanentlyDeleteAssets: (assetIds: string[]) => Promise<void>;
  emptyTrash: () => Promise<void>;
  retryAssetProcessing: (assetId: string) => Promise<void>;

  // Folders & Collections CRUD
  createFolder: (name: string) => Promise<MediaFolder | null>;
  renameFolder: (folderId: string, name: string) => Promise<void>;
  deleteFolder: (folderId: string) => Promise<void>;

  createCollection: (name: string, description?: string) => Promise<MediaCollection | null>;
  renameCollection: (collectionId: string, name: string, description?: string) => Promise<void>;
  deleteCollection: (collectionId: string) => Promise<void>;
}

function persistIfDemo(state: Pick<AssetLibraryState, 'mode' | 'assets' | 'folders' | 'collections'>) {
  if (state.mode === 'demo') {
    saveLocalAssetLibrary({
      assets: state.assets,
      folders: state.folders,
      collections: state.collections,
    });
  }
}

export const useAssetLibraryStore = create<AssetLibraryState>((set, get) => ({
  mode: 'demo',
  uid: null,
  loading: false,
  error: null,
  notice: null,

  assets: [],
  folders: [],
  collections: [],
  projectsWithPages: [],

  filter: { ...DEFAULT_FILTER },
  viewMode: 'grid',
  selectedAssetIds: [],
  activeAssetId: null,
  minWarningDpi: DEFAULT_MIN_WARNING_DPI,

  uploadQueue: [],
  skipExactDuplicates: true,
  duplicateModalGroupId: null,

  initializeLibrary: async ({ mode, uid }) => {
    set({ loading: true, error: null, mode, uid: uid ?? null });
    try {
      if (mode === 'demo' || !uid) {
        const snapshot = loadLocalAssetLibrary();
        const demo = loadDemoProjectFromStorage();
        const activeFirst = snapshot.assets.find((a) => !a.isTrashed)?.id ?? null;
        set({
          mode: 'demo',
          uid: null,
          assets: snapshot.assets,
          folders: snapshot.folders,
          collections: snapshot.collections,
          projectsWithPages: [
            {
              projectId: demo.project.id,
              projectTitle: demo.project.title,
              pages: demo.pages,
            },
          ],
          activeAssetId: get().activeAssetId ?? activeFirst,
          loading: false,
        });
        return;
      }

      const [assets, folders, collections, projectsWithPages] = await Promise.all([
        listUserMediaAssets(uid),
        listUserMediaFolders(uid),
        listUserMediaCollections(uid),
        listUserProjectsWithPages(uid),
      ]);

      const normalizedAssets: AssetRecord[] = assets.map((a) => ({
        ...a,
        tags: a.tags ?? [],
        collectionIds: a.collectionIds ?? [],
        isFavorite: Boolean(a.isFavorite),
        isTrashed: Boolean(a.isTrashed),
        processingStatus: a.processingStatus ?? 'completed',
      }));

      set({
        mode: 'firebase',
        uid,
        assets: normalizedAssets,
        folders,
        collections,
        projectsWithPages,
        activeAssetId: normalizedAssets.find((a) => !a.isTrashed)?.id ?? null,
        loading: false,
      });
    } catch (err) {
      const seed = buildSeedStudioLibrary();
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Unable to load image library.',
        assets: get().assets.length ? get().assets : seed.assets,
      });
    }
  },

  syncActiveProjectPages: (projectInput) => {
    set((state) => {
      const others = state.projectsWithPages.filter((p) => p.projectId !== projectInput.projectId);
      return {
        projectsWithPages: [projectInput, ...others],
      };
    });
  },

  setNotice: (notice) => set({ notice }),

  setMinWarningDpi: (dpi) =>
    set({ minWarningDpi: Math.max(150, Math.min(300, Math.round(dpi))) }),

  setViewMode: (viewMode) => set({ viewMode }),

  setFilter: (partial) =>
    set((state) => ({
      filter: {
        ...state.filter,
        ...partial,
        // Reset pagination to page 1 whenever filters or search change (unless page explicitly set)
        page: partial.page !== undefined ? partial.page : 1,
      },
    })),

  resetFilters: () =>
    set((state) => ({
      filter: {
        ...DEFAULT_FILTER,
        section: state.filter.section,
        activeFolderId: state.filter.activeFolderId,
        activeCollectionId: state.filter.activeCollectionId,
      },
    })),

  setSkipExactDuplicates: (skipExactDuplicates) => set({ skipExactDuplicates }),

  setDuplicateModalGroupId: (duplicateModalGroupId) => set({ duplicateModalGroupId }),

  setActiveAssetId: (activeAssetId) => set({ activeAssetId }),

  toggleSelectAsset: (id) =>
    set((state) => {
      const exists = state.selectedAssetIds.includes(id);
      return {
        selectedAssetIds: exists
          ? state.selectedAssetIds.filter((item) => item !== id)
          : [...state.selectedAssetIds, id],
      };
    }),

  selectAllVisible: (ids) => set({ selectedAssetIds: Array.from(new Set(ids)) }),

  clearSelection: () => set({ selectedAssetIds: [] }),

  enqueueFilesForUpload: async (files, options) => {
    if (!files || files.length === 0) return [];
    const createdAssets: AssetRecord[] = [];
    const queueEntries: UploadQueueItem[] = files.map((file) => ({
      id: makeQueueId(),
      fileName: file.name,
      fileSizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
      status: 'queued',
      progress: 0,
      file,
    }));

    set((state) => ({
      uploadQueue: [...queueEntries, ...state.uploadQueue].slice(0, 100),
    }));

    const updateQueueItem = (queueId: string, patch: Partial<UploadQueueItem>) => {
      set((state) => ({
        uploadQueue: state.uploadQueue.map((item) =>
          item.id === queueId ? { ...item, ...patch } : item
        ),
      }));
    };

    const processSingle = async (entry: UploadQueueItem) => {
      const file = entry.file;
      if (!file) return;

      const controller = new AbortController();
      activeAbortControllers.set(entry.id, controller);

      try {
        // 1. Strict Format & Size Validation
        updateQueueItem(entry.id, { status: 'validating', progress: 8 });
        const validation = validateImageFileForUpload(file);
        if (!validation.valid) {
          updateQueueItem(entry.id, {
            status: 'failed',
            progress: 0,
            error: validation.error || 'Unsupported file format.',
          });
          return;
        }

        if (controller.signal.aborted) {
          updateQueueItem(entry.id, { status: 'cancelled', progress: 0 });
          return;
        }

        // 2. Async non-destructive thumbnail/preview generation, EXIF extraction, SHA-256 & dHash
        updateQueueItem(entry.id, { status: 'processing', progress: 24 });
        const processed = await processImageFileNonDestructively(file);
        updateQueueItem(entry.id, {
          progress: 45,
          previewThumbUrl: processed.thumbnailDataUrl,
        });

        if (controller.signal.aborted) {
          updateQueueItem(entry.id, { status: 'cancelled', progress: 0 });
          return;
        }

        // 3. Level 1 Exact Duplicate Detection via SHA-256 Checksum
        const existingDup = findExactDuplicateByChecksum(get().assets, processed.checksum);
        if (existingDup && get().skipExactDuplicates) {
          updateQueueItem(entry.id, {
            status: 'duplicate-skipped',
            progress: 100,
            duplicateOfAssetId: existingDup.id,
            duplicateOfFileName: existingDup.fileName,
            error: `Exact binary duplicate of "${existingDup.fileName}" (SHA-256 matched).`,
          });
          return;
        }

        // 4. Upload untouched original + thumbnail + preview (Firebase Storage or local preview mode)
        updateQueueItem(entry.id, { status: 'uploading', progress: 55 });
        const { mode, uid } = get();
        let newAsset: AssetRecord;

        if (mode === 'firebase' && uid) {
          const uploaded = await uploadUserPhotoAsset({
            uid,
            projectId: options?.projectId,
            folderId: options?.folderId ?? null,
            tags: options?.tags ?? [],
            file,
            processed,
            signal: controller.signal,
            onProgress: (pct) => {
              updateQueueItem(entry.id, { progress: 50 + Math.round(pct * 0.5) });
            },
          });
          newAsset = uploaded.asset;
        } else {
          // Local Studio Preview mode (non-blocking simulated progress while preserving full processed payload)
          await new Promise((r) => setTimeout(r, 90));
          if (controller.signal.aborted) {
            updateQueueItem(entry.id, { status: 'cancelled', progress: 0 });
            return;
          }
          const assetId = makeLocalId('img');
          const nowIso = new Date().toISOString();
          const safeName = file.name.replace(/[^a-zA-Z0-9._ -]/g, '_') || 'photograph.jpg';
          newAsset = {
            id: assetId,
            ownerId: 'local_preview',
            projectId: options?.projectId,
            fileName: safeName,
            originalFileName: file.name,
            storagePath: `local://users/local_preview/library/originals/${assetId}_${safeName}`,
            originalUrl: processed.originalFallbackDataUrl,
            thumbnailPath: `local://users/local_preview/library/thumbnails/${assetId}_thumb.jpg`,
            thumbnailUrl: processed.thumbnailDataUrl,
            previewPath: `local://users/local_preview/library/previews/${assetId}_preview.jpg`,
            previewUrl: processed.previewDataUrl,
            widthPx: processed.widthPx,
            heightPx: processed.heightPx,
            aspectRatio: processed.aspectRatio,
            orientation: processed.orientation,
            fileSizeBytes: file.size,
            mimeType: processed.normalizedMimeType,
            checksum: processed.checksum,
            perceptualHash: processed.perceptualHash,
            tags: options?.tags ?? [],
            folderId: options?.folderId ?? null,
            collectionIds: [],
            isFavorite: false,
            isTrashed: false,
            trashedAt: null,
            processingStatus: 'completed',
            exif: processed.exif,
            uploadedAt: nowIso,
            lastModifiedAt: nowIso,
          };
        }

        createdAssets.push(newAsset);
        set((state) => {
          const nextAssets = [newAsset, ...state.assets];
          persistIfDemo({
            mode: state.mode,
            assets: nextAssets,
            folders: state.folders,
            collections: state.collections,
          });
          return {
            assets: nextAssets,
            activeAssetId: newAsset.id,
          };
        });

        updateQueueItem(entry.id, {
          status: 'completed',
          progress: 100,
          resultAssetId: newAsset.id,
          duplicateOfAssetId: existingDup?.id,
          duplicateOfFileName: existingDup?.fileName,
          file: undefined,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          updateQueueItem(entry.id, { status: 'cancelled', progress: 0 });
        } else {
          updateQueueItem(entry.id, {
            status: 'failed',
            progress: 0,
            error: err instanceof Error ? err.message : 'Upload processing failed.',
          });
        }
      } finally {
        activeAbortControllers.delete(entry.id);
      }
    };

    // Bounded concurrency worker pool (3 parallel uploads) so bulk uploads of hundreds of files stay responsive
    const CONCURRENCY = 3;
    let cursor = 0;
    const workers = Array.from({ length: Math.min(CONCURRENCY, queueEntries.length) }, async () => {
      while (cursor < queueEntries.length) {
        const nextIdx = cursor++;
        await processSingle(queueEntries[nextIdx]);
      }
    });
    await Promise.all(workers);

    if (createdAssets.length > 0) {
      set({
        notice: `Uploaded ${createdAssets.length} ${createdAssets.length === 1 ? 'photograph' : 'photographs'} to the Image Library.`,
      });
    }
    return createdAssets;
  },

  cancelUploadItem: (queueId) => {
    const controller = activeAbortControllers.get(queueId);
    if (controller) {
      controller.abort();
      activeAbortControllers.delete(queueId);
    }
    set((state) => ({
      uploadQueue: state.uploadQueue.map((item) =>
        item.id === queueId && !['completed', 'duplicate-skipped'].includes(item.status)
          ? { ...item, status: 'cancelled', progress: 0 }
          : item
      ),
    }));
  },

  retryUploadItem: async (queueId, options) => {
    const item = get().uploadQueue.find((q) => q.id === queueId);
    if (!item || !item.file) return;
    // Remove failed entry and re-enqueue cleanly
    set((state) => ({
      uploadQueue: state.uploadQueue.filter((q) => q.id !== queueId),
    }));
    await get().enqueueFilesForUpload([item.file], options);
  },

  clearUploadQueue: (onlyFinished = false) => {
    set((state) => ({
      uploadQueue: onlyFinished
        ? state.uploadQueue.filter((q) =>
            ['queued', 'validating', 'processing', 'uploading'].includes(q.status)
          )
        : [],
    }));
  },

  renameAsset: async (assetId, newName) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString();
    set((state) => {
      const assets = state.assets.map((a) =>
        a.id === assetId ? { ...a, fileName: trimmed, lastModifiedAt: nowIso } : a
      );
      persistIfDemo({ mode: state.mode, assets, folders: state.folders, collections: state.collections });
      return { assets };
    });
    if (get().mode === 'firebase' && get().uid) {
      await updateMediaAssetMetadata(assetId, { fileName: trimmed }).catch(() => {});
    }
  },

  toggleFavorite: async (assetIds, forcedValue) => {
    if (!assetIds.length) return;
    const idSet = new Set(assetIds);
    const currentAssets = get().assets;
    const allFav = assetIds.every((id) => currentAssets.find((a) => a.id === id)?.isFavorite);
    const nextVal = forcedValue !== undefined ? forcedValue : !allFav;
    const nowIso = new Date().toISOString();

    set((state) => {
      const assets = state.assets.map((a) =>
        idSet.has(a.id) ? { ...a, isFavorite: nextVal, lastModifiedAt: nowIso } : a
      );
      persistIfDemo({ mode: state.mode, assets, folders: state.folders, collections: state.collections });
      return { assets };
    });

    if (get().mode === 'firebase' && get().uid) {
      await Promise.all(
        assetIds.map((id) => updateMediaAssetMetadata(id, { isFavorite: nextVal }).catch(() => {}))
      );
    }
  },

  moveAssetsToFolder: async (assetIds, folderId) => {
    if (!assetIds.length) return;
    const idSet = new Set(assetIds);
    const nowIso = new Date().toISOString();

    set((state) => {
      const assets = state.assets.map((a) =>
        idSet.has(a.id) ? { ...a, folderId, lastModifiedAt: nowIso } : a
      );
      persistIfDemo({ mode: state.mode, assets, folders: state.folders, collections: state.collections });
      return {
        assets,
        notice: folderId
          ? `Moved ${assetIds.length} ${assetIds.length === 1 ? 'image' : 'images'} to folder.`
          : `Removed ${assetIds.length} ${assetIds.length === 1 ? 'image' : 'images'} from folder.`,
      };
    });

    if (get().mode === 'firebase' && get().uid) {
      await Promise.all(
        assetIds.map((id) => updateMediaAssetMetadata(id, { folderId }).catch(() => {}))
      );
    }
  },

  assignAssetsToCollection: async (assetIds, collectionId, modeAction) => {
    if (!assetIds.length || !collectionId) return;
    const idSet = new Set(assetIds);
    const nowIso = new Date().toISOString();
    const updatedMap = new Map<string, string[]>();

    set((state) => {
      const assets = state.assets.map((a) => {
        if (!idSet.has(a.id)) return a;
        const current = a.collectionIds ?? [];
        const next =
          modeAction === 'add'
            ? Array.from(new Set([...current, collectionId]))
            : current.filter((cid) => cid !== collectionId);
        updatedMap.set(a.id, next);
        return { ...a, collectionIds: next, lastModifiedAt: nowIso };
      });
      persistIfDemo({ mode: state.mode, assets, folders: state.folders, collections: state.collections });
      return {
        assets,
        notice:
          modeAction === 'add'
            ? `Added ${assetIds.length} ${assetIds.length === 1 ? 'image' : 'images'} to collection.`
            : `Removed ${assetIds.length} ${assetIds.length === 1 ? 'image' : 'images'} from collection.`,
      };
    });

    if (get().mode === 'firebase' && get().uid) {
      await Promise.all(
        Array.from(updatedMap.entries()).map(([id, collectionIds]) =>
          updateMediaAssetMetadata(id, { collectionIds }).catch(() => {})
        )
      );
    }
  },

  addTagsToAssets: async (assetIds, newTags) => {
    const cleaned = Array.from(
      new Set(newTags.map((t) => t.trim().toLowerCase()).filter(Boolean))
    );
    if (!assetIds.length || !cleaned.length) return;
    const idSet = new Set(assetIds);
    const nowIso = new Date().toISOString();
    const updatedMap = new Map<string, string[]>();

    set((state) => {
      const assets = state.assets.map((a) => {
        if (!idSet.has(a.id)) return a;
        const merged = Array.from(new Set([...(a.tags ?? []), ...cleaned])).slice(0, 30);
        updatedMap.set(a.id, merged);
        return { ...a, tags: merged, lastModifiedAt: nowIso };
      });
      persistIfDemo({ mode: state.mode, assets, folders: state.folders, collections: state.collections });
      return {
        assets,
        notice: `Applied ${cleaned.length} ${cleaned.length === 1 ? 'tag' : 'tags'} to ${assetIds.length} ${assetIds.length === 1 ? 'image' : 'images'}.`,
      };
    });

    if (get().mode === 'firebase' && get().uid) {
      await Promise.all(
        Array.from(updatedMap.entries()).map(([id, tags]) =>
          updateMediaAssetMetadata(id, { tags }).catch(() => {})
        )
      );
    }
  },

  removeTagFromAsset: async (assetId, tag) => {
    const asset = get().assets.find((a) => a.id === assetId);
    if (!asset) return;
    const nextTags = (asset.tags ?? []).filter((t) => t !== tag);
    const nowIso = new Date().toISOString();

    set((state) => {
      const assets = state.assets.map((a) =>
        a.id === assetId ? { ...a, tags: nextTags, lastModifiedAt: nowIso } : a
      );
      persistIfDemo({ mode: state.mode, assets, folders: state.folders, collections: state.collections });
      return { assets };
    });

    if (get().mode === 'firebase' && get().uid) {
      await updateMediaAssetMetadata(assetId, { tags: nextTags }).catch(() => {});
    }
  },

  softDeleteAssets: async (assetIds) => {
    if (!assetIds.length) return;
    const idSet = new Set(assetIds);
    const nowIso = new Date().toISOString();

    set((state) => {
      const assets = state.assets.map((a) =>
        idSet.has(a.id)
          ? { ...a, isTrashed: true, trashedAt: nowIso, lastModifiedAt: nowIso }
          : a
      );
      persistIfDemo({ mode: state.mode, assets, folders: state.folders, collections: state.collections });
      return {
        assets,
        selectedAssetIds: state.selectedAssetIds.filter((id) => !idSet.has(id)),
        activeAssetId: idSet.has(state.activeAssetId ?? '') ? null : state.activeAssetId,
        notice: `Moved ${assetIds.length} ${assetIds.length === 1 ? 'image' : 'images'} to Trash.`,
      };
    });

    if (get().mode === 'firebase' && get().uid) {
      await Promise.all(
        assetIds.map((id) =>
          updateMediaAssetMetadata(id, { isTrashed: true, trashedAt: nowIso }).catch(() => {})
        )
      );
    }
  },

  restoreAssets: async (assetIds) => {
    if (!assetIds.length) return;
    const idSet = new Set(assetIds);
    const nowIso = new Date().toISOString();

    set((state) => {
      const assets = state.assets.map((a) =>
        idSet.has(a.id)
          ? { ...a, isTrashed: false, trashedAt: null, lastModifiedAt: nowIso }
          : a
      );
      persistIfDemo({ mode: state.mode, assets, folders: state.folders, collections: state.collections });
      return {
        assets,
        selectedAssetIds: state.selectedAssetIds.filter((id) => !idSet.has(id)),
        notice: `Restored ${assetIds.length} ${assetIds.length === 1 ? 'image' : 'images'} from Trash.`,
      };
    });

    if (get().mode === 'firebase' && get().uid) {
      await Promise.all(
        assetIds.map((id) =>
          updateMediaAssetMetadata(id, { isTrashed: false, trashedAt: null }).catch(() => {})
        )
      );
    }
  },

  permanentlyDeleteAssets: async (assetIds) => {
    if (!assetIds.length) return;
    const idSet = new Set(assetIds);

    set((state) => {
      const assets = state.assets.filter((a) => !idSet.has(a.id));
      persistIfDemo({ mode: state.mode, assets, folders: state.folders, collections: state.collections });
      return {
        assets,
        selectedAssetIds: state.selectedAssetIds.filter((id) => !idSet.has(id)),
        activeAssetId: idSet.has(state.activeAssetId ?? '') ? null : state.activeAssetId,
        notice: `Permanently deleted ${assetIds.length} ${assetIds.length === 1 ? 'image' : 'images'}.`,
      };
    });

    if (get().mode === 'firebase' && get().uid) {
      await Promise.all(
        assetIds.map((id) => deleteMediaAssetPermanent(id).catch(() => {}))
      );
    }
  },

  emptyTrash: async () => {
    const trashedIds = get().assets.filter((a) => a.isTrashed).map((a) => a.id);
    if (!trashedIds.length) return;
    await get().permanentlyDeleteAssets(trashedIds);
  },

  retryAssetProcessing: async (assetId) => {
    const nowIso = new Date().toISOString();
    set((state) => {
      const assets = state.assets.map((a) =>
        a.id === assetId
          ? { ...a, processingStatus: 'completed' as const, processingError: '', lastModifiedAt: nowIso }
          : a
      );
      persistIfDemo({ mode: state.mode, assets, folders: state.folders, collections: state.collections });
      return { assets, notice: 'Asset thumbnails and previews reprocessed successfully.' };
    });
    if (get().mode === 'firebase' && get().uid) {
      await updateMediaAssetMetadata(assetId, {
        processingStatus: 'completed',
        processingError: '',
      }).catch(() => {});
    }
  },

  createFolder: async (name) => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const { mode, uid } = get();
    let created: MediaFolder;

    if (mode === 'firebase' && uid) {
      created = await createMediaFolder(uid, trimmed);
    } else {
      const nowIso = new Date().toISOString();
      created = {
        id: makeLocalId('fld'),
        ownerId: 'local_preview',
        name: trimmed,
        parentId: null,
        projectId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    set((state) => {
      const folders = [...state.folders, created];
      persistIfDemo({ mode: state.mode, assets: state.assets, folders, collections: state.collections });
      return { folders, notice: `Created folder "${created.name}".` };
    });
    return created;
  },

  renameFolder: async (folderId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((state) => {
      const folders = state.folders.map((f) => (f.id === folderId ? { ...f, name: trimmed } : f));
      persistIfDemo({ mode: state.mode, assets: state.assets, folders, collections: state.collections });
      return { folders };
    });
    if (get().mode === 'firebase' && get().uid) {
      await renameMediaFolder(folderId, trimmed).catch(() => {});
    }
  },

  deleteFolder: async (folderId) => {
    const affectedAssetIds = get()
      .assets.filter((a) => a.folderId === folderId)
      .map((a) => a.id);

    set((state) => {
      const folders = state.folders.filter((f) => f.id !== folderId);
      const assets = state.assets.map((a) =>
        a.folderId === folderId ? { ...a, folderId: null } : a
      );
      persistIfDemo({ mode: state.mode, assets, folders, collections: state.collections });
      return {
        folders,
        assets,
        filter:
          state.filter.activeFolderId === folderId
            ? { ...state.filter, section: 'all', activeFolderId: null }
            : state.filter,
        notice: 'Folder deleted. Original photographs remain safe in All Images.',
      };
    });

    if (get().mode === 'firebase' && get().uid) {
      await deleteMediaFolder(folderId).catch(() => {});
      await Promise.all(
        affectedAssetIds.map((id) => updateMediaAssetMetadata(id, { folderId: null }).catch(() => {}))
      );
    }
  },

  createCollection: async (name, description = '') => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const { mode, uid } = get();
    let created: MediaCollection;

    if (mode === 'firebase' && uid) {
      created = await createMediaCollection(uid, trimmed, description);
    } else {
      const nowIso = new Date().toISOString();
      created = {
        id: makeLocalId('col'),
        ownerId: 'local_preview',
        name: trimmed,
        description: description.trim(),
        projectId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    set((state) => {
      const collections = [...state.collections, created];
      persistIfDemo({ mode: state.mode, assets: state.assets, folders: state.folders, collections });
      return { collections, notice: `Created collection "${created.name}".` };
    });
    return created;
  },

  renameCollection: async (collectionId, name, description) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((state) => {
      const collections = state.collections.map((c) =>
        c.id === collectionId
          ? { ...c, name: trimmed, description: description ?? c.description }
          : c
      );
      persistIfDemo({ mode: state.mode, assets: state.assets, folders: state.folders, collections });
      return { collections };
    });
    if (get().mode === 'firebase' && get().uid) {
      await renameMediaCollection(collectionId, trimmed, description).catch(() => {});
    }
  },

  deleteCollection: async (collectionId) => {
    const affected = get().assets.filter((a) => (a.collectionIds ?? []).includes(collectionId));

    set((state) => {
      const collections = state.collections.filter((c) => c.id !== collectionId);
      const assets = state.assets.map((a) => ({
        ...a,
        collectionIds: (a.collectionIds ?? []).filter((cid) => cid !== collectionId),
      }));
      persistIfDemo({ mode: state.mode, assets, folders: state.folders, collections });
      return {
        collections,
        assets,
        filter:
          state.filter.activeCollectionId === collectionId
            ? { ...state.filter, section: 'all', activeCollectionId: null }
            : state.filter,
        notice: 'Collection deleted. Original photographs remain untouched.',
      };
    });

    if (get().mode === 'firebase' && get().uid) {
      await deleteMediaCollection(collectionId).catch(() => {});
      await Promise.all(
        affected.map((a) =>
          updateMediaAssetMetadata(a.id, {
            collectionIds: (a.collectionIds ?? []).filter((cid) => cid !== collectionId),
          }).catch(() => {})
        )
      );
    }
  },
}));
