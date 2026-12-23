import type {
  AlbumPage,
  CanvasObject,
  DecorativeKind,
  EditorialFontFamily,
  ImageCanvasObject,
  ShapeCanvasObject,
  TextCanvasObject,
} from '../../types/album';
import { round2 } from './coordinates';

let counter = 0;

export function createObjectId(prefix: string = 'obj'): string {
  counter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${counter}_${rand}`;
}

export function normalizeZIndices(objects: CanvasObject[]): CanvasObject[] {
  return [...objects]
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((obj, idx) => ({ ...obj, zIndex: idx + 1 }));
}

export function nextZIndex(objects: CanvasObject[]): number {
  if (objects.length === 0) return 1;
  return Math.max(...objects.map((o) => o.zIndex || 0)) + 1;
}

export function deepCloneObject(obj: CanvasObject, freshId: boolean = false, offsetPt: number = 0): CanvasObject {
  const cloned = JSON.parse(JSON.stringify(obj)) as CanvasObject;
  if (freshId) {
    cloned.id = createObjectId(cloned.type);
  }
  if (offsetPt !== 0) {
    cloned.x = round2(cloned.x + offsetPt);
    cloned.y = round2(cloned.y + offsetPt);
  }
  return cloned;
}

export function clonePagesSnapshot(pages: AlbumPage[]): AlbumPage[] {
  return JSON.parse(JSON.stringify(pages)) as AlbumPage[];
}

export function duplicatePageIndependent(source: AlbumPage, newPageNumber: number): AlbumPage {
  const newPageId = `page-${String(newPageNumber).padStart(3, '0')}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    ...JSON.parse(JSON.stringify(source)),
    id: newPageId,
    pageNumber: newPageNumber,
    name: source.name ? `${source.name} (Copy)` : undefined,
    type: 'inside',
    objects: source.objects.map((obj) => deepCloneObject(obj, true, 0)),
  };
}

export function createImageObject(params: {
  pageWidthPt: number;
  pageHeightPt: number;
  zIndex: number;
  src: string | null;
  assetId?: string | null;
  label?: string;
  originalWidthPx?: number;
  originalHeightPx?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}): ImageCanvasObject {
  const defaultW = round2(params.pageWidthPt * 0.44);
  const aspect =
    params.originalWidthPx && params.originalHeightPx
      ? params.originalWidthPx / params.originalHeightPx
      : 4 / 3;
  const defaultH = round2(Math.min(params.pageHeightPt * 0.65, defaultW / aspect));
  const width = params.width ?? defaultW;
  const height = params.height ?? Math.max(96, defaultH);
  const x = params.x ?? round2((params.pageWidthPt - width) / 2);
  const y = params.y ?? round2((params.pageHeightPt - height) / 2);

  return {
    id: createObjectId('img'),
    type: 'image',
    coordUnit: 'pt',
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    zIndex: params.zIndex,
    locked: false,
    visible: true,
    label: params.label || 'Photograph',
    assetId: params.assetId ?? null,
    src: params.src,
    originalWidthPx: params.originalWidthPx,
    originalHeightPx: params.originalHeightPx,
    fitMode: 'cover',
    cropX: 0,
    cropY: 0,
    cropScale: 1,
    borderWidthPt: 0,
    borderColor: '#E8E0D6',
    cornerRadiusIn: 0,
    cornerRadiusPt: 0,
    placeholderCaption: 'Drop photograph here',
  };
}

export interface TextPresetDefinition {
  id: string;
  title: string;
  preview: string;
  content: string;
  fontFamily: EditorialFontFamily;
  fontSizePt: number;
  fontWeight: 400 | 500 | 600 | 700;
  fontStyle: 'normal' | 'italic';
  letterSpacingEm: number;
  lineHeight: number;
  align: 'left' | 'center' | 'right';
  color: string;
  widthRatio: number;
  heightPt: number;
}

