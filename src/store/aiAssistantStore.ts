import { create } from 'zustand';
import type {
  AiAlbumStyle,
  AiAssistantTab,
  AiCaptionTarget,
  AiHistoryActionType,
  AiHistoryEntry,
  AiHistoryStatus,
  AiLanguage,
  AiServiceStatus,
  AiWritingStyle,
  AutoArrangeProposal,
  CaptionSuggestion,
  LayoutRecommendationItem,
  PhotoAnalysisResult,
  PhotoReviewDecision,
  StoryChapter,
  StorytellingPlan,
} from '../types/aiAssistant';
import { SUGGESTED_STARTER_CHAPTERS } from '../features/ai/storytellingEngine';

const AI_HISTORY_STORAGE_PREFIX = 'leqir_album_phase6_ai_history_';
const AI_ANALYSIS_CACHE_KEY = 'leqir_album_phase6_photo_analysis_cache_v1';

function loadCachedAnalysisMap(): Record<string, PhotoAnalysisResult> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(AI_ANALYSIS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, PhotoAnalysisResult>) : {};
  } catch {
    return {};
  }
}

function saveCachedAnalysisMap(map: Record<string, PhotoAnalysisResult>) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    // Keep at most 150 cached photo analyses in localStorage
    const entries = Object.entries(map).slice(-150);
    window.localStorage.setItem(AI_ANALYSIS_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota errors
  }
}

