import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EDITORIAL_TEMPLATES,
  TEMPLATE_CATEGORY_SUBCOLLECTIONS,
  getEditorialTemplateById,
} from './templateCatalog';
import {
  LAYOUT_PRESETS,
  getLayoutPresetById,
} from './layoutPresets';
import {
  assessTemplateCompatibility,
  extractPersonalTemplateFromPages,
  filterAndSortTemplates,
  layoutPresetToTemplatePage,
  materializeLayoutToCanvasObjects,
  materializeTemplateToProjectPages,
  parsePersonalTemplatePayload,
} from './templateEngine';
import { buildInitialPagesForProject } from '../../data/templates';
import { EDITORIAL_TEXT_PRESETS } from '../editor/objectFactory';
import type { AlbumDimensions, ImageCanvasObject, TextCanvasObject } from '../../types/album';

const SQUARE_12: AlbumDimensions = {
  preset: 'square-12x12',
  widthIn: 12,
  heightIn: 12,
  unit: 'in',
  orientation: 'square',
  bleedIn: 0.125,
  safeMarginIn: 0.5,
  targetDpi: 300,
};

const LANDSCAPE_12x8: AlbumDimensions = {
  preset: 'landscape-12x8',
  widthIn: 12,
  heightIn: 8,
  unit: 'in',
  orientation: 'landscape',
  bleedIn: 0.125,
  safeMarginIn: 0.5,
  targetDpi: 300,
};

const PORTRAIT_8x12: AlbumDimensions = {
  preset: 'portrait-8x12',
  widthIn: 8,
  heightIn: 12,
  unit: 'in',
  orientation: 'portrait',
  bleedIn: 0.125,
  safeMarginIn: 0.5,
  targetDpi: 300,
};

const CUSTOM_14x9: AlbumDimensions = {
  preset: 'custom',
  widthIn: 14,
  heightIn: 9,
  unit: 'in',
  orientation: 'landscape',
  bleedIn: 0.125,
  safeMarginIn: 0.5,
  targetDpi: 300,
};

test('Starter catalog ships 14 structured editorial templates across all 5 collections', () => {
  assert.equal(EDITORIAL_TEMPLATES.length, 14);

  const byCollection = EDITORIAL_TEMPLATES.reduce<Record<string, number>>((acc, t) => {
    acc[t.collection] = (acc[t.collection] ?? 0) + 1;
    return acc;
  }, {});

  assert.equal(byCollection.Wedding, 7);
  assert.equal(byCollection.Family, 2);
  assert.equal(byCollection.Travel, 2);
  assert.equal(byCollection.Graduation, 1);
  assert.equal(byCollection.Portfolio, 2);

  assert.ok(TEMPLATE_CATEGORY_SUBCOLLECTIONS.Wedding.length >= 7);

  for (const tpl of EDITORIAL_TEMPLATES) {
    assert.ok(tpl.name.length > 0);
    assert.ok(tpl.coverDesign.elements.length >= 2, `${tpl.id} cover must have editable elements`);
    assert.equal(tpl.pages.length, 8, `${tpl.id} must define 8 distinct pages`);

    const roles = new Set(tpl.pages.map((p) => p.role));
    for (const requiredRole of [
      'cover',
      'opening',
      'single-image',
      'two-image',
      'three-image',
      'collage',
      'full-bleed',
      'closing',
    ] as const) {
      assert.ok(roles.has(requiredRole), `${tpl.id} missing role ${requiredRole}`);
    }

    // Ensure every page uses structured editable blueprints (no flattened image-only pages)
    for (const pg of tpl.pages) {
      assert.ok(pg.elements.length > 0, `${tpl.id} page ${pg.pageId} has no elements`);
      for (const el of pg.elements) {
        assert.ok(el.nw > 0 && el.nh > 0, `${tpl.id}/${pg.pageId}/${el.id} invalid normalized size`);
      }
    }
  }
});

test('Legacy Phase 1 template IDs resolve cleanly via getEditorialTemplateById', () => {
  assert.equal(getEditorialTemplateById('wedding-classic-wedding')?.id, 'classic-elegance');
  assert.equal(getEditorialTemplateById('wedding-luxury-romance')?.id, 'fine-art-romance');
  assert.equal(getEditorialTemplateById('nonexistent-id'), undefined);
});

