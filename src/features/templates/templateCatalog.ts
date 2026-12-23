import { EDITORIAL_IMAGES } from '../../assets/editorialMedia';
import type {
  EditorialTemplate,
  TemplateCollectionCategory,
  TemplateElementBlueprint,
  TemplatePageDefinition,
  TemplatePageRole,
} from '../../types/template';
import { getLayoutPresetById } from './layoutPresets';

export const TEMPLATE_CATEGORY_SUBCOLLECTIONS: Record<TemplateCollectionCategory, string[]> = {
  Wedding: [
    'Minimalist Wedding',
    'Fine Art Romance',
    'Classic Elegance',
    'Modern Editorial',
    'Cinematic Story',
    'Luxury Wedding',
    'Contemporary Romance',
    'Destination Wedding',
  ],
  Family: ['Family Memories', 'Newborn Story', 'Family Portrait', 'Anniversary'],
  Travel: ['Travel Journal', 'Vacation Memories', 'City Explorer', 'Adventure Collection'],
  Graduation: ['Graduation Memories', 'Academic Journey'],
  Portfolio: ['Photography Portfolio', 'Editorial Collection', 'Creative Showcase'],
};

const DEMO_PHOTOS_WEDDING = [
  EDITORIAL_IMAGES.wedding,
  EDITORIAL_IMAGES.heroPhotobook,
  EDITORIAL_IMAGES.craftsmanship,
  EDITORIAL_IMAGES.travel,
  EDITORIAL_IMAGES.portfolio,
  EDITORIAL_IMAGES.family,
];

const DEMO_PHOTOS_FAMILY = [
  EDITORIAL_IMAGES.family,
  EDITORIAL_IMAGES.heroPhotobook,
  EDITORIAL_IMAGES.wedding,
  EDITORIAL_IMAGES.craftsmanship,
  EDITORIAL_IMAGES.portfolio,
  EDITORIAL_IMAGES.travel,
];

const DEMO_PHOTOS_TRAVEL = [
  EDITORIAL_IMAGES.travel,
  EDITORIAL_IMAGES.craftsmanship,
  EDITORIAL_IMAGES.heroPhotobook,
  EDITORIAL_IMAGES.portfolio,
  EDITORIAL_IMAGES.wedding,
  EDITORIAL_IMAGES.family,
];

const DEMO_PHOTOS_PORTFOLIO = [
  EDITORIAL_IMAGES.portfolio,
  EDITORIAL_IMAGES.craftsmanship,
  EDITORIAL_IMAGES.heroPhotobook,
  EDITORIAL_IMAGES.travel,
  EDITORIAL_IMAGES.wedding,
  EDITORIAL_IMAGES.family,
];

function cloneElementsWithOverrides(
  presetId: string,
  overrides?: {
    backgroundColor?: string;
    textOverrides?: Record<string, string>;
    textColor?: string;
    borderWidthPt?: number;
    borderColor?: string;
  }
): { backgroundColor: string; elements: TemplateElementBlueprint[] } {
  const preset = getLayoutPresetById(presetId);
  if (!preset) {
    return { backgroundColor: overrides?.backgroundColor || '#FFFFFF', elements: [] };
  }
  const elements: TemplateElementBlueprint[] = preset.elements.map((el) => {
    const copy: TemplateElementBlueprint = { ...el };
    if (copy.type === 'text') {
      if (overrides?.textOverrides && copy.placeholderId && overrides.textOverrides[copy.placeholderId]) {
        copy.defaultText = overrides.textOverrides[copy.placeholderId];
      }
      if (overrides?.textColor && copy.textColor === '#292826') {
        copy.textColor = overrides.textColor;
      }
    }
    if (copy.type === 'image' && typeof overrides?.borderWidthPt === 'number') {
      copy.borderWidthPt = overrides.borderWidthPt;
      copy.borderColor = overrides.borderColor ?? '#E8E0D6';
    }
    return copy;
  });

  return {
    backgroundColor: overrides?.backgroundColor ?? preset.backgroundColor,
    elements,
  };
}

function makeTemplatePages(params: {
  templateId: string;
  cover: TemplatePageDefinition;
  sequence: {
    role: TemplatePageRole;
    name: string;
    layoutId: string;
    backgroundColor?: string;
    textOverrides?: Record<string, string>;
    borderWidthPt?: number;
    borderColor?: string;
  }[];
}): TemplatePageDefinition[] {
  const { templateId, cover, sequence } = params;
  const pages: TemplatePageDefinition[] = [cover];

  sequence.forEach((step, idx) => {
    const pageNumber = idx + 2;
    const isLast = idx === sequence.length - 1;
    const built = cloneElementsWithOverrides(step.layoutId, {
      backgroundColor: step.backgroundColor,
      textOverrides: step.textOverrides,
      borderWidthPt: step.borderWidthPt,
      borderColor: step.borderColor,
    });
    pages.push({
      pageId: `${templateId}-p${pageNumber}`,
      pageType: isLast ? 'backCover' : 'inside',
      pageNumber,
      role: step.role,
      name: step.name,
      backgroundColor: built.backgroundColor,
      layoutId: step.layoutId,
      elements: built.elements,
    });
  });

  return pages;
}

