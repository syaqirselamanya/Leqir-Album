import {
  ALBUM_CATEGORIES,
  BLUEPRINT_LIMITS,
  type AlbumCategory,
  type AlbumDimensionPreset,
  type DesignMethod,
  type MeasurementUnit,
} from '../types/album';
import { inferOrientation } from './albumGeometry';

export interface AlbumWizardDraft {
  title: string;
  category: AlbumCategory;
  preset: AlbumDimensionPreset;
  widthIn: number;
  heightIn: number;
  unit: MeasurementUnit;
  bleedIn: number;
  safeMarginIn: number;
  targetDpi: number;
  pageCount: number;
  designMethod: DesignMethod;
  templateId: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function isValidDocumentId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= BLUEPRINT_LIMITS.ID_MAX_LENGTH &&
    BLUEPRINT_LIMITS.ID_PATTERN.test(id)
  );
}

export function isValidHexColor(color: string): boolean {
  return typeof color === 'string' && BLUEPRINT_LIMITS.HEX_COLOR_PATTERN.test(color);
}

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function validateAlbumWizardDraft(draft: AlbumWizardDraft): ValidationResult {
  const errors: Record<string, string> = {};
  const trimmedTitle = draft.title.trim();

  if (trimmedTitle.length < BLUEPRINT_LIMITS.TITLE_MIN_LENGTH) {
    errors.title = 'Please enter an album title.';
  } else if (trimmedTitle.length > BLUEPRINT_LIMITS.TITLE_MAX_LENGTH) {
    errors.title = `Album title cannot exceed ${BLUEPRINT_LIMITS.TITLE_MAX_LENGTH} characters.`;
  }

  if (!ALBUM_CATEGORIES.includes(draft.category)) {
    errors.category = 'Please choose a valid album category.';
  }

  if (
    !Number.isFinite(draft.widthIn) ||
    draft.widthIn < BLUEPRINT_LIMITS.MIN_DIMENSION_IN ||
    draft.widthIn > BLUEPRINT_LIMITS.MAX_DIMENSION_IN
  ) {
    errors.widthIn = `Width must be between ${BLUEPRINT_LIMITS.MIN_DIMENSION_IN} and ${BLUEPRINT_LIMITS.MAX_DIMENSION_IN} inches.`;
  }

  if (
    !Number.isFinite(draft.heightIn) ||
    draft.heightIn < BLUEPRINT_LIMITS.MIN_DIMENSION_IN ||
    draft.heightIn > BLUEPRINT_LIMITS.MAX_DIMENSION_IN
  ) {
    errors.heightIn = `Height must be between ${BLUEPRINT_LIMITS.MIN_DIMENSION_IN} and ${BLUEPRINT_LIMITS.MAX_DIMENSION_IN} inches.`;
  }

  if (
    !Number.isInteger(draft.pageCount) ||
    draft.pageCount < BLUEPRINT_LIMITS.MIN_PAGE_COUNT ||
    draft.pageCount > BLUEPRINT_LIMITS.MAX_PAGE_COUNT
  ) {
    errors.pageCount = `Page count must be an even whole number between ${BLUEPRINT_LIMITS.MIN_PAGE_COUNT} and ${BLUEPRINT_LIMITS.MAX_PAGE_COUNT}.`;
  } else if (draft.pageCount % 2 !== 0) {
    errors.pageCount = 'Album page count must be an even number to form proper spreads.';
  }

  if (
    !Number.isFinite(draft.bleedIn) ||
    draft.bleedIn < BLUEPRINT_LIMITS.MIN_BLEED_IN ||
    draft.bleedIn > BLUEPRINT_LIMITS.MAX_BLEED_IN
  ) {
    errors.bleedIn = `Bleed must be between ${BLUEPRINT_LIMITS.MIN_BLEED_IN} and ${BLUEPRINT_LIMITS.MAX_BLEED_IN} inches.`;
  }

  if (
    !Number.isFinite(draft.safeMarginIn) ||
    draft.safeMarginIn < BLUEPRINT_LIMITS.MIN_SAFE_MARGIN_IN ||
    draft.safeMarginIn > BLUEPRINT_LIMITS.MAX_SAFE_MARGIN_IN
  ) {
    errors.safeMarginIn = `Safe margin must be between ${BLUEPRINT_LIMITS.MIN_SAFE_MARGIN_IN} and ${BLUEPRINT_LIMITS.MAX_SAFE_MARGIN_IN} inches.`;
  }

  if (draft.designMethod === 'template' && !draft.templateId) {
    errors.templateId = 'Select a template before continuing, or choose Start From Blank.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function buildNormalizedProjectPayload(draft: AlbumWizardDraft, ownerId: string) {
  const widthIn = Math.round(draft.widthIn * 100) / 100;
  const heightIn = Math.round(draft.heightIn * 100) / 100;

  return {
    ownerId,
    title: sanitizeText(draft.title, BLUEPRINT_LIMITS.TITLE_MAX_LENGTH),
    category: draft.category,
    dimensions: {
      preset: draft.preset,
      widthIn,
      heightIn,
      orientation: inferOrientation(widthIn, heightIn),
      unit: draft.unit,
      bleedIn: Math.round(draft.bleedIn * 1000) / 1000,
      safeMarginIn: Math.round(draft.safeMarginIn * 1000) / 1000,
      targetDpi: Math.min(BLUEPRINT_LIMITS.MAX_DPI, Math.max(BLUEPRINT_LIMITS.MIN_DPI, Math.round(draft.targetDpi))),
    },
    designMethod: draft.designMethod,
    templateId: draft.designMethod === 'template' ? sanitizeText(draft.templateId, BLUEPRINT_LIMITS.TEMPLATE_ID_MAX_LENGTH) : '',
    pageCount: draft.pageCount,
    status: 'draft' as const,
    coverBackgroundColor: '#F7F4EF',
    coverThumbnailUrl: '',
    isSample: false,
  };
}