test('Layout preset library exposes 27 presets across all 6 required groups', () => {
  assert.equal(LAYOUT_PRESETS.length, 27);

  const counts = LAYOUT_PRESETS.reduce<Record<string, number>>((acc, p) => {
    acc[p.group] = (acc[p.group] ?? 0) + 1;
    return acc;
  }, {});

  assert.equal(counts['single-image'], 5);
  assert.equal(counts['two-image'], 5);
  assert.equal(counts['three-image'], 4);
  assert.equal(counts['four-image'], 4);
  assert.equal(counts['multi-image'], 3);
  assert.equal(counts['special'], 6);

  const singleFull = getLayoutPresetById('single-full-page');
  assert.ok(singleFull);
  const pageDef = layoutPresetToTemplatePage(singleFull, 3);
  assert.equal(pageDef.pageNumber, 3);
  assert.equal(pageDef.role, 'single-image');
});

test('Editorial text presets include all 7 Section 9 presets', () => {
  const ids = new Set(EDITORIAL_TEXT_PRESETS.map((p) => p.id));
  for (const required of [
    'editorial-title',
    'elegant-serif',
    'chapter-heading',
    'minimal-subtitle',
    'modern-caption',
    'body-text',
    'date-label',
  ]) {
    assert.ok(ids.has(required), `Missing typography preset ${required}`);
  }
});

test('filterAndSortTemplates filters by category, search, favourites, and sorts properly', () => {
  const baseFilters = {
    category: 'All' as const,
    subCategory: 'All',
    style: 'All' as const,
    orientation: 'all' as const,
    dimensionPreset: 'all' as const,
    pageRange: 'all' as const,
    searchQuery: '',
    favouritesOnly: false,
    favouriteIds: ['fine-art-romance', 'travel-journal'],
    sortBy: 'popular' as const,
  };

  assert.equal(filterAndSortTemplates(EDITORIAL_TEMPLATES, baseFilters).length, 14);

  const weddingOnly = filterAndSortTemplates(EDITORIAL_TEMPLATES, {
    ...baseFilters,
    category: 'Wedding',
  });
  assert.equal(weddingOnly.length, 7);

  const favsOnly = filterAndSortTemplates(EDITORIAL_TEMPLATES, {
    ...baseFilters,
    favouritesOnly: true,
  });
  assert.equal(favsOnly.length, 2);

  const searchRes = filterAndSortTemplates(EDITORIAL_TEMPLATES, {
    ...baseFilters,
    searchQuery: 'fine art',
  });
  assert.ok(searchRes.some((t) => t.id === 'fine-art-romance'));

  const alpha = filterAndSortTemplates(EDITORIAL_TEMPLATES, {
    ...baseFilters,
    sortBy: 'alphabetical',
  });
  for (let i = 1; i < alpha.length; i += 1) {
    assert.ok(alpha[i - 1].name.localeCompare(alpha[i].name) <= 0);
  }
});

test('assessTemplateCompatibility handles exact, adapted, and review-recommended orientations', () => {
  assert.equal(assessTemplateCompatibility('square', SQUARE_12).status, 'exact');
  assert.equal(assessTemplateCompatibility('landscape', LANDSCAPE_12x8).status, 'exact');
  assert.equal(assessTemplateCompatibility('portrait', PORTRAIT_8x12).status, 'exact');

  const sqToLand = assessTemplateCompatibility('square', LANDSCAPE_12x8);
  assert.equal(sqToLand.status, 'review-recommended');

  const sqToPortrait = assessTemplateCompatibility('square', PORTRAIT_8x12);
  assert.equal(sqToPortrait.status, 'adapted');

  const landToCustom = assessTemplateCompatibility('landscape', CUSTOM_14x9);
  assert.equal(landToCustom.status, 'exact');
});

