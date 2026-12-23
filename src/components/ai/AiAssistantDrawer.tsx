import { useCallback, useEffect, useMemo } from 'react';
import {
  BookOpen,
  History,
  Images,
  LayoutGrid,
  SlidersHorizontal,
  Sparkles,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import type { AiAssistantTab } from '../../types/aiAssistant';
import { useAiAssistantStore } from '../../store/aiAssistantStore';
import { useEditorStore } from '../../store/editorStore';
import { useAssetLibraryStore } from '../../store/assetLibraryStore';
import { buildAlbumContextSnapshot } from '../../features/ai/albumContextBuilder';
import { fetchAiServiceStatus } from '../../features/ai/aiApiClient';
import { AiOverviewSection } from './AiOverviewSection';
import { AiPhotoSelectionSection } from './AiPhotoSelectionSection';
import { AiAutoArrangeSection } from './AiAutoArrangeSection';
import { AiLayoutSuggestionsSection } from './AiLayoutSuggestionsSection';
import { AiStorytellingSection } from './AiStorytellingSection';
import { AiCaptionGeneratorSection } from './AiCaptionGeneratorSection';
import { AiHistorySection } from './AiHistorySection';

const NAV_TABS: Array<{
  id: AiAssistantTab;
  label: string;
  icon: typeof Sparkles;
}> = [
  { id: 'overview', label: 'Overview', icon: Sparkles },
  { id: 'selection', label: 'Select', icon: Images },
  { id: 'auto-arrange', label: 'Arrange', icon: Wand2 },
  { id: 'layouts', label: 'Layouts', icon: LayoutGrid },
  { id: 'storytelling', label: 'Story', icon: BookOpen },
  { id: 'captions', label: 'Captions', icon: Type },
  { id: 'history', label: 'History', icon: History },
];

export function AiAssistantDrawer() {
  const {
    isOpen,
    activeTab,
    serviceStatus,
    statusLoading,
    aiHistory,
    setOpen,
    setActiveTab,
    bindProject,
    setServiceStatus,
    setStatusLoading,
    hydrateAnalysisFromCache,
    setArrangeSelectedAssetIds,
  } = useAiAssistantStore();

  const { project, pages, activePageId, selectedObjectIds } = useEditorStore();
  const assets = useAssetLibraryStore((s) => s.assets);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const status = await fetchAiServiceStatus();
      setServiceStatus(status);
    } finally {
      setStatusLoading(false);
    }
  }, [setServiceStatus, setStatusLoading]);

  // Bind project-scoped AI history and check Gemini backend status whenever opened
  useEffect(() => {
    if (!project) return;
    bindProject(project.id);
  }, [project, bindProject]);

  useEffect(() => {
    if (!isOpen) return;
    if (!serviceStatus) {
      void refreshStatus();
    }
  }, [isOpen, serviceStatus, refreshStatus]);

  // Build real-time context snapshot from the live editor & asset library
  const context = useMemo(() => {
    if (!project) return null;
    return buildAlbumContextSnapshot({
      project,
      pages,
      assets,
      activePageId,
      selectedObjectIds,
    });
  }, [project, pages, assets, activePageId, selectedObjectIds]);

  // Hydrate cached photo analyses for any matching asset checksums
  useEffect(() => {
    if (!context || context.libraryPhotos.length === 0) return;
    const cacheKeysByAssetId: Record<string, string> = {};
    for (const p of context.libraryPhotos) {
      cacheKeysByAssetId[p.assetId] = p.cacheKey;
    }
    hydrateAnalysisFromCache(cacheKeysByAssetId);
  }, [context, hydrateAnalysisFromCache]);

  const handleProceedToArrange = useCallback(
    (assetIds: string[]) => {
      setArrangeSelectedAssetIds(assetIds);
      setActiveTab('auto-arrange');
    },
    [setArrangeSelectedAssetIds, setActiveTab]
  );

  if (!isOpen || !project || !context) return null;

  return (
    <aside
      data-testid="ai-assistant-drawer"
      aria-label="AI Smart Album Assistant"
      className="w-[380px] xl:w-[430px] shrink-0 bg-[#FAF7F2] border-l border-[#E8E0D6] flex flex-col min-h-0 z-10"
    >
      {/* Editorial Studio Header */}
      <div className="px-4 py-3 bg-white border-b border-[#E8E0D6] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[#8B7355] shrink-0" strokeWidth={1.6} />
          <div className="min-w-0">
            <h2 className="font-serif text-[15px] text-[#292826] leading-tight truncate">
              AI Smart Assistant
            </h2>
            <p className="text-[10px] text-[#66615A] truncate">
              {context.activePageName} · {context.libraryPhotos.length} library photos
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setOpen(false)}
            title="Switch back to Properties Inspector"
            className="inline-flex items-center gap-1 px-2 py-1 border border-[#E8E0D6] text-[10px] text-[#66615A] hover:border-[#292826] hover:text-[#292826] cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Inspector</span>
          </button>
          <button
            type="button"
            data-testid="btn-close-ai-assistant"
            onClick={() => setOpen(false)}
            aria-label="Close AI Assistant"
            className="p-1 text-[#66615A] hover:text-[#292826] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 7-Section Editorial Tab Grid */}
      <nav
        aria-label="AI Assistant sections"
        className="bg-white border-b border-[#E8E0D6] p-2 grid grid-cols-4 gap-1 shrink-0"
      >
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`ai-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center justify-center gap-1 px-1.5 py-1.5 text-[11px] border transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#292826] text-white border-[#292826] font-medium'
                  : 'bg-[#FAF7F2] text-[#66615A] border-[#E8E0D6] hover:text-[#292826] hover:border-[#C9BFAF]'
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" strokeWidth={1.6} />
              <span className="truncate">{tab.label}</span>
              {tab.id === 'history' && aiHistory.length > 0 && (
                <span
                  className={`font-mono text-[9px] ${
                    active ? 'text-[#E8C98F]' : 'text-[#8B7355]'
                  }`}
                >
                  {aiHistory.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Scrollable Active Section Body */}
      <div className="flex-1 overflow-y-auto p-3.5 min-h-0">
        {activeTab === 'overview' && (
          <AiOverviewSection
            context={context}
            serviceStatus={serviceStatus}
            statusLoading={statusLoading}
            onRefreshStatus={() => void refreshStatus()}
            onNavigate={setActiveTab}
            onCloseAssistant={() => setOpen(false)}
          />
        )}

        {activeTab === 'selection' && (
          <AiPhotoSelectionSection
            context={context}
            onProceedToArrange={handleProceedToArrange}
          />
        )}

        {activeTab === 'auto-arrange' && (
          <AiAutoArrangeSection project={project} context={context} />
        )}

        {activeTab === 'layouts' && (
          <AiLayoutSuggestionsSection project={project} context={context} />
        )}

        {activeTab === 'storytelling' && (
          <AiStorytellingSection
            context={context}
            onSendChapterToArrange={handleProceedToArrange}
          />
        )}

        {activeTab === 'captions' && <AiCaptionGeneratorSection context={context} />}

        {activeTab === 'history' && <AiHistorySection />}
      </div>
    </aside>
  );
}
