import type { AlbumOrientation } from './album';
import type { LayoutPresetDefinition } from './template';

export type AiAssistantTab =
  | 'overview'
  | 'selection'
  | 'auto-arrange'
  | 'layouts'
  | 'storytelling'
  | 'captions'
  | 'history';

export type AiAlbumStyle =
  | 'Minimalist'
  | 'Editorial'
  | 'Luxury'
  | 'Documentary'
  | 'Classic'
  | 'Modern'
  | 'Creative';

export const AI_ALBUM_STYLES: AiAlbumStyle[] = [
  'Minimalist',
  'Editorial',
  'Luxury',
  'Documentary',
  'Classic',
  'Modern',
  'Creative',
];

export type AiCaptionTarget =
  | 'album-title'
  | 'chapter-title'
  | 'page-title'
  | 'image-caption'
  | 'short-description';

export const AI_CAPTION_TARGETS: Array<{ id: AiCaptionTarget; label: string }> = [
  { id: 'album-title', label: 'Album Title' },
  { id: 'chapter-title', label: 'Chapter Title' },
  { id: 'page-title', label: 'Page Title' },
  { id: 'image-caption', label: 'Image Caption' },
  { id: 'short-description', label: 'Short Descriptive Text' },
];

export type AiWritingStyle =
  | 'Minimal'
  | 'Elegant'
  | 'Emotional'
  | 'Editorial'
  | 'Documentary'
  | 'Professional';

export const AI_WRITING_STYLES: AiWritingStyle[] = [
  'Minimal',
  'Elegant',
  'Emotional',
  'Editorial',
  'Documentary',
  'Professional',
];

export type AiLanguage = 'en' | 'ms';

export interface AiServiceStatus {
  configured: boolean;
  model: string;
  capabilities: string[];
  checkedAt?: string;
  error?: string;
}

export interface AlbumPhotoSummary {
  assetId: string;
  fileName: string;
  src: string;
  thumbnailUrl: string;
  widthPx: number;
  heightPx: number;
  aspectRatio: number;
  orientation: AlbumOrientation;
  capturedAt: string | null;
  tags: string[];
  isFavorite: boolean;
  isUsedInAlbum: boolean;
  duplicateGroupId: string | null;
  duplicateKind: 'exact' | 'similar' | null;
  resolutionTier: 'excellent' | 'good' | 'low';
  cacheKey: string;
}

export interface AlbumContextSnapshot {
  projectId: string;
  title: string;
  category: string;
  dimensionsLabel: string;
  orientation: AlbumOrientation;
  widthPt: number;
  heightPt: number;
  bleedIn: number;
  safeMarginIn: number;
  targetDpi: number;
  pageCount: number;
  templateId: string | null;
  activePageId: string | null;
  activePageName: string;
  activePageNumber: number;
  activePageImageCount: number;
  activePageImageOrientations: AlbumOrientation[];
  activePageImageAspectRatios: number[];
  selectedTextObjectId: string | null;
  selectedTextContent: string;
  libraryPhotos: AlbumPhotoSummary[];
  portraitCount: number;
  landscapeCount: number;
  squareCount: number;
  duplicateClusterCount: number;
  lowResCount: number;
  reliableDateCount: number;
}

export type PhotoReviewDecision = 'pending' | 'accepted' | 'rejected';

export interface PhotoAnalysisResult {
  assetId: string;
  qualityAssessment: 'sharp' | 'soft' | 'blurry' | 'low-resolution';
  qualityScore: number;
  isHeroCandidate: boolean;
  heroScore: number;
  visualCategory: string;
  suggestedChapter: string;
  visualGroupId: string;
  recommendation: 'hero' | 'recommended' | 'alternate-similar' | 'review-quality';
  visualSummary: string;
  rationale: string;
  analyzedAt: string;
  source: 'gemini-vision' | 'gemini-metadata';
}

export interface AutoArrangeProposedPage {
  id: string;
  pageTitle: string;
  chapterLabel: string;
  presetId: string;
  presetName: string;
  assetIds: string[];
  aspectFitScore: number;
  rationale: string;
  warnings: string[];
}

export interface AutoArrangeProposal {
  id: string;
  style: AiAlbumStyle;
  imagesPerPage: 'auto' | 1 | 2 | 3 | 4;
  createdAt: string;
  source: 'gemini' | 'deterministic-fallback';
  model?: string;
  editorialSummary: string;
  pacingNotes: string;
  pages: AutoArrangeProposedPage[];
  totalImagesPlaced: number;
}

export interface LayoutRecommendationItem {
  preset: LayoutPresetDefinition;
  deterministicScore: number;
  aiScore?: number;
  combinedScore: number;
  aspectFitScore: number;
  orientationMatchLabel: string;
  rationale: string;
  bestForTag: string;
  source: 'gemini-enhanced' | 'layout-engine';
}

export interface StoryChapter {
  id: string;
  title: string;
  assetIds: string[];
  heroAssetId: string | null;
  pacingNote: string;
  dateRangeLabel: string | null;
}

export interface StorytellingPlan {
  id: string;
  createdAt: string;
  model?: string;
  narrativeArc: string;
  openingSuggestion: string;
  closingSuggestion: string;
  missingContextPrompt: string;
  usedChronologicalOrder: boolean;
  reliableDateCount: number;
  chapters: StoryChapter[];
}

export interface CaptionSuggestion {
  id: string;
  target: AiCaptionTarget;
  writingStyle: AiWritingStyle;
  language: AiLanguage;
  text: string;
  editedText: string;
  rationale: string;
  createdAt: string;
}

export type AiHistoryActionType =
  | 'photo-analysis'
  | 'photo-decision'
  | 'auto-arrange-proposed'
  | 'auto-arrange-applied'
  | 'layout-recommended'
  | 'layout-applied'
  | 'story-plan-generated'
  | 'caption-generated'
  | 'caption-applied';

export type AiHistoryStatus = 'generated' | 'accepted' | 'applied' | 'rejected' | 'error';

export interface AiHistoryEntry {
  id: string;
  projectId: string;
  timestamp: string;
  actionType: AiHistoryActionType;
  status: AiHistoryStatus;
  title: string;
  summary: string;
  meta?: Record<string, string | number | boolean>;
}
