import { EDITORIAL_IMAGES } from '../../assets/editorialMedia';
import type { AlbumDimensionPreset, AlbumPage, AlbumProject } from '../../types/album';
import { createDimensionsFromPreset } from '../../utils/albumGeometry';
import {
  EDITORIAL_TEMPLATES,
  getEditorialTemplateById,
} from '../templates/templateCatalog';
import { materializeTemplateToProjectPages } from '../templates/templateEngine';
import { getPageSizePt } from './coordinates';
import { EDITOR_LAYOUT_PRESETS } from './objectFactory';

export const DEMO_STORAGE_KEY = 'leqir_album_phase2_demo_v1';

export interface StudioPhotoItem {
  id: string;
  name: string;
  src: string;
  thumbnailUrl: string;
  widthPx: number;
  heightPx: number;
  source: 'uploaded' | 'studio-sample';
}

export const CURATED_STUDIO_PHOTOS: StudioPhotoItem[] = [
  {
    id: 'sample_wedding_courtyard',
    name: 'Courtyard Portrait.jpg',
    src: EDITORIAL_IMAGES.wedding,
    thumbnailUrl: EDITORIAL_IMAGES.wedding,
    widthPx: 1800,
    heightPx: 2400,
    source: 'studio-sample',
  },
  {
    id: 'sample_hero_monograph',
    name: 'Linen Photobook Spread.jpg',
    src: EDITORIAL_IMAGES.heroPhotobook,
    thumbnailUrl: EDITORIAL_IMAGES.heroPhotobook,
    widthPx: 2400,
    heightPx: 1800,
    source: 'studio-sample',
  },
  {
    id: 'sample_family_window',
    name: 'Sunlit Family Portrait.jpg',
    src: EDITORIAL_IMAGES.family,
    thumbnailUrl: EDITORIAL_IMAGES.family,
    widthPx: 1800,
    heightPx: 2400,
    source: 'studio-sample',
  },
  {
    id: 'sample_travel_limestone',
    name: 'Mediterranean Steps.jpg',
    src: EDITORIAL_IMAGES.travel,
    thumbnailUrl: EDITORIAL_IMAGES.travel,
    widthPx: 1800,
    heightPx: 2400,
    source: 'studio-sample',
  },
  {
    id: 'sample_portfolio_still',
    name: 'Travertine Still Life.jpg',
    src: EDITORIAL_IMAGES.portfolio,
    thumbnailUrl: EDITORIAL_IMAGES.portfolio,
    widthPx: 1800,
    heightPx: 2400,
    source: 'studio-sample',
  },
  {
    id: 'sample_studio_flatlay',
    name: 'Publishing Desk Flatlay.jpg',
    src: EDITORIAL_IMAGES.craftsmanship,
    thumbnailUrl: EDITORIAL_IMAGES.craftsmanship,
    widthPx: 2560,
    heightPx: 1440,
    source: 'studio-sample',
  },
];

export function buildDemoProjectFromTemplate(
  templateId: string,
  presetOverride?: AlbumDimensionPreset
): { project: AlbumProject; pages: AlbumPage[] } {
  const template = getEditorialTemplateById(templateId) ?? EDITORIAL_TEMPLATES[0];
  const preset = presetOverride ?? template.recommendedPreset;
  const dimensions = createDimensionsFromPreset(preset === 'custom' ? 'square-12x12' : preset);
  const pageCount = template.pages.length;

  const project: AlbumProject = {
    id: 'demo',
    ownerId: 'local_preview',
    title: `${template.name} — Studio Preview`,
    category: template.category,
    dimensions,
    designMethod: 'template',
    templateId: template.id,
    pageCount,
    status: 'draft',
    coverBackgroundColor: template.coverDesign.backgroundColor || template.defaultBackgroundColor,
    isSample: true,
  };

  const pages = materializeTemplateToProjectPages({
    template,
    projectId: 'demo',
    ownerId: 'local_preview',
    dimensions,
    pageCount,
    albumTitle: template.name,
    includeSamplePhotos: true,
  });

  return { project, pages };
}

