import React, { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, Plus, Trash2 } from 'lucide-react';
import { useEditorStore } from '../../store/editorStore';
import { getPageSizePt, getVisibleSpreadPages } from '../../features/editor/coordinates';
import type { AlbumPage } from '../../types/album';

export function EditorFilmstrip() {
  const {
    project,
    pages,
    activePageId,
    selectedPageIds,
    viewMode,
    setActivePageId,
    togglePageMultiSelect,
    clearMultiSelectedPages,
    addPage,
    duplicatePage,
    deletePage,
    reorderPage,
  } = useEditorStore();

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  if (!project) return null;

  const activeIdx = Math.max(
    0,
    pages.findIndex((p) => p.id === activePageId)
  );
  const activePage = pages[activeIdx];
  const { leftPage, rightPage } = getVisibleSpreadPages(pages, activePageId, viewMode);
  const { widthPt, heightPt } = getPageSizePt(project.dimensions);
  const aspect = widthPt / heightPt;
  const thumbH = 54;
  const thumbW = Math.max(40, Math.min(96, Math.round(thumbH * aspect)));

  const handleDropOnIndex = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    if (dragIndex !== null && dragIndex !== targetIdx) {
      reorderPage(dragIndex, targetIdx);
    }
    setDragIndex(null);
    setOverIndex(null);
  };

  const renderMiniPreview = (page: AlbumPage) => {
    const visibleObjs = page.objects.filter((o) => o.visible).slice(0, 12);
    return (
      <div
        style={{
          width: `${thumbW}px`,
          height: `${thumbH}px`,
          backgroundColor: page.backgroundColor || '#FFFFFF',
        }}
        className="relative overflow-hidden"
      >
        {visibleObjs.map((obj) => {
          const left = `${(obj.x / widthPt) * 100}%`;
          const top = `${(obj.y / heightPt) * 100}%`;
          const w = `${(obj.width / widthPt) * 100}%`;
          const h = `${(obj.height / heightPt) * 100}%`;

          if (obj.type === 'image') {
            return obj.src ? (
              <img
                key={obj.id}
                src={obj.src}
                alt=""
                style={{ left, top, width: w, height: h }}
                className="absolute object-cover pointer-events-none"
              />
            ) : (
              <div
                key={obj.id}
                style={{ left, top, width: w, height: h }}
                className="absolute bg-[#E8E0D6] pointer-events-none"
              />
            );
          }
          if (obj.type === 'text') {
            return (
              <div
                key={obj.id}
                style={{ left, top, width: w, height: '2px', backgroundColor: obj.color }}
                className="absolute opacity-45 pointer-events-none"
              />
            );
          }
          return (
            <div
              key={obj.id}
              style={{
                left,
                top,
                width: w,
                height: h,
                backgroundColor: obj.fill === 'transparent' ? 'transparent' : obj.fill,
                border: obj.strokeWidthPt > 0 ? `1px solid ${obj.stroke}` : undefined,
              }}
              className="absolute pointer-events-none"
            />
          );
        })}
      </div>
    );
  };

  return (
    <footer
      data-testid="editor-filmstrip"
      className="h-28 shrink-0 bg-white border-t border-[#E8E0D6] px-3 lg:px-4 flex items-center gap-3 z-20"
    >
      {/* Page Action Controls */}
      <div className="flex items-center gap-1.5 shrink-0 pr-3 border-r border-[#E8E0D6]">
        <button
          type="button"
          data-testid="btn-add-page"
          onClick={addPage}
          className="inline-flex items-center gap-1.5 px-2.5 py-2 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Page
        </button>

        <button
          type="button"
          data-testid="btn-duplicate-page"
          onClick={() => activePage && duplicatePage(activePage.id)}
          title="Duplicate selected page"
          aria-label="Duplicate selected page"
          className="p-2 border border-[#E8E0D6] text-[#66615A] hover:text-[#292826] hover:border-[#292826] cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          data-testid="btn-delete-page"
          onClick={() => activePage && deletePage(activePage.id)}
          disabled={pages.length <= 2}
          title={pages.length <= 2 ? 'Minimum 2 pages required' : 'Delete selected page'}
          aria-label="Delete selected page"
          className="p-2 border border-[#E8E0D6] text-[#66615A] hover:text-[#8F352E] hover:border-[#8F352E] disabled:opacity-30 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>

        <div className="hidden sm:inline-flex border border-[#E8E0D6]">
          <button
            type="button"
            data-testid="btn-move-page-left"
            onClick={() => reorderPage(activeIdx, activeIdx - 1)}
            disabled={activeIdx <= 0}
            title="Move page earlier"
            aria-label="Move page earlier"
            className="p-2 text-[#66615A] hover:text-[#292826] disabled:opacity-30 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="btn-move-page-right"
            onClick={() => reorderPage(activeIdx, activeIdx + 1)}
            disabled={activeIdx >= pages.length - 1}
            title="Move page later"
            aria-label="Move page later"
            className="p-2 border-l border-[#E8E0D6] text-[#66615A] hover:text-[#292826] disabled:opacity-30 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Page Thumbnails */}
      <div className="flex-1 flex items-center gap-2.5 overflow-x-auto py-1.5">
        {pages.map((page, idx) => {
          const isSelected = page.id === activePageId;
          const isMultiSelected = selectedPageIds.includes(page.id);
          const isInSpread =
            viewMode === 'spread' &&
            (page.id === leftPage?.id || page.id === rightPage?.id);
          const isDropTarget = overIndex === idx && dragIndex !== idx;

          return (
            <div
              key={page.id}
              draggable
              onDragStart={() => setDragIndex(idx)}
              onDragOver={(e) => {
                e.preventDefault();
                if (overIndex !== idx) setOverIndex(idx);
              }}
              onDragLeave={() => setOverIndex(null)}
              onDrop={(e) => handleDropOnIndex(e, idx)}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              className={`relative group shrink-0 flex flex-col items-center gap-1 transition-opacity ${
                isSelected || isInSpread || isMultiSelected
                  ? 'opacity-100'
                  : 'opacity-75 hover:opacity-100'
              } ${isDropTarget ? 'border-l-2 border-[#292826] pl-1.5' : ''}`}
            >
              {/* Multi-select checkbox toggle */}
              <button
                type="button"
                data-testid={`filmstrip-select-${page.pageNumber}`}
                onClick={(e) => {
                  e.stopPropagation();
                  togglePageMultiSelect(page.id);
                }}
                title={
                  isMultiSelected
                    ? 'Remove page from batch layout selection'
                    : 'Select page for batch layout apply (or Shift+Click)'
                }
                aria-label={`Select page ${page.pageNumber} for batch layout`}
                className={`absolute -top-1 -right-1 z-10 w-4 h-4 border flex items-center justify-center cursor-pointer transition-opacity ${
                  isMultiSelected
                    ? 'bg-[#292826] border-[#292826] text-white opacity-100'
                    : 'bg-white border-[#A9A39B] text-transparent opacity-0 group-hover:opacity-100'
                }`}
              >
                <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
              </button>

              <button
                type="button"
                data-testid={`filmstrip-page-${page.pageNumber}`}
                onClick={(e) => {
                  if (e.shiftKey || e.metaKey || e.ctrlKey) {
                    togglePageMultiSelect(page.id);
                  } else {
                    setActivePageId(page.id);
                  }
                }}
                title={`Page ${page.pageNumber}${page.name ? ` — ${page.name}` : ''} (Shift+Click to multi-select, drag to reorder)`}
                className="flex flex-col items-center gap-1 cursor-pointer"
              >
                <div
                  className={`border transition-all ${
                    isMultiSelected
                      ? 'border-[#8F352E] ring-1 ring-[#8F352E]'
                      : isSelected
                      ? 'border-[#292826] ring-1 ring-[#292826]'
                      : isInSpread
                      ? 'border-[#292826]/60'
                      : 'border-[#E8E0D6]'
                  }`}
                >
                  {renderMiniPreview(page)}
                </div>
                <span
                  className={`font-mono text-[10px] max-w-[78px] truncate ${
                    isSelected ? 'text-[#292826] font-medium' : 'text-[#66615A]'
                  }`}
                >
                  {page.type === 'cover'
                    ? 'Cover'
                    : page.type === 'backCover'
                    ? 'Back'
                    : `P${page.pageNumber}`}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Page Count Summary + Multi-Select Clear */}
      <div
        data-testid="filmstrip-counter"
        className="hidden sm:flex items-center gap-2 shrink-0 pl-3 border-l border-[#E8E0D6] font-mono tabular-nums text-xs text-[#66615A] whitespace-nowrap"
      >
        {selectedPageIds.length > 0 && (
          <button
            type="button"
            onClick={clearMultiSelectedPages}
            className="text-[10px] px-2 py-0.5 bg-[#292826] text-white cursor-pointer"
          >
            {selectedPageIds.length} sel · Clear
          </button>
        )}
        <span>
          Page {activePage?.pageNumber ?? 1} / {pages.length}
        </span>
      </div>
    </footer>
  );
}
