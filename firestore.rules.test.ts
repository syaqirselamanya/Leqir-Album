import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isValidDocumentId, isValidHexColor, validateAlbumWizardDraft } from './src/utils/validation';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('firestore.rules exists and enforces all Eight Pillars and Dirty Dozen defenses', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
    firestore: Record<string, unknown>;
  };

  // Pillar 0: rules_version = 2 and global default-deny catch-all first
  assert.ok(rules.includes("rules_version = '2';"));
  assert.ok(rules.includes('match /{document=**}'));
  assert.ok(rules.includes('allow read, write: if false;'));

  // Pillar 1: Master Gate get() parent lookup for pages subcollection
  assert.ok(rules.includes('get(/databases/$(database)/documents/projects/$(projectId))'));

  // Pillar 2 & 3: Standalone validation helpers and isValidId path variable guard
  assert.ok(rules.includes('function isValidId(id)'));
  assert.ok(rules.includes('function isValidUserProfile(data)'));
  assert.ok(rules.includes('function isValidAlbumProject(data)'));
  assert.ok(rules.includes('function isValidAlbumPage(data)'));
  assert.ok(rules.includes('function isValidCustomTemplate(data)'));
  assert.ok(rules.includes('function isValidMediaAsset(data)'));
  assert.ok(rules.includes('function isValidMediaFolder(data)'));
  assert.ok(rules.includes('function isValidMediaCollection(data)'));
  assert.ok(rules.includes('incoming().storagePath == existing().storagePath'));
  assert.ok(rules.includes('function isValidExportJob(data)'));
  assert.ok(rules.includes('fileSizeBytes'));
  assert.ok(rules.includes('bleedMm'));
  assert.ok(rules.includes('function isValidAppSettings(data)'));

  // Pillar 4 & 5: Action-based affectedKeys().hasOnly() & array bounding
  assert.ok(rules.includes('affectedKeys().hasOnly('));
  assert.ok(rules.includes('data.objects.size() <= 60'));
  assert.ok(rules.includes('data.tags.size() <= 30'));

  // Pillar 6: PII isolation & verified admin email anti-spoofing
  assert.ok(rules.includes('request.auth.token.email_verified == true'));
  assert.ok(!rules.includes('allow read: if isSignedIn();'));
  assert.ok(!rules.includes('allow list: if isSignedIn();'));

  // Pillar 7 & 8: Temporal integrity (request.time) and query enforcer on list
  assert.ok(rules.includes('incoming().createdAt == request.time'));
  assert.ok(rules.includes('incoming().updatedAt == request.time'));
  assert.ok(rules.includes('resource.data.ownerId == request.auth.uid'));

  // Terminal state lock
  assert.ok(rules.includes("existing().status != 'archived'"));

  // Every blueprint collection has a corresponding match block
  for (const collectionKey of Object.keys(blueprint.firestore)) {
    const segment = collectionKey.split('/').filter(Boolean)[0];
    assert.ok(
      rules.includes(`match /${segment}/`),
      `Missing match block for blueprint collection: /${segment}/`
    );
  }
});

test('client-side blueprint guards reject Dirty Dozen malformed IDs, colors, and oversized payloads', () => {
  // Dirty Dozen #6: ID Poisoning
  assert.equal(isValidDocumentId('bad..id$with$1kb'), false);
  assert.equal(isValidDocumentId('a'.repeat(129)), false);

  // Invalid color injection
  assert.equal(isValidHexColor('javascript:alert(1)'), false);

  // Dirty Dozen #10: Oversized title & dimensions
  const res = validateAlbumWizardDraft({
    title: 'X'.repeat(121),
    category: 'Wedding',
    preset: 'custom',
    widthIn: 50,
    heightIn: 50,
    unit: 'in',
    bleedIn: 2,
    safeMarginIn: 3,
    targetDpi: 300,
    pageCount: 250,
    designMethod: 'blank',
    templateId: '',
  });
  assert.equal(res.valid, false);
  assert.ok(res.errors.title);
  assert.ok(res.errors.widthIn);
  assert.ok(res.errors.pageCount);
});