export const EDITORIAL_TEXT_PRESETS: TextPresetDefinition[] = [
  {
    id: 'editorial-title',
    title: 'Editorial Title',
    preview: 'WEDDING BLISS',
    content: 'WEDDING BLISS',
    fontFamily: 'Cormorant Garamond',
    fontSizePt: 38,
    fontWeight: 400,
    fontStyle: 'normal',
    letterSpacingEm: 0.14,
    lineHeight: 1.15,
    align: 'center',
    color: '#292826',
    widthRatio: 0.72,
    heightPt: 58,
  },
  {
    id: 'elegant-serif',
    title: 'Elegant Serif',
    preview: 'Patricia & Robert',
    content: 'Patricia & Robert',
    fontFamily: 'Playfair Display',
    fontSizePt: 26,
    fontWeight: 400,
    fontStyle: 'italic',
    letterSpacingEm: 0.04,
    lineHeight: 1.25,
    align: 'center',
    color: '#292826',
    widthRatio: 0.62,
    heightPt: 46,
  },
  {
    id: 'chapter-heading',
    title: 'Chapter Heading',
    preview: 'Chapter One · Morning Light',
    content: 'Chapter One\nMorning Light',
    fontFamily: 'Cormorant Garamond',
    fontSizePt: 28,
    fontWeight: 500,
    fontStyle: 'normal',
    letterSpacingEm: 0.03,
    lineHeight: 1.25,
    align: 'left',
    color: '#292826',
    widthRatio: 0.52,
    heightPt: 84,
  },
  {
    id: 'minimal-subtitle',
    title: 'Minimal Subtitle',
    preview: 'A CURATED EDITORIAL MONOGRAPH',
    content: 'A CURATED EDITORIAL MONOGRAPH',
    fontFamily: 'Plus Jakarta Sans',
    fontSizePt: 10,
    fontWeight: 500,
    fontStyle: 'normal',
    letterSpacingEm: 0.24,
    lineHeight: 1.4,
    align: 'center',
    color: '#66615A',
    widthRatio: 0.64,
    heightPt: 26,
  },
  {
    id: 'modern-caption',
    title: 'Modern Caption',
    preview: 'Sealed with love, framed with quiet joy.',
    content: 'Sealed with love, framed with quiet joy.',
    fontFamily: 'Cormorant Garamond',
    fontSizePt: 14,
    fontWeight: 400,
    fontStyle: 'italic',
    letterSpacingEm: 0.04,
    lineHeight: 1.45,
    align: 'center',
    color: '#66615A',
    widthRatio: 0.58,
    heightPt: 34,
  },
  {
    id: 'body-text',
    title: 'Body Text',
    preview: 'Every quiet detail preserved with balanced margins and timeless rhythm.',
    content: 'Every quiet detail preserved with balanced margins, archival pacing, and timeless editorial rhythm.',
    fontFamily: 'Plus Jakarta Sans',
    fontSizePt: 11,
    fontWeight: 400,
    fontStyle: 'normal',
    letterSpacingEm: 0.01,
    lineHeight: 1.65,
    align: 'left',
    color: '#66615A',
    widthRatio: 0.54,
    heightPt: 66,
  },
  {
    id: 'date-label',
    title: 'Date Label',
    preview: 'ROME, ITALY · 14 SEPTEMBER 2026',
    content: 'ROME, ITALY · 14 SEPTEMBER 2026',
    fontFamily: 'IBM Plex Mono',
    fontSizePt: 9,
    fontWeight: 400,
    fontStyle: 'normal',
    letterSpacingEm: 0.2,
    lineHeight: 1.4,
    align: 'center',
    color: '#66615A',
    widthRatio: 0.56,
    heightPt: 24,
  },
  {
    id: 'editorial-quote',
    title: 'Editorial Love Quote',
    preview: 'A PERFECTLY TOLD LOVE STORY, FRAMED IN LOVE.',
    content: 'A PERFECTLY TOLD\nLOVE STORY, FRAMED\nIN LOVE.',
    fontFamily: 'Cormorant Garamond',
    fontSizePt: 22,
    fontWeight: 400,
    fontStyle: 'normal',
    letterSpacingEm: 0.08,
    lineHeight: 1.35,
    align: 'center',
    color: '#292826',
    widthRatio: 0.56,
    heightPt: 110,
  },
];

export function createTextObjectFromPreset(
  preset: TextPresetDefinition,
  pageWidthPt: number,
  pageHeightPt: number,
  zIndex: number
): TextCanvasObject {
  const width = round2(pageWidthPt * preset.widthRatio);
  const height = preset.heightPt;
  return {
    id: createObjectId('txt'),
    type: 'text',
    coordUnit: 'pt',
    x: round2((pageWidthPt - width) / 2),
    y: round2((pageHeightPt - height) / 2),
    width,
    height,
    rotation: 0,
    opacity: 1,
    zIndex,
    locked: false,
    visible: true,
    label: preset.title,
    content: preset.content,
    fontFamily: preset.fontFamily,
    fontSizePt: preset.fontSizePt,
    fontWeight: preset.fontWeight,
    fontStyle: preset.fontStyle,
    color: preset.color,
    align: preset.align,
    letterSpacingEm: preset.letterSpacingEm,
    lineHeight: preset.lineHeight,
  };
}

