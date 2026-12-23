import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Clipboard,
  Copy,
  Crop,
  EyeOff,
  Files,
  ImageOff,
  Lock,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import { useEditorStore } from '../../store/editorStore';

export function EditorContextMenu() {
  const {
    contextMenu,
    pages,
    clipboard,
    closeContextMenu,
    copySelectedObjects,
    pasteClipboardObjects,
    duplicateSelectedObjects,
    deleteSelectedObjects,
    reorderLayer,
    toggleLockLayer,
    toggleHideLayer,
    setCroppingObjectId,
    setEditingTextId,
    clearImageFromFrame,
  } = useEditorStore();

  if (!contextMenu) return null;

  const page = pages.find((p) => p.id === contextMenu.pageId);
  const obj = contextMenu.objectId
    ? page?.objects.find((o) => o.id === contextMenu.objectId)
    : null;

  // Keep menu inside viewport cleanly
  const left = Math.min(contextMenu.x, window.innerWidth - 210);
  const top = Math.min(contextMenu.y, window.innerHeight - 310);

  return (
    <div
      style={{ left: `${Math.max(8, left)}px`, top: `${Math.max(8, top)}px` }}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed w-48 bg-white border border-[#292826]/20 shadow-[0_12px_32px_rgba(41,40,38,0.16)] py-1.5 z-50 text-xs text-[#292826]"
    >
      {obj ? (
        <>
          {obj.type === 'image' && obj.src && !obj.locked && (
            <>
              <button
                type="button"
                onClick={() => {
                  setCroppingObjectId(obj.id);
                  closeContextMenu();
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left cursor-pointer"
              >
                <Crop className="w-3.5 h-3.5 text-[#66615A]" />
                Crop / Reposition
              </button>
              <button
                type="button"
                onClick={() => clearImageFromFrame(obj.id, contextMenu.pageId)}
                className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left cursor-pointer"
              >
                <ImageOff className="w-3.5 h-3.5 text-[#66615A]" />
                Remove Photo (Keep Frame)
              </button>
            </>
          )}
          {obj.type === 'text' && !obj.locked && (
            <button
              type="button"
              onClick={() => {
                setEditingTextId(obj.id);
                closeContextMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left cursor-pointer"
            >
              <Type className="w-3.5 h-3.5 text-[#66615A]" />
              Edit Text
            </button>
          )}

          <button
            type="button"
            onClick={copySelectedObjects}
            className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-[#66615A]" />
            Copy
          </button>
          <button
            type="button"
            onClick={duplicateSelectedObjects}
            className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left cursor-pointer"
          >
            <Files className="w-3.5 h-3.5 text-[#66615A]" />
            Duplicate
          </button>

          <div className="my-1 border-t border-[#E8E0D6]" />

          <button
            type="button"
            onClick={() => reorderLayer(obj.id, 'up', contextMenu.pageId)}
            className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5 text-[#66615A]" />
            Bring Forward
          </button>
          <button
            type="button"
            onClick={() => reorderLayer(obj.id, 'down', contextMenu.pageId)}
            className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5 text-[#66615A]" />
            Send Backward
          </button>
          <button
            type="button"
            onClick={() => reorderLayer(obj.id, 'front', contextMenu.pageId)}
            className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left cursor-pointer"
          >
            <ArrowUpToLine className="w-3.5 h-3.5 text-[#66615A]" />
            Bring to Front
          </button>
          <button
            type="button"
            onClick={() => reorderLayer(obj.id, 'back', contextMenu.pageId)}
            className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left cursor-pointer"
          >
            <ArrowDownToLine className="w-3.5 h-3.5 text-[#66615A]" />
            Send to Back
          </button>

          <div className="my-1 border-t border-[#E8E0D6]" />

          <button
            type="button"
            onClick={() => toggleLockLayer(obj.id, contextMenu.pageId)}
            className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left cursor-pointer"
          >
            {obj.locked ? (
              <Unlock className="w-3.5 h-3.5 text-[#66615A]" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-[#66615A]" />
            )}
            {obj.locked ? 'Unlock Layer' : 'Lock Layer'}
          </button>
          <button
            type="button"
            onClick={() => toggleHideLayer(obj.id, contextMenu.pageId)}
            className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5 text-[#66615A]" />
            Hide Layer
          </button>

          {!obj.locked && (
            <>
              <div className="my-1 border-t border-[#E8E0D6]" />
              <button
                type="button"
                onClick={deleteSelectedObjects}
                className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] text-left text-[#8F352E] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </>
          )}
        </>
      ) : (
        <button
          type="button"
          disabled={clipboard.length === 0}
          onClick={pasteClipboardObjects}
          className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F7F4EF] disabled:opacity-40 text-left cursor-pointer"
        >
          <Clipboard className="w-3.5 h-3.5 text-[#66615A]" />
          Paste onto Page
        </button>
      )}
    </div>
  );
}
