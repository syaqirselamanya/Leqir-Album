import {
  EDITORIAL_TEMPLATES,
  getEditorialTemplateById,
} from '../features/templates/templateCatalog';
import {
  materializeLayoutToCanvasObjects,
  materializeTemplateToProjectPages,
} from '../features/templates/templateEngine';
import { getPageSizePt, round2 } from '../features/editor/coordinates';
import type {
  AlbumDimensions,
  AlbumPage,
  DesignMethod,
  TemplateBlueprint,
  TemplatePageBlueprint,
} from '../types/album';
import type {
  EditorialTemplate,
  PersonalTemplatePayload,
  TemplatePageDefinition,
} from '../types/template';

function pageDefToLegacyBlueprint(def: TemplatePageDefinition): TemplatePageBlueprint {
  return {
    layoutId: def.layoutId,
    name: def.name,
    backgroundColor: def.backgroundColor,
    slots: def.elements.map((el) => ({
      id: el.id,
      type: el.type === 'image' ? 'image' : el.type === 'text' ? 'text' : 'shape',
      nx: el.nx,
      ny: el.ny,
      nw: el.nw,
      nh: el.nh,
      placeholderText: el.defaultText,
      fontFamily:
        el.fontFamily === 'Plus Jakarta Sans' || el.fontFamily === 'IBM Plex Mono'
          ? el.fontFamily
          : 'Cormorant Garamond',
      fontSizePt: el.fontSizePt,
      fontStyle: el.fontStyle,
      align: el.alignment,
      color: el.textColor,
      fill: el.fill,
      label: el.label,
    })),
  };
}

function editorialToLegacyBlueprint(tpl: EditorialTemplate): TemplateBlueprint {
  const legacyCollection: TemplateBlueprint['collection'] =
    tpl.collection === 'Graduation' ? 'Family' : tpl.collection;
  return {
    id: tpl.id,
    name: tpl.name,
    collection: legacyCollection,
    category: tpl.category,
    tagline: tpl.tagline,
    description: tpl.description,
    recommendedOrientation: tpl.orientation,
    recommendedPreset: tpl.recommendedPreset,
    recommendedPages: tpl.defaultPageCount,
    defaultBackgroundColor: tpl.defaultBackgroundColor,
    accentColor: tpl.accentColor,
    previewImageUrl: tpl.previewImageUrl,
    coverLayout: pageDefToLegacyBlueprint(tpl.coverDesign),
    spreadLayouts: tpl.pages
      .filter((p) => p.pageType === 'inside')
      .map(pageDefToLegacyBlueprint),
  };
}

/** Backward-compatible 14-item structured catalog backed by the Phase 3 Editorial Template Engine. */
export const TEMPLATE_CATALOG: TemplateBlueprint[] = EDITORIAL_TEMPLATES.map(editorialToLegacyBlueprint);

export function getTemplateById(templateId: string | undefined): TemplateBlueprint | undefined {
  const ed = getEditorialTemplateById(templateId);
  if (!ed) return undefined;
  return TEMPLATE_CATALOG.find((t) => t.id === ed.id);
}

export function buildInitialPagesForProject(params: {
  projectId: string;
  ownerId: string;
  dimensions: AlbumDimensions;
  pageCount: number;
  designMethod: DesignMethod;
  templateId?: string;
  albumTitle: string;
  personalTemplate?: PersonalTemplatePayload | null;
  includeSamplePhotos?: boolean;
}): AlbumPage[] {
  const {
    projectId,
    ownerId,
    dimensions,
    pageCount,
    designMethod,
    templateId,
    albumTitle,
    personalTemplate,
    includeSamplePhotos = false,
  } = params;

  const { widthPt, heightPt } = getPageSizePt(dimensions);

  // Personal saved template application (Workflow A)
  if (designMethod === 'template' && personalTemplate && personalTemplate.pages.length > 0) {
    const savedCover = personalTemplate.pages[0];
    const savedInteriors =
      personalTemplate.pages.length > 2
        ? personalTemplate.pages.slice(1, personalTemplate.pages.length - 1)
        : personalTemplate.pages;
    const savedClosing = personalTemplate.pages[personalTemplate.pages.length - 1];

    const pages: AlbumPage[] = [];
    for (let i = 1; i <= pageCount; i += 1) {
      const pageId = `page-${String(i).padStart(3, '0')}`;
      const pageType = i === 1 ? 'cover' : i === pageCount ? 'backCover' : 'inside';
      const sourceDef =
        i === 1
          ? savedCover
          : i === pageCount
          ? savedClosing
          : savedInteriors[(i - 2) % Math.max(1, savedInteriors.length)];

      pages.push({
        id: pageId,
        projectId,
        ownerId,
        pageNumber: i,
        name: i === 1 ? 'Front Cover' : i === pageCount ? 'Back Cover' : sourceDef.name || `Page ${i}`,
        type: pageType,
        backgroundColor: sourceDef.backgroundColor || '#FFFFFF',
        layoutId: sourceDef.layoutId || 'personal-template',
        objects: materializeLayoutToCanvasObjects({
          elements: sourceDef.elements,
          dimensions,
          pageNumber: i,
          albumTitle,
          includeSamplePhotos: false,
        }),
      });
    }
    return pages;
  }

  // Starter Editorial Template application (Workflow A)
  if (designMethod === 'template') {
    const editorialTpl = getEditorialTemplateById(templateId) ?? EDITORIAL_TEMPLATES[0];
    return materializeTemplateToProjectPages({
      template: editorialTpl,
      projectId,
      ownerId,
      dimensions,
      pageCount,
      albumTitle,
      includeSamplePhotos,
    });
  }

  // Blank canvas creation
  if (designMethod === 'blank') {
    const pages: AlbumPage[] = [];
    for (let i = 1; i <= pageCount; i += 1) {
      const pageId = `page-${String(i).padStart(3, '0')}`;
      const type = i === 1 ? 'cover' : i === pageCount ? 'backCover' : 'inside';
      pages.push({
        id: pageId,
        projectId,
        ownerId,
        pageNumber: i,
        name: i === 1 ? 'Front Cover' : i === pageCount ? 'Back Cover' : `Page ${i}`,
        type,
        backgroundColor: i === 1 || i === pageCount ? '#F7F4EF' : '#FFFFFF',
        layoutId: 'blank',
        objects:
          i === 1
            ? [
                {
                  id: `obj_p1_title`,
                  type: 'text',
                  coordUnit: 'pt',
                  x: round2(widthPt * 0.14),
                  y: round2(heightPt * 0.43),
                  width: round2(widthPt * 0.72),
                  height: round2(Math.max(48, heightPt * 0.12)),
                  rotation: 0,
                  opacity: 1,
                  zIndex: 1,
                  locked: false,
                  visible: true,
                  label: 'Cover Title',
                  content: albumTitle,
                  fontFamily: 'Cormorant Garamond',
                  fontSizePt: 34,
                  fontWeight: 400,
                  fontStyle: 'normal',
                  color: '#292826',
                  align: 'center',
                  letterSpacingEm: 0.06,
                  lineHeight: 1.2,
                },
              ]
            : [],
      });
    }
    return pages;
  }

  // Auto-arrange placeholder foundation (uses The Minimalist structured geometry ready for bulk placement)
  return materializeTemplateToProjectPages({
    template: EDITORIAL_TEMPLATES[0],
    projectId,
    ownerId,
    dimensions,
    pageCount,
    albumTitle,
    includeSamplePhotos: false,
  });
}