export function createShapeObject(params: {
  kind: 'rectangle' | 'circle' | 'line' | 'decorative';
  decorativeKind?: DecorativeKind;
  pageWidthPt: number;
  pageHeightPt: number;
  zIndex: number;
}): ShapeCanvasObject {
  const { kind, decorativeKind, pageWidthPt, pageHeightPt, zIndex } = params;

  if (kind === 'line') {
    const width = round2(pageWidthPt * 0.42);
    return {
      id: createObjectId('line'),
      type: 'line',
      coordUnit: 'pt',
      x: round2((pageWidthPt - width) / 2),
      y: round2(pageHeightPt / 2),
      width,
      height: 2,
      rotation: 0,
      opacity: 1,
      zIndex,
      locked: false,
      visible: true,
      label: 'Hairline Rule',
      fill: 'transparent',
      stroke: '#A9A39B',
      strokeWidthPt: 1,
      cornerRadiusPt: 0,
    };
  }

  if (kind === 'circle') {
    const size = round2(Math.min(pageWidthPt, pageHeightPt) * 0.24);
    return {
      id: createObjectId('cir'),
      type: 'circle',
      coordUnit: 'pt',
      x: round2((pageWidthPt - size) / 2),
      y: round2((pageHeightPt - size) / 2),
      width: size,
      height: size,
      rotation: 0,
      opacity: 1,
      zIndex,
      locked: false,
      visible: true,
      label: 'Circle Frame',
      fill: '#E8E0D6',
      stroke: '#A9A39B',
      strokeWidthPt: 1,
      cornerRadiusPt: 0,
    };
  }

  if (kind === 'decorative') {
    const dec = decorativeKind ?? 'monogram-frame';
    const w = dec === 'editorial-divider' ? round2(pageWidthPt * 0.45) : 130;
    const h = dec === 'editorial-divider' ? 24 : 130;
    return {
      id: createObjectId('dec'),
      type: 'decorative',
      coordUnit: 'pt',
      decorativeKind: dec,
      monogramText: dec === 'monogram-frame' ? 'L & A' : undefined,
      x: round2((pageWidthPt - w) / 2),
      y: round2((pageHeightPt - h) / 2),
      width: w,
      height: h,
      rotation: 0,
      opacity: 0.9,
      zIndex,
      locked: false,
      visible: true,
      label:
        dec === 'monogram-frame'
          ? 'Monogram Seal'
          : dec === 'editorial-divider'
          ? 'Editorial Divider'
          : dec === 'arch-frame'
          ? 'Arch Outline'
          : 'Corner Ornament',
      fill: 'transparent',
      stroke: '#A9A39B',
      strokeWidthPt: 1,
      cornerRadiusPt: 0,
    };
  }

  const w = round2(pageWidthPt * 0.35);
  const h = round2(pageHeightPt * 0.25);
  return {
    id: createObjectId('rect'),
    type: 'rectangle',
    coordUnit: 'pt',
    x: round2((pageWidthPt - w) / 2),
    y: round2((pageHeightPt - h) / 2),
    width: w,
    height: h,
    rotation: 0,
    opacity: 1,
    zIndex,
    locked: false,
    visible: true,
    label: 'Paper Matte Block',
    fill: '#E8E0D6',
    stroke: '#A9A39B',
    strokeWidthPt: 0,
    cornerRadiusPt: 0,
  };
}

