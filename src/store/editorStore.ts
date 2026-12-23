import { create } from 'zustand';
import type {
  AlbumCategory,
  AlbumDimensionPreset,
  AlbumOrientation,
  AlbumPage,
  AlbumProject,
  CanvasObject,
  CustomTemplateRecord,
  DecorativeKind,
  ImageCanvasObject,
  ShapeCanvasObject,
  TextCanvasObject,
} from '../types/album';
import type { TemplatePageDefinition } from '../types/template';
import {
  createCustomTemplate,
  deleteCustomTemplate,
  getProjectWithPages,
  listUserCustomTemplates,
  listUserMediaAssets,
  readImageFileMetadata,
  saveBatchAlbumPages,
  updateCustomTemplate,
  updateProjectMetadata,
  uploadUserPhotoAsset,
} from '../services/firestoreService';
import {
  CSS_PX_PER_PT,
  computeFitScale,
  getPageSizePt,
  getSpreadGeometryPt,
  getVisibleSpreadPages,
  normalizePageObjectsToPt,
  round2,
  type DisplayUnit,
} from '../features/editor/coordinates';
import {
  CURATED_STUDIO_PHOTOS,
  buildDefaultDemoProject,
  buildDemoProjectFromTemplate,
  loadDemoProjectFromStorage,
  saveDemoProjectToStorage,
  type StudioPhotoItem,
} from '../features/editor/demoAlbum';
import { getLayoutPresetById } from '../features/templates/layoutPresets';
import {
  extractPersonalTemplateFromPages,
  layoutPresetToTemplatePage,
  materializeLayoutToCanvasObjects,
} from '../features/templates/templateEngine';
import {
  deleteDemoPersonalTemplate,
  loadDemoPersonalTemplates,
  renameDemoPersonalTemplate,
  saveDemoPersonalTemplate,
} from '../features/templates/personalTemplateStore';
import {
  applyRedo,
  applyUndo,
  createInitialHistory,
  pushHistorySnapshot,
  type HistoryState,
} from '../features/editor/historyEngine';
import {
  EDITORIAL_TEXT_PRESETS,
  EDITOR_LAYOUT_PRESETS,
  alignObjectsOnPage,
  clonePagesSnapshot,
  createImageObject,
  createShapeObject,
  createTextObjectFromPreset,
  deepCloneObject,
  duplicatePageIndependent,
  nextZIndex,
  normalizeZIndices,
  reorderLayerList,
  type TextPresetDefinition,
} from '../features/editor/objectFactory';

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export type EditorLeftTab =
  | 'uploads'
  | 'photos'
  | 'layouts'
  | 'backgrounds'
  | 'text'
  | 'elements'
  | 'layers';

export interface UploadProgressItem {
  id: string;
  fileName: string;
  progress: number;
  error?: string;
}

export interface EditorContextMenuState {
  x: number;
  y: number;
  pageId: string;
  objectId: string | null;
}

interface PendingTransaction {
  pages: AlbumPage[];
  activePageId: string | null;
}

export interface PendingLayoutRequest {
  layoutPage: TemplatePageDefinition;
  targetPageIds: string[];
  sourceOrientation?: AlbumOrientation;
}

interface EditorState {
  project: AlbumProject | null;
  pages: AlbumPage[];
  isDemoMode: boolean;

  activePageId: string | null;
  selectedPageIds: string[];
  selectedObjectIds: string[];
  editingTextId: string | null;
  croppingObjectId: string | null;
  clipboard: CanvasObject[];

  activeLeftTab: EditorLeftTab;
  viewMode: 'single' | 'spread';
  /** Screen CSS pixels per canonical document point (pt). 1.0 = 72px/in, CSS_PX_PER_PT (1.333) = 100% actual print size */
  zoom: number;
  panX: number;
  panY: number;
  displayUnit: DisplayUnit;
  showGuides: boolean;
  showBleed: boolean;
  showGrid: boolean;
  snapEnabled: boolean;

  photos: StudioPhotoItem[];
  uploadsInFlight: UploadProgressItem[];
  uploadNotice: string | null;

  // Phase 3: Templates & Personal Presets
  personalTemplates: CustomTemplateRecord[];
  pendingLayoutRequest: PendingLayoutRequest | null;
  saveTemplateModalOpen: boolean;
  templateNotice: string | null;

  history: HistoryState;
  pendingTransaction: PendingTransaction | null;

  contextMenu: EditorContextMenuState | null;
  previewOpen: boolean;
  exportModalOpen: boolean;

  loading: boolean;
  loadError: string | null;
  saveStatus: SaveStatus;
  saveError: string | null;
  lastSavedAt: string | null;

  dirtyPageIds: string[];
  deletedPageIds: string[];
  projectDirty: boolean;

  // Lifecycle
  loadProject: (
    projectId: string,
    opts?: { templateId?: string | null; preset?: AlbumDimensionPreset | null }
  ) => Promise<void>;
  resetDemoAlbum: () => void;
  resetEditor: () => void;

  // Navigation & Selection
  setActivePageId: (pageId: string) => void;
  togglePageMultiSelect: (pageId: string) => void;
  clearMultiSelectedPages: () => void;
  selectObject: (objectId: string, pageId?: string, additive?: boolean) => void;
  setSelectedObjectIds: (ids: string[], pageId?: string) => void;
  clearSelection: () => void;
  setEditingTextId: (objectId: string | null) => void;
  setCroppingObjectId: (objectId: string | null) => void;

  // View controls
  setActiveLeftTab: (tab: EditorLeftTab) => void;
  setViewMode: (mode: 'single' | 'spread') => void;
  setZoom: (zoom: number) => void;
  setPan: (panX: number, panY: number) => void;
  fitToViewport: (viewportWidthPx: number, viewportHeightPx: number) => void;
  setActualSize: () => void;
  setDisplayUnit: (unit: DisplayUnit) => void;
  toggleGuides: () => void;
  toggleBleed: () => void;
  toggleGrid: () => void;
  toggleSnap: () => void;

