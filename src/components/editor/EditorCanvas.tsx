import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle as KonvaCircle,
  Ellipse as KonvaEllipse,
  Group as KonvaGroup,
  Image as KonvaImage,
  Layer as KonvaLayer,
  Line as KonvaLine,
  Rect as KonvaRect,
  Stage as KonvaStage,
  Text as KonvaText,
  Transformer as KonvaTransformer,
} from 'react-konva';
import type Konva from 'konva';
import type {
  AlbumPage,
  CanvasObject,
  ImageCanvasObject,
  ShapeCanvasObject,
  TextCanvasObject,
} from '../../types/album';
import { useEditorStore } from '../../store/editorStore';
import {
  getSpreadGeometryPt,
  getVisibleSpreadPages,
  round2,
} from '../../features/editor/coordinates';
import { computeImageDrawMetrics } from '../../features/editor/imageCrop';
import { computeSnapPosition, type SnapGuide } from '../../features/editor/snapping';
import type { StudioPhotoItem } from '../../features/editor/demoAlbum';

// ============================================================================
// CACHED HTML IMAGE LOADER
// ============================================================================

const imageCache = new Map<string, HTMLImageElement>();

function useLoadedImage(src: string | null | undefined): HTMLImageElement | null {
  const [image, setImage] = useState<HTMLImageElement | null>(() => {
    if (!src) return null;
    const cached = imageCache.get(src);
    return cached && cached.complete && cached.naturalWidth > 0 ? cached : null;
  });

  useEffect(() => {
    if (!src) {
      setImage(null);
      return;
    }
    const cached = imageCache.get(src);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      setImage(cached);
      return;
    }

    let cancelled = false;
    const img = new window.Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      imageCache.set(src, img);
      if (!cancelled) {
        setImage(img);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setImage(null);
      }
    };
    img.src = src;

    return () => {
      cancelled = true;
    };
  }, [src]);

  return image;
}

// ============================================================================
// KONVA OBJECT RENDERERS
// ============================================================================

interface NodeCommonProps {
  pageId: string;
  isActivePage: boolean;
  isSelected: boolean;
  isCropping: boolean;
  isEditingText: boolean;
  registerNode: (id: string, node: Konva.Node | null) => void;
  onSelect: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>, obj: CanvasObject) => void;
  onContextMenu: (e: Konva.KonvaEventObject<PointerEvent>, obj: CanvasObject) => void;
  onDragStartObj: () => void;
  onDragMoveObj: (e: Konva.KonvaEventObject<DragEvent>, obj: CanvasObject) => void;
  onDragEndObj: (e: Konva.KonvaEventObject<DragEvent>, obj: CanvasObject) => void;
  onTransformStartObj: () => void;
  onTransformEndObj: (e: Konva.KonvaEventObject<Event>, obj: CanvasObject) => void;
  onDoubleClickObj: (obj: CanvasObject) => void;
  onCropDragDelta: (obj: ImageCanvasObject, dxPt: number, dyPt: number) => void;
  onCropDragEnd: () => void;
  zoom: number;
}

