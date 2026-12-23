import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNormalizedProjectPayload,
  isValidDocumentId,
  isValidHexColor,
  validateAlbumWizardDraft,
  type AlbumWizardDraft,
} from './validation';
import { buildInitialPagesForProject, TEMPLATE_CATALOG } from '../data/templates';
import { createDimensionsFromPreset } from './albumGeometry';

const validDraft: AlbumWizardDraft = {
  title: 'Amina & Daniel — Kyoto',
  category: 'Wedding',
  preset: 'square-12x12',
  widthIn: 12,
  heightIn: 12,
  unit: 'in',
  bleedIn: 0.125,
  safeMarginIn: 0.375,
  targetDpi: 300,
  pageCount: 24,
  designMethod: 'template',
  templateId: 'wedding-minimalist-editorial',
};

test('validateAlbumWizardDraft accepts valid input and rejects invalid fields', () => {
  assert.equal(validateAlbumWizardDraft(validDraft).valid, true);

  const emptyTitle = validateAlbumWizardDraft({ ...validDraft, title: '   ' });
  assert.equal(emptyTitle.valid, false);
  assert.ok(emptyTitle.errors.title);

  const oddPages = validateAlbumWizardDraft({ ...validDraft, pageCount: 25 });
  assert.equal(oddPages.valid, false);
  assert.ok(oddPages.errors.pageCount);

  const oversizedDim = validateAlbumWizardDraft({ ...validDraft, widthIn: 32 });
  assert.equal(oversizedDim.valid, false);
  assert.ok(oversizedDim.errors.widthIn);

  const missingTemplate = validateAlbumWizardDraft({ ...validDraft, templateId: '' });
  assert.equal(missingTemplate.valid, false);
  assert.ok(missingTemplate.errors.templateId);
});

test('blueprint primitive validators match security rule constraints', () => {
  assert.equal(isValidDocumentId('alb_12345_abc-XYZ'), true);
  assert.equal(isValidDocumentId('invalid/id with spaces'), false);
  assert.equal(isValidHexColor('#F7F4EF'), true);
  assert.equal(isValidHexColor('rgb(0,0,0)'), false);
});

test('buildNormalizedProjectPayload computes orientation and trims title', () => {
  const payload = buildNormalizedProjectPayload(
    { ...validDraft, title: '  Summer in Lisbon  ', preset: 'custom', widthIn: 14, heightIn: 10 },
    'user_123'
  );
  assert.equal(payload.title, 'Summer in Lisbon');
  assert.equal(payload.dimensions.orientation, 'landscape');
  assert.equal(payload.ownerId, 'user_123');
});

test('template catalog contains all 14 structured templates and generates unique editable objects', () => {
  assert.equal(TEMPLATE_CATALOG.length, 14);
  const dims = createDimensionsFromPreset('square-12x12');
  const pages = buildInitialPagesForProject({
    projectId: 'alb_test',
    ownerId: 'user_1',
    dimensions: dims,
    pageCount: 12,
    designMethod: 'template',
    templateId: 'wedding-minimalist-editorial',
    albumTitle: 'Nadia & Faris',
  });

  assert.equal(pages.length, 12);
  assert.equal(pages[0].type, 'cover');
  assert.equal(pages[pages.length - 1].type, 'backCover');

  const allIds = new Set<string>();
  for (const page of pages) {
    for (const obj of page.objects) {
      assert.equal(allIds.has(obj.id), false, `Duplicate object ID: ${obj.id}`);
      allIds.add(obj.id);
      const maxX = obj.coordUnit === 'pt' ? dims.widthIn * 72 : dims.widthIn;
      const maxY = obj.coordUnit === 'pt' ? dims.heightIn * 72 : dims.heightIn;
      assert.ok(obj.x >= 0 && obj.x <= maxX, `x out of bounds: ${obj.x}`);
      assert.ok(obj.y >= 0 && obj.y <= maxY, `y out of bounds: ${obj.y}`);
    }
  }
});