  // Context menu & modals
  openContextMenu: (menu: EditorContextMenuState) => void;
  closeContextMenu: () => void;
  setPreviewOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean) => void;
  setSaveTemplateModalOpen: (open: boolean) => void;
  clearTemplateNotice: () => void;

  // Project & Page metadata
  updateTitleLocal: (title: string) => void;
  updatePageBackground: (hexColor: string, pageId?: string) => void;
  updatePageBackgroundImage: (imageUrl: string, pageId?: string) => void;
  renamePage: (pageId: string, name: string) => void;
  addPage: () => void;
  duplicatePage: (pageId?: string) => void;
  deletePage: (pageId: string) => void;
  reorderPage: (fromIndex: number, toIndex: number) => void;
  applyLayoutPreset: (presetId: string, pageId?: string) => void;

  // Phase 3: Protected Layout Application & Personal Templates
  requestApplyLayout: (
    layoutPage: TemplatePageDefinition,
    opts?: {
      targetPageIds?: string[];
      forceInsertNew?: boolean;
      sourceOrientation?: AlbumOrientation;
    }
  ) => void;
  confirmApplyLayout: (mode: 'preserve' | 'duplicate-first' | 'replace' | 'insert-new') => void;
  cancelApplyLayout: () => void;
  saveCurrentAsPersonalTemplate: (params: {
    name: string;
    category: AlbumCategory;
    style: string;
    description: string;
    scope: 'page' | 'spread' | 'album';
    uid?: string;
  }) => Promise<void>;
  renamePersonalTemplate: (templateId: string, name: string) => Promise<void>;
  deletePersonalTemplate: (templateId: string) => Promise<void>;

  // Phase 6: Confirmed, undoable AI Assistant canvas integrations
  applyAiAutoArrangePages: (
    proposedPages: AlbumPage[],
    mode: 'append-inside' | 'replace-inside',
    label?: string
  ) => void;
  applyAiCaptionToCanvas: (
    text: string,
    target: 'album-title' | 'chapter-title' | 'page-title' | 'image-caption' | 'short-description',
    mode: 'update-selected' | 'insert-new'
  ) => void;

  // Photo uploads & placement
  uploadPhotos: (files: FileList | File[], uid?: string) => Promise<void>;
  addImageObject: (
    photo: Pick<StudioPhotoItem, 'id' | 'name' | 'src' | 'widthPx' | 'heightPx'>,
    opts?: { pageId?: string; x?: number; y?: number; width?: number; height?: number }
  ) => void;
  replaceImageSrc: (
    objectId: string,
    photo: Pick<StudioPhotoItem, 'id' | 'name' | 'src' | 'widthPx' | 'heightPx'>,
    pageId?: string
  ) => void;
  clearImageFromFrame: (objectId: string, pageId?: string) => void;
  addTextPreset: (preset: TextPresetDefinition, pageId?: string) => void;
  addShapeObject: (
    kind: 'rectangle' | 'circle' | 'line' | 'decorative',
    decorativeKind?: DecorativeKind,
    pageId?: string
  ) => void;

  // Object editing & transactions
  beginInteractiveTransform: () => void;
  updateObjectTransient: (pageId: string, objectId: string, patch: Partial<CanvasObject>) => void;
  endInteractiveTransform: (pageId: string, label: string) => void;
  updateObjectProps: (
    objectId: string,
    patch: Partial<CanvasObject> | Partial<ImageCanvasObject> | Partial<TextCanvasObject> | Partial<ShapeCanvasObject>,
    label?: string,
    pageId?: string
  ) => void;
  deleteSelectedObjects: () => void;
  duplicateSelectedObjects: () => void;
  copySelectedObjects: () => void;
  pasteClipboardObjects: () => void;
  alignSelected: (alignment: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom') => void;

  // Layer management
  reorderLayer: (objectId: string, direction: 'up' | 'down' | 'front' | 'back', pageId?: string) => void;
  toggleLockLayer: (objectId: string, pageId?: string) => void;
  toggleHideLayer: (objectId: string, pageId?: string) => void;
  renameLayer: (objectId: string, label: string, pageId?: string) => void;

  // Undo / Redo & Persistence
  undo: () => void;
  redo: () => void;
  saveNow: () => Promise<void>;
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleAutosave(saveFn: () => Promise<void>) {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
  }
  autosaveTimer = setTimeout(() => {
    void saveFn();
  }, 1500);
}

function addUnique(list: string[], ...items: string[]): string[] {
  const next = new Set(list);
  for (const item of items) {
    if (item) next.add(item);
  }
  return Array.from(next);
}