export function reorderLayerList(
  objects: CanvasObject[],
  objectId: string,
  direction: 'up' | 'down' | 'front' | 'back'
): CanvasObject[] {
  const sorted = normalizeZIndices(objects);
  const idx = sorted.findIndex((o) => o.id === objectId);
  if (idx === -1) return sorted;

  const item = sorted[idx];
  const rest = sorted.filter((o) => o.id !== objectId);

  if (direction === 'front') {
    return [...rest, item].map((o, i) => ({ ...o, zIndex: i + 1 }));
  }
  if (direction === 'back') {
    return [item, ...rest].map((o, i) => ({ ...o, zIndex: i + 1 }));
  }
  if (direction === 'up' && idx < sorted.length - 1) {
    const next = [...sorted];
    [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
    return next.map((o, i) => ({ ...o, zIndex: i + 1 }));
  }
  if (direction === 'down' && idx > 0) {
    const next = [...sorted];
    [next[idx], next[idx - 1]] = [next[idx - 1], next[idx]];
    return next.map((o, i) => ({ ...o, zIndex: i + 1 }));
  }
  return sorted;
}

export function alignObjectsOnPage(
  objects: CanvasObject[],
  selectedIds: string[],
  alignment: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom',
  pageWidthPt: number,
  pageHeightPt: number
): CanvasObject[] {
  const targets = objects.filter((o) => selectedIds.includes(o.id) && !o.locked);
  if (targets.length === 0) return objects;

  // If 1 object selected, align to page bounds; if 2+, align to selection bounding box
  const minX = targets.length === 1 ? 0 : Math.min(...targets.map((t) => t.x));
  const maxX = targets.length === 1 ? pageWidthPt : Math.max(...targets.map((t) => t.x + t.width));
  const minY = targets.length === 1 ? 0 : Math.min(...targets.map((t) => t.y));
  const maxY = targets.length === 1 ? pageHeightPt : Math.max(...targets.map((t) => t.y + t.height));

  return objects.map((obj) => {
    if (!selectedIds.includes(obj.id) || obj.locked) return obj;
    switch (alignment) {
      case 'left':
        return { ...obj, x: round2(minX) };
      case 'center-h':
        return { ...obj, x: round2((minX + maxX - obj.width) / 2) };
      case 'right':
        return { ...obj, x: round2(maxX - obj.width) };
      case 'top':
        return { ...obj, y: round2(minY) };
      case 'center-v':
        return { ...obj, y: round2((minY + maxY - obj.height) / 2) };
      case 'bottom':
        return { ...obj, y: round2(maxY - obj.height) };
    }
  });
}

export interface EditorialLayoutPreset {
  id: string;
  name: string;
  description: string;
  backgroundColor: string;
  buildObjects: (pageW: number, pageH: number, existingImages: string[]) => CanvasObject[];
}

export const EDITOR_LAYOUT_PRESETS: EditorialLayoutPreset[] = [
  {
    id: 'wedding-bliss-cover',
    name: 'Wedding Bliss Cover',
    description: 'Centered monogram seal, serif masthead, feature plate, and footer subtitle',
    backgroundColor: '#F7F4EF',
    buildObjects: (w, h, imgs) => [
      {
        ...createShapeObject({ kind: 'decorative', decorativeKind: 'monogram-frame', pageWidthPt: w, pageHeightPt: h, zIndex: 1 }),
        x: round2(w / 2 - 26),
        y: round2(h * 0.06),
        width: 52,
        height: 52,
        monogramText: 'L·A',
      },
      {
        ...createTextObjectFromPreset(EDITORIAL_TEXT_PRESETS[0], w, h, 2),
        x: round2(w * 0.1),
        y: round2(h * 0.15),
        width: round2(w * 0.8),
        height: 46,
      },
      createImageObject({
        pageWidthPt: w,
        pageHeightPt: h,
        zIndex: 3,
        src: imgs[0] ?? null,
        label: 'Cover Feature Plate',
        x: round2(w * 0.14),
        y: round2(h * 0.27),
        width: round2(w * 0.72),
        height: round2(h * 0.56),
      }),
      {
        ...createTextObjectFromPreset(EDITORIAL_TEXT_PRESETS[3], w, h, 4),
        content: 'UNBREAKABLE · BEAUTIFUL · JOURNEY',
        x: round2(w * 0.15),
        y: round2(h * 0.88),
        width: round2(w * 0.7),
      },
    ],
  },
  {
    id: 'triptych-editorial',
    name: 'Editorial Triptych',
    description: 'Three vertical frames with generous ivory borders and centered caption',
    backgroundColor: '#FFFFFF',
    buildObjects: (w, h, imgs) => {
      const margin = round2(w * 0.08);
      const gap = round2(w * 0.03);
      const colW = round2((w - margin * 2 - gap * 2) / 3);
      const imgH = round2(h * 0.56);
      const top = round2(h * 0.18);
      return [
        createImageObject({ pageWidthPt: w, pageHeightPt: h, zIndex: 1, src: imgs[0] ?? null, label: 'Left Frame', x: margin, y: top, width: colW, height: imgH }),
        createImageObject({ pageWidthPt: w, pageHeightPt: h, zIndex: 2, src: imgs[1] ?? imgs[0] ?? null, label: 'Center Frame', x: round2(margin + colW + gap), y: top, width: colW, height: imgH }),
        createImageObject({ pageWidthPt: w, pageHeightPt: h, zIndex: 3, src: imgs[2] ?? imgs[0] ?? null, label: 'Right Frame', x: round2(margin + (colW + gap) * 2), y: top, width: colW, height: imgH }),
        {
          ...createTextObjectFromPreset(EDITORIAL_TEXT_PRESETS[4], w, h, 4),
          content: 'SEALED WITH LOVE, FRAMED WITH JOY.',
          fontSizePt: 11,
          fontStyle: 'normal',
          letterSpacingEm: 0.14,
          x: round2(w * 0.14),
          y: round2(h * 0.8),
          width: round2(w * 0.72),
        },
      ];
    },
  },
  {
    id: 'full-bleed-plate',
    name: 'Full-Bleed Plate',
    description: 'Edge-to-edge statement photograph filling the entire trim page',
    backgroundColor: '#F7F4EF',
    buildObjects: (w, h, imgs) => [
      createImageObject({
        pageWidthPt: w,
        pageHeightPt: h,
        zIndex: 1,
        src: imgs[0] ?? null,
        label: 'Full-Bleed Photograph',
        x: 0,
        y: 0,
        width: w,
        height: h,
      }),
    ],
  },
  {
    id: 'stacked-duo-matte',
    name: 'Stacked Duo & Matte',
    description: 'Two framed portraits stacked vertically inside a soft beige matte',
    backgroundColor: '#FFFFFF',
    buildObjects: (w, h, imgs) => [
      {
        ...createShapeObject({ kind: 'rectangle', pageWidthPt: w, pageHeightPt: h, zIndex: 1 }),
        x: round2(w * 0.16),
        y: round2(h * 0.12),
        width: round2(w * 0.68),
        height: round2(h * 0.76),
        fill: '#F2ECE4',
        label: 'Matte Backdrop',
      },
      createImageObject({
        pageWidthPt: w,
        pageHeightPt: h,
        zIndex: 2,
        src: imgs[0] ?? null,
        label: 'Upper Portrait',
        x: round2(w * 0.22),
        y: round2(h * 0.17),
        width: round2(w * 0.56),
        height: round2(h * 0.31),
      }),
      createImageObject({
        pageWidthPt: w,
        pageHeightPt: h,
        zIndex: 3,
        src: imgs[1] ?? imgs[0] ?? null,
        label: 'Lower Portrait',
        x: round2(w * 0.22),
        y: round2(h * 0.52),
        width: round2(w * 0.56),
        height: round2(h * 0.31),
      }),
    ],
  },
  {
    id: 'story-quote-page',
    name: 'Editorial Quote Page',
    description: 'Centered poetic typography on warm ivory cotton paper',
    backgroundColor: '#F7F4EF',
    buildObjects: (w, h) => [
      {
        ...createTextObjectFromPreset(EDITORIAL_TEXT_PRESETS[7], w, h, 1),
        x: round2(w * 0.16),
        y: round2(h * 0.36),
        width: round2(w * 0.68),
        height: 110,
      },
      {
        ...createTextObjectFromPreset(EDITORIAL_TEXT_PRESETS[1], w, h, 2),
        fontSizePt: 14,
        content: '— Patricia & Robert —',
        x: round2(w * 0.22),
        y: round2(h * 0.56),
        width: round2(w * 0.56),
        height: 30,
      },
    ],
  },
  {
    id: 'gallery-solo-plate',
    name: 'Gallery Solo Plate',
    description: 'Generous white museum margins around one focal photograph',
    backgroundColor: '#FFFFFF',
    buildObjects: (w, h, imgs) => [
      createImageObject({
        pageWidthPt: w,
        pageHeightPt: h,
        zIndex: 1,
        src: imgs[0] ?? null,
        label: 'Gallery Plate',
        x: round2(w * 0.16),
        y: round2(h * 0.14),
        width: round2(w * 0.68),
        height: round2(h * 0.64),
      }),
      {
        ...createTextObjectFromPreset(EDITORIAL_TEXT_PRESETS[4], w, h, 2),
        x: round2(w * 0.16),
        y: round2(h * 0.82),
        width: round2(w * 0.68),
      },
    ],
  },
];