function buildCoverMonogram(params: {
  id: string;
  title: string;
  subtitle: string;
  monogram: string;
  bg: string;
  accent?: string;
}): TemplatePageDefinition {
  return {
    pageId: `${params.id}-cover`,
    pageType: 'cover',
    pageNumber: 1,
    role: 'cover',
    name: 'Front Cover',
    backgroundColor: params.bg,
    layoutId: 'cover-monogram-editorial',
    elements: [
      {
        id: 'cover-crest',
        type: 'decorative',
        decorativeKind: 'monogram-frame',
        monogramText: params.monogram,
        nx: 0.455,
        ny: 0.05,
        nw: 0.09,
        nh: 0.125,
        stroke: params.accent ?? '#A9A39B',
        strokeWidthPt: 0.9,
        label: 'Cover Monogram Seal',
      },
      {
        id: 'cover-title',
        placeholderId: 'cover-title',
        type: 'text',
        nx: 0.1,
        ny: 0.18,
        nw: 0.8,
        nh: 0.09,
        defaultText: params.title,
        fontFamily: 'Cormorant Garamond',
        fontSizePt: 34,
        textColor: '#292826',
        alignment: 'center',
        letterSpacingEm: 0.14,
        lineHeight: 1.15,
        label: 'Cover Title',
      },
      {
        id: 'cover-img',
        frameId: 'cover-hero',
        type: 'image',
        placeholderType: 'cover',
        nx: 0.14,
        ny: 0.29,
        nw: 0.72,
        nh: 0.54,
        imageFit: 'cover',
        label: 'Cover Feature Photograph',
        samplePhotoIndex: 0,
      },
      {
        id: 'cover-sub',
        placeholderId: 'cover-subtitle',
        type: 'text',
        nx: 0.15,
        ny: 0.87,
        nw: 0.7,
        nh: 0.05,
        defaultText: params.subtitle,
        fontFamily: 'Plus Jakarta Sans',
        fontSizePt: 9,
        fontWeight: 500,
        textColor: '#66615A',
        alignment: 'center',
        letterSpacingEm: 0.22,
        lineHeight: 1.4,
        label: 'Cover Subtitle',
      },
    ],
  };
}

function buildCoverCenteredMinimal(params: {
  id: string;
  title: string;
  subtitle: string;
  bg: string;
}): TemplatePageDefinition {
  return {
    pageId: `${params.id}-cover`,
    pageType: 'cover',
    pageNumber: 1,
    role: 'cover',
    name: 'Front Cover',
    backgroundColor: params.bg,
    layoutId: 'cover-minimalist',
    elements: [
      {
        id: 'cover-img',
        frameId: 'cover-hero',
        type: 'image',
        placeholderType: 'cover',
        nx: 0.2,
        ny: 0.12,
        nw: 0.6,
        nh: 0.58,
        imageFit: 'cover',
        label: 'Cover Photograph',
        samplePhotoIndex: 0,
      },
      {
        id: 'cover-title',
        placeholderId: 'cover-title',
        type: 'text',
        nx: 0.12,
        ny: 0.75,
        nw: 0.76,
        nh: 0.09,
        defaultText: params.title,
        fontFamily: 'Cormorant Garamond',
        fontSizePt: 30,
        textColor: '#292826',
        alignment: 'center',
        letterSpacingEm: 0.12,
        lineHeight: 1.15,
        label: 'Album Title',
      },
      {
        id: 'cover-sub',
        placeholderId: 'cover-subtitle',
        type: 'text',
        nx: 0.2,
        ny: 0.86,
        nw: 0.6,
        nh: 0.05,
        defaultText: params.subtitle,
        fontFamily: 'Plus Jakarta Sans',
        fontSizePt: 9,
        fontWeight: 500,
        textColor: '#66615A',
        alignment: 'center',
        letterSpacingEm: 0.2,
        lineHeight: 1.4,
        label: 'Subtitle / Date',
      },
    ],
  };
}

function buildCoverMasthead(params: {
  id: string;
  title: string;
  subtitle: string;
  bg: string;
}): TemplatePageDefinition {
  return {
    pageId: `${params.id}-cover`,
    pageType: 'cover',
    pageNumber: 1,
    role: 'cover',
    name: 'Front Cover',
    backgroundColor: params.bg,
    layoutId: 'cover-masthead',
    elements: [
      {
        id: 'cover-title',
        placeholderId: 'cover-title',
        type: 'text',
        nx: 0.08,
        ny: 0.07,
        nw: 0.84,
        nh: 0.1,
        defaultText: params.title,
        fontFamily: 'Playfair Display',
        fontSizePt: 34,
        textColor: '#292826',
        alignment: 'center',
        letterSpacingEm: 0.1,
        lineHeight: 1.1,
        label: 'Masthead Title',
      },
      {
        id: 'cover-rule',
        type: 'line',
        nx: 0.38,
        ny: 0.18,
        nw: 0.24,
        nh: 0.004,
        stroke: '#A9A39B',
        strokeWidthPt: 0.9,
        label: 'Masthead Rule',
      },
      {
        id: 'cover-img',
        frameId: 'cover-hero',
        type: 'image',
        placeholderType: 'cover',
        nx: 0.1,
        ny: 0.22,
        nw: 0.8,
        nh: 0.61,
        imageFit: 'cover',
        label: 'Cover Feature Plate',
        samplePhotoIndex: 0,
      },
      {
        id: 'cover-sub',
        placeholderId: 'cover-subtitle',
        type: 'text',
        nx: 0.1,
        ny: 0.87,
        nw: 0.8,
        nh: 0.05,
        defaultText: params.subtitle,
        fontFamily: 'IBM Plex Mono',
        fontSizePt: 8,
        textColor: '#66615A',
        alignment: 'center',
        letterSpacingEm: 0.2,
        lineHeight: 1.4,
        label: 'Edition Line',
      },
    ],
  };
}

function buildCoverCinematicBleed(params: {
  id: string;
  title: string;
  subtitle: string;
}): TemplatePageDefinition {
  return {
    pageId: `${params.id}-cover`,
    pageType: 'cover',
    pageNumber: 1,
    role: 'cover',
    name: 'Front Cover',
    backgroundColor: '#292826',
    layoutId: 'cover-cinematic-bleed',
    elements: [
      {
        id: 'cover-img',
        frameId: 'cover-hero',
        type: 'image',
        placeholderType: 'full-bleed',
        nx: 0,
        ny: 0,
        nw: 1,
        nh: 1,
        imageFit: 'cover',
        label: 'Full-Bleed Cover Plate',
        samplePhotoIndex: 1,
      },
      {
        id: 'cover-band',
        type: 'rectangle',
        nx: 0.18,
        ny: 0.72,
        nw: 0.64,
        nh: 0.19,
        fill: '#F7F4EF',
        stroke: '#E8E0D6',
        strokeWidthPt: 0,
        opacity: 0.92,
        label: 'Ivory Title Plaque',
      },
      {
        id: 'cover-title',
        placeholderId: 'cover-title',
        type: 'text',
        nx: 0.2,
        ny: 0.75,
        nw: 0.6,
        nh: 0.08,
        defaultText: params.title,
        fontFamily: 'Cormorant Garamond',
        fontSizePt: 26,
        textColor: '#292826',
        alignment: 'center',
        letterSpacingEm: 0.14,
        lineHeight: 1.15,
        label: 'Cover Title',
      },
      {
        id: 'cover-sub',
        placeholderId: 'cover-subtitle',
        type: 'text',
        nx: 0.22,
        ny: 0.84,
        nw: 0.56,
        nh: 0.05,
        defaultText: params.subtitle,
        fontFamily: 'Plus Jakarta Sans',
        fontSizePt: 8,
        fontWeight: 500,
        textColor: '#66615A',
        alignment: 'center',
        letterSpacingEm: 0.2,
        lineHeight: 1.3,
        label: 'Subtitle',
      },
    ],
  };
}

