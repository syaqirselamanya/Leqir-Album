import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEditorStore } from '../../store/editorStore';
import { getPageSizePt } from '../../features/editor/coordinates';
import type { AlbumPage, ImageCanvasObject, ShapeCanvasObject, TextCanvasObject } from '../../types/album';

export function EditorPreviewModal() {
  const { project, pages, previewOpen, setPreviewOpen } = useEditorStore();
  const [spreadIndex, setSpreadIndex] = useState(0);

  // Build book spreads: Cover alone, inside pages paired (2-3, 4-5...), Back Cover alone
  const bookSpreads = useMemo(() => {
    const groups: AlbumPage[][] = [];
    let i = 0;
    while (i < pages.length) {
      const curr = pages[i];
      if (curr.type === 'cover' || curr.type === 'backCover') {
        groups.push([curr]);
        i += 1;
      } else {
        const next = pages[i + 1];
        if (next && next.type === 'inside') {
          groups.push([curr, next]);
          i += 2;
        } else {
          groups.push([curr]);
          i += 1;
        }
      }
    }
    return groups;
  }, [pages]);

  useEffect(() => {
    if (!previewOpen) return;
    setSpreadIndex(0);
  }, [previewOpen]);

  useEffect(() => {
    if (!previewOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewOpen(false);
      if (e.key === 'ArrowRight') {
        setSpreadIndex((idx) => Math.min(bookSpreads.length - 1, idx + 1));
      }
      if (e.key === 'ArrowLeft') {
        setSpreadIndex((idx) => Math.max(0, idx - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewOpen, bookSpreads.length, setPreviewOpen]);

  if (!previewOpen || !project) return null;

  const currentSpread = bookSpreads[spreadIndex] || [];
  const { widthPt, heightPt } = getPageSizePt(project.dimensions);
  const isDouble = currentSpread.length === 2;
  const aspect = widthPt / heightPt;
  const pageH = isDouble ? 390 : 480;
  const pageW = Math.round(pageH * aspect);
  const scale = pageW / widthPt;

  const renderPageProof = (page: AlbumPage) => {
    const visibleObjects = [...page.objects]
      .filter((o) => o.visible)
      .sort((a, b) => a.zIndex - b.zIndex);

    return (
      <div
        key={page.id}
        style={{
          width: `${pageW}px`,
          height: `${pageH}px`,
          backgroundColor: page.backgroundColor || '#FFFFFF',
        }}
        className="relative overflow-hidden shrink-0"
      >
        {page.backgroundImageUrl && (
          <img
            src={page.backgroundImageUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        {visibleObjects.map((obj) => {
          const baseStyle: React.CSSProperties = {
            position: 'absolute',
            left: `${obj.x * scale}px`,
            top: `${obj.y * scale}px`,
            width: `${obj.width * scale}px`,
            height: `${obj.height * scale}px`,
            opacity: obj.opacity,
            transform: `rotate(${obj.rotation}deg)`,
            transformOrigin: 'top left',
          };

          if (obj.type === 'image') {
            const img = obj as ImageCanvasObject;
            const radius = (img.cornerRadiusPt ?? 0) * scale;
            const posX = `${50 + (img.cropX ?? 0) * 50}%`;
            const posY = `${50 + (img.cropY ?? 0) * 50}%`;
            return (
              <div
                key={obj.id}
                style={{
                  ...baseStyle,
                  borderRadius: `${radius}px`,
                  border:
                    img.borderWidthPt > 0
                      ? `${img.borderWidthPt * scale}px solid ${img.borderColor}`
                      : undefined,
                }}
                className="overflow-hidden bg-[#EDE6DC]"
              >
                {img.src && (
                  <img
                    src={img.src}
                    alt={img.label || ''}
                    style={{
                      objectFit: img.fitMode || 'cover',
                      objectPosition: `${posX} ${posY}`,
                      transform:
                        img.fitMode === 'cover' && (img.cropScale ?? 1) > 1
                          ? `scale(${img.cropScale})`
                          : undefined,
                    }}
                    className="w-full h-full"
                  />
                )}
              </div>
            );
          }

          if (obj.type === 'text') {
            const txt = obj as TextCanvasObject;
            return (
              <div
                key={obj.id}
                style={{
                  ...baseStyle,
                  fontFamily: txt.fontFamily,
                  fontSize: `${txt.fontSizePt * scale}px`,
                  fontWeight: txt.fontWeight,
                  fontStyle: txt.fontStyle,
                  color: txt.color,
                  textAlign: txt.align,
                  letterSpacing: `${txt.letterSpacingEm}em`,
                  lineHeight: txt.lineHeight,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {txt.content}
              </div>
            );
          }

          const shape = obj as ShapeCanvasObject;
          if (shape.type === 'line') {
            return (
              <div
                key={obj.id}
                style={{
                  ...baseStyle,
                  borderTop: `${Math.max(1, shape.strokeWidthPt * scale)}px solid ${shape.stroke}`,
                }}
              />
            );
          }

          if (shape.type === 'decorative' && shape.decorativeKind === 'monogram-frame') {
            return (
              <div
                key={obj.id}
                style={{
                  ...baseStyle,
                  border: `1px solid ${shape.stroke}`,
                  borderRadius: '9999px',
                }}
                className="flex items-center justify-center font-serif italic text-[#292826]"
              >
                <span style={{ fontSize: `${Math.max(8, obj.width * 0.28 * scale)}px` }}>
                  {shape.monogramText || 'L·A'}
                </span>
              </div>
            );
          }

          return (
            <div
              key={obj.id}
              style={{
                ...baseStyle,
                backgroundColor: shape.fill === 'transparent' ? 'transparent' : shape.fill,
                border:
                  shape.strokeWidthPt > 0
                    ? `${shape.strokeWidthPt * scale}px solid ${shape.stroke}`
                    : undefined,
                borderRadius:
                  shape.type === 'circle'
                    ? '9999px'
                    : `${(shape.cornerRadiusPt ?? 0) * scale}px`,
              }}
            />
          );
        })}
      </div>
    );
  };

  const label =
    currentSpread.length === 2
      ? `Spread · Pages ${currentSpread[0].pageNumber}–${currentSpread[1].pageNumber}`
      : currentSpread[0]?.type === 'cover'
      ? 'Front Cover'
      : currentSpread[0]?.type === 'backCover'
      ? 'Back Cover'
      : `Page ${currentSpread[0]?.pageNumber ?? 1}`;

  return (
    <div
      data-testid="editor-preview-modal"
      className="fixed inset-0 bg-[#1E1D1B] z-50 flex flex-col text-white"
    >
      {/* Top Bar */}
      <div className="h-14 px-6 flex items-center justify-between border-b border-white/10">
        <div>
          <p className="font-serif text-lg tracking-wide">{project.title}</p>
          <p className="font-mono text-[11px] text-[#A9A39B]">{label}</p>
        </div>
        <button
          type="button"
          onClick={() => setPreviewOpen(false)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/25 hover:border-white text-xs cursor-pointer"
        >
          <X className="w-4 h-4" />
          Close Preview
        </button>
      </div>

      {/* Book Proof Stage */}
      <div className="flex-1 flex items-center justify-center gap-6 px-6 overflow-auto">
        <button
          type="button"
          onClick={() => setSpreadIndex((i) => Math.max(0, i - 1))}
          disabled={spreadIndex === 0}
          aria-label="Previous spread"
          className="p-3 border border-white/20 hover:border-white disabled:opacity-25 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="relative flex shadow-[0_30px_80px_rgba(0,0,0,0.55)]">
          {currentSpread.map(renderPageProof)}
          {isDouble && (
            <div
              className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-10"
              style={{
                background:
                  'linear-gradient(90deg, rgba(41,40,38,0) 0%, rgba(41,40,38,0.16) 50%, rgba(41,40,38,0) 100%)',
              }}
            />
          )}
        </div>

        <button
          type="button"
          onClick={() => setSpreadIndex((i) => Math.min(bookSpreads.length - 1, i + 1))}
          disabled={spreadIndex >= bookSpreads.length - 1}
          aria-label="Next spread"
          className="p-3 border border-white/20 hover:border-white disabled:opacity-25 cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Footer Counter */}
      <div className="h-12 flex items-center justify-center font-mono text-xs text-[#A9A39B] border-t border-white/10">
        View {spreadIndex + 1} of {bookSpreads.length} · Use ← / → arrow keys to turn pages
      </div>
    </div>
  );
}
