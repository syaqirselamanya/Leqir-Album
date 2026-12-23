import { useState } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lock,
  Shapes,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import { useEditorStore } from '../../store/editorStore';

export function EditorLayerPanel() {
  const {
    pages,
    activePageId,
    selectedObjectIds,
    selectObject,
    reorderLayer,
    toggleLockLayer,
    toggleHideLayer,
    renameLayer,
    deleteSelectedObjects,
  } = useEditorStore();

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const activePage = pages.find((p) => p.id === activePageId);
  if (!activePage) return null;

  // Display top-most layer first (descending zIndex)
  const orderedLayers = [...activePage.objects].sort((a, b) => b.zIndex - a.zIndex);

  return (
    <div className="space-y-3" data-testid="layers-panel">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-[#292826]">
            {activePage.type === 'cover'
              ? 'Front Cover Layers'
              : activePage.type === 'backCover'
              ? 'Back Cover Layers'
              : `Page ${activePage.pageNumber} Layers`}
          </p>
          <p className="text-[11px] text-[#66615A]">
            {orderedLayers.length} editable {orderedLayers.length === 1 ? 'object' : 'objects'}
          </p>
        </div>
      </div>

      {orderedLayers.length === 0 ? (
        <div className="border border-dashed border-[#E8E0D6] p-4 text-center">
          <p className="text-xs text-[#66615A]">No objects on this page yet.</p>
          <p className="text-[11px] text-[#A9A39B] mt-1">
            Add photographs, text, or decorative elements from the left tabs.
          </p>
        </div>
      ) : (
        <ul className="space-y-1.5">
          {orderedLayers.map((obj, idx) => {
            const isSelected = selectedObjectIds.includes(obj.id);
            const isTop = idx === 0;
            const isBottom = idx === orderedLayers.length - 1;
            const TypeIcon =
              obj.type === 'image' ? ImageIcon : obj.type === 'text' ? Type : Shapes;

            return (
              <li
                key={obj.id}
                data-testid={`layer-item-${obj.id}`}
                className={`border transition-colors ${
                  isSelected
                    ? 'border-[#292826] bg-[#F7F4EF]'
                    : 'border-[#E8E0D6] bg-white hover:border-[#A9A39B]'
                }`}
              >
                <div className="flex items-center gap-2 px-2.5 py-2">
                  <button
                    type="button"
                    onClick={(e) => selectObject(obj.id, activePage.id, e.shiftKey)}
                    className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
                  >
                    <TypeIcon className="w-3.5 h-3.5 text-[#66615A] shrink-0" strokeWidth={1.5} />
                    <div className="min-w-0 flex-1">
                      {renamingId === obj.id ? (
                        <input
                          type="text"
                          value={draftName}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setDraftName(e.target.value)}
                          onBlur={() => {
                            if (draftName.trim()) {
                              renameLayer(obj.id, draftName.trim(), activePage.id);
                            }
                            setRenamingId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              if (draftName.trim()) {
                                renameLayer(obj.id, draftName.trim(), activePage.id);
                              }
                              setRenamingId(null);
                            } else if (e.key === 'Escape') {
                              setRenamingId(null);
                            }
                          }}
                          className="w-full text-xs bg-white border border-[#292826] px-1 py-0.5 outline-none"
                        />
                      ) : (
                        <p
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setRenamingId(obj.id);
                            setDraftName(obj.label || obj.type);
                          }}
                          title="Double-click to rename layer"
                          className={`text-xs truncate ${
                            obj.visible ? 'text-[#292826]' : 'text-[#A9A39B] line-through'
                          }`}
                        >
                          {obj.label || (obj.type === 'text' ? obj.content : obj.type)}
                        </p>
                      )}
                      <p className="font-mono text-[10px] text-[#66615A] capitalize">
                        {obj.type} · z{obj.zIndex}
                      </p>
                    </div>
                  </button>

                  {/* Quick visibility & lock toggles */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleHideLayer(obj.id, activePage.id)}
                      title={obj.visible ? 'Hide layer' : 'Show layer'}
                      aria-label={obj.visible ? 'Hide layer' : 'Show layer'}
                      className={`p-1 cursor-pointer ${
                        obj.visible ? 'text-[#66615A] hover:text-[#292826]' : 'text-[#8F352E]'
                      }`}
                    >
                      {obj.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleLockLayer(obj.id, activePage.id)}
                      title={obj.locked ? 'Unlock layer' : 'Lock layer'}
                      aria-label={obj.locked ? 'Unlock layer' : 'Lock layer'}
                      className={`p-1 cursor-pointer ${
                        obj.locked ? 'text-[#292826]' : 'text-[#A9A39B] hover:text-[#292826]'
                      }`}
                    >
                      {obj.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Reorder bar shown for selected layer */}
                {isSelected && (
                  <div className="flex items-center justify-between border-t border-[#E8E0D6] px-2 py-1 bg-white">
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => reorderLayer(obj.id, 'up', activePage.id)}
                        disabled={isTop}
                        title="Bring forward"
                        aria-label="Bring forward"
                        className="p-1 text-[#66615A] hover:text-[#292826] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => reorderLayer(obj.id, 'down', activePage.id)}
                        disabled={isBottom}
                        title="Send backward"
                        aria-label="Send backward"
                        className="p-1 text-[#66615A] hover:text-[#292826] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => reorderLayer(obj.id, 'front', activePage.id)}
                        disabled={isTop}
                        title="Bring to front"
                        aria-label="Bring to front"
                        className="p-1 text-[#66615A] hover:text-[#292826] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUpToLine className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => reorderLayer(obj.id, 'back', activePage.id)}
                        disabled={isBottom}
                        title="Send to back"
                        aria-label="Send to back"
                        className="p-1 text-[#66615A] hover:text-[#292826] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDownToLine className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteSelectedObjects()}
                      disabled={obj.locked}
                      title={obj.locked ? 'Unlock before deleting' : 'Delete layer'}
                      aria-label="Delete layer"
                      className="p-1 text-[#66615A] hover:text-[#8F352E] disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