function KonvaImageObjectNode({
  obj,
  props,
}: {
  obj: ImageCanvasObject;
  props: NodeCommonProps;
}) {
  const img = useLoadedImage(obj.src);
  const cropDragRef = useRef<{ startX: number; startY: number } | null>(null);
  const radius = Math.max(0, obj.cornerRadiusPt ?? 0);

  const metrics = useMemo(() => {
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    return computeImageDrawMetrics(
      img.naturalWidth,
      img.naturalHeight,
      obj.width,
      obj.height,
      obj.fitMode || 'cover',
      obj.cropX ?? 0,
      obj.cropY ?? 0,
      obj.cropScale ?? 1
    );
  }, [img, obj.width, obj.height, obj.fitMode, obj.cropX, obj.cropY, obj.cropScale]);

  const clipFunc = useCallback(
    (ctx: Konva.Context) => {
      const w = obj.width;
      const h = obj.height;
      const r = Math.min(radius, w / 2, h / 2);
      ctx.beginPath();
      if (r > 0) {
        ctx.moveTo(r, 0);
        ctx.lineTo(w - r, 0);
        ctx.quadraticCurveTo(w, 0, w, r);
        ctx.lineTo(w, h - r);
        ctx.quadraticCurveTo(w, h, w - r, h);
        ctx.lineTo(r, h);
        ctx.quadraticCurveTo(0, h, 0, h - r);
        ctx.lineTo(0, r);
        ctx.quadraticCurveTo(0, 0, r, 0);
      } else {
        ctx.rect(0, 0, w, h);
      }
      ctx.closePath();
    },
    [obj.width, obj.height, radius]
  );

  return (
    <KonvaGroup
      ref={(node) => props.registerNode(obj.id, node)}
      id={obj.id}
      x={obj.x}
      y={obj.y}
      width={obj.width}
      height={obj.height}
      rotation={obj.rotation}
      opacity={obj.opacity}
      draggable={!obj.locked && !props.isCropping}
      onMouseDown={(e) => {
        if (props.isCropping) {
          e.cancelBubble = true;
          props.onDragStartObj();
          cropDragRef.current = { startX: e.evt.clientX, startY: e.evt.clientY };
          const handleMove = (ev: MouseEvent) => {
            if (!cropDragRef.current) return;
            const dx = (ev.clientX - cropDragRef.current.startX) / props.zoom;
            const dy = (ev.clientY - cropDragRef.current.startY) / props.zoom;
            cropDragRef.current = { startX: ev.clientX, startY: ev.clientY };
            props.onCropDragDelta(obj, dx, dy);
          };
          const handleUp = () => {
            cropDragRef.current = null;
            window.removeEventListener('mousemove', handleMove);
            window.removeEventListener('mouseup', handleUp);
            props.onCropDragEnd();
          };
          window.addEventListener('mousemove', handleMove);
          window.addEventListener('mouseup', handleUp);
          return;
        }
        props.onSelect(e, obj);
      }}
      onTap={(e) => props.onSelect(e, obj)}
      onDblClick={(e) => {
        e.cancelBubble = true;
        props.onDoubleClickObj(obj);
      }}
      onContextMenu={(e) => props.onContextMenu(e, obj)}
      onDragStart={props.onDragStartObj}
      onDragMove={(e) => props.onDragMoveObj(e, obj)}
      onDragEnd={(e) => props.onDragEndObj(e, obj)}
      onTransformStart={props.onTransformStartObj}
      onTransformEnd={(e) => props.onTransformEndObj(e, obj)}
    >
      {/* Clipped interior */}
      <KonvaGroup clipFunc={clipFunc}>
        {/* Frame backdrop */}
        <KonvaRect
          x={0}
          y={0}
          width={obj.width}
          height={obj.height}
          fill={img ? '#F7F4EF' : '#EDE6DC'}
        />

        {img && metrics ? (
          <KonvaImage
            image={img}
            x={metrics.destX}
            y={metrics.destY}
            width={metrics.destWidth}
            height={metrics.destHeight}
            crop={{
              x: metrics.cropX,
              y: metrics.cropY,
              width: metrics.cropWidth,
              height: metrics.cropHeight,
            }}
          />
        ) : (
          <KonvaGroup listening={false}>
            <KonvaLine
              points={[0, 0, obj.width, obj.height]}
              stroke="#C9BFB3"
              strokeWidth={0.75}
            />
            <KonvaLine
              points={[obj.width, 0, 0, obj.height]}
              stroke="#C9BFB3"
              strokeWidth={0.75}
            />
            <KonvaText
              x={8}
              y={Math.max(4, obj.height / 2 - 8)}
              width={Math.max(20, obj.width - 16)}
              text={obj.placeholderCaption || obj.label || 'Drop Photograph'}
              fontFamily="Plus Jakarta Sans"
              fontSize={Math.max(9, Math.min(13, obj.width * 0.06))}
              fill="#66615A"
              align="center"
            />
          </KonvaGroup>
        )}
      </KonvaGroup>

      {/* Border stroke */}
      {obj.borderWidthPt > 0 && (
        <KonvaRect
          x={0}
          y={0}
          width={obj.width}
          height={obj.height}
          cornerRadius={radius}
          stroke={obj.borderColor || '#E8E0D6'}
          strokeWidth={obj.borderWidthPt}
          listening={false}
        />
      )}

      {/* Crop mode indicator */}
      {props.isCropping && (
        <KonvaRect
          x={0}
          y={0}
          width={obj.width}
          height={obj.height}
          stroke="#8F352E"
          strokeWidth={2 / props.zoom}
          dash={[6 / props.zoom, 4 / props.zoom]}
          listening={false}
        />
      )}

      {/* Locked corner indicator */}
      {obj.locked && props.isSelected && (
        <KonvaRect
          x={0}
          y={0}
          width={obj.width}
          height={obj.height}
          stroke="#A9A39B"
          strokeWidth={1.5 / props.zoom}
          dash={[4 / props.zoom, 4 / props.zoom]}
          listening={false}
        />
      )}
    </KonvaGroup>
  );
}

function KonvaTextObjectNode({
  obj,
  props,
}: {
  obj: TextCanvasObject;
  props: NodeCommonProps;
}) {
  const konvaFontStyle =
    obj.fontStyle === 'italic' && obj.fontWeight >= 600
      ? 'italic bold'
      : obj.fontStyle === 'italic'
      ? 'italic'
      : obj.fontWeight >= 600
      ? 'bold'
      : 'normal';

  return (
    <KonvaGroup
      ref={(node) => props.registerNode(obj.id, node)}
      id={obj.id}
      x={obj.x}
      y={obj.y}
      width={obj.width}
      height={obj.height}
      rotation={obj.rotation}
      opacity={props.isEditingText ? 0 : obj.opacity}
      draggable={!obj.locked && !props.isEditingText}
      onMouseDown={(e) => props.onSelect(e, obj)}
      onTap={(e) => props.onSelect(e, obj)}
      onDblClick={(e) => {
        e.cancelBubble = true;
        props.onDoubleClickObj(obj);
      }}
      onContextMenu={(e) => props.onContextMenu(e, obj)}
      onDragStart={props.onDragStartObj}
      onDragMove={(e) => props.onDragMoveObj(e, obj)}
      onDragEnd={(e) => props.onDragEndObj(e, obj)}
      onTransformStart={props.onTransformStartObj}
      onTransformEnd={(e) => props.onTransformEndObj(e, obj)}
    >
      {/* Transparent hit area so clicking anywhere inside the text bounding box selects cleanly */}
      <KonvaRect x={0} y={0} width={obj.width} height={obj.height} fill="rgba(0,0,0,0.001)" />
      <KonvaText
        x={0}
        y={0}
        width={obj.width}
        height={obj.height}
        text={obj.content}
        fontFamily={obj.fontFamily}
        fontSize={obj.fontSizePt}
        fontStyle={konvaFontStyle}
        fill={obj.color}
        align={obj.align}
        letterSpacing={round2((obj.letterSpacingEm || 0) * obj.fontSizePt)}
        lineHeight={obj.lineHeight || 1.3}
        wrap="word"
      />
      {obj.locked && props.isSelected && (
        <KonvaRect
          x={0}
          y={0}
          width={obj.width}
          height={obj.height}
          stroke="#A9A39B"
          strokeWidth={1.5 / props.zoom}
          dash={[4 / props.zoom, 4 / props.zoom]}
          listening={false}
        />
      )}
    </KonvaGroup>
  );
}

