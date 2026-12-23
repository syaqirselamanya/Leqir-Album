import { useEffect, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useEditorStore } from '../../store/editorStore';
import { useAssetLibraryStore } from '../../store/assetLibraryStore';
import { useAiAssistantStore } from '../../store/aiAssistantStore';
import { EditorToolbar } from '../../components/editor/EditorToolbar';
import { EditorSidebar } from '../../components/editor/EditorSidebar';
import { EditorCanvas } from '../../components/editor/EditorCanvas';
import { EditorInspector } from '../../components/editor/EditorInspector';
import { EditorFilmstrip } from '../../components/editor/EditorFilmstrip';
import { EditorContextMenu } from '../../components/editor/EditorContextMenu';
import { EditorPreviewModal } from '../../components/editor/EditorPreviewModal';
import { ExportPdfModal } from '../../components/editor/ExportPdfModal';
import { ApplyLayoutModal } from '../../components/editor/ApplyLayoutModal';
import { SaveTemplateModal } from '../../components/editor/SaveTemplateModal';
import { AiAssistantDrawer } from '../../components/ai/AiAssistantDrawer';
import type { AlbumDimensionPreset } from '../../types/album';

export function EditorFoundationPage({ forcedProjectId }: { forcedProjectId?: string }) {
  const { projectId: routeProjectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
  const projectId = forcedProjectId ?? routeProjectId;
  const templateParam = searchParams.get('template');
  const presetParam = searchParams.get('preset') as AlbumDimensionPreset | null;
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const { user } = useAuth();
  const {
    project,
    pages,
    isDemoMode,
    loading,
    loadError,
    saveError,
    templateNotice,
    editingTextId,
    croppingObjectId,
    loadProject,
    resetEditor,
    clearTemplateNotice,
    undo,
    redo,
    copySelectedObjects,
    pasteClipboardObjects,
    duplicateSelectedObjects,
    deleteSelectedObjects,
    clearSelection,
    setCroppingObjectId,
    closeContextMenu,
    saveNow,
  } = useEditorStore();

  const initializeLibrary = useAssetLibraryStore((s) => s.initializeLibrary);
  const syncActiveProjectPages = useAssetLibraryStore((s) => s.syncActiveProjectPages);
  const aiAssistantOpen = useAiAssistantStore((s) => s.isOpen);

  useEffect(() => {
    if (projectId) {
      void loadProject(projectId, {
        templateId: templateParam,
        preset: presetParam,
      });
    }
    return () => {
      resetEditor();
    };
  }, [projectId, templateParam, presetParam, loadProject, resetEditor]);

  // Hydrate unified Phase 4 Asset Library alongside the editor
  useEffect(() => {
    if (!project) return;
    void initializeLibrary({
      mode: isDemoMode || !user ? 'demo' : 'firebase',
      uid: user?.uid ?? null,
    });
  }, [project?.id, isDemoMode, user?.uid, initializeLibrary]);

  // Keep source-of-truth usage tracking live as pages and objects change
  useEffect(() => {
    if (!project || pages.length === 0) return;
    syncActiveProjectPages({
      projectId: project.id,
      projectTitle: project.title,
      pages,
    });
  }, [project, pages, syncActiveProjectPages]);

  // Professional desktop publishing keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      // Always intercept Save (Ctrl/Cmd+S)
      if (mod && key === 's') {
        e.preventDefault();
        void saveNow();
        return;
      }

      // Do not hijack typing inside inputs or inline text editor
      if (isTextInput || editingTextId) {
        return;
      }

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if ((mod && key === 'z' && e.shiftKey) || (mod && key === 'y')) {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === 'c') {
        e.preventDefault();
        copySelectedObjects();
        return;
      }
      if (mod && key === 'v') {
        e.preventDefault();
        pasteClipboardObjects();
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        duplicateSelectedObjects();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelectedObjects();
        return;
      }
      if (e.key === 'Escape') {
        closeContextMenu();
        if (croppingObjectId) {
          setCroppingObjectId(null);
        } else {
          clearSelection();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editingTextId,
    croppingObjectId,
    saveNow,
    undo,
    redo,
    copySelectedObjects,
    pasteClipboardObjects,
    duplicateSelectedObjects,
    deleteSelectedObjects,
    clearSelection,
    setCroppingObjectId,
    closeContextMenu,
  ]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F4EF] flex items-center justify-center">
        <div className="text-center">
          <p className="font-serif text-2xl text-[#292826] mb-2">Opening Studio Document</p>
          <p className="text-xs text-[#66615A]">Loading physical pages and editable Konva layers…</p>
        </div>
      </div>
    );
  }

  if (loadError || !project) {
    return (
      <div className="min-h-screen bg-[#F7F4EF] flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-white border border-[#E8E0D6] p-10 text-center">
          <h1 className="font-serif text-3xl text-[#292826] mb-3">Project Unavailable</h1>
          <p className="text-sm text-[#66615A] mb-8">{loadError || 'Unable to locate project.'}</p>
          <Link
            to="/dashboard/albums"
            className="inline-block px-6 py-2.5 bg-[#292826] text-white text-sm"
          >
            Back to My Albums
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[#DFD8CE] text-[#292826] overflow-hidden">
      {/* TOP TOOLBAR */}
      <EditorToolbar viewportRef={viewportRef} />

      {/* DEMO PREVIEW NOTICE (honest local persistence disclosure, only on /editor/demo) */}
      {isDemoMode && (
        <div className="bg-[#292826] text-[#F7F4EF] text-[11px] px-4 py-1.5 flex items-center justify-between gap-4 shrink-0">
          <span>
            Interactive Studio Preview · Changes persist locally in this browser.
          </span>
          <div className="flex items-center gap-4">
            <Link to="/library/demo" className="underline underline-offset-2 hover:text-[#E8E0D6]">
              Open Full Image Library
            </Link>
            <Link to="/auth" className="underline underline-offset-2 hover:text-[#E8E0D6]">
              Sign in to save projects to Cloud Firestore
            </Link>
          </div>
        </div>
      )}

      {/* SAVE ERROR BANNER */}
      {saveError && (
        <div role="alert" className="bg-[#8F352E] text-white text-xs px-4 py-2 text-center shrink-0">
          {saveError}
        </div>
      )}

      {/* TEMPLATE ACTION FEEDBACK */}
      {templateNotice && (
        <div
          data-testid="template-notice-banner"
          className="bg-[#FAF8F5] border-b border-[#E8E0D6] text-[#292826] text-xs px-4 py-1.5 flex items-center justify-between shrink-0"
        >
          <span>{templateNotice}</span>
          <button
            type="button"
            onClick={clearTemplateNotice}
            className="text-[11px] text-[#66615A] hover:text-[#292826] underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* MAIN 3-COLUMN WORKSPACE: LEFT SIDEBAR | KONVA STAGE | RIGHT INSPECTOR OR AI ASSISTANT */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <EditorSidebar />
        <EditorCanvas viewportRef={viewportRef} />
        {aiAssistantOpen ? <AiAssistantDrawer /> : <EditorInspector />}
      </div>

      {/* BOTTOM PAGE FILMSTRIP */}
      <EditorFilmstrip />

      {/* FLOATING OVERLAYS & MODALS */}
      <EditorContextMenu />
      <EditorPreviewModal />
      <ExportPdfModal />
      <ApplyLayoutModal />
      <SaveTemplateModal />
    </div>
  );
}
