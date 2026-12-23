import React from 'react';
import { Link } from 'react-router-dom';
import {
  BookmarkPlus,
  BookOpen,
  Download,
  Eye,
  Grid3x3,
  Maximize2,
  Minus,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Undo2,
} from 'lucide-react';
import { useEditorStore } from '../../store/editorStore';
import { useAiAssistantStore } from '../../store/aiAssistantStore';
import { CSS_PX_PER_PT } from '../../features/editor/coordinates';

interface EditorToolbarProps {
  viewportRef: React.RefObject<HTMLDivElement | null>;
}

export function EditorToolbar({ viewportRef }: EditorToolbarProps) {
  const {
    project,
    isDemoMode,
    viewMode,
    zoom,
    showGuides,
    showBleed,
    showGrid,
    saveStatus,
    lastSavedAt,
    history,
    setViewMode,
    setZoom,
    fitToViewport,
    setActualSize,
    toggleGuides,
    toggleBleed,
    toggleGrid,
    updateTitleLocal,
    undo,
    redo,
    saveNow,
    resetDemoAlbum,
    setPreviewOpen,
    setExportModalOpen,
    setSaveTemplateModalOpen,
  } = useEditorStore();
  const { isOpen: aiAssistantOpen, toggleOpen: toggleAiAssistant } = useAiAssistantStore();

  if (!project) return null;

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const lastUndoLabel = history.past[history.past.length - 1]?.label;
  const nextRedoLabel = history.future[0]?.label;
  const zoomPct = Math.round((zoom / CSS_PX_PER_PT) * 100);

  const handleFit = () => {
    const el = viewportRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      fitToViewport(rect.width, rect.height);
    }
  };

  return (
    <header className="h-14 shrink-0 bg-white border-b border-[#E8E0D6] px-3 lg:px-4 flex items-center justify-between gap-2 z-20">
      {/* LEFT: Brand Logo + Inline Project Title + Save Status */}
      <div className="flex items-center gap-2.5 min-w-0">
        <Link
          to={isDemoMode ? '/' : '/dashboard/albums'}
          title={isDemoMode ? 'Back to LEQIR ALBUM' : 'Back to My Albums'}
          className="font-serif text-base tracking-[0.16em] text-[#292826] hover:opacity-75 whitespace-nowrap shrink-0"
        >
          LEQIR ALBUM
        </Link>

        <span className="text-[#E8E0D6] shrink-0" aria-hidden="true">
          |
        </span>

        <label htmlFor="editor-project-title" className="sr-only">
          Album Title
        </label>
        <input
          id="editor-project-title"
          data-testid="editor-title-input"
          type="text"
          value={project.title}
          maxLength={120}
          onChange={(e) => updateTitleLocal(e.target.value)}
          className="font-serif text-[15px] text-[#292826] bg-transparent border-b border-transparent hover:border-[#E8E0D6] focus:border-[#292826] outline-none px-1 w-32 sm:w-40 lg:w-44 truncate"
        />

        <span
          data-testid="editor-save-status"
          className={`hidden 2xl:inline text-[11px] whitespace-nowrap shrink-0 ${
            saveStatus === 'error' ? 'text-[#8F352E] font-medium' : 'text-[#66615A]'
          }`}
        >
          {saveStatus === 'saving'
            ? 'Saving…'
            : saveStatus === 'dirty'
            ? 'Unsaved'
            : saveStatus === 'error'
            ? 'Save failed'
            : lastSavedAt
            ? `Saved ${lastSavedAt}`
            : isDemoMode
            ? 'Local'
            : 'Saved'}
        </span>
      </div>

      {/* CENTER: Undo/Redo, Single/Spread, Zoom, Guides */}
      <div className="hidden md:flex items-center gap-1.5 shrink-0">
        {/* Undo / Redo */}
        <div className="inline-flex items-center border border-[#E8E0D6] bg-white">
          <button
            type="button"
            data-testid="btn-undo"
            onClick={undo}
            disabled={!canUndo}
            title={canUndo ? `Undo: ${lastUndoLabel} (Ctrl+Z)` : 'Nothing to undo'}
            aria-label="Undo"
            className="p-1.5 text-[#292826] hover:bg-[#F7F4EF] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
          <button
            type="button"
            data-testid="btn-redo"
            onClick={redo}
            disabled={!canRedo}
            title={canRedo ? `Redo: ${nextRedoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo'}
            aria-label="Redo"
            className="p-1.5 border-l border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
          >
            <Redo2 className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
        </div>

        {/* Single / Spread Switcher */}
        <div className="inline-flex border border-[#E8E0D6] bg-[#F7F4EF] p-0.5">
          <button
            type="button"
            data-testid="btn-view-single"
            onClick={() => setViewMode('single')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer ${
              viewMode === 'single' ? 'bg-[#292826] text-white' : 'text-[#66615A] hover:text-[#292826]'
            }`}
          >
            <Square className="w-3 h-3" strokeWidth={1.5} />
            Single
          </button>
          <button
            type="button"
            data-testid="btn-view-spread"
            onClick={() => setViewMode('spread')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer ${
              viewMode === 'spread' ? 'bg-[#292826] text-white' : 'text-[#66615A] hover:text-[#292826]'
            }`}
          >
            <BookOpen className="w-3 h-3" strokeWidth={1.5} />
            Spread
          </button>
        </div>

        {/* Zoom Controls */}
        <div className="inline-flex items-center border border-[#E8E0D6] bg-white">
          <button
            type="button"
            onClick={() => setZoom(zoom * 0.85)}
            aria-label="Zoom out"
            title="Zoom out"
            className="p-1.5 text-[#66615A] hover:text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={setActualSize}
            title="Reset to 100% actual print scale"
            className="px-2 py-1 font-mono tabular-nums text-[11px] text-[#292826] hover:bg-[#F7F4EF] cursor-pointer whitespace-nowrap"
          >
            {zoomPct}%
          </button>
          <button
            type="button"
            onClick={() => setZoom(zoom * 1.15)}
            aria-label="Zoom in"
            title="Zoom in"
            className="p-1.5 text-[#66615A] hover:text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFit}
            title="Fit page or spread to screen"
            aria-label="Fit to screen"
            className="p-1.5 border-l border-[#E8E0D6] text-[#66615A] hover:text-[#292826] hover:bg-[#F7F4EF] cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>

        {/* Guide Toggles */}
        <div className="hidden lg:inline-flex items-center gap-1">
          <button
            type="button"
            onClick={toggleGuides}
            title="Toggle safe margin & center guides"
            className={`px-2 py-1 text-[11px] border cursor-pointer whitespace-nowrap ${
              showGuides
                ? 'border-[#292826] bg-[#292826] text-white'
                : 'border-[#E8E0D6] bg-white text-[#66615A] hover:text-[#292826]'
            }`}
          >
            Guides
          </button>
          <button
            type="button"
            onClick={toggleBleed}
            title="Toggle print bleed boundary"
            className={`px-2 py-1 text-[11px] border cursor-pointer whitespace-nowrap ${
              showBleed
                ? 'border-[#8F352E] bg-[#8F352E] text-white'
                : 'border-[#E8E0D6] bg-white text-[#66615A] hover:text-[#292826]'
            }`}
          >
            Bleed
          </button>
          <button
            type="button"
            onClick={toggleGrid}
            title="Toggle 0.5-inch layout grid"
            aria-label="Toggle layout grid"
            className={`p-1.5 border cursor-pointer ${
              showGrid
                ? 'border-[#292826] bg-[#292826] text-white'
                : 'border-[#E8E0D6] bg-white text-[#66615A] hover:text-[#292826]'
            }`}
          >
            <Grid3x3 className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* RIGHT: Preview, Save, Export PDF */}
      <div className="flex items-center gap-1.5 shrink-0">
        {isDemoMode && (
          <button
            type="button"
            onClick={resetDemoAlbum}
            title="Reset demo album to original spreads"
            className="hidden xl:inline-flex items-center gap-1 px-2 py-1.5 text-[11px] text-[#66615A] hover:text-[#292826] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        )}

        <button
          type="button"
          data-testid="btn-toolbar-save-template"
          onClick={() => setSaveTemplateModalOpen(true)}
          title="Save current page, spread, or album as a reusable template"
          className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-[#E8E0D6] bg-white text-xs text-[#292826] hover:border-[#292826] cursor-pointer whitespace-nowrap"
        >
          <BookmarkPlus className="w-3.5 h-3.5" strokeWidth={1.5} />
          Save Template
        </button>

        <button
          type="button"
          data-testid="btn-toggle-ai-assistant"
          onClick={toggleAiAssistant}
          aria-pressed={aiAssistantOpen}
          title="Open AI Smart Album Assistant"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 border text-xs cursor-pointer whitespace-nowrap transition-colors ${
            aiAssistantOpen
              ? 'border-[#8B7355] bg-[#292826] text-[#F7F4EF]'
              : 'border-[#8B7355]/60 bg-[#FAF7F2] text-[#292826] hover:border-[#292826]'
          }`}
        >
          <Sparkles
            className={`w-3.5 h-3.5 ${aiAssistantOpen ? 'text-[#E8C98F]' : 'text-[#8B7355]'}`}
            strokeWidth={1.6}
          />
          AI Assistant
        </button>

        <button
          type="button"
          data-testid="btn-preview"
          onClick={() => setPreviewOpen(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-[#E8E0D6] bg-white text-xs text-[#292826] hover:border-[#292826] cursor-pointer whitespace-nowrap"
        >
          <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
          Preview
        </button>

        <button
          type="button"
          data-testid="btn-save"
          onClick={() => void saveNow()}
          disabled={saveStatus === 'saving'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#292826] bg-[#F7F4EF] text-xs text-[#292826] hover:bg-[#E8E0D6] disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" strokeWidth={1.5} />
          Save
        </button>

        <button
          type="button"
          data-testid="btn-export-pdf"
          onClick={() => setExportModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
          Export PDF
        </button>
      </div>
    </header>
  );
}
