import type { PDFDocument } from 'pdf-lib';
import type { PdfExportConfig } from '../../types/pdfExport';

export const PDF_CREATOR_NAME = 'LEQIR ALBUM';
export const PDF_PRODUCER_NAME = 'LEQIR ALBUM PDF Publishing Engine';

export interface NormalizedPdfMetadata {
  title: string;
  author: string;
  subject: string;
  creator: string;
  producer: string;
  keywords: string[];
  creationDate: Date;
}

/**
 * Sanitizes and builds PDF metadata strictly honoring customer privacy:
 * - Creator is always LEQIR ALBUM.
 * - Author is only populated if the customer explicitly entered one (never injects private user email/UID automatically).
 */
export function buildNormalizedPdfMetadata(
  config: Pick<PdfExportConfig, 'metadata' | 'profile'>,
  fallbackTitle: string
): NormalizedPdfMetadata {
  const title = (config.metadata.title || fallbackTitle || 'Untitled Photobook').trim().slice(0, 160);
  const author = (config.metadata.author || '').trim().slice(0, 120);
  const subject =
    (config.metadata.subject || '').trim().slice(0, 200) ||
    (config.profile === 'print-300dpi'
      ? 'High-Resolution Print Master Photobook'
      : 'Digital Photobook Edition');
  const rawKeywords = (config.metadata.keywords || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 12);

  return {
    title,
    author,
    subject,
    creator: PDF_CREATOR_NAME,
    producer: PDF_PRODUCER_NAME,
    keywords: rawKeywords.length > 0 ? rawKeywords : ['LEQIR ALBUM', 'Photobook'],
    creationDate: new Date(),
  };
}

/**
 * Applies normalized metadata directly onto a pdf-lib PDFDocument instance.
 */
export function applyPdfMetadata(
  pdfDoc: PDFDocument,
  config: Pick<PdfExportConfig, 'metadata' | 'profile'>,
  fallbackTitle: string
): NormalizedPdfMetadata {
  const meta = buildNormalizedPdfMetadata(config, fallbackTitle);

  pdfDoc.setTitle(meta.title);
  if (meta.author) {
    pdfDoc.setAuthor(meta.author);
  }
  pdfDoc.setSubject(meta.subject);
  pdfDoc.setCreator(meta.creator);
  pdfDoc.setProducer(meta.producer);
  pdfDoc.setKeywords(meta.keywords);
  pdfDoc.setCreationDate(meta.creationDate);
  pdfDoc.setModificationDate(meta.creationDate);

  return meta;
}

/**
 * Generates a clean, filesystem-safe PDF download filename.
 */
export function buildExportFileName(
  projectTitle: string,
  profile: PdfExportConfig['profile'],
  impositionMode: PdfExportConfig['impositionMode'],
  coverMode: PdfExportConfig['coverMode']
): string {
  const slug = (projectTitle || 'leqir-album')
    .trim()
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 64) || 'LEQIR_Album';

  const profileTag = profile === 'print-300dpi' ? 'Print_300DPI' : 'Digital';
  const scopeTag =
    coverMode === 'cover-separate'
      ? 'Cover'
      : coverMode === 'interior-only'
      ? 'Interior'
      : impositionMode === 'double-spread'
      ? 'Spreads'
      : 'SinglePages';

  return `${slug}_${profileTag}_${scopeTag}.pdf`;
}