export function buildDefaultDemoProject(): { project: AlbumProject; pages: AlbumPage[] } {
  const project: AlbumProject = {
    id: 'demo',
    ownerId: 'local_preview',
    title: 'Wedding Bliss — Studio Preview',
    category: 'Wedding',
    dimensions: {
      preset: 'landscape-12x8',
      widthIn: 12,
      heightIn: 8,
      orientation: 'landscape',
      unit: 'in',
      bleedIn: 0.125,
      safeMarginIn: 0.375,
      targetDpi: 300,
    },
    designMethod: 'template',
    templateId: 'the-minimalist',
    pageCount: 6,
    status: 'draft',
    coverBackgroundColor: '#F7F4EF',
    isSample: true,
  };

  const { widthPt, heightPt } = getPageSizePt(project.dimensions);
  const coverPreset = EDITOR_LAYOUT_PRESETS[0];
  const triptychPreset = EDITOR_LAYOUT_PRESETS[1];
  const fullBleedPreset = EDITOR_LAYOUT_PRESETS[2];
  const stackedPreset = EDITOR_LAYOUT_PRESETS[3];
  const quotePreset = EDITOR_LAYOUT_PRESETS[4];
  const soloPreset = EDITOR_LAYOUT_PRESETS[5];

  const pages: AlbumPage[] = [
    {
      id: 'demo-page-001',
      projectId: 'demo',
      ownerId: 'local_preview',
      pageNumber: 1,
      name: 'Front Cover',
      type: 'cover',
      backgroundColor: coverPreset.backgroundColor,
      layoutId: coverPreset.id,
      objects: coverPreset.buildObjects(widthPt, heightPt, [EDITORIAL_IMAGES.wedding]),
    },
    {
      id: 'demo-page-002',
      projectId: 'demo',
      ownerId: 'local_preview',
      pageNumber: 2,
      name: 'Ceremony Triptych',
      type: 'inside',
      backgroundColor: triptychPreset.backgroundColor,
      layoutId: triptychPreset.id,
      objects: triptychPreset.buildObjects(widthPt, heightPt, [
        EDITORIAL_IMAGES.wedding,
        EDITORIAL_IMAGES.travel,
        EDITORIAL_IMAGES.family,
      ]),
    },
    {
      id: 'demo-page-003',
      projectId: 'demo',
      ownerId: 'local_preview',
      pageNumber: 3,
      name: 'Statement Plate',
      type: 'inside',
      backgroundColor: fullBleedPreset.backgroundColor,
      layoutId: fullBleedPreset.id,
      objects: fullBleedPreset.buildObjects(widthPt, heightPt, [EDITORIAL_IMAGES.heroPhotobook]),
    },
    {
      id: 'demo-page-004',
      projectId: 'demo',
      ownerId: 'local_preview',
      pageNumber: 4,
      name: 'Portraits Duo',
      type: 'inside',
      backgroundColor: stackedPreset.backgroundColor,
      layoutId: stackedPreset.id,
      objects: stackedPreset.buildObjects(widthPt, heightPt, [
        EDITORIAL_IMAGES.portfolio,
        EDITORIAL_IMAGES.wedding,
      ]),
    },
    {
      id: 'demo-page-005',
      projectId: 'demo',
      ownerId: 'local_preview',
      pageNumber: 5,
      name: 'Editorial Feature',
      type: 'inside',
      backgroundColor: soloPreset.backgroundColor,
      layoutId: soloPreset.id,
      objects: soloPreset.buildObjects(widthPt, heightPt, [EDITORIAL_IMAGES.craftsmanship]),
    },
    {
      id: 'demo-page-006',
      projectId: 'demo',
      ownerId: 'local_preview',
      pageNumber: 6,
      name: 'Back Cover',
      type: 'backCover',
      backgroundColor: quotePreset.backgroundColor,
      layoutId: quotePreset.id,
      objects: quotePreset.buildObjects(widthPt, heightPt, []),
    },
  ];

  return { project, pages };
}

export function loadDemoProjectFromStorage(): { project: AlbumProject; pages: AlbumPage[] } {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { project?: AlbumProject; pages?: AlbumPage[] };
      if (parsed.project && Array.isArray(parsed.pages) && parsed.pages.length >= 2) {
        return { project: parsed.project, pages: parsed.pages };
      }
    }
  } catch {
    // ignore storage errors
  }
  return buildDefaultDemoProject();
}

export function saveDemoProjectToStorage(project: AlbumProject, pages: AlbumPage[]): void {
  try {
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify({ project, pages }));
  } catch {
    // ignore quota errors in local preview
  }
}