// ============================================================================
// 14 COMPLETE, NON-FLATTENED EDITORIAL STARTER TEMPLATES
// ============================================================================

const RAW_TEMPLATES: EditorialTemplate[] = [
  // 01. THE MINIMALIST (Wedding)
  (() => {
    const id = 'the-minimalist';
    const cover = buildCoverCenteredMinimal({
      id,
      title: 'THE MINIMALIST',
      subtitle: 'CLARA & JULIAN · EDITION I',
      bg: '#F7F4EF',
    });
    return {
      id,
      slug: id,
      name: 'The Minimalist',
      collection: 'Wedding',
      category: 'Wedding',
      subCategory: 'Minimalist Wedding',
      style: 'Minimalist',
      tagline: 'Generous negative space with serene single-plate cadence',
      description:
        'Clean, gallery-inspired wedding monograph built around oversized photographs, whisper-quiet serif typography, and unhurried ivory margins.',
      supportedDimensions: ['square-12x12', 'landscape-12x8', 'portrait-8x12', 'custom'],
      orientation: 'square',
      recommendedPreset: 'square-12x12',
      defaultPageCount: 36,
      defaultBackgroundColor: '#F7F4EF',
      accentColor: '#292826',
      tags: ['wedding', 'minimalist', 'clean', 'ivory', 'gallery', 'modern'],
      isActive: true,
      isFeatured: true,
      popularity: 98,
      createdAt: '2026-01-12',
      previewImageUrl: EDITORIAL_IMAGES.wedding,
      previewPhotos: DEMO_PHOTOS_WEDDING,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          { role: 'opening', name: 'Opening Dedication', layoutId: 'special-quote-page', backgroundColor: '#F7F4EF' },
          { role: 'single-image', name: 'Centered Gallery Plate', layoutId: 'single-centered', backgroundColor: '#FFFFFF' },
          { role: 'two-image', name: 'Vertical Split Diptych', layoutId: 'two-vertical-split', backgroundColor: '#FFFFFF' },
          { role: 'three-image', name: 'Three Equal Columns', layoutId: 'three-equal-columns', backgroundColor: '#F7F4EF' },
          { role: 'collage', name: 'Equal Four-Frame Grid', layoutId: 'four-equal-grid', backgroundColor: '#FFFFFF' },
          { role: 'full-bleed', name: 'Full-Bleed Plate', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Closing Colophon', layoutId: 'special-closing-page', backgroundColor: '#F7F4EF' },
        ],
      }),
    };
  })(),

  // 02. FINE ART ROMANCE (Wedding)
  (() => {
    const id = 'fine-art-romance';
    const cover = buildCoverMonogram({
      id,
      title: 'FINE ART ROMANCE',
      subtitle: 'UNBREAKABLE · BEAUTIFUL · JOURNEY',
      monogram: 'P·R',
      bg: '#F7F4EF',
    });
    return {
      id,
      slug: id,
      name: 'Fine Art Romance',
      collection: 'Wedding',
      category: 'Wedding',
      subCategory: 'Fine Art Romance',
      style: 'Fine Art',
      tagline: 'Warm ivory parchment grounds, monogram seals, and lyrical serif rhythm',
      description:
        'Luxury fine-art wedding storytelling combining soft archival ivory paper, delicate monogram crests, asymmetrical framing, and full-bleed plates.',
      supportedDimensions: ['landscape-12x8', 'square-12x12', 'portrait-8x12', 'custom'],
      orientation: 'landscape',
      recommendedPreset: 'landscape-12x8',
      defaultPageCount: 40,
      defaultBackgroundColor: '#F7F4EF',
      accentColor: '#A9A39B',
      tags: ['wedding', 'fine art', 'romance', 'monogram', 'ivory', 'editorial'],
      isActive: true,
      isFeatured: true,
      popularity: 96,
      createdAt: '2026-01-18',
      previewImageUrl: EDITORIAL_IMAGES.heroPhotobook,
      previewPhotos: DEMO_PHOTOS_WEDDING,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          { role: 'opening', name: 'Morning Chapter Opener', layoutId: 'special-chapter-opener', backgroundColor: '#F7F4EF' },
          { role: 'single-image', name: 'Asymmetrical Offset', layoutId: 'single-offset', backgroundColor: '#FFFFFF' },
          { role: 'two-image', name: 'Stacked Duo & Matte', layoutId: 'two-stacked-matte', backgroundColor: '#FFFFFF' },
          { role: 'three-image', name: 'Ceremony Triptych', layoutId: 'three-equal-columns', backgroundColor: '#FFFFFF' },
          { role: 'collage', name: 'Asymmetrical Quartet', layoutId: 'four-asymmetrical-composition', backgroundColor: '#F7F4EF' },
          { role: 'full-bleed', name: 'Statement Portrait Bleed', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Heirloom Closing Quote', layoutId: 'special-quote-page', backgroundColor: '#F7F4EF' },
        ],
      }),
    };
  })(),

  // 03. CLASSIC ELEGANCE (Wedding)
  (() => {
    const id = 'classic-elegance';
    const cover = buildCoverMasthead({
      id,
      title: 'CLASSIC ELEGANCE',
      subtitle: 'THE WEDDING MONOGRAPH · 2026',
      bg: '#FFFFFF',
    });
    return {
      id,
      slug: id,
      name: 'Classic Elegance',
      collection: 'Wedding',
      category: 'Wedding',
      subCategory: 'Classic Elegance',
      style: 'Classic',
      tagline: 'Symmetrical museum grids and timeless framed photography',
      description:
        'Traditional heirloom wedding album structure featuring crisp symmetrical grids, balanced borders, and refined serif captions built to endure decades.',
      supportedDimensions: ['square-12x12', 'landscape-12x8', 'portrait-8x12', 'custom'],
      orientation: 'square',
      recommendedPreset: 'square-12x12',
      defaultPageCount: 44,
      defaultBackgroundColor: '#FFFFFF',
      accentColor: '#292826',
      tags: ['wedding', 'classic', 'symmetrical', 'timeless', 'framed'],
      isActive: true,
      isFeatured: true,
      popularity: 92,
      createdAt: '2026-01-24',
      previewImageUrl: EDITORIAL_IMAGES.wedding,
      previewPhotos: DEMO_PHOTOS_WEDDING,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          { role: 'opening', name: 'Titled Opening Plate', layoutId: 'special-image-title', backgroundColor: '#FFFFFF', borderWidthPt: 1 },
          { role: 'single-image', name: 'Framed Portrait Study', layoutId: 'single-portrait-frame', backgroundColor: '#F7F4EF', borderWidthPt: 1 },
          { role: 'two-image', name: 'Two Equal Columns', layoutId: 'two-equal-columns', backgroundColor: '#FFFFFF', borderWidthPt: 1 },
          { role: 'three-image', name: 'One Large + Two Small', layoutId: 'three-large-two-small', backgroundColor: '#F7F4EF', borderWidthPt: 1 },
          { role: 'collage', name: 'Six-Image Reception Grid', layoutId: 'multi-six-grid', backgroundColor: '#FFFFFF', borderWidthPt: 1 },
          { role: 'full-bleed', name: 'Full-Bleed Finale', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Closing Colophon', layoutId: 'special-closing-page', backgroundColor: '#F7F4EF' },
        ],
      }),
    };
  })(),

  // 04. MODERN EDITORIAL (Wedding)
  (() => {
    const id = 'modern-editorial';
    const cover = buildCoverMasthead({
      id,
      title: 'MODERN EDITORIAL',
      subtitle: 'ISSUE NO. 01 · AUTUMN EDITION',
      bg: '#F7F4EF',
    });
    return {
      id,
      slug: id,
      name: 'Modern Editorial',
      collection: 'Wedding',
      category: 'Wedding',
      subCategory: 'Modern Editorial',
      style: 'Modern Editorial',
      tagline: 'Contemporary fashion-magazine pacing with bold asymmetrical grids',
      description:
        'Inspired by independent print magazines, pairing dynamic multi-image collages, expressive asymmetrical plates, and editorial pull-quotes.',
      supportedDimensions: ['portrait-8x12', 'square-12x12', 'landscape-12x8', 'custom'],
      orientation: 'portrait',
      recommendedPreset: 'portrait-8x12',
      defaultPageCount: 40,
      defaultBackgroundColor: '#FFFFFF',
      accentColor: '#292826',
      tags: ['wedding', 'magazine', 'editorial', 'fashion', 'collage', 'asymmetrical'],
      isActive: true,
      isFeatured: true,
      popularity: 95,
      createdAt: '2026-02-02',
      previewImageUrl: EDITORIAL_IMAGES.craftsmanship,
      previewPhotos: DEMO_PHOTOS_WEDDING,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          { role: 'opening', name: 'Editorial Chapter Opener', layoutId: 'special-chapter-opener', backgroundColor: '#FFFFFF' },
          { role: 'single-image', name: 'Offset Margin Study', layoutId: 'single-offset', backgroundColor: '#F7F4EF' },
          { role: 'two-image', name: 'Asymmetrical Split', layoutId: 'two-asymmetrical-split', backgroundColor: '#FFFFFF' },
          { role: 'three-image', name: 'Editorial Collage Trio', layoutId: 'three-editorial-collage', backgroundColor: '#FFFFFF' },
          { role: 'collage', name: 'Magazine Collage', layoutId: 'multi-magazine-collage', backgroundColor: '#F7F4EF' },
          { role: 'full-bleed', name: 'Full-Bleed Cover Plate', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Closing Colophon', layoutId: 'special-closing-page', backgroundColor: '#FFFFFF' },
        ],
      }),
    };
  })(),

  // 05. CINEMATIC STORY (Wedding)
  (() => {
    const id = 'cinematic-story';
    const cover = buildCoverCinematicBleed({
      id,
      title: 'CINEMATIC STORY',
      subtitle: 'A WIDESCREEN CHRONICLE · 2026',
    });
    return {
      id,
      slug: id,
      name: 'Cinematic Story',
      collection: 'Wedding',
      category: 'Wedding',
      subCategory: 'Cinematic Story',
      style: 'Cinematic',
      tagline: 'Dramatic full-bleed visuals and widescreen narrative sequencing',
      description:
        'Built for documentary and cinematic wedding photographers who prioritize immersive full-bleed photographs and film-strip visual pacing.',
      supportedDimensions: ['landscape-12x8', 'square-12x12', 'custom'],
      orientation: 'landscape',
      recommendedPreset: 'landscape-12x8',
      defaultPageCount: 40,
      defaultBackgroundColor: '#F7F4EF',
      accentColor: '#292826',
      tags: ['wedding', 'cinematic', 'full-bleed', 'widescreen', 'documentary'],
      isActive: true,
      isFeatured: false,
      popularity: 90,
      createdAt: '2026-02-08',
      previewImageUrl: EDITORIAL_IMAGES.heroPhotobook,
      previewPhotos: DEMO_PHOTOS_WEDDING,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          { role: 'opening', name: 'Opening Full-Bleed Scene', layoutId: 'special-full-bleed' },
          { role: 'single-image', name: 'Panoramic Landscape Band', layoutId: 'single-landscape-frame', backgroundColor: '#FFFFFF' },
          { role: 'two-image', name: 'Horizontal Cinema Split', layoutId: 'two-horizontal-split', backgroundColor: '#F7F4EF' },
          { role: 'three-image', name: 'Three Stacked Film Strips', layoutId: 'three-stacked', backgroundColor: '#FFFFFF' },
          { role: 'collage', name: 'Hero + Three Sequence', layoutId: 'four-one-large-three-small', backgroundColor: '#F7F4EF' },
          { role: 'full-bleed', name: 'Evening Full-Bleed Finale', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Closing End Credits', layoutId: 'special-closing-page', backgroundColor: '#F7F4EF' },
        ],
      }),
    };
  })(),

  // 06. LUXURY WEDDING (Wedding)
  (() => {
    const id = 'luxury-wedding';
    const cover = buildCoverMonogram({
      id,
      title: 'LUXURY WEDDING',
      subtitle: 'ATELIER HEIRLOOM EDITION',
      monogram: 'E·M',
      bg: '#F2ECE4',
      accent: '#292826',
    });
    return {
      id,
      slug: id,
      name: 'Luxury Wedding',
      collection: 'Wedding',
      category: 'Wedding',
      subCategory: 'Luxury Wedding',
      style: 'Luxury',
      tagline: 'Atelier spacing, sculptural hero plates, and sovereign serif crests',
      description:
        'Flagship couture wedding album engineered for luxury studios, marrying Chantilly cream paper grounds, oversized hero plates, and restrained ornaments.',
      supportedDimensions: ['square-12x12', 'landscape-12x8', 'portrait-8x12', 'custom'],
      orientation: 'square',
      recommendedPreset: 'square-12x12',
      defaultPageCount: 48,
      defaultBackgroundColor: '#F2ECE4',
      accentColor: '#292826',
      tags: ['wedding', 'luxury', 'atelier', 'heirloom', 'monogram', 'couture'],
      isActive: true,
      isFeatured: true,
      popularity: 97,
      createdAt: '2026-02-14',
      previewImageUrl: EDITORIAL_IMAGES.wedding,
      previewPhotos: DEMO_PHOTOS_WEDDING,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          { role: 'opening', name: 'Couture Title Plate', layoutId: 'special-image-title', backgroundColor: '#F7F4EF' },
          { role: 'single-image', name: 'Full Page Couture Plate', layoutId: 'single-full-page', backgroundColor: '#FFFFFF' },
          { role: 'two-image', name: 'Stacked Duo & Matte', layoutId: 'two-stacked-matte', backgroundColor: '#FFFFFF' },
          { role: 'three-image', name: 'One Large + Two Small', layoutId: 'three-large-two-small', backgroundColor: '#F7F4EF' },
          { role: 'collage', name: 'Editorial Mosaic', layoutId: 'four-editorial-mosaic', backgroundColor: '#FFFFFF' },
          { role: 'full-bleed', name: 'Full-Bleed Statement', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Atelier Closing Crest', layoutId: 'special-closing-page', backgroundColor: '#F2ECE4' },
        ],
      }),
    };
  })(),

  // 07. FAMILY MEMORIES (Family)
  (() => {
    const id = 'family-memories';
    const cover = buildCoverCenteredMinimal({
      id,
      title: 'FAMILY MEMORIES',
      subtitle: 'OUR YEAR IN PHOTOGRAPHS · 2026',
      bg: '#F7F4EF',
    });
    return {
      id,
      slug: id,
      name: 'Family Memories',
      collection: 'Family',
      category: 'Family',
      subCategory: 'Family Memories',
      style: 'Warm Personal',
      tagline: 'Warm archival yearbooks crafted for multi-photo family storytelling',
      description:
        'Inviting, warm-toned family album featuring flexible multi-image grids, caption spaces for dates and quotes, and balanced storytelling spreads.',
      supportedDimensions: ['square-12x12', 'landscape-12x8', 'portrait-8x12', 'custom'],
      orientation: 'square',
      recommendedPreset: 'square-12x12',
      defaultPageCount: 32,
      defaultBackgroundColor: '#F7F4EF',
      accentColor: '#292826',
      tags: ['family', 'yearbook', 'warm', 'memories', 'collage'],
      isActive: true,
      isFeatured: true,
      popularity: 91,
      createdAt: '2026-02-20',
      previewImageUrl: EDITORIAL_IMAGES.family,
      previewPhotos: DEMO_PHOTOS_FAMILY,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          {
            role: 'opening',
            name: 'Family Chapter Opener',
            layoutId: 'special-chapter-opener',
            backgroundColor: '#FFFFFF',
            textOverrides: { 'ch-kicker': 'SEASON ONE', 'ch-heading': 'Home &\nWeekends' },
          },
          { role: 'single-image', name: 'Portrait With Caption', layoutId: 'special-image-caption', backgroundColor: '#F7F4EF' },
          { role: 'two-image', name: 'Two Equal Columns', layoutId: 'two-equal-columns', backgroundColor: '#FFFFFF' },
          { role: 'three-image', name: 'Editorial Collage Trio', layoutId: 'three-editorial-collage', backgroundColor: '#FFFFFF' },
          { role: 'collage', name: 'Six-Image Family Grid', layoutId: 'multi-six-grid', backgroundColor: '#F7F4EF' },
          { role: 'full-bleed', name: 'Full-Bleed Family Moment', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Closing Note', layoutId: 'special-closing-page', backgroundColor: '#F7F4EF' },
        ],
      }),
    };
  })(),

  // 08. NEWBORN STORY (Family)
  (() => {
    const id = 'newborn-story';
    const cover = buildCoverCenteredMinimal({
      id,
      title: 'NEWBORN STORY',
      subtitle: 'FIRST CHAPTER · WELCOME HOME',
      bg: '#F7F4EF',
    });
    return {
      id,
      slug: id,
      name: 'Newborn Story',
      collection: 'Family',
      category: 'Family',
      subCategory: 'Newborn Story',
      style: 'Minimalist',
      tagline: 'Soft cotton palettes and intimate portrait framing for earliest days',
      description:
        'Gentle, quiet heirloom book designed for newborn and first-year portraits with delicate ivory mattes, spacious frames, and minimal date captions.',
      supportedDimensions: ['square-12x12', 'portrait-8x12', 'custom'],
      orientation: 'square',
      recommendedPreset: 'square-12x12',
      defaultPageCount: 24,
      defaultBackgroundColor: '#F7F4EF',
      accentColor: '#A9A39B',
      tags: ['family', 'newborn', 'baby', 'soft', 'minimal', 'portrait'],
      isActive: true,
      isFeatured: false,
      popularity: 86,
      createdAt: '2026-02-26',
      previewImageUrl: EDITORIAL_IMAGES.family,
      previewPhotos: DEMO_PHOTOS_FAMILY,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          {
            role: 'opening',
            name: 'Welcome Dedication',
            layoutId: 'special-quote-page',
            backgroundColor: '#F7F4EF',
            textOverrides: { 'quote-body': 'SMALL HANDS,\nINFINITE WONDER.', 'quote-author': '— First Days at Home —' },
          },
          { role: 'single-image', name: 'Soft Portrait Frame', layoutId: 'single-portrait-frame', backgroundColor: '#F7F4EF' },
          { role: 'two-image', name: 'Stacked Duo & Matte', layoutId: 'two-stacked-matte', backgroundColor: '#FFFFFF' },
          { role: 'three-image', name: 'Three Equal Columns', layoutId: 'three-equal-columns', backgroundColor: '#FFFFFF' },
          { role: 'collage', name: 'Four-Frame Milestone Grid', layoutId: 'four-equal-grid', backgroundColor: '#F7F4EF' },
          { role: 'full-bleed', name: 'Full-Bleed Portrait', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Closing Colophon', layoutId: 'special-closing-page', backgroundColor: '#F7F4EF' },
        ],
      }),
    };
  })(),

  // 09. TRAVEL JOURNAL (Travel)
  (() => {
    const id = 'travel-journal';
    const cover = buildCoverMasthead({
      id,
      title: 'TRAVEL JOURNAL',
      subtitle: 'MEDITERRANEAN NOTES · VOL. IV',
      bg: '#F7F4EF',
    });
    return {
      id,
      slug: id,
      name: 'Travel Journal',
      collection: 'Travel',
      category: 'Travel',
      subCategory: 'Travel Journal',
      style: 'Documentary',
      tagline: 'Editorial field notes, location headers, and wide architectural plates',
      description:
        'Inspired by independent travel quarterlies, combining spacious coastal spreads, mono coordinate captions, and structured multi-image essays.',
      supportedDimensions: ['landscape-12x8', 'square-12x12', 'portrait-8x12', 'custom'],
      orientation: 'landscape',
      recommendedPreset: 'landscape-12x8',
      defaultPageCount: 36,
      defaultBackgroundColor: '#F7F4EF',
      accentColor: '#292826',
      tags: ['travel', 'journal', 'documentary', 'architecture', 'editorial'],
      isActive: true,
      isFeatured: true,
      popularity: 93,
      createdAt: '2026-03-04',
      previewImageUrl: EDITORIAL_IMAGES.travel,
      previewPhotos: DEMO_PHOTOS_TRAVEL,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          {
            role: 'opening',
            name: 'Destination Opener',
            layoutId: 'special-chapter-opener',
            backgroundColor: '#FFFFFF',
            textOverrides: { 'ch-kicker': '36.4618° N, 25.3753° E', 'ch-heading': 'Coastal\nMornings' },
          },
          { role: 'single-image', name: 'Panoramic Landscape', layoutId: 'single-landscape-frame', backgroundColor: '#F7F4EF' },
          { role: 'two-image', name: 'Asymmetrical Travel Split', layoutId: 'two-asymmetrical-split', backgroundColor: '#FFFFFF' },
          { role: 'three-image', name: 'One Large + Two Small', layoutId: 'three-large-two-small', backgroundColor: '#F7F4EF' },
          { role: 'collage', name: 'Editorial Mosaic', layoutId: 'four-editorial-mosaic', backgroundColor: '#FFFFFF' },
          { role: 'full-bleed', name: 'Full-Bleed Vista', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Journey Colophon', layoutId: 'special-closing-page', backgroundColor: '#F7F4EF' },
        ],
      }),
    };
  })(),

  // 10. VACATION MEMORIES (Travel)
  (() => {
    const id = 'vacation-memories';
    const cover = buildCoverCinematicBleed({
      id,
      title: 'VACATION MEMORIES',
      subtitle: 'SUMMER ESCAPE · AUGUST 2026',
    });
    return {
      id,
      slug: id,
      name: 'Vacation Memories',
      collection: 'Travel',
      category: 'Travel',
      subCategory: 'Vacation Memories',
      style: 'Warm Personal',
      tagline: 'Relaxed editorial photo grids with date & destination prompts',
      description:
        'Effortless multi-photo travel book designed for sun-drenched getaways, pairing generous contact sheets with relaxed location captions.',
      supportedDimensions: ['square-12x12', 'landscape-12x8', 'custom'],
      orientation: 'square',
      recommendedPreset: 'square-12x12',
      defaultPageCount: 28,
      defaultBackgroundColor: '#FFFFFF',
      accentColor: '#292826',
      tags: ['travel', 'vacation', 'summer', 'grids', 'holiday'],
      isActive: true,
      isFeatured: false,
      popularity: 85,
      createdAt: '2026-03-10',
      previewImageUrl: EDITORIAL_IMAGES.travel,
      previewPhotos: DEMO_PHOTOS_TRAVEL,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          {
            role: 'opening',
            name: 'Trip Title & Date',
            layoutId: 'special-image-title',
            backgroundColor: '#F7F4EF',
            textOverrides: { 'title-main': 'SUMMER ESCAPE', 'title-date': 'AUGUST 2026 · AMALFI COAST' },
          },
          { role: 'single-image', name: 'Postcard With Caption', layoutId: 'special-image-caption', backgroundColor: '#FFFFFF' },
          { role: 'two-image', name: 'Vertical Split Diptych', layoutId: 'two-vertical-split', backgroundColor: '#FFFFFF' },
          { role: 'three-image', name: 'Three Stacked Highlights', layoutId: 'three-stacked', backgroundColor: '#F7F4EF' },
          { role: 'collage', name: 'Eight-Image Contact Sheet', layoutId: 'multi-eight-grid', backgroundColor: '#FFFFFF' },
          { role: 'full-bleed', name: 'Full-Bleed Horizon', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Closing Postscript', layoutId: 'special-closing-page', backgroundColor: '#F7F4EF' },
        ],
      }),
    };
  })(),

  // 11. GRADUATION MEMORIES (Graduation)
  (() => {
    const id = 'graduation-memories';
    const cover = buildCoverMonogram({
      id,
      title: 'GRADUATION MEMORIES',
      subtitle: 'CLASS OF 2026 · ACADEMIC HONOURS',
      monogram: '26',
      bg: '#F7F4EF',
    });
    return {
      id,
      slug: id,
      name: 'Graduation Memories',
      collection: 'Graduation',
      category: 'Graduation',
      subCategory: 'Graduation Memories',
      style: 'Classic',
      tagline: 'Refined academic portrait monograph for milestones and commencement',
      description:
        'Modern academic keepsake uniting formal commencement portraits, friend and family group grids, and timeless serif milestone captions.',
      supportedDimensions: ['portrait-8x12', 'square-12x12', 'landscape-12x8', 'custom'],
      orientation: 'portrait',
      recommendedPreset: 'portrait-8x12',
      defaultPageCount: 28,
      defaultBackgroundColor: '#FFFFFF',
      accentColor: '#292826',
      tags: ['graduation', 'academic', 'portraits', 'milestone', 'commencement'],
      isActive: true,
      isFeatured: false,
      popularity: 84,
      createdAt: '2026-03-16',
      previewImageUrl: EDITORIAL_IMAGES.family,
      previewPhotos: DEMO_PHOTOS_FAMILY,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          {
            role: 'opening',
            name: 'Milestone Dedication',
            layoutId: 'special-chapter-opener',
            backgroundColor: '#F7F4EF',
            textOverrides: { 'ch-kicker': 'CLASS OF 2026', 'ch-heading': 'Years of\nDiscovery' },
          },
          { role: 'single-image', name: 'Commencement Portrait', layoutId: 'single-portrait-frame', backgroundColor: '#FFFFFF' },
          { role: 'two-image', name: 'Two Equal Columns', layoutId: 'two-equal-columns', backgroundColor: '#FFFFFF' },
          { role: 'three-image', name: 'Campus Trio', layoutId: 'three-equal-columns', backgroundColor: '#F7F4EF' },
          { role: 'collage', name: 'Friends & Family Grid', layoutId: 'multi-six-grid', backgroundColor: '#FFFFFF' },
          { role: 'full-bleed', name: 'Full-Bleed Celebration', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Graduation Colophon', layoutId: 'special-closing-page', backgroundColor: '#F7F4EF' },
        ],
      }),
    };
  })(),

  // 12. PHOTOGRAPHY PORTFOLIO (Portfolio)
  (() => {
    const id = 'photography-portfolio';
    const cover = buildCoverCenteredMinimal({
      id,
      title: 'PHOTOGRAPHY PORTFOLIO',
      subtitle: 'SELECTED WORKS · 2024–2026',
      bg: '#FFFFFF',
    });
    return {
      id,
      slug: id,
      name: 'Photography Portfolio',
      collection: 'Portfolio',
      category: 'Portfolio',
      subCategory: 'Photography Portfolio',
      style: 'Minimalist',
      tagline: 'Museum exhibition monograph for studio lookbooks and client reviews',
      description:
        'Uninterrupted exhibition-grade white walls, disciplined margins, and crisp monospaced plate notes built for commercial and fine-art photographers.',
      supportedDimensions: ['landscape-12x8', 'square-12x12', 'portrait-8x12', 'custom'],
      orientation: 'landscape',
      recommendedPreset: 'landscape-12x8',
      defaultPageCount: 24,
      defaultBackgroundColor: '#FFFFFF',
      accentColor: '#292826',
      tags: ['portfolio', 'exhibition', 'lookbook', 'studio', 'minimal'],
      isActive: true,
      isFeatured: true,
      popularity: 94,
      createdAt: '2026-03-22',
      previewImageUrl: EDITORIAL_IMAGES.portfolio,
      previewPhotos: DEMO_PHOTOS_PORTFOLIO,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          {
            role: 'opening',
            name: 'Artist Statement',
            layoutId: 'special-quote-page',
            backgroundColor: '#FFFFFF',
            textOverrides: { 'quote-body': 'LIGHT, FORM, AND\nSILENCE IN PRINT.', 'quote-author': '— Studio Archive —' },
          },
          { role: 'single-image', name: 'Exhibition Solo Plate', layoutId: 'single-centered', backgroundColor: '#FFFFFF' },
          { role: 'two-image', name: 'Vertical Diptych Study', layoutId: 'two-vertical-split', backgroundColor: '#FFFFFF' },
          { role: 'three-image', name: 'One Large + Two Studies', layoutId: 'three-large-two-small', backgroundColor: '#F7F4EF' },
          { role: 'collage', name: 'Series Quartet', layoutId: 'four-asymmetrical-composition', backgroundColor: '#FFFFFF' },
          { role: 'full-bleed', name: 'Full-Bleed Signature Plate', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Studio Index Colophon', layoutId: 'special-closing-page', backgroundColor: '#FFFFFF' },
        ],
      }),
    };
  })(),

  // 13. DESTINATION WEDDING (Wedding — Bonus Editorial Edition)
  (() => {
    const id = 'destination-wedding';
    const cover = buildCoverCinematicBleed({
      id,
      title: 'DESTINATION WEDDING',
      subtitle: 'LAKE COMO · THREE DAYS IN LIGHT',
    });
    return {
      id,
      slug: id,
      name: 'Destination Wedding',
      collection: 'Wedding',
      category: 'Wedding',
      subCategory: 'Destination Wedding',
      style: 'Modern Editorial',
      tagline: 'Multi-day destination celebration book blending travel scenery and vows',
      description:
        'Unites architectural location spreads, welcome dinner collages, and sunlit portrait diptychs for multi-day destination weddings.',
      supportedDimensions: ['landscape-12x8', 'square-12x12', 'portrait-8x12', 'custom'],
      orientation: 'landscape',
      recommendedPreset: 'landscape-12x8',
      defaultPageCount: 44,
      defaultBackgroundColor: '#F7F4EF',
      accentColor: '#292826',
      tags: ['wedding', 'destination', 'italy', 'travel', 'editorial'],
      isActive: true,
      isFeatured: false,
      popularity: 89,
      createdAt: '2026-03-28',
      previewImageUrl: EDITORIAL_IMAGES.travel,
      previewPhotos: DEMO_PHOTOS_TRAVEL,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          {
            role: 'opening',
            name: 'Arrival Chapter Opener',
            layoutId: 'special-chapter-opener',
            backgroundColor: '#F7F4EF',
            textOverrides: { 'ch-kicker': 'DAY ONE · WELCOME', 'ch-heading': 'Arrival by\nthe Coast' },
          },
          { role: 'single-image', name: 'Venue Panorama', layoutId: 'single-landscape-frame', backgroundColor: '#FFFFFF' },
          { role: 'two-image', name: 'Asymmetrical Split', layoutId: 'two-asymmetrical-split', backgroundColor: '#F7F4EF' },
          { role: 'three-image', name: 'Ceremony Triptych', layoutId: 'three-equal-columns', backgroundColor: '#FFFFFF' },
          { role: 'collage', name: 'Magazine Reception Collage', layoutId: 'multi-magazine-collage', backgroundColor: '#FFFFFF' },
          { role: 'full-bleed', name: 'Sunset Full-Bleed Spread', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Destination Colophon', layoutId: 'special-closing-page', backgroundColor: '#F7F4EF' },
        ],
      }),
    };
  })(),

  // 14. EDITORIAL COLLECTION (Portfolio — Bonus Studio Lookbook)
  (() => {
    const id = 'editorial-collection';
    const cover = buildCoverMasthead({
      id,
      title: 'EDITORIAL COLLECTION',
      subtitle: 'COMMISSIONED MONOGRAPH · SERIES II',
      bg: '#F7F4EF',
    });
    return {
      id,
      slug: id,
      name: 'Editorial Collection',
      collection: 'Portfolio',
      category: 'Portfolio',
      subCategory: 'Editorial Collection',
      style: 'Modern Editorial',
      tagline: 'Sculptural vertical lookbook tailored for commissions and print editions',
      description:
        'Portrait-oriented monograph built for architectural, fashion, and still-life photography commissions with generous margin notes.',
      supportedDimensions: ['portrait-8x12', 'square-12x12', 'custom'],
      orientation: 'portrait',
      recommendedPreset: 'portrait-8x12',
      defaultPageCount: 28,
      defaultBackgroundColor: '#F7F4EF',
      accentColor: '#292826',
      tags: ['portfolio', 'editorial', 'lookbook', 'still life', 'portrait'],
      isActive: true,
      isFeatured: false,
      popularity: 87,
      createdAt: '2026-04-02',
      previewImageUrl: EDITORIAL_IMAGES.portfolio,
      previewPhotos: DEMO_PHOTOS_PORTFOLIO,
      coverDesign: cover,
      pages: makeTemplatePages({
        templateId: id,
        cover,
        sequence: [
          { role: 'opening', name: 'Commission Introduction', layoutId: 'special-chapter-opener', backgroundColor: '#FFFFFF' },
          { role: 'single-image', name: 'Offset Study Plate', layoutId: 'single-offset', backgroundColor: '#F7F4EF' },
          { role: 'two-image', name: 'Horizontal Split', layoutId: 'two-horizontal-split', backgroundColor: '#FFFFFF' },
          { role: 'three-image', name: 'Editorial Collage Trio', layoutId: 'three-editorial-collage', backgroundColor: '#FFFFFF' },
          { role: 'collage', name: 'Hero + Three Details', layoutId: 'four-one-large-three-small', backgroundColor: '#F7F4EF' },
          { role: 'full-bleed', name: 'Full-Bleed Key Plate', layoutId: 'special-full-bleed' },
          { role: 'closing', name: 'Edition Colophon', layoutId: 'special-closing-page', backgroundColor: '#F7F4EF' },
        ],
      }),
    };
  })(),
];

export const EDITORIAL_TEMPLATES: EditorialTemplate[] = RAW_TEMPLATES;

/** Backward-compatible legacy Phase 1 template IDs mapped to Phase 3 starter templates */
const LEGACY_ID_ALIASES: Record<string, string> = {
  'wedding-minimalist-editorial': 'the-minimalist',
  'wedding-luxury-romance': 'fine-art-romance',
  'wedding-classic-wedding': 'classic-elegance',
  'wedding-fine-art': 'fine-art-romance',
  'wedding-modern-magazine': 'modern-editorial',
  'wedding-cinematic-storytelling': 'cinematic-story',
  'family-newborn': 'newborn-story',
  'family-anniversary': 'family-memories',
  'travel-vacation-memories': 'vacation-memories',
  'travel-city-explorer': 'travel-journal',
  'portfolio-photography': 'photography-portfolio',
  'portfolio-editorial-collection': 'editorial-collection',
};

export function getEditorialTemplateById(id: string | undefined): EditorialTemplate | undefined {
  if (!id) return undefined;
  const resolved = LEGACY_ID_ALIASES[id] ?? id;
  return EDITORIAL_TEMPLATES.find((t) => t.id === resolved || t.slug === resolved);
}