test('materializeTemplateToProjectPages creates unique canonical pt objects and injects cover title', () => {
  const tpl = getEditorialTemplateById('fine-art-romance')!;
  const pages = materializeTemplateToProjectPages({
    template: tpl,
    projectId: 'proj-test-1',
    ownerId: 'user-1',
    dimensions: SQUARE_12,
    pageCount: 12,
    albumTitle: 'Sofia & Daniel',
    includeSamplePhotos: true,
  });

  assert.equal(pages.length, 12);
  assert.equal(pages[0].type, 'cover');
  assert.equal(pages[11].type, 'backCover');

  const coverTitle = pages[0].objects.find(
    (o): o is TextCanvasObject => o.type === 'text' && o.content.includes('SOFIA & DANIEL')
  );
  assert.ok(coverTitle, 'Cover title should adopt uppercase album title');

  const allIds = new Set<string>();
  for (const page of pages) {
    for (const obj of page.objects) {
      assert.equal(obj.coordUnit, 'pt');
      assert.ok(!allIds.has(obj.id), `Duplicate object ID ${obj.id}`);
      allIds.add(obj.id);
    }
  }
});

test('materializeLayoutToCanvasObjects preserves user photos and captions during layout switch', () => {
  const twoImg = getLayoutPresetById('two-equal-columns')!;
  const threeImg = getLayoutPresetById('three-editorial-collage')!;

  const initialObjs = materializeLayoutToCanvasObjects({
    elements: twoImg.elements,
    dimensions: LANDSCAPE_12x8,
    pageNumber: 2,
  });

  // Simulate user placing two custom photographs & editing caption
  let imgIdx = 0;
  const populated = initialObjs.map((o) => {
    if (o.type === 'image') {
      imgIdx += 1;
      return {
        ...o,
        src: `https://example.com/photo-${imgIdx}.jpg`,
        assetId: `asset-${imgIdx}`,
      };
    }
    if (o.type === 'text') {
      return { ...o, content: 'Custom Wedding Memory' };
    }
    return o;
  });

  const reflowed = materializeLayoutToCanvasObjects({
    elements: threeImg.elements,
    dimensions: LANDSCAPE_12x8,
    pageNumber: 2,
    preserveFromObjects: populated,
  });

  const reflowedImgs = reflowed.filter((o): o is ImageCanvasObject => o.type === 'image');
  assert.equal(reflowedImgs.length, 3);
  assert.equal(reflowedImgs[0].src, 'https://example.com/photo-1.jpg');
  assert.equal(reflowedImgs[1].src, 'https://example.com/photo-2.jpg');
  assert.equal(reflowedImgs[2].src, null);

  const reflowedTxt = reflowed.find((o): o is TextCanvasObject => o.type === 'text');
  assert.equal(reflowedTxt?.content, 'Custom Wedding Memory');
});

test('Personal template extraction and JSON round-trip strips private photo URLs cleanly', () => {
  const tpl = getEditorialTemplateById('classic-elegance')!;
  const pages = materializeTemplateToProjectPages({
    template: tpl,
    projectId: 'proj-2',
    ownerId: 'user-1',
    dimensions: PORTRAIT_8x12,
    pageCount: 8,
    albumTitle: 'Heritage Portrait',
    includeSamplePhotos: true,
  });

  const payload = extractPersonalTemplateFromPages(pages.slice(0, 2), PORTRAIT_8x12, 'spread');
  const serialized = JSON.stringify(payload);
  const parsed = parsePersonalTemplatePayload(serialized);

  assert.ok(parsed);
  assert.equal(parsed.scope, 'spread');
  assert.equal(parsed.pages.length, 2);
  assert.equal(parsed.sourceOrientation, 'portrait');

  // Re-build a new project using the personal template payload
  const rebuilt = buildInitialPagesForProject({
    projectId: 'proj-3',
    ownerId: 'user-2',
    dimensions: SQUARE_12,
    pageCount: 6,
    designMethod: 'template',
    templateId: 'personal-1',
    albumTitle: 'Rebuilt Personal Album',
    personalTemplate: parsed,
  });

  assert.equal(rebuilt.length, 6);
  const rebuiltImages = rebuilt
    .flatMap((p) => p.objects)
    .filter((o): o is ImageCanvasObject => o.type === 'image');
  assert.ok(rebuiltImages.length > 0);
  // Private sample URLs should not leak into new personal template projects
  assert.ok(rebuiltImages.every((img) => img.src === null));
});