function loadProjectAiHistory(projectId: string): AiHistoryEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(`${AI_HISTORY_STORAGE_PREFIX}${projectId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AiHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function saveProjectAiHistory(projectId: string, entries: AiHistoryEntry[]) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      `${AI_HISTORY_STORAGE_PREFIX}${projectId}`,
      JSON.stringify(entries.slice(0, 120))
    );
  } catch {
    // Ignore quota errors
  }
}

interface AiAssistantState {
  isOpen: boolean;
  activeTab: AiAssistantTab;
  boundProjectId: string | null;

  // Service status & explicit privacy consent
  serviceStatus: AiServiceStatus | null;
  statusLoading: boolean;
  privacyConsentAccepted: boolean;

  // Section 2: Photo Selection & Vision Analysis
  selectedAssetIdsForAnalysis: string[];
  analysisByAssetId: Record<string, PhotoAnalysisResult>;
  analysisCacheByKey: Record<string, PhotoAnalysisResult>;
  decisionByAssetId: Record<string, PhotoReviewDecision>;

  // Section 3: Auto Arrange
  arrangeStyle: AiAlbumStyle;
  arrangeImagesPerPage: 'auto' | 1 | 2 | 3 | 4;
  arrangeSelectedAssetIds: string[];
  autoArrangeProposal: AutoArrangeProposal | null;

  // Section 4: Layout Recommendations
  layoutStyle: AiAlbumStyle;
  aiLayoutRecommendations: LayoutRecommendationItem[] | null;

  // Section 5: Storytelling & Chapter Builder
  storyUserContext: string;
  storyChapterNames: string[];
  storyUseChronological: boolean;
  storyPlan: StorytellingPlan | null;

  // Section 6: Caption Generator
  captionTarget: AiCaptionTarget;
  captionStyle: AiWritingStyle;
  captionLanguage: AiLanguage;
  captionUserContext: string;
  captionVariationSeed: number;
  captionSuggestions: CaptionSuggestion[];

  // Section 7: AI History (completely separate from editor undo/redo)
  aiHistory: AiHistoryEntry[];

  // Actions
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  setActiveTab: (tab: AiAssistantTab) => void;
  bindProject: (projectId: string) => void;
  setServiceStatus: (status: AiServiceStatus) => void;
  setStatusLoading: (loading: boolean) => void;
  setPrivacyConsentAccepted: (accepted: boolean) => void;

  // Photo selection actions
  toggleAssetForAnalysis: (assetId: string) => void;
  setSelectedAssetsForAnalysis: (assetIds: string[]) => void;
  storeAnalysisResults: (
    results: PhotoAnalysisResult[],
    cacheKeysByAssetId: Record<string, string>
  ) => void;
  hydrateAnalysisFromCache: (cacheKeysByAssetId: Record<string, string>) => void;
  setPhotoDecision: (assetId: string, decision: PhotoReviewDecision, fileName?: string) => void;

  // Auto arrange actions
  setArrangeStyle: (style: AiAlbumStyle) => void;
  setArrangeImagesPerPage: (val: 'auto' | 1 | 2 | 3 | 4) => void;
  setArrangeSelectedAssetIds: (ids: string[]) => void;
  toggleArrangeAssetId: (id: string) => void;
  setAutoArrangeProposal: (proposal: AutoArrangeProposal | null) => void;

  // Layout actions
  setLayoutStyle: (style: AiAlbumStyle) => void;
  setAiLayoutRecommendations: (items: LayoutRecommendationItem[] | null) => void;

  // Storytelling actions
  setStoryUserContext: (ctx: string) => void;
  setStoryChapterNames: (names: string[]) => void;
  setStoryUseChronological: (val: boolean) => void;
  setStoryPlan: (plan: StorytellingPlan | null) => void;
  updateStoryChapter: (chapterId: string, patch: Partial<StoryChapter>) => void;
  addCustomStoryChapter: (title: string) => void;
  removeStoryChapter: (chapterId: string) => void;
  moveStoryChapter: (chapterId: string, direction: 'up' | 'down') => void;

  // Caption actions
  setCaptionTarget: (target: AiCaptionTarget) => void;
  setCaptionStyle: (style: AiWritingStyle) => void;
  setCaptionLanguage: (lang: AiLanguage) => void;
  setCaptionUserContext: (ctx: string) => void;
  bumpCaptionVariationSeed: () => number;
  setCaptionSuggestions: (items: CaptionSuggestion[]) => void;
  updateCaptionDraftText: (id: string, editedText: string) => void;

  // History actions
  recordHistory: (params: {
    actionType: AiHistoryActionType;
    status: AiHistoryStatus;
    title: string;
    summary: string;
    meta?: Record<string, string | number | boolean>;
  }) => void;
  clearHistory: () => void;
}

export const useAiAssistantStore = create<AiAssistantState>((set, get) => ({
  isOpen: false,
  activeTab: 'overview',
  boundProjectId: null,

  serviceStatus: null,
  statusLoading: false,
  privacyConsentAccepted: false,

  selectedAssetIdsForAnalysis: [],
  analysisByAssetId: {},
  analysisCacheByKey: loadCachedAnalysisMap(),
  decisionByAssetId: {},

  arrangeStyle: 'Editorial',
  arrangeImagesPerPage: 'auto',
  arrangeSelectedAssetIds: [],
  autoArrangeProposal: null,

  layoutStyle: 'Editorial',
  aiLayoutRecommendations: null,

  storyUserContext: '',
  storyChapterNames: [...SUGGESTED_STARTER_CHAPTERS],
  storyUseChronological: true,
  storyPlan: null,

  captionTarget: 'image-caption',
  captionStyle: 'Editorial',
  captionLanguage: 'en',
  captionUserContext: '',
  captionVariationSeed: 1,
  captionSuggestions: [],

  aiHistory: [],

  setOpen: (open) => set({ isOpen: open }),
  toggleOpen: () => set((s) => ({ isOpen: !s.isOpen })),
  setActiveTab: (tab) => set({ activeTab: tab }),

  bindProject: (projectId) => {
    if (get().boundProjectId === projectId) return;
    set({
      boundProjectId: projectId,
      aiHistory: loadProjectAiHistory(projectId),
      autoArrangeProposal: null,
      aiLayoutRecommendations: null,
      storyPlan: null,
      captionSuggestions: [],
      selectedAssetIdsForAnalysis: [],
      arrangeSelectedAssetIds: [],
    });
  },

  setServiceStatus: (status) => set({ serviceStatus: status }),
  setStatusLoading: (loading) => set({ statusLoading: loading }),
  setPrivacyConsentAccepted: (accepted) => set({ privacyConsentAccepted: accepted }),

  toggleAssetForAnalysis: (assetId) =>
    set((s) => {
      const exists = s.selectedAssetIdsForAnalysis.includes(assetId);
      return {
        selectedAssetIdsForAnalysis: exists
          ? s.selectedAssetIdsForAnalysis.filter((id) => id !== assetId)
          : [...s.selectedAssetIdsForAnalysis, assetId],
      };
    }),

  setSelectedAssetsForAnalysis: (assetIds) => set({ selectedAssetIdsForAnalysis: assetIds }),

  storeAnalysisResults: (results, cacheKeysByAssetId) =>
    set((s) => {
      const nextById = { ...s.analysisByAssetId };
      const nextCache = { ...s.analysisCacheByKey };
      for (const r of results) {
        nextById[r.assetId] = r;
        const key = cacheKeysByAssetId[r.assetId];
        if (key) nextCache[key] = r;
      }
      saveCachedAnalysisMap(nextCache);
      return {
        analysisByAssetId: nextById,
        analysisCacheByKey: nextCache,
      };
    }),

  hydrateAnalysisFromCache: (cacheKeysByAssetId) =>
    set((s) => {
      const nextById = { ...s.analysisByAssetId };
      let changed = false;
      for (const [assetId, cacheKey] of Object.entries(cacheKeysByAssetId)) {
        if (!nextById[assetId] && s.analysisCacheByKey[cacheKey]) {
          nextById[assetId] = { ...s.analysisCacheByKey[cacheKey], assetId };
          changed = true;
        }
      }
      return changed ? { analysisByAssetId: nextById } : s;
    }),

  setPhotoDecision: (assetId, decision, fileName) => {
    set((s) => ({
      decisionByAssetId: {
        ...s.decisionByAssetId,
        [assetId]: decision,
      },
    }));
    if (decision !== 'pending') {
      get().recordHistory({
        actionType: 'photo-decision',
        status: decision === 'accepted' ? 'accepted' : 'rejected',
        title: decision === 'accepted' ? 'Photo Suggestion Accepted' : 'Photo Suggestion Rejected',
        summary: `${fileName || assetId} marked as ${decision}. Original library asset unchanged.`,
        meta: { assetId, decision },
      });
    }
  },

  setArrangeStyle: (style) => set({ arrangeStyle: style }),
  setArrangeImagesPerPage: (val) => set({ arrangeImagesPerPage: val }),
  setArrangeSelectedAssetIds: (ids) => set({ arrangeSelectedAssetIds: ids }),
  toggleArrangeAssetId: (id) =>
    set((s) => ({
      arrangeSelectedAssetIds: s.arrangeSelectedAssetIds.includes(id)
        ? s.arrangeSelectedAssetIds.filter((x) => x !== id)
        : [...s.arrangeSelectedAssetIds, id],
    })),
  setAutoArrangeProposal: (proposal) => set({ autoArrangeProposal: proposal }),

  setLayoutStyle: (style) => set({ layoutStyle: style }),
  setAiLayoutRecommendations: (items) => set({ aiLayoutRecommendations: items }),

  setStoryUserContext: (ctx) => set({ storyUserContext: ctx }),
  setStoryChapterNames: (names) => set({ storyChapterNames: names }),
  setStoryUseChronological: (val) => set({ storyUseChronological: val }),
  setStoryPlan: (plan) => set({ storyPlan: plan }),

  updateStoryChapter: (chapterId, patch) =>
    set((s) => {
      if (!s.storyPlan) return s;
      return {
        storyPlan: {
          ...s.storyPlan,
          chapters: s.storyPlan.chapters.map((ch) =>
            ch.id === chapterId ? { ...ch, ...patch } : ch
          ),
        },
      };
    }),

  addCustomStoryChapter: (title) =>
    set((s) => {
      const clean = title.trim();
      if (!clean) return s;
      const nextNames = s.storyChapterNames.includes(clean)
        ? s.storyChapterNames
        : [...s.storyChapterNames, clean];
      const nextPlan = s.storyPlan
        ? {
            ...s.storyPlan,
            chapters: [
              ...s.storyPlan.chapters,
              {
                id: `chapter_custom_${Date.now().toString(36)}`,
                title: clean,
                assetIds: [],
                heroAssetId: null,
                pacingNote: 'Custom editorial chapter.',
                dateRangeLabel: null,
              },
            ],
          }
        : null;
      return {
        storyChapterNames: nextNames,
        storyPlan: nextPlan,
      };
    }),

  removeStoryChapter: (chapterId) =>
    set((s) => {
      if (!s.storyPlan) return s;
      return {
        storyPlan: {
          ...s.storyPlan,
          chapters: s.storyPlan.chapters.filter((ch) => ch.id !== chapterId),
        },
      };
    }),

  moveStoryChapter: (chapterId, direction) =>
    set((s) => {
      if (!s.storyPlan) return s;
      const chapters = [...s.storyPlan.chapters];
      const idx = chapters.findIndex((c) => c.id === chapterId);
      if (idx === -1) return s;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= chapters.length) return s;
      [chapters[idx], chapters[targetIdx]] = [chapters[targetIdx], chapters[idx]];
      return {
        storyPlan: {
          ...s.storyPlan,
          chapters,
        },
      };
    }),

  setCaptionTarget: (target) => set({ captionTarget: target }),
  setCaptionStyle: (style) => set({ captionStyle: style }),
  setCaptionLanguage: (lang) => set({ captionLanguage: lang }),
  setCaptionUserContext: (ctx) => set({ captionUserContext: ctx }),
  bumpCaptionVariationSeed: () => {
    const next = get().captionVariationSeed + 1;
    set({ captionVariationSeed: next });
    return next;
  },
  setCaptionSuggestions: (items) => set({ captionSuggestions: items }),
  updateCaptionDraftText: (id, editedText) =>
    set((s) => ({
      captionSuggestions: s.captionSuggestions.map((item) =>
        item.id === id ? { ...item, editedText } : item
      ),
    })),

  recordHistory: ({ actionType, status, title, summary, meta }) => {
    const projectId = get().boundProjectId || 'demo';
    const entry: AiHistoryEntry = {
      id: `aih_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      projectId,
      timestamp: new Date().toISOString(),
      actionType,
      status,
      title,
      summary,
      meta,
    };
    const next = [entry, ...get().aiHistory].slice(0, 120);
    saveProjectAiHistory(projectId, next);
    set({ aiHistory: next });
  },

  clearHistory: () => {
    const projectId = get().boundProjectId || 'demo';
    saveProjectAiHistory(projectId, []);
    set({ aiHistory: [] });
  },
}));