function KonvaShapeObjectNode({
  obj,
  props,
}: {
  obj: ShapeCanvasObject;
  props: NodeCommonProps;
}) {
  const kind = obj.type === 'shape' ? obj.shapeKind ?? 'rectangle' : obj.type;
  const strokeColor = obj.stroke || '#A9A39B';
  const strokeW = Math.max(0, obj.strokeWidthPt ?? 0);

  return (
    <KonvaGroup
      ref={(node) => props.registerNode(obj.id, node)}
      id={obj.id}
      x={obj.x}
      y={obj.y}
      width={obj.width}
      height={obj.height}
      rotation={obj.rotation}
      opacity={obj.opacity}
      draggable={!obj.locked}
      onMouseDown={(e) => props.onSelect(e, obj)}
      onTap={(e) => props.onSelect(e, obj)}
      onContextMenu={(e) => props.onContextMenu(e, obj)}
      onDragStart={props.onDragStartObj}
      onDragMove={(e) => props.onDragMoveObj(e, obj)}
      onDragEnd={(e) => props.onDragEndObj(e, obj)}
      onTransformStart={props.onTransformStartObj}
      onTransformEnd={(e) => props.onTransformEndObj(e, obj)}
    >
      {kind === 'rectangle' && (
        <KonvaRect
          x={0}
          y={0}
          width={obj.width}
          height={obj.height}
          fill={obj.fill === 'transparent' ? undefined : obj.fill}
          stroke={strokeW > 0 ? strokeColor : undefined}
          strokeWidth={strokeW}
          cornerRadius={obj.cornerRadiusPt ?? 0}
        />
      )}

      {kind === 'circle' && (
        <KonvaEllipse
          x={obj.width / 2}
          y={obj.height / 2}
          radiusX={Math.max(4, obj.width / 2)}
          radiusY={Math.max(4, obj.height / 2)}
          fill={obj.fill === 'transparent' ? undefined : obj.fill}
          stroke={strokeW > 0 ? strokeColor : undefined}
          strokeWidth={strokeW}
        />
      )}

      {kind === 'line' && (
        <>
          <KonvaRect x={0} y={-8} width={obj.width} height={Math.max(18, obj.height + 16)} fill="rgba(0,0,0,0.001)" />
          <KonvaLine
            points={[0, obj.height / 2, obj.width, obj.height / 2]}
            stroke={strokeColor}
            strokeWidth={Math.max(1, strokeW)}
          />
        </>
      )}

      {kind === 'decorative' && (
        <>
          <KonvaRect x={0} y={0} width={obj.width} height={obj.height} fill="rgba(0,0,0,0.001)" />
          {obj.decorativeKind === 'editorial-divider' ? (
            <>
              <KonvaLine
                points={[0, obj.height / 2, obj.width * 0.43, obj.height / 2]}
                stroke={strokeColor}
                strokeWidth={Math.max(0.8, strokeW)}
              />
              <KonvaLine
                points={[obj.width * 0.57, obj.height / 2, obj.width, obj.height / 2]}
                stroke={strokeColor}
                strokeWidth={Math.max(0.8, strokeW)}
              />
              <KonvaRect
                x={obj.width / 2}
                y={obj.height / 2 - 4}
                width={6}
                height={6}
                rotation={45}
                stroke={strokeColor}
                strokeWidth={Math.max(0.8, strokeW)}
              />
            </>
          ) : obj.decorativeKind === 'arch-frame' ? (
            <KonvaRect
              x={1}
              y={1}
              width={Math.max(4, obj.width - 2)}
              height={Math.max(4, obj.height - 2)}
              cornerRadius={[obj.width / 2, obj.width / 2, 0, 0]}
              stroke={strokeColor}
              strokeWidth={Math.max(1, strokeW)}
            />
          ) : obj.decorativeKind === 'corner-ornament' ? (
            <>
              <KonvaLine
                points={[0, obj.height * 0.35, 0, 0, obj.width * 0.35, 0]}
                stroke={strokeColor}
                strokeWidth={Math.max(1, strokeW)}
              />
              <KonvaLine
                points={[obj.width * 0.65, obj.height, obj.width, obj.height, obj.width, obj.height * 0.65]}
                stroke={strokeColor}
                strokeWidth={Math.max(1, strokeW)}
              />
            </>
          ) : (
            /* monogram-frame */
            <>
              <KonvaCircle
                x={obj.width / 2}
                y={obj.height / 2}
                radius={Math.max(6, Math.min(obj.width, obj.height) / 2 - 1)}
                stroke={strokeColor}
                strokeWidth={Math.max(0.9, strokeW)}
              />
              <KonvaCircle
                x={obj.width / 2}
                y={obj.height / 2}
                radius={Math.max(4, Math.min(obj.width, obj.height) / 2 - 4.5)}
                stroke={strokeColor}
                strokeWidth={0.5}
              />
              <KonvaText
                x={0}
                y={obj.height / 2 - Math.max(7, Math.min(obj.width, obj.height) * 0.14)}
                width={obj.width}
                text={obj.monogramText || 'L·A'}
                fontFamily="Cormorant Garamond"
                fontStyle="italic"
                fontSize={Math.max(11, Math.min(obj.width, obj.height) * 0.28)}
                fill="#292826"
                align="center"
              />
            </>
          )}
        </>
      )}

      {obj.locked && props.isSelected && (
        <KonvaRect
          x={0}
          y={0}
          width={obj.width}
          height={obj.height}
          stroke="#A9A39B"
          strokeWidth={1.5 / props.zoom}
          dash={[4 / props.zoom, 4 / props.zoom]}
          listening={false}
        />
      )}
    </KonvaGroup>
  );
}

// ============================================================================
// PAGE BACKGROUND IMAGE HELPER
// ============================================================================