export const useEditorStore = create<EditorState>((set, get) => ({
  project: null,
  pages: [],
  isDemoMode: false,

  activePageId: null,
  selectedPageIds: [],
  selectedObjectIds: [],
  editingTextId: null,
  croppingObjectId: null,
  clipboard: [],

  activeLeftTab: 'photos',
  viewMode: 'single',
  zoom: 0.65,
  panX: 0,
  panY: 0,
  displayUnit: 'in',
  showGuides: true,
  showBleed: true,
  showGrid: false,
  snapEnabled: true,

  photos: CURATED_STUDIO_PHOTOS,
  uploadsInFlight: [],
  uploadNotice: null,

  personalTemplates: [],
  pendingLayoutRequest: null,
  saveTemplateModalOpen: false,
  templateNotice: null,

  history: createInitialHistory(50),
  pendingTransaction: null,

  contextMenu: null,
  previewOpen: false,
  exportModalOpen: false,

  loading: false,
  loadError: null,
  saveStatus: 'idle',
  saveError: null,
  lastSavedAt: null,

  dirtyPageIds: [],
  deletedPageIds: [],
  projectDirty: false,

  // --------------------------------------------------------------------------
  // LIFECYCLE
  // --------------------------------------------------------------------------

  loadProject: async (projectId, opts) => {
    if (autosaveTimer) {
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
    set({
      loading: true,
      loadError: null,
      saveStatus: 'idle',
      saveError: null,
      selectedPageIds: [],
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      contextMenu: null,
      pendingLayoutRequest: null,
      saveTemplateModalOpen: false,
      templateNotice: null,
      history: createInitialHistory(50),
      pendingTransaction: null,
      dirtyPageIds: [],
      deletedPageIds: [],
      projectDirty: false,
    });

    if (projectId === 'demo') {
      const demo = opts?.templateId
        ? buildDemoProjectFromTemplate(opts.templateId, opts.preset ?? undefined)
        : loadDemoProjectFromStorage();
      if (opts?.templateId) {
        saveDemoProjectToStorage(demo.project, demo.pages);
      }
      const normalizedPages = demo.pages
        .map(normalizePageObjectsToPt)
        .sort((a, b) => a.pageNumber - b.pageNumber);
      set({
        project: demo.project,
        pages: normalizedPages,
        isDemoMode: true,
        activePageId: normalizedPages[0]?.id ?? null,
        photos: CURATED_STUDIO_PHOTOS,
        personalTemplates: loadDemoPersonalTemplates(),
        displayUnit: demo.project.dimensions.unit || 'in',
        loading: false,
        saveStatus: 'saved',
      });
      return;
    }

    try {
      const data = await getProjectWithPages(projectId);
      if (!data) {
        set({ loading: false, loadError: 'This album project could not be found.' });
        return;
      }

      const normalizedPages = data.pages
        .map(normalizePageObjectsToPt)
        .sort((a, b) => a.pageNumber - b.pageNumber);

      let uploadedItems: StudioPhotoItem[] = [];
      try {
        const assets = await listUserMediaAssets(data.project.ownerId);
        uploadedItems = assets
          .filter((a) => Boolean(a.thumbnailUrl))
          .map((a) => ({
            id: a.id,
            name: a.fileName,
            src: a.thumbnailUrl || '',
            thumbnailUrl: a.thumbnailUrl || '',
            widthPx: a.widthPx,
            heightPx: a.heightPx,
            source: 'uploaded' as const,
          }));
      } catch {
        // Media assets optional if empty
      }

      let personalList: CustomTemplateRecord[] = [];
      try {
        personalList = await listUserCustomTemplates(data.project.ownerId);
      } catch {
        // Personal templates optional if empty
      }

      set({
        project: data.project,
        pages: normalizedPages,
        isDemoMode: false,
        activePageId: normalizedPages[0]?.id ?? null,
        photos: [...uploadedItems, ...CURATED_STUDIO_PHOTOS],
        personalTemplates: personalList,
        displayUnit: data.project.dimensions.unit || 'in',
        loading: false,
        saveStatus: 'saved',
      });
    } catch (err) {
      set({
        loading: false,
        loadError: err instanceof Error ? err.message : 'Unable to load album project.',
      });
    }
  },

  resetDemoAlbum: () => {
    const fresh = buildDefaultDemoProject();
    saveDemoProjectToStorage(fresh.project, fresh.pages);
    set({
      project: fresh.project,
      pages: fresh.pages,
      activePageId: fresh.pages[0]?.id ?? null,
      selectedPageIds: [],
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      pendingLayoutRequest: null,
      history: createInitialHistory(50),
      saveStatus: 'saved',
      lastSavedAt: new Date().toLocaleTimeString(),
    });
  },

  resetEditor: () => {
    if (autosaveTimer) {
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
    set({
      project: null,
      pages: [],
      isDemoMode: false,
      activePageId: null,
      selectedPageIds: [],
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      contextMenu: null,
      previewOpen: false,
      exportModalOpen: false,
      pendingLayoutRequest: null,
      saveTemplateModalOpen: false,
      templateNotice: null,
      history: createInitialHistory(50),
      pendingTransaction: null,
      loading: false,
      loadError: null,
      saveStatus: 'idle',
      saveError: null,
      dirtyPageIds: [],
      deletedPageIds: [],
      projectDirty: false,
    });
  },

  // --------------------------------------------------------------------------
  // NAVIGATION & SELECTION
  // --------------------------------------------------------------------------

  setActivePageId: (pageId) =>
    set({
      activePageId: pageId,
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      contextMenu: null,
    }),

  togglePageMultiSelect: (pageId) =>
    set((s) => {
      const exists = s.selectedPageIds.includes(pageId);
      return {
        selectedPageIds: exists
          ? s.selectedPageIds.filter((id) => id !== pageId)
          : [...s.selectedPageIds, pageId],
      };
    }),

  clearMultiSelectedPages: () => set({ selectedPageIds: [] }),

  selectObject: (objectId, pageId, additive = false) => {
    const state = get();
    const targetPageId = pageId ?? state.activePageId;
    if (!targetPageId) return;
    const switchedPage = targetPageId !== state.activePageId;
    let nextIds: string[];
    if (additive && !switchedPage) {
      nextIds = state.selectedObjectIds.includes(objectId)
        ? state.selectedObjectIds.filter((id) => id !== objectId)
        : [...state.selectedObjectIds, objectId];
    } else {
      nextIds = [objectId];
    }
    set({
      activePageId: targetPageId,
      selectedObjectIds: nextIds,
      editingTextId: state.editingTextId === objectId ? state.editingTextId : null,
      croppingObjectId: state.croppingObjectId === objectId ? state.croppingObjectId : null,
      contextMenu: null,
    });
  },

  setSelectedObjectIds: (ids, pageId) => {
    const state = get();
    set({
      activePageId: pageId ?? state.activePageId,
      selectedObjectIds: ids,
      editingTextId: null,
      croppingObjectId: null,
      contextMenu: null,
    });
  },

  clearSelection: () =>
    set({
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      contextMenu: null,
    }),

  setEditingTextId: (objectId) =>
    set({
      editingTextId: objectId,
      croppingObjectId: null,
      contextMenu: null,
    }),

  setCroppingObjectId: (objectId) =>
    set({
      croppingObjectId: objectId,
      editingTextId: null,
      contextMenu: null,
    }),

  // --------------------------------------------------------------------------
  // VIEW CONTROLS
  // --------------------------------------------------------------------------

  setActiveLeftTab: (tab) => set({ activeLeftTab: tab }),

  setViewMode: (mode) => {
    const { pages, activePageId } = get();
    // If switching to spread mode while on cover and inside pages exist, keep activePageId (cover renders single)
    // User can also click any inside page to see spread immediately
    const active = pages.find((p) => p.id === activePageId);
    let nextActive = activePageId;
    if (mode === 'spread' && active && (active.type === 'cover' || active.type === 'backCover')) {
      const firstInside = pages.find((p) => p.type === 'inside');
      if (firstInside) {
        nextActive = firstInside.id;
      }
    }
    set({
      viewMode: mode,
      activePageId: nextActive,
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      panX: 0,
      panY: 0,
    });
  },

  setZoom: (zoom) =>
    set({
      zoom: Math.max(0.2, Math.min(3, Math.round(zoom * 1000) / 1000)),
    }),

  setPan: (panX, panY) => set({ panX: Math.round(panX), panY: Math.round(panY) }),

  fitToViewport: (viewportWidthPx, viewportHeightPx) => {
    const { project, pages, activePageId, viewMode } = get();
    if (!project) return;
    const { rightPage } = getVisibleSpreadPages(pages, activePageId, viewMode);
    const geom = getSpreadGeometryPt(project.dimensions, Boolean(rightPage));
    const scale = computeFitScale(viewportWidthPx, viewportHeightPx, geom.totalWidthPt, geom.totalHeightPt, 64);
    set({ zoom: scale, panX: 0, panY: 0 });
  },

  setActualSize: () => set({ zoom: round2(CSS_PX_PER_PT), panX: 0, panY: 0 }),
  setDisplayUnit: (unit) => set({ displayUnit: unit }),
  toggleGuides: () => set((s) => ({ showGuides: !s.showGuides })),
  toggleBleed: () => set((s) => ({ showBleed: !s.showBleed })),
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),

  openContextMenu: (menu) => set({ contextMenu: menu }),
  closeContextMenu: () => set({ contextMenu: null }),
  setPreviewOpen: (open) => set({ previewOpen: open, contextMenu: null }),
  setExportModalOpen: (open) => set({ exportModalOpen: open, contextMenu: null }),
  setSaveTemplateModalOpen: (open) => set({ saveTemplateModalOpen: open, contextMenu: null }),
  clearTemplateNotice: () => set({ templateNotice: null }),

  // --------------------------------------------------------------------------
  // PROJECT & PAGE MUTATIONS
  // --------------------------------------------------------------------------

  updateTitleLocal: (title) => {
    const { project } = get();
    if (!project) return;
    set({
      project: { ...project, title },
      projectDirty: true,
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  updatePageBackground: (hexColor, pageId) => {
    const { pages, activePageId, project, history, dirtyPageIds } = get();
    const targetId = pageId ?? activePageId;
    if (!targetId || !project) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Change background colour');
    const updatedPages = pages.map((p) =>
      p.id === targetId ? { ...p, backgroundColor: hexColor, backgroundImageUrl: '' } : p
    );
    const targetPage = updatedPages.find((p) => p.id === targetId);
    const isCover = targetPage?.type === 'cover';

    set({
      pages: updatedPages,
      project: isCover ? { ...project, coverBackgroundColor: hexColor } : project,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetId),
      projectDirty: isCover ? true : get().projectDirty,
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  updatePageBackgroundImage: (imageUrl, pageId) => {
    const { pages, activePageId, project, history, dirtyPageIds } = get();
    const targetId = pageId ?? activePageId;
    if (!targetId || !project) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Update page backdrop');
    const updatedPages = pages.map((p) =>
      p.id === targetId ? { ...p, backgroundImageUrl: imageUrl } : p
    );

    set({
      pages: updatedPages,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  renamePage: (pageId, name) => {
    const { pages, activePageId, history, dirtyPageIds } = get();
    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Rename page');
    const updatedPages = pages.map((p) =>
      p.id === pageId ? { ...p, name: name.slice(0, 80) } : p
    );
    set({
      pages: updatedPages,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, pageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  addPage: () => {
    const { project, pages, activePageId, history, dirtyPageIds } = get();
    if (!project || pages.length >= 200) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Add page');
    // Insert right before backCover if last page is backCover, otherwise at end
    const lastIsBackCover = pages[pages.length - 1]?.type === 'backCover';
    const insertIndex = lastIsBackCover ? pages.length - 1 : pages.length;

    const newPage: AlbumPage = {
      id: `page-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      projectId: project.id,
      ownerId: project.ownerId,
      pageNumber: insertIndex + 1,
      name: `Page ${insertIndex + 1}`,
      type: 'inside',
      backgroundColor: '#FFFFFF',
      layoutId: 'blank',
      objects: [],
    };

    const nextPages = [
      ...pages.slice(0, insertIndex),
      newPage,
      ...pages.slice(insertIndex),
    ].map((p, idx) => ({ ...p, pageNumber: idx + 1 }));

    const touchedIds = nextPages.slice(insertIndex).map((p) => p.id);

    set({
      pages: nextPages,
      activePageId: newPage.id,
      selectedObjectIds: [],
      project: { ...project, pageCount: nextPages.length },
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, ...touchedIds),
      projectDirty: true,
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  duplicatePage: (pageId) => {
    const { project, pages, activePageId, history, dirtyPageIds } = get();
    const targetId = pageId ?? activePageId;
    if (!project || !targetId || pages.length >= 200) return;
    const sourceIdx = pages.findIndex((p) => p.id === targetId);
    if (sourceIdx === -1) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Duplicate page');
    const source = pages[sourceIdx];
    const insertIndex = source.type === 'backCover' ? sourceIdx : sourceIdx + 1;
    const cloned = duplicatePageIndependent(source, insertIndex + 1);

    const nextPages = [
      ...pages.slice(0, insertIndex),
      cloned,
      ...pages.slice(insertIndex),
    ].map((p, idx) => ({ ...p, pageNumber: idx + 1 }));

    const touchedIds = nextPages.slice(insertIndex).map((p) => p.id);

    set({
      pages: nextPages,
      activePageId: cloned.id,
      selectedObjectIds: [],
      project: { ...project, pageCount: nextPages.length },
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, ...touchedIds),
      projectDirty: true,
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  deletePage: (pageId) => {
    const { project, pages, activePageId, history, dirtyPageIds, deletedPageIds } = get();
    if (!project || pages.length <= 2) return;
    const idx = pages.findIndex((p) => p.id === pageId);
    if (idx === -1) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Delete page');
    const remaining = pages
      .filter((p) => p.id !== pageId)
      .map((p, i) => ({ ...p, pageNumber: i + 1 }));

    const nextActiveId =
      activePageId === pageId
        ? remaining[Math.min(idx, remaining.length - 1)]?.id ?? remaining[0]?.id ?? null
        : activePageId;

    const renumberedIds = remaining.slice(Math.min(idx, remaining.length)).map((p) => p.id);

    set({
      pages: remaining,
      activePageId: nextActiveId,
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      project: { ...project, pageCount: remaining.length },
      history: nextHistory,
      dirtyPageIds: addUnique(
        dirtyPageIds.filter((id) => id !== pageId),
        ...renumberedIds
      ),
      deletedPageIds: addUnique(deletedPageIds, pageId),
      projectDirty: true,
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  reorderPage: (fromIndex, toIndex) => {
    const { pages, activePageId, history, dirtyPageIds } = get();
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= pages.length ||
      toIndex >= pages.length
    ) {
      return;
    }

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Reorder pages');
    const reordered = [...pages];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);

    const normalized = reordered.map((p, idx) => ({
      ...p,
      pageNumber: idx + 1,
    }));

    set({
      pages: normalized,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, ...normalized.map((p) => p.id)),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  applyLayoutPreset: (presetId, pageId) => {
    const phase3Preset = getLayoutPresetById(presetId);
    if (phase3Preset) {
      get().requestApplyLayout(layoutPresetToTemplatePage(phase3Preset), {
        targetPageIds: pageId ? [pageId] : undefined,
      });
      return;
    }

    const { project, pages, activePageId, history, dirtyPageIds } = get();
    const targetId = pageId ?? activePageId;
    if (!project || !targetId) return;
    const preset = EDITOR_LAYOUT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;

    const currentPage = pages.find((p) => p.id === targetId);
    if (!currentPage) return;

    const existingImages = currentPage.objects
      .filter((o): o is ImageCanvasObject => o.type === 'image' && Boolean(o.src))
      .map((o) => o.src as string);

    const { widthPt, heightPt } = getPageSizePt(project.dimensions);
    const newObjects = preset.buildObjects(widthPt, heightPt, existingImages);

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, `Apply ${preset.name}`);
    const updatedPages = pages.map((p) =>
      p.id === targetId
        ? {
            ...p,
            layoutId: preset.id,
            backgroundColor: preset.backgroundColor,
            objects: newObjects,
          }
        : p
    );

    set({
      pages: updatedPages,
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  requestApplyLayout: (layoutPage, opts) => {
    const { project, pages, activePageId, selectedPageIds } = get();
    if (!project) return;

    if (opts?.forceInsertNew) {
      set({
        pendingLayoutRequest: {
          layoutPage,
          targetPageIds: activePageId ? [activePageId] : [],
          sourceOrientation: opts.sourceOrientation,
        },
      });
      get().confirmApplyLayout('insert-new');
      return;
    }

    const targets =
      opts?.targetPageIds && opts.targetPageIds.length > 0
        ? opts.targetPageIds
        : selectedPageIds.length > 0
        ? selectedPageIds
        : activePageId
        ? [activePageId]
        : [];

    if (targets.length === 0) return;

    const targetPages = pages.filter((p) => targets.includes(p.id));
    const hasExistingContent = targetPages.some((p) => p.objects.length > 0);

    // Protect user work: whenever any target page has objects or multiple pages are selected, open confirmation modal
    if (hasExistingContent || targets.length > 1) {
      set({
        pendingLayoutRequest: {
          layoutPage,
          targetPageIds: targets,
          sourceOrientation: opts?.sourceOrientation,
        },
      });
      return;
    }

    // Empty single page: apply directly without friction
    set({
      pendingLayoutRequest: {
        layoutPage,
        targetPageIds: targets,
        sourceOrientation: opts?.sourceOrientation,
      },
    });
    get().confirmApplyLayout('replace');
  },

  confirmApplyLayout: (mode) => {
    const { project, pages, activePageId, pendingLayoutRequest, history, dirtyPageIds } = get();
    if (!project || !pendingLayoutRequest) return;

    const { layoutPage, targetPageIds } = pendingLayoutRequest;

    if (mode === 'insert-new') {
      if (pages.length >= 200) {
        set({ pendingLayoutRequest: null });
        return;
      }
      const nextHistory = pushHistorySnapshot(history, pages, activePageId, `Insert ${layoutPage.name}`);
      const lastIsBackCover = pages[pages.length - 1]?.type === 'backCover';
      const insertIndex = lastIsBackCover ? pages.length - 1 : pages.length;
      const newPageId = `page-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

      const newPage: AlbumPage = {
        id: newPageId,
        projectId: project.id,
        ownerId: project.ownerId,
        pageNumber: insertIndex + 1,
        name: layoutPage.name || `Page ${insertIndex + 1}`,
        type: 'inside',
        backgroundColor: layoutPage.backgroundColor || '#FFFFFF',
        layoutId: layoutPage.layoutId,
        objects: materializeLayoutToCanvasObjects({
          elements: layoutPage.elements,
          dimensions: project.dimensions,
          pageNumber: insertIndex + 1,
          albumTitle: project.title,
        }),
      };

      const nextPages = [
        ...pages.slice(0, insertIndex),
        newPage,
        ...pages.slice(insertIndex),
      ].map((p, idx) => ({ ...p, pageNumber: idx + 1 }));

      const touchedIds = nextPages.slice(insertIndex).map((p) => p.id);

      set({
        pages: nextPages,
        activePageId: newPage.id,
        selectedPageIds: [],
        selectedObjectIds: [],
        editingTextId: null,
        croppingObjectId: null,
        pendingLayoutRequest: null,
        project: { ...project, pageCount: nextPages.length },
        history: nextHistory,
        dirtyPageIds: addUnique(dirtyPageIds, ...touchedIds),
        projectDirty: true,
        saveStatus: 'dirty',
        saveError: null,
        templateNotice: `Inserted new page with “${layoutPage.name}”.`,
      });
      scheduleAutosave(get().saveNow);
      return;
    }

    const targetSet = new Set(targetPageIds);
    const nextHistory = pushHistorySnapshot(
      history,
      pages,
      activePageId,
      `Apply ${layoutPage.name} (${mode})`
    );

    if (mode === 'duplicate-first') {
      const rebuilt: AlbumPage[] = [];
      let newestPageId = activePageId;
      for (const page of pages) {
        rebuilt.push(page);
        if (targetSet.has(page.id) && rebuilt.length < 200) {
          const cloned = duplicatePageIndependent(page, rebuilt.length + 1);
          const applied: AlbumPage = {
            ...cloned,
            name: layoutPage.name || cloned.name,
            backgroundColor: layoutPage.backgroundColor || cloned.backgroundColor,
            layoutId: layoutPage.layoutId,
            objects: materializeLayoutToCanvasObjects({
              elements: layoutPage.elements,
              dimensions: project.dimensions,
              pageNumber: rebuilt.length + 1,
              albumTitle: project.title,
              preserveFromObjects: page.objects,
            }),
          };
          rebuilt.push(applied);
          newestPageId = applied.id;
        }
      }
      const normalized = rebuilt.map((p, idx) => ({ ...p, pageNumber: idx + 1 }));
      set({
        pages: normalized,
        activePageId: newestPageId,
        selectedPageIds: [],
        selectedObjectIds: [],
        editingTextId: null,
        croppingObjectId: null,
        pendingLayoutRequest: null,
        project: { ...project, pageCount: normalized.length },
        history: nextHistory,
        dirtyPageIds: addUnique(dirtyPageIds, ...normalized.map((p) => p.id)),
        projectDirty: true,
        saveStatus: 'dirty',
        saveError: null,
        templateNotice: `Duplicated original page and applied “${layoutPage.name}”.`,
      });
      scheduleAutosave(get().saveNow);
      return;
    }

    // 'preserve' or 'replace'
    const updatedPages = pages.map((page) => {
      if (!targetSet.has(page.id)) return page;
      return {
        ...page,
        layoutId: layoutPage.layoutId,
        backgroundColor: layoutPage.backgroundColor || page.backgroundColor,
        objects: materializeLayoutToCanvasObjects({
          elements: layoutPage.elements,
          dimensions: project.dimensions,
          pageNumber: page.pageNumber,
          albumTitle: project.title,
          preserveFromObjects: mode === 'preserve' ? page.objects : undefined,
        }),
      };
    });

    set({
      pages: updatedPages,
      selectedPageIds: [],
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      pendingLayoutRequest: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, ...targetPageIds),
      saveStatus: 'dirty',
      saveError: null,
      templateNotice:
        mode === 'preserve'
          ? `Applied “${layoutPage.name}” while preserving compatible content.`
          : `Replaced layout with “${layoutPage.name}”.`,
    });
    scheduleAutosave(get().saveNow);
  },

  cancelApplyLayout: () => set({ pendingLayoutRequest: null }),

  saveCurrentAsPersonalTemplate: async ({ name, category, style, description, scope, uid }) => {
    const { project, pages, activePageId, viewMode, isDemoMode } = get();
    if (!project) return;

    let targetPages: AlbumPage[] = [];
    if (scope === 'album') {
      targetPages = pages;
    } else if (scope === 'spread') {
      const { leftPage, rightPage } = getVisibleSpreadPages(pages, activePageId, viewMode);
      targetPages = [leftPage, rightPage].filter((p): p is AlbumPage => Boolean(p));
    } else {
      const active = pages.find((p) => p.id === activePageId) ?? pages[0];
      if (active) targetPages = [active];
    }

    if (targetPages.length === 0) return;

    const payload = extractPersonalTemplateFromPages(targetPages, project.dimensions, scope, {
      keepImages: false,
    });
    const pagesJson = JSON.stringify(payload);
    const defaultBg = targetPages[0]?.backgroundColor || '#F7F4EF';

    if (isDemoMode || !uid || project.id === 'demo') {
      const localRecord: CustomTemplateRecord = {
        id: `local_tpl_${Date.now().toString(36)}`,
        ownerId: 'local_preview',
        name,
        category,
        description,
        orientation: project.dimensions.orientation,
        isPublic: false,
        isActive: true,
        defaultBackgroundColor: defaultBg,
        templateScope: scope,
        style,
        pagesJson,
      };
      const nextList = saveDemoPersonalTemplate(localRecord);
      set({
        personalTemplates: nextList,
        templateNotice: `Saved “${name}” to My Saved templates.`,
      });
      return;
    }

    const created = await createCustomTemplate(uid, {
      name,
      category,
      description,
      orientation: project.dimensions.orientation,
      defaultBackgroundColor: defaultBg,
      templateScope: scope,
      style,
      pagesJson,
      isPublic: false,
      isActive: true,
    });

    set((s) => ({
      personalTemplates: [created, ...s.personalTemplates],
      templateNotice: `Saved “${name}” to your personal template library.`,
    }));
  },

  renamePersonalTemplate: async (templateId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const { isDemoMode } = get();
    if (isDemoMode || templateId.startsWith('local_tpl_')) {
      set({ personalTemplates: renameDemoPersonalTemplate(templateId, trimmed) });
      return;
    }
    await updateCustomTemplate(templateId, { name: trimmed });
    set((s) => ({
      personalTemplates: s.personalTemplates.map((t) =>
        t.id === templateId ? { ...t, name: trimmed } : t
      ),
    }));
  },

  deletePersonalTemplate: async (templateId) => {
    const { isDemoMode } = get();
    if (isDemoMode || templateId.startsWith('local_tpl_')) {
      set({ personalTemplates: deleteDemoPersonalTemplate(templateId) });
      return;
    }
    await deleteCustomTemplate(templateId);
    set((s) => ({
      personalTemplates: s.personalTemplates.filter((t) => t.id !== templateId),
    }));
  },

  // --------------------------------------------------------------------------
  // UPLOADS & OBJECT CREATION
  // --------------------------------------------------------------------------

  uploadPhotos: async (fileList, uid) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    const { project, isDemoMode } = get();

    const batchItems: UploadProgressItem[] = files.map((f, idx) => ({
      id: `up_${Date.now()}_${idx}`,
      fileName: f.name,
      progress: 5,
    }));

    set((s) => ({
      uploadsInFlight: [...s.uploadsInFlight, ...batchItems],
      uploadNotice: null,
    }));

    const newPhotos: StudioPhotoItem[] = [];
    let usedLocalFallback = false;

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const tracker = batchItems[i];
      try {
        if (isDemoMode || !uid || !project || project.id === 'demo') {
          const meta = await readImageFileMetadata(file);
          newPhotos.push({
            id: `local_${Date.now().toString(36)}_${i}`,
            name: file.name,
            src: meta.dataUrl,
            thumbnailUrl: meta.dataUrl,
            widthPx: meta.widthPx,
            heightPx: meta.heightPx,
            source: 'uploaded',
          });
          set((s) => ({
            uploadsInFlight: s.uploadsInFlight.map((u) =>
              u.id === tracker.id ? { ...u, progress: 100 } : u
            ),
          }));
        } else {
          const result = await uploadUserPhotoAsset({
            uid,
            projectId: project.id,
            file,
            onProgress: (pct) => {
              set((s) => ({
                uploadsInFlight: s.uploadsInFlight.map((u) =>
                  u.id === tracker.id ? { ...u, progress: pct } : u
                ),
              }));
            },
          });
          if (result.storageFallback) {
            usedLocalFallback = true;
          }
          newPhotos.push({
            id: result.asset.id,
            name: result.asset.fileName,
            src: result.downloadUrl,
            thumbnailUrl: result.downloadUrl,
            widthPx: result.asset.widthPx,
            heightPx: result.asset.heightPx,
            source: 'uploaded',
          });
        }
      } catch (err) {
        set((s) => ({
          uploadsInFlight: s.uploadsInFlight.map((u) =>
            u.id === tracker.id
              ? { ...u, error: err instanceof Error ? err.message : 'Upload failed' }
              : u
          ),
        }));
      }
    }

    set((s) => ({
      photos: [...newPhotos, ...s.photos],
      uploadsInFlight: s.uploadsInFlight.filter((u) => u.progress < 100 && !u.error),
      uploadNotice: usedLocalFallback
        ? 'Loaded locally in studio session (Firebase Storage bucket rules are not yet active).'
        : null,
    }));
  },

  addImageObject: (photo, opts) => {
    const { project, pages, activePageId, history, dirtyPageIds } = get();
    const targetPageId = opts?.pageId ?? activePageId;
    if (!project || !targetPageId) return;
    const page = pages.find((p) => p.id === targetPageId);
    if (!page || page.objects.length >= 60) return;

    const { widthPt, heightPt } = getPageSizePt(project.dimensions);
    const newObj = createImageObject({
      pageWidthPt: widthPt,
      pageHeightPt: heightPt,
      zIndex: nextZIndex(page.objects),
      src: photo.src,
      assetId: photo.id,
      label: photo.name.replace(/\.[^/.]+$/, ''),
      originalWidthPx: photo.widthPx,
      originalHeightPx: photo.heightPx,
      x: opts?.x,
      y: opts?.y,
      width: opts?.width,
      height: opts?.height,
    });

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Add photograph');
    const updatedPages = pages.map((p) =>
      p.id === targetPageId ? { ...p, objects: [...p.objects, newObj] } : p
    );

    set({
      pages: updatedPages,
      activePageId: targetPageId,
      selectedObjectIds: [newObj.id],
      editingTextId: null,
      croppingObjectId: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetPageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  replaceImageSrc: (objectId, photo, pageId) => {
    const { pages, activePageId, history, dirtyPageIds } = get();
    const targetPageId = pageId ?? activePageId;
    if (!targetPageId) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Replace photograph');
    const updatedPages = pages.map((p) => {
      if (p.id !== targetPageId) return p;
      return {
        ...p,
        objects: p.objects.map((o) =>
          o.id === objectId && o.type === 'image'
            ? {
                ...o,
                src: photo.src,
                assetId: photo.id,
                originalWidthPx: photo.widthPx,
                originalHeightPx: photo.heightPx,
                cropX: 0,
                cropY: 0,
                cropScale: 1,
                label: o.label || photo.name.replace(/\.[^/.]+$/, ''),
              }
            : o
        ),
      };
    });

    set({
      pages: updatedPages,
      activePageId: targetPageId,
      selectedObjectIds: [objectId],
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetPageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  clearImageFromFrame: (objectId, pageId) => {
    const { pages, activePageId, history, dirtyPageIds, croppingObjectId } = get();
    const targetPageId = pageId ?? activePageId;
    if (!targetPageId) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Remove photo from frame');
    const updatedPages = pages.map((p) => {
      if (p.id !== targetPageId) return p;
      return {
        ...p,
        objects: p.objects.map((o) =>
          o.id === objectId && o.type === 'image'
            ? {
                ...o,
                src: null,
                assetId: null,
                cropX: 0,
                cropY: 0,
                cropScale: 1,
              }
            : o
        ),
      };
    });

    set({
      pages: updatedPages,
      croppingObjectId: croppingObjectId === objectId ? null : croppingObjectId,
      contextMenu: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetPageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  addTextPreset: (preset, pageId) => {
    const { project, pages, activePageId, history, dirtyPageIds } = get();
    const targetPageId = pageId ?? activePageId;
    if (!project || !targetPageId) return;
    const page = pages.find((p) => p.id === targetPageId);
    if (!page || page.objects.length >= 60) return;

    const { widthPt, heightPt } = getPageSizePt(project.dimensions);
    const newObj = createTextObjectFromPreset(preset, widthPt, heightPt, nextZIndex(page.objects));

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, `Add ${preset.title}`);
    const updatedPages = pages.map((p) =>
      p.id === targetPageId ? { ...p, objects: [...p.objects, newObj] } : p
    );

    set({
      pages: updatedPages,
      activePageId: targetPageId,
      selectedObjectIds: [newObj.id],
      editingTextId: null,
      croppingObjectId: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetPageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  addShapeObject: (kind, decorativeKind, pageId) => {
    const { project, pages, activePageId, history, dirtyPageIds } = get();
    const targetPageId = pageId ?? activePageId;
    if (!project || !targetPageId) return;
    const page = pages.find((p) => p.id === targetPageId);
    if (!page || page.objects.length >= 60) return;

    const { widthPt, heightPt } = getPageSizePt(project.dimensions);
    const newObj = createShapeObject({
      kind,
      decorativeKind,
      pageWidthPt: widthPt,
      pageHeightPt: heightPt,
      zIndex: nextZIndex(page.objects),
    });

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, `Add ${newObj.label || kind}`);
    const updatedPages = pages.map((p) =>
      p.id === targetPageId ? { ...p, objects: [...p.objects, newObj] } : p
    );

    set({
      pages: updatedPages,
      activePageId: targetPageId,
      selectedObjectIds: [newObj.id],
      editingTextId: null,
      croppingObjectId: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetPageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  // --------------------------------------------------------------------------
  // OBJECT EDITING & TRANSACTIONS
  // --------------------------------------------------------------------------

  beginInteractiveTransform: () => {
    const { pages, activePageId, pendingTransaction } = get();
    if (pendingTransaction) return;
    set({
      pendingTransaction: {
        pages: clonePagesSnapshot(pages),
        activePageId,
      },
    });
  },

  updateObjectTransient: (pageId, objectId, patch) => {
    set((s) => ({
      pages: s.pages.map((p) =>
        p.id === pageId
          ? {
              ...p,
              objects: p.objects.map((o) =>
                o.id === objectId ? ({ ...o, ...patch } as CanvasObject) : o
              ),
            }
          : p
      ),
    }));
  },

  endInteractiveTransform: (pageId, label) => {
    const { pendingTransaction, history, dirtyPageIds } = get();
    const nextHistory = pendingTransaction
      ? pushHistorySnapshot(
          history,
          pendingTransaction.pages,
          pendingTransaction.activePageId,
          label
        )
      : history;

    set({
      history: nextHistory,
      pendingTransaction: null,
      dirtyPageIds: addUnique(dirtyPageIds, pageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  updateObjectProps: (objectId, patch, label = 'Update properties', pageId) => {
    const { pages, activePageId, history, dirtyPageIds } = get();
    const targetPageId = pageId ?? activePageId;
    if (!targetPageId) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, label);
    const updatedPages = pages.map((p) => {
      if (p.id !== targetPageId) return p;
      return {
        ...p,
        objects: p.objects.map((o) =>
          o.id === objectId ? ({ ...o, ...patch } as CanvasObject) : o
        ),
      };
    });

    set({
      pages: updatedPages,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetPageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  deleteSelectedObjects: () => {
    const { pages, activePageId, selectedObjectIds, history, dirtyPageIds } = get();
    if (!activePageId || selectedObjectIds.length === 0) return;

    const page = pages.find((p) => p.id === activePageId);
    if (!page) return;
    const removableIds = new Set(
      page.objects.filter((o) => selectedObjectIds.includes(o.id) && !o.locked).map((o) => o.id)
    );
    if (removableIds.size === 0) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Delete selection');
    const updatedPages = pages.map((p) =>
      p.id === activePageId
        ? { ...p, objects: normalizeZIndices(p.objects.filter((o) => !removableIds.has(o.id))) }
        : p
    );

    set({
      pages: updatedPages,
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      contextMenu: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, activePageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  duplicateSelectedObjects: () => {
    const { pages, activePageId, selectedObjectIds, history, dirtyPageIds } = get();
    if (!activePageId || selectedObjectIds.length === 0) return;
    const page = pages.find((p) => p.id === activePageId);
    if (!page) return;

    const toClone = page.objects.filter((o) => selectedObjectIds.includes(o.id));
    if (toClone.length === 0 || page.objects.length + toClone.length > 60) return;

    let z = nextZIndex(page.objects);
    const clones = toClone.map((obj) => {
      const cloned = deepCloneObject(obj, true, 18);
      cloned.zIndex = z;
      cloned.locked = false;
      z += 1;
      return cloned;
    });

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Duplicate selection');
    const updatedPages = pages.map((p) =>
      p.id === activePageId ? { ...p, objects: [...p.objects, ...clones] } : p
    );

    set({
      pages: updatedPages,
      selectedObjectIds: clones.map((c) => c.id),
      contextMenu: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, activePageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  copySelectedObjects: () => {
    const { pages, activePageId, selectedObjectIds } = get();
    if (!activePageId || selectedObjectIds.length === 0) return;
    const page = pages.find((p) => p.id === activePageId);
    if (!page) return;
    const copied = page.objects
      .filter((o) => selectedObjectIds.includes(o.id))
      .map((o) => deepCloneObject(o, false, 0));
    set({ clipboard: copied, contextMenu: null });
  },

  pasteClipboardObjects: () => {
    const { pages, activePageId, clipboard, history, dirtyPageIds } = get();
    if (!activePageId || clipboard.length === 0) return;
    const page = pages.find((p) => p.id === activePageId);
    if (!page || page.objects.length + clipboard.length > 60) return;

    let z = nextZIndex(page.objects);
    const pasted = clipboard.map((obj) => {
      const cloned = deepCloneObject(obj, true, 20);
      cloned.zIndex = z;
      cloned.locked = false;
      z += 1;
      return cloned;
    });

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Paste objects');
    const updatedPages = pages.map((p) =>
      p.id === activePageId ? { ...p, objects: [...p.objects, ...pasted] } : p
    );

    set({
      pages: updatedPages,
      selectedObjectIds: pasted.map((p) => p.id),
      contextMenu: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, activePageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  alignSelected: (alignment) => {
    const { project, pages, activePageId, selectedObjectIds, history, dirtyPageIds } = get();
    if (!project || !activePageId || selectedObjectIds.length === 0) return;
    const { widthPt, heightPt } = getPageSizePt(project.dimensions);

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, `Align ${alignment}`);
    const updatedPages = pages.map((p) =>
      p.id === activePageId
        ? {
            ...p,
            objects: alignObjectsOnPage(p.objects, selectedObjectIds, alignment, widthPt, heightPt),
          }
        : p
    );

    set({
      pages: updatedPages,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, activePageId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  // --------------------------------------------------------------------------
  // LAYER MANAGEMENT
  // --------------------------------------------------------------------------

  reorderLayer: (objectId, direction, pageId) => {
    const { pages, activePageId, history, dirtyPageIds } = get();
    const targetId = pageId ?? activePageId;
    if (!targetId) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, `Move layer ${direction}`);
    const updatedPages = pages.map((p) =>
      p.id === targetId
        ? { ...p, objects: reorderLayerList(p.objects, objectId, direction) }
        : p
    );

    set({
      pages: updatedPages,
      contextMenu: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  toggleLockLayer: (objectId, pageId) => {
    const { pages, activePageId, history, dirtyPageIds, croppingObjectId } = get();
    const targetId = pageId ?? activePageId;
    if (!targetId) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Toggle layer lock');
    const updatedPages = pages.map((p) =>
      p.id === targetId
        ? {
            ...p,
            objects: p.objects.map((o) =>
              o.id === objectId ? { ...o, locked: !o.locked } : o
            ),
          }
        : p
    );

    set({
      pages: updatedPages,
      croppingObjectId: croppingObjectId === objectId ? null : croppingObjectId,
      contextMenu: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  toggleHideLayer: (objectId, pageId) => {
    const { pages, activePageId, history, dirtyPageIds, selectedObjectIds } = get();
    const targetId = pageId ?? activePageId;
    if (!targetId) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Toggle layer visibility');
    const updatedPages = pages.map((p) =>
      p.id === targetId
        ? {
            ...p,
            objects: p.objects.map((o) =>
              o.id === objectId ? { ...o, visible: !o.visible } : o
            ),
          }
        : p
    );

    const targetObj = updatedPages
      .find((p) => p.id === targetId)
      ?.objects.find((o) => o.id === objectId);

    set({
      pages: updatedPages,
      selectedObjectIds:
        targetObj && !targetObj.visible
          ? selectedObjectIds.filter((id) => id !== objectId)
          : selectedObjectIds,
      contextMenu: null,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  renameLayer: (objectId, label, pageId) => {
    const { pages, activePageId, history, dirtyPageIds } = get();
    const targetId = pageId ?? activePageId;
    if (!targetId) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, 'Rename layer');
    const updatedPages = pages.map((p) =>
      p.id === targetId
        ? {
            ...p,
            objects: p.objects.map((o) =>
              o.id === objectId ? { ...o, label: label.slice(0, 60) } : o
            ),
          }
        : p
    );

    set({
      pages: updatedPages,
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, targetId),
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  // --------------------------------------------------------------------------
  // UNDO / REDO & PERSISTENCE
  // --------------------------------------------------------------------------

  undo: () => {
    const { history, pages, activePageId, project } = get();
    const { history: nextHistory, restored } = applyUndo(history, pages, activePageId);
    if (!restored) return;

    const currentIds = new Set(pages.map((p) => p.id));
    const restoredIds = new Set(restored.pages.map((p) => p.id));
    const removedIds = Array.from(currentIds).filter((id) => !restoredIds.has(id));

    set({
      pages: restored.pages,
      activePageId: restored.activePageId ?? restored.pages[0]?.id ?? null,
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      contextMenu: null,
      history: nextHistory,
      project: project ? { ...project, pageCount: restored.pages.length } : null,
      dirtyPageIds: restored.pages.map((p) => p.id),
      deletedPageIds: addUnique(get().deletedPageIds, ...removedIds),
      projectDirty: true,
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  redo: () => {
    const { history, pages, activePageId, project } = get();
    const { history: nextHistory, restored } = applyRedo(history, pages, activePageId);
    if (!restored) return;

    const currentIds = new Set(pages.map((p) => p.id));
    const restoredIds = new Set(restored.pages.map((p) => p.id));
    const removedIds = Array.from(currentIds).filter((id) => !restoredIds.has(id));

    set({
      pages: restored.pages,
      activePageId: restored.activePageId ?? restored.pages[0]?.id ?? null,
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      contextMenu: null,
      history: nextHistory,
      project: project ? { ...project, pageCount: restored.pages.length } : null,
      dirtyPageIds: restored.pages.map((p) => p.id),
      deletedPageIds: addUnique(get().deletedPageIds, ...removedIds),
      projectDirty: true,
      saveStatus: 'dirty',
      saveError: null,
    });
    scheduleAutosave(get().saveNow);
  },

  applyAiAutoArrangePages: (proposedPages, mode, label = 'AI Auto Arrange') => {
    const { project, pages, activePageId, history, dirtyPageIds, deletedPageIds } = get();
    if (!project || proposedPages.length === 0) return;

    const nextHistory = pushHistorySnapshot(history, pages, activePageId, label);
    const frontCover = pages.find((p) => p.type === 'cover') ?? null;
    const backCover = pages.find((p) => p.type === 'backCover') ?? null;
    const existingInside = pages.filter((p) => p.type === 'inside');

    let combined: AlbumPage[];
    let removedIds: string[] = [];

    if (mode === 'replace-inside') {
      removedIds = existingInside.map((p) => p.id);
      combined = [
        ...(frontCover ? [frontCover] : []),
        ...proposedPages,
        ...(backCover ? [backCover] : []),
      ];
    } else {
      combined = [
        ...(frontCover ? [frontCover] : []),
        ...existingInside,
        ...proposedPages,
        ...(backCover ? [backCover] : []),
      ];
    }

    // Cap to Blueprint 200-page safety limit and re-index page numbers sequentially
    const finalPages = combined.slice(0, 200).map((p, idx) => ({
      ...p,
      projectId: project.id,
      ownerId: project.ownerId,
      pageNumber: idx + 1,
    }));

    const firstNewId = proposedPages[0]?.id ?? finalPages[0]?.id ?? activePageId;
    const touchedIds = finalPages.map((p) => p.id);

    set({
      pages: finalPages,
      activePageId: firstNewId,
      selectedPageIds: [],
      selectedObjectIds: [],
      editingTextId: null,
      croppingObjectId: null,
      project: { ...project, pageCount: finalPages.length },
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, ...touchedIds),
      deletedPageIds: addUnique(deletedPageIds, ...removedIds),
      projectDirty: true,
      saveStatus: 'dirty',
      saveError: null,
      templateNotice:
        mode === 'replace-inside'
          ? `Applied ${proposedPages.length} AI-arranged interior pages (Undo available).`
          : `Added ${proposedPages.length} AI-arranged pages to your album (Undo available).`,
    });
    scheduleAutosave(get().saveNow);
  },

  applyAiCaptionToCanvas: (text, target, mode) => {
    const cleanText = text.trim();
    if (!cleanText) return;
    const { project, pages, activePageId, selectedObjectIds, history, dirtyPageIds } = get();
    if (!project) return;

    const targetPageId = activePageId ?? pages[0]?.id;
    const activePage = pages.find((p) => p.id === targetPageId);
    if (!activePage) return;

    // Update existing selected text element when requested
    if (mode === 'update-selected' && selectedObjectIds.length > 0) {
      const selectedText = activePage.objects.find(
        (o) => o.type === 'text' && selectedObjectIds.includes(o.id)
      );
      if (selectedText) {
        get().updateObjectProps(selectedText.id, { content: cleanText }, 'Apply AI Caption', activePage.id);
        set({ templateNotice: 'Updated selected text element with AI caption (Undo available).' });
        return;
      }
    }

    // Otherwise create a new editable TextCanvasObject using existing Phase 2 typography presets
    const presetIdx =
      target === 'album-title'
        ? 0
        : target === 'chapter-title'
        ? 2
        : target === 'page-title'
        ? 1
        : target === 'short-description'
        ? 5
        : 4;
    const preset = EDITORIAL_TEXT_PRESETS[presetIdx] ?? EDITORIAL_TEXT_PRESETS[4];
    const { widthPt, heightPt } = getPageSizePt(project.dimensions);
    const nextHistory = pushHistorySnapshot(history, pages, activePageId, `Insert AI ${preset.title}`);

    const newObj = createTextObjectFromPreset(preset, widthPt, heightPt, nextZIndex(activePage.objects));
    newObj.content = cleanText;
    newObj.label = `AI ${preset.title}`;
    // Position caption gracefully in the lower margin below centered frames, or upper area if title
    if (target === 'image-caption') {
      newObj.y = round2(heightPt * 0.9);
    } else if (target === 'album-title' || target === 'chapter-title' || target === 'page-title') {
      newObj.y = round2(heightPt * 0.12);
    }

    const nextPages = pages.map((p) =>
      p.id === activePage.id ? { ...p, objects: [...p.objects, newObj] } : p
    );

    set({
      pages: nextPages,
      selectedObjectIds: [newObj.id],
      history: nextHistory,
      dirtyPageIds: addUnique(dirtyPageIds, activePage.id),
      saveStatus: 'dirty',
      saveError: null,
      templateNotice: `Inserted editable AI ${preset.title.toLowerCase()} onto ${activePage.name || `Page ${activePage.pageNumber}`} (Undo available).`,
    });
    scheduleAutosave(get().saveNow);
  },

  saveNow: async () => {
    if (autosaveTimer) {
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
    const { project, pages, isDemoMode, dirtyPageIds, deletedPageIds, projectDirty, activePageId } =
      get();
    if (!project) return;

    set({ saveStatus: 'saving', saveError: null });

    if (isDemoMode || project.id === 'demo') {
      saveDemoProjectToStorage({ ...project, pageCount: pages.length }, pages);
      set({
        saveStatus: 'saved',
        lastSavedAt: new Date().toLocaleTimeString(),
        dirtyPageIds: [],
        deletedPageIds: [],
        projectDirty: false,
      });
      return;
    }

    try {
      if (projectDirty || dirtyPageIds.length === 0) {
        await updateProjectMetadata(project.id, {
          title: project.title,
          coverBackgroundColor: project.coverBackgroundColor,
          pageCount: pages.length,
        });
      }

      const dirtySet = new Set(dirtyPageIds);
      const pagesToSave =
        dirtySet.size > 0
          ? pages.filter((p) => dirtySet.has(p.id))
          : pages.filter((p) => p.id === activePageId);

      // Avoid deleting a page that was restored via Undo
      const liveIds = new Set(pages.map((p) => p.id));
      const finalDeletes = deletedPageIds.filter((id) => !liveIds.has(id));

      await saveBatchAlbumPages(project.id, pagesToSave, finalDeletes);

      set({
        saveStatus: 'saved',
        lastSavedAt: new Date().toLocaleTimeString(),
        dirtyPageIds: [],
        deletedPageIds: [],
        projectDirty: false,
      });
    } catch (err) {
      set({
        saveStatus: 'error',
        saveError: err instanceof Error ? err.message : 'Save failed. Please retry.',
      });
    }
  },
}));