function PageBackgroundImage({
  url,
  widthPt,
  heightPt,
}: {
  url: string;
  widthPt: number;
  heightPt: number;
}) {
  const img = useLoadedImage(url);
  const metrics = useMemo(() => {
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    return computeImageDrawMetrics(img.naturalWidth, img.naturalHeight, widthPt, heightPt, 'cover', 0, 0, 1);
  }, [img, widthPt, heightPt]);

  if (!img || !metrics) return null;
  return (
    <KonvaImage
      image={img}
      x={0}
      y={0}
      width={widthPt}
      height={heightPt}
      crop={{
        x: metrics.cropX,
        y: metrics.cropY,
        width: metrics.cropWidth,
        height: metrics.cropHeight,
      }}
      listening={false}
    />
  );
}

// ============================================================================
// MAIN EDITOR CANVAS COMPONENT
// ============================================================================

export function EditorCanvas({
  viewportRef,
}: {
  viewportRef: React.RefObject<HTMLDivElement | null>;
}) {
  const {
    project,
    pages,
    activePageId,
    selectedObjectIds,
    editingTextId,
    croppingObjectId,
    viewMode,
    zoom,
    panX,
    panY,
    showGuides,
    showBleed,
    showGrid,
    snapEnabled,
    setActivePageId,
    selectObject,
    clearSelection,
    setEditingTextId,
    setCroppingObjectId,
    setZoom,
    setPan,
    fitToViewport,
    openContextMenu,
    closeContextMenu,
    beginInteractiveTransform,
    updateObjectTransient,
    endInteractiveTransform,
    updateObjectProps,
    addImageObject,
    replaceImageSrc,
  } = useEditorStore();

  const [stageSize, setStageSize] = useState({ width: 900, height: 640 });
  const [snapGuides, setSnapGuides] = useState<{ pageOffsetX: number; guides: SnapGuide[] } | null>(
    null
  );
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [liveTextDraft, setLiveTextDraft] = useState('');

  const panStartRef = useRef<{ x: number; y: number; origPanX: number; origPanY: number } | null>(
    null
  );
  const nodeMapRef = useRef<Map<string, Konva.Node>>(new Map());
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const hasAutoFitRef = useRef<string>('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Measure central workspace container
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 100 && rect.height > 100) {
        setStageSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [viewportRef]);

  // Visible pages & document geometry
  const { leftPage, rightPage } = useMemo(
    () => getVisibleSpreadPages(pages, activePageId, viewMode),
    [pages, activePageId, viewMode]
  );

  const spreadGeom = useMemo(() => {
    if (!project) return null;
    return getSpreadGeometryPt(project.dimensions, Boolean(rightPage));
  }, [project, rightPage]);

  // Auto-fit on project load or view mode change (single vs spread)
  useEffect(() => {
    if (!project || !spreadGeom || stageSize.width < 120) return;
    const fitKey = `${project.id}_${viewMode}_${Boolean(rightPage)}`;
    if (hasAutoFitRef.current !== fitKey) {
      hasAutoFitRef.current = fitKey;
      fitToViewport(stageSize.width, stageSize.height);
    }
  }, [project, spreadGeom, viewMode, rightPage, stageSize.width, stageSize.height, fitToViewport]);

  // Spacebar pan listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !editingTextId) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          setSpacePressed(true);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
        setIsPanning(false);
        panStartRef.current = null;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [editingTextId]);

  const registerNode = useCallback((id: string, node: Konva.Node | null) => {
    if (node) {
      nodeMapRef.current.set(id, node);
    } else {
      nodeMapRef.current.delete(id);
    }
  }, []);

  // Sync Konva Transformer with unlocked selected objects on activePage
  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    if (croppingObjectId || editingTextId || selectedObjectIds.length === 0) {
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
      return;
    }

    const activePage = pages.find((p) => p.id === activePageId);
    const unlockedIds = new Set(
      (activePage?.objects || [])
        .filter((o) => selectedObjectIds.includes(o.id) && !o.locked && o.visible)
        .map((o) => o.id)
    );

    const nodes: Konva.Node[] = [];
    for (const id of unlockedIds) {
      const n = nodeMapRef.current.get(id);
      if (n) nodes.push(n);
    }
    tr.nodes(nodes);
    tr.getLayer()?.batchDraw();
  }, [selectedObjectIds, pages, activePageId, croppingObjectId, editingTextId, viewMode]);

  // Synchronize live WYSIWYG text draft when entering text edit mode
  const editingTextContext = useMemo(() => {
    if (!editingTextId || !spreadGeom) return null;
    const candidates: { page: AlbumPage; offsetX: number }[] = [];
    if (leftPage) candidates.push({ page: leftPage, offsetX: 0 });
    if (rightPage) candidates.push({ page: rightPage, offsetX: spreadGeom.widthPt });
    for (const c of candidates) {
      const found = c.page.objects.find(
        (o): o is TextCanvasObject => o.id === editingTextId && o.type === 'text'
      );
      if (found) {
        return { page: c.page, obj: found, offsetX: c.offsetX };
      }
    }
    return null;
  }, [editingTextId, leftPage, rightPage, spreadGeom]);

  useEffect(() => {
    if (editingTextContext) {
      setLiveTextDraft(editingTextContext.obj.content);
      setTimeout(() => {
        textareaRef.current?.focus();
        textareaRef.current?.select();
      }, 15);
    }
  }, [editingTextContext?.obj.id]);

  const commitTextEdit = useCallback(() => {
    if (!editingTextContext) return;
    const trimmed = liveTextDraft;
    if (trimmed !== editingTextContext.obj.content) {
      updateObjectProps(
        editingTextContext.obj.id,
        { content: trimmed },
        'Edit text',
        editingTextContext.page.id
      );
    }
    setEditingTextId(null);
  }, [editingTextContext, liveTextDraft, updateObjectProps, setEditingTextId]);

  if (!project || !spreadGeom || !leftPage) {
    return null;
  }

  const docWidthPx = spreadGeom.totalWidthPt * zoom;
  const docHeightPx = spreadGeom.totalHeightPt * zoom;
  const docOriginX = Math.round((stageSize.width - docWidthPx) / 2 + panX);
  const docOriginY = Math.round((stageSize.height - docHeightPx) / 2 + panY);

  const visibleEntries: { page: AlbumPage; offsetX: number }[] = [{ page: leftPage, offsetX: 0 }];
  if (rightPage) {
    visibleEntries.push({ page: rightPage, offsetX: spreadGeom.widthPt });
  }

  // Wheel handler: Ctrl/Cmd+Wheel zooms document; Wheel while cropping zooms image cropScale
  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    if (croppingObjectId && activePageId) {
      const page = pages.find((p) => p.id === activePageId);
      const imgObj = page?.objects.find(
        (o): o is ImageCanvasObject => o.id === croppingObjectId && o.type === 'image'
      );
      if (imgObj) {
        const delta = e.evt.deltaY > 0 ? -0.08 : 0.08;
        const nextScale = round2(Math.max(1, Math.min(3, (imgObj.cropScale ?? 1) + delta)));
        updateObjectProps(imgObj.id, { cropScale: nextScale }, 'Zoom crop', activePageId);
        return;
      }
    }

    if (e.evt.ctrlKey || e.evt.metaKey) {
      const factor = e.evt.deltaY > 0 ? 0.92 : 1.08;
      setZoom(zoom * factor);
    } else {
      setPan(panX - e.evt.deltaX * 0.6, panY - e.evt.deltaY * 0.6);
    }
  };

  // HTML5 Drag & Drop photo placement from left sidebar
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('application/x-leqir-photo')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!isDragOver) setIsDragOver(true);
    }
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const raw = e.dataTransfer.getData('application/x-leqir-photo');
    if (!raw || !viewportRef.current) return;
    try {
      const photo = JSON.parse(raw) as StudioPhotoItem;
      const rect = viewportRef.current.getBoundingClientRect();
      const stageX = e.clientX - rect.left;
      const stageY = e.clientY - rect.top;

      const spreadXPt = (stageX - docOriginX) / zoom;
      const spreadYPt = (stageY - docOriginY) / zoom;

      // Determine target page (left or right in spread mode)
      let targetEntry = visibleEntries[0];
      if (visibleEntries.length === 2 && spreadXPt >= spreadGeom.widthPt) {
        targetEntry = visibleEntries[1];
      }

      const localXPt = spreadXPt - targetEntry.offsetX;
      const localYPt = spreadYPt;

      // Check if dropped onto an existing unlocked image frame (topmost zIndex first)
      const hitImage = [...targetEntry.page.objects]
        .filter((o): o is ImageCanvasObject => o.type === 'image' && o.visible && !o.locked)
        .sort((a, b) => b.zIndex - a.zIndex)
        .find(
          (img) =>
            localXPt >= img.x &&
            localXPt <= img.x + img.width &&
            localYPt >= img.y &&
            localYPt <= img.y + img.height
        );

      if (hitImage) {
        replaceImageSrc(hitImage.id, photo, targetEntry.page.id);
      } else {
        const defaultW = round2(spreadGeom.widthPt * 0.42);
        const aspect = photo.widthPx && photo.heightPx ? photo.widthPx / photo.heightPx : 4 / 3;
        const defaultH = round2(Math.min(spreadGeom.heightPt * 0.62, defaultW / aspect));
        const clampedX = round2(
          Math.max(0, Math.min(spreadGeom.widthPt - defaultW, localXPt - defaultW / 2))
        );
        const clampedY = round2(
          Math.max(0, Math.min(spreadGeom.heightPt - defaultH, localYPt - defaultH / 2))
        );
        addImageObject(photo, {
          pageId: targetEntry.page.id,
          x: clampedX,
          y: clampedY,
          width: defaultW,
          height: defaultH,
        });
      }
    } catch {
      // Ignore malformed drop payload
    }
  };

  // Build grid lines once per single page
  const gridStepPt = 36; // 0.5 inch
  const gridLinesV: number[] = [];
  const gridLinesH: number[] = [];
  if (showGrid) {
    for (let x = gridStepPt; x < spreadGeom.widthPt; x += gridStepPt) gridLinesV.push(x);
    for (let y = gridStepPt; y < spreadGeom.heightPt; y += gridStepPt) gridLinesH.push(y);
  }

  return (
    <div
      ref={viewportRef}
      data-testid="editor-canvas-viewport"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative flex-1 min-w-0 min-h-0 overflow-hidden select-none ${
        spacePressed || isPanning ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
      } ${isDragOver ? 'ring-2 ring-inset ring-[#292826]/40' : ''}`}
      style={{ backgroundColor: '#DFD8CE' }}
    >
      <KonvaStage
        width={stageSize.width}
        height={stageSize.height}
        onWheel={handleWheel}
        onMouseDown={(e) => {
          closeContextMenu();
          if (spacePressed || e.evt.button === 1) {
            setIsPanning(true);
            panStartRef.current = {
              x: e.evt.clientX,
              y: e.evt.clientY,
              origPanX: panX,
              origPanY: panY,
            };
            return;
          }
          const clickedOnStage = e.target === e.target.getStage() || e.target.name() === 'workspace-bg';
          if (clickedOnStage) {
            if (editingTextId) commitTextEdit();
            clearSelection();
          }
        }}
        onMouseMove={(e) => {
          if (isPanning && panStartRef.current) {
            setPan(
              panStartRef.current.origPanX + (e.evt.clientX - panStartRef.current.x),
              panStartRef.current.origPanY + (e.evt.clientY - panStartRef.current.y)
            );
          }
        }}
        onMouseUp={() => {
          if (isPanning) {
            setIsPanning(false);
            panStartRef.current = null;
          }
        }}
      >
        <KonvaLayer>
          {/* Workspace click-away catch layer */}
          <KonvaRect
            name="workspace-bg"
            x={0}
            y={0}
            width={stageSize.width}
            height={stageSize.height}
            fill="transparent"
          />

          {/* SCALED CANONICAL POINT DOCUMENT GROUP */}
          <KonvaGroup x={docOriginX} y={docOriginY} scaleX={zoom} scaleY={zoom}>
            {/* Physical book drop shadow */}
            <KonvaRect
              x={0}
              y={0}
              width={spreadGeom.totalWidthPt}
              height={spreadGeom.totalHeightPt}
              fill="#FFFFFF"
              shadowColor="rgba(41, 40, 38, 0.22)"
              shadowBlur={38}
              shadowOffsetX={0}
              shadowOffsetY={14}
              listening={false}
            />

            {/* Outer Bleed Guide (wraps full single page or full double spread) */}
            {showBleed && spreadGeom.bleedPt > 0 && (
              <KonvaRect
                x={-spreadGeom.bleedPt}
                y={-spreadGeom.bleedPt}
                width={spreadGeom.totalWidthPt + spreadGeom.bleedPt * 2}
                height={spreadGeom.totalHeightPt + spreadGeom.bleedPt * 2}
                stroke="#8F352E"
                strokeWidth={0.9 / zoom}
                dash={[5 / zoom, 4 / zoom]}
                opacity={0.75}
                listening={false}
              />
            )}

            {/* Render 1 or 2 physical pages */}
            {visibleEntries.map(({ page, offsetX }) => {
              const isActive = page.id === activePageId;
              const sortedObjects = [...page.objects]
                .filter((o) => o.visible)
                .sort((a, b) => a.zIndex - b.zIndex);

              const commonProps: NodeCommonProps = {
                pageId: page.id,
                isActivePage: isActive,
                isSelected: false,
                isCropping: false,
                isEditingText: false,
                zoom,
                registerNode,
                onSelect: (e, obj) => {
                  e.cancelBubble = true;
                  if (editingTextId && editingTextId !== obj.id) {
                    commitTextEdit();
                  }
                  const additive = Boolean((e.evt as MouseEvent).shiftKey);
                  selectObject(obj.id, page.id, additive);
                },
                onContextMenu: (e, obj) => {
                  e.evt.preventDefault();
                  e.cancelBubble = true;
                  if (!selectedObjectIds.includes(obj.id)) {
                    selectObject(obj.id, page.id, false);
                  }
                  openContextMenu({
                    x: e.evt.clientX,
                    y: e.evt.clientY,
                    pageId: page.id,
                    objectId: obj.id,
                  });
                },
                onDragStartObj: () => {
                  beginInteractiveTransform();
                },
                onDragMoveObj: (e, obj) => {
                  const node = e.target;
                  let nextX = round2(node.x());
                  let nextY = round2(node.y());

                  if (snapEnabled) {
                    const siblings = page.objects
                      .filter((s) => s.id !== obj.id && s.visible)
                      .map((s) => ({ x: s.x, y: s.y, width: s.width, height: s.height }));
                    const snapped = computeSnapPosition(
                      { x: nextX, y: nextY, width: obj.width, height: obj.height },
                      siblings,
                      spreadGeom.widthPt,
                      spreadGeom.heightPt,
                      spreadGeom.safeMarginPt,
                      6 / zoom
                    );
                    nextX = snapped.x;
                    nextY = snapped.y;
                    node.x(nextX);
                    node.y(nextY);
                    setSnapGuides(
                      snapped.guides.length > 0 ? { pageOffsetX: offsetX, guides: snapped.guides } : null
                    );
                  }
                  updateObjectTransient(page.id, obj.id, { x: nextX, y: nextY });
                },
                onDragEndObj: (e, obj) => {
                  setSnapGuides(null);
                  const node = e.target;
                  updateObjectTransient(page.id, obj.id, {
                    x: round2(node.x()),
                    y: round2(node.y()),
                  });
                  endInteractiveTransform(page.id, `Move ${obj.label || obj.type}`);
                },
                onTransformStartObj: () => {
                  beginInteractiveTransform();
                },
                onTransformEndObj: (e, obj) => {
                  const node = e.target;
                  const scaleX = node.scaleX();
                  const scaleY = node.scaleY();
                  node.scaleX(1);
                  node.scaleY(1);

                  const newW = round2(Math.max(16, obj.width * scaleX));
                  const newH = round2(
                    Math.max(obj.type === 'line' ? 2 : 12, obj.height * scaleY)
                  );
                  updateObjectTransient(page.id, obj.id, {
                    x: round2(node.x()),
                    y: round2(node.y()),
                    width: newW,
                    height: newH,
                    rotation: round2(node.rotation()),
                  });
                  endInteractiveTransform(page.id, `Transform ${obj.label || obj.type}`);
                },
                onDoubleClickObj: (obj) => {
                  if (obj.locked) return;
                  if (obj.type === 'text') {
                    selectObject(obj.id, page.id, false);
                    setEditingTextId(obj.id);
                  } else if (obj.type === 'image' && obj.src) {
                    selectObject(obj.id, page.id, false);
                    setCroppingObjectId(obj.id);
                  }
                },
                onCropDragDelta: (imgObj, dxPt, dyPt) => {
                  const sensitivity = 2.2 / Math.max(40, Math.min(imgObj.width, imgObj.height));
                  const nextCropX = round2(
                    Math.max(-1, Math.min(1, (imgObj.cropX ?? 0) - dxPt * sensitivity))
                  );
                  const nextCropY = round2(
                    Math.max(-1, Math.min(1, (imgObj.cropY ?? 0) - dyPt * sensitivity))
                  );
                  updateObjectTransient(page.id, imgObj.id, {
                    cropX: nextCropX,
                    cropY: nextCropY,
                  });
                },
                onCropDragEnd: () => {
                  endInteractiveTransform(page.id, 'Reposition image crop');
                },
              };

              return (
                <KonvaGroup key={page.id} x={offsetX} y={0}>
                  {/* Page paper surface */}
                  <KonvaRect
                    x={0}
                    y={0}
                    width={spreadGeom.widthPt}
                    height={spreadGeom.heightPt}
                    fill={page.backgroundColor || '#FFFFFF'}
                    onMouseDown={() => {
                      if (editingTextId) commitTextEdit();
                      if (croppingObjectId) setCroppingObjectId(null);
                      if (activePageId !== page.id) {
                        setActivePageId(page.id);
                      } else {
                        clearSelection();
                      }
                    }}
                    onContextMenu={(e) => {
                      e.evt.preventDefault();
                      e.cancelBubble = true;
                      if (activePageId !== page.id) setActivePageId(page.id);
                      openContextMenu({
                        x: e.evt.clientX,
                        y: e.evt.clientY,
                        pageId: page.id,
                        objectId: null,
                      });
                    }}
                  />

                  {/* Clipped page interior (objects stay strictly within physical trim bounds) */}
                  <KonvaGroup
                    clipX={0}
                    clipY={0}
                    clipWidth={spreadGeom.widthPt}
                    clipHeight={spreadGeom.heightPt}
                  >
                    {page.backgroundImageUrl && (
                      <PageBackgroundImage
                        url={page.backgroundImageUrl}
                        widthPt={spreadGeom.widthPt}
                        heightPt={spreadGeom.heightPt}
                      />
                    )}

                    {/* Optional 0.5-inch layout grid */}
                    {showGrid && (
                      <KonvaGroup listening={false} opacity={0.35}>
                        {gridLinesV.map((gx) => (
                          <KonvaLine
                            key={`gv_${gx}`}
                            points={[gx, 0, gx, spreadGeom.heightPt]}
                            stroke="#A9A39B"
                            strokeWidth={0.5 / zoom}
                          />
                        ))}
                        {gridLinesH.map((gy) => (
                          <KonvaLine
                            key={`gh_${gy}`}
                            points={[0, gy, spreadGeom.widthPt, gy]}
                            stroke="#A9A39B"
                            strokeWidth={0.5 / zoom}
                          />
                        ))}
                      </KonvaGroup>
                    )}

                    {/* Real Editable Objects */}
                    {sortedObjects.map((obj) => {
                      const nodeProps: NodeCommonProps = {
                        ...commonProps,
                        isSelected: isActive && selectedObjectIds.includes(obj.id),
                        isCropping: isActive && croppingObjectId === obj.id,
                        isEditingText: isActive && editingTextId === obj.id,
                      };

                      if (obj.type === 'image') {
                        return <KonvaImageObjectNode key={obj.id} obj={obj} props={nodeProps} />;
                      }
                      if (obj.type === 'text') {
                        return <KonvaTextObjectNode key={obj.id} obj={obj} props={nodeProps} />;
                      }
                      return <KonvaShapeObjectNode key={obj.id} obj={obj} props={nodeProps} />;
                    })}
                  </KonvaGroup>

                  {/* Non-printing safe margin & center guides */}
                  {showGuides && (
                    <KonvaGroup listening={false}>
                      <KonvaRect
                        x={spreadGeom.safeMarginPt}
                        y={spreadGeom.safeMarginPt}
                        width={spreadGeom.widthPt - spreadGeom.safeMarginPt * 2}
                        height={spreadGeom.heightPt - spreadGeom.safeMarginPt * 2}
                        stroke="#A9A39B"
                        strokeWidth={0.8 / zoom}
                        dash={[4 / zoom, 4 / zoom]}
                        opacity={0.7}
                      />
                      <KonvaLine
                        points={[
                          spreadGeom.widthPt / 2,
                          0,
                          spreadGeom.widthPt / 2,
                          spreadGeom.heightPt,
                        ]}
                        stroke="#A9A39B"
                        strokeWidth={0.6 / zoom}
                        dash={[2 / zoom, 5 / zoom]}
                        opacity={0.45}
                      />
                    </KonvaGroup>
                  )}

                  {/* Active page trim outline */}
                  <KonvaRect
                    x={0}
                    y={0}
                    width={spreadGeom.widthPt}
                    height={spreadGeom.heightPt}
                    stroke={isActive ? '#292826' : '#A9A39B'}
                    strokeWidth={(isActive ? 1.1 : 0.7) / zoom}
                    opacity={isActive ? 0.5 : 0.35}
                    listening={false}
                  />

                  {/* Page label underneath trim edge */}
                  <KonvaText
                    x={0}
                    y={spreadGeom.heightPt + 10 / zoom}
                    width={spreadGeom.widthPt}
                    text={
                      page.type === 'cover'
                        ? `Front Cover${page.name && page.name !== 'Front Cover' ? ` · ${page.name}` : ''}`
                        : page.type === 'backCover'
                        ? `Back Cover${page.name && page.name !== 'Back Cover' ? ` · ${page.name}` : ''}`
                        : `Page ${page.pageNumber}${page.name ? ` · ${page.name}` : ''}`
                    }
                    fontFamily="IBM Plex Mono"
                    fontSize={10 / zoom}
                    fill={isActive ? '#292826' : '#66615A'}
                    align={visibleEntries.length === 2 ? (offsetX === 0 ? 'left' : 'right') : 'center'}
                    listening={false}
                  />
                </KonvaGroup>
              );
            })}

            {/* REALISTIC DOUBLE-PAGE SPREAD CENTER GUTTER & SPINE SHADOW */}
            {spreadGeom.isSpread && spreadGeom.gutterXPt !== null && (
              <KonvaGroup listening={false}>
                {/* Left spine shade */}
                <KonvaRect
                  x={spreadGeom.gutterXPt - 26}
                  y={0}
                  width={26}
                  height={spreadGeom.heightPt}
                  fillLinearGradientStartPoint={{ x: 0, y: 0 }}
                  fillLinearGradientEndPoint={{ x: 26, y: 0 }}
                  fillLinearGradientColorStops={[0, 'rgba(41,40,38,0)', 1, 'rgba(41,40,38,0.14)']}
                />
                {/* Right spine shade */}
                <KonvaRect
                  x={spreadGeom.gutterXPt}
                  y={0}
                  width={26}
                  height={spreadGeom.heightPt}
                  fillLinearGradientStartPoint={{ x: 0, y: 0 }}
                  fillLinearGradientEndPoint={{ x: 26, y: 0 }}
                  fillLinearGradientColorStops={[0, 'rgba(41,40,38,0.12)', 1, 'rgba(41,40,38,0)']}
                />
                {/* Spine center fold hairline */}
                <KonvaLine
                  points={[spreadGeom.gutterXPt, 0, spreadGeom.gutterXPt, spreadGeom.heightPt]}
                  stroke="#292826"
                  strokeWidth={0.8 / zoom}
                  opacity={0.35}
                />
              </KonvaGroup>
            )}

            {/* LIVE SNAP ALIGNMENT GUIDES */}
            {snapGuides && (
              <KonvaGroup x={snapGuides.pageOffsetX} listening={false}>
                {snapGuides.guides.map((g, i) =>
                  g.orientation === 'vertical' ? (
                    <KonvaLine
                      key={`sv_${i}`}
                      points={[g.positionPt, 0, g.positionPt, spreadGeom.heightPt]}
                      stroke={g.kind === 'center' ? '#8F352E' : '#292826'}
                      strokeWidth={1 / zoom}
                      dash={g.kind === 'center' ? undefined : [3 / zoom, 3 / zoom]}
                    />
                  ) : (
                    <KonvaLine
                      key={`sh_${i}`}
                      points={[0, g.positionPt, spreadGeom.widthPt, g.positionPt]}
                      stroke={g.kind === 'center' ? '#8F352E' : '#292826'}
                      strokeWidth={1 / zoom}
                      dash={g.kind === 'center' ? undefined : [3 / zoom, 3 / zoom]}
                    />
                  )
                )}
              </KonvaGroup>
            )}

            {/* KONVA TRANSFORMER (RESIZE + ROTATE HANDLES) */}
            <KonvaTransformer
              ref={transformerRef}
              rotateEnabled={true}
              keepRatio={false}
              borderStroke="#292826"
              borderStrokeWidth={1.2}
              anchorStroke="#292826"
              anchorFill="#FFFFFF"
              anchorSize={8}
              anchorCornerRadius={0}
              rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
              rotationSnapTolerance={4}
              boundBoxFunc={(oldBox, newBox) => {
                if (newBox.width < 12 || newBox.height < 6) {
                  return oldBox;
                }
                return newBox;
              }}
            />
          </KonvaGroup>
        </KonvaLayer>
      </KonvaStage>

      {/* WYSIWYG INLINE TEXT EDITING OVERLAY */}
      {editingTextContext && (
        <textarea
          ref={textareaRef}
          data-testid="inline-text-editor"
          value={liveTextDraft}
          onChange={(e) => setLiveTextDraft(e.target.value)}
          onBlur={commitTextEdit}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              commitTextEdit();
            }
          }}
          style={{
            position: 'absolute',
            left: `${docOriginX + (editingTextContext.offsetX + editingTextContext.obj.x) * zoom}px`,
            top: `${docOriginY + editingTextContext.obj.y * zoom}px`,
            width: `${Math.max(40, editingTextContext.obj.width * zoom)}px`,
            height: `${Math.max(28, editingTextContext.obj.height * zoom)}px`,
            fontFamily: editingTextContext.obj.fontFamily,
            fontSize: `${editingTextContext.obj.fontSizePt * zoom}px`,
            fontWeight: editingTextContext.obj.fontWeight,
            fontStyle: editingTextContext.obj.fontStyle,
            color: editingTextContext.obj.color,
            textAlign: editingTextContext.obj.align,
            letterSpacing: `${editingTextContext.obj.letterSpacingEm}em`,
            lineHeight: editingTextContext.obj.lineHeight,
            transform: `rotate(${editingTextContext.obj.rotation}deg)`,
            transformOrigin: 'top left',
          }}
          className="bg-white/90 outline-2 outline-[#292826] p-0 m-0 resize-none overflow-hidden z-30"
        />
      )}

      {/* FLOATING CROP MODE BANNER */}
      {croppingObjectId && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-[#292826] text-white px-4 py-2 text-xs flex items-center gap-4 shadow-lg z-30">
          <span>Crop Mode · Drag photo to reposition inside frame · Scroll to zoom</span>
          <button
            type="button"
            onClick={() => setCroppingObjectId(null)}
            className="px-2.5 py-0.5 bg-white text-[#292826] text-[11px] font-medium cursor-pointer"
          >
            Done
          </button>
        </div>
      )}

      {/* DROP HINT OVERLAY */}
      {isDragOver && (
        <div className="pointer-events-none absolute inset-4 border-2 border-dashed border-[#292826]/45 flex items-end justify-center pb-5 z-20">
          <span className="bg-[#292826] text-white text-xs px-3 py-1.5">
            Drop onto an image frame to replace, or anywhere on the page to place
          </span>
        </div>
      )}
    </div>
  );
}
