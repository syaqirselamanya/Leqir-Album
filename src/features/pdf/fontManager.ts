import { StandardFonts, type PDFDocument, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { EditorialFontFamily } from '../../types/album';
import type { EmbeddedFontSummary } from '../../types/pdfExport';

export type FontVariantKey = 'regular' | 'semibold' | 'italic';

export interface FontAssetDescriptor {
  family: EditorialFontFamily;
  variant: FontVariantKey;
  postScriptLabel: string;
  publicUrl: string;
  license: 'SIL Open Font License 1.1';
  embeddable: boolean;
  standardFallback: StandardFonts;
}

/**
 * Official LEQIR ALBUM editorial font registry backed by local SIL OFL TrueType (.ttf) binaries
 * in /public/fonts/ for deterministic vector embedding with zero CORS failures.
 */
export const EDITORIAL_FONT_REGISTRY: Record<
  EditorialFontFamily,
  Record<FontVariantKey, FontAssetDescriptor>
> = {
  'Cormorant Garamond': {
    regular: {
      family: 'Cormorant Garamond',
      variant: 'regular',
      postScriptLabel: 'CormorantGaramond-Regular',
      publicUrl: '/fonts/CormorantGaramond-Regular.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.TimesRoman,
    },
    semibold: {
      family: 'Cormorant Garamond',
      variant: 'semibold',
      postScriptLabel: 'CormorantGaramond-SemiBold',
      publicUrl: '/fonts/CormorantGaramond-SemiBold.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.TimesRomanBold,
    },
    italic: {
      family: 'Cormorant Garamond',
      variant: 'italic',
      postScriptLabel: 'CormorantGaramond-Italic',
      publicUrl: '/fonts/CormorantGaramond-Italic.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.TimesRomanItalic,
    },
  },
  'Playfair Display': {
    regular: {
      family: 'Playfair Display',
      variant: 'regular',
      postScriptLabel: 'PlayfairDisplay-Regular',
      publicUrl: '/fonts/PlayfairDisplay-Regular.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.TimesRoman,
    },
    semibold: {
      family: 'Playfair Display',
      variant: 'semibold',
      postScriptLabel: 'PlayfairDisplay-SemiBold',
      publicUrl: '/fonts/PlayfairDisplay-SemiBold.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.TimesRomanBold,
    },
    italic: {
      family: 'Playfair Display',
      variant: 'italic',
      postScriptLabel: 'PlayfairDisplay-Italic',
      publicUrl: '/fonts/PlayfairDisplay-Italic.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.TimesRomanItalic,
    },
  },
  'Plus Jakarta Sans': {
    regular: {
      family: 'Plus Jakarta Sans',
      variant: 'regular',
      postScriptLabel: 'PlusJakartaSans-Regular',
      publicUrl: '/fonts/PlusJakartaSans-Regular.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.Helvetica,
    },
    semibold: {
      family: 'Plus Jakarta Sans',
      variant: 'semibold',
      postScriptLabel: 'PlusJakartaSans-SemiBold',
      publicUrl: '/fonts/PlusJakartaSans-SemiBold.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.HelveticaBold,
    },
    italic: {
      family: 'Plus Jakarta Sans',
      variant: 'italic',
      postScriptLabel: 'PlusJakartaSans-Italic',
      publicUrl: '/fonts/PlusJakartaSans-Italic.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.HelveticaOblique,
    },
  },
  'IBM Plex Mono': {
    regular: {
      family: 'IBM Plex Mono',
      variant: 'regular',
      postScriptLabel: 'IBMPlexMono-Regular',
      publicUrl: '/fonts/IBMPlexMono-Regular.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.Courier,
    },
    semibold: {
      family: 'IBM Plex Mono',
      variant: 'semibold',
      postScriptLabel: 'IBMPlexMono-SemiBold',
      publicUrl: '/fonts/IBMPlexMono-SemiBold.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.CourierBold,
    },
    italic: {
      family: 'IBM Plex Mono',
      variant: 'regular',
      postScriptLabel: 'IBMPlexMono-Regular',
      publicUrl: '/fonts/IBMPlexMono-Regular.ttf',
      license: 'SIL Open Font License 1.1',
      embeddable: true,
      standardFallback: StandardFonts.CourierOblique,
    },
  },
};

export function resolveFontVariant(fontWeight: number, fontStyle: 'normal' | 'italic'): FontVariantKey {
  if (fontStyle === 'italic') return 'italic';
  if (fontWeight >= 600) return 'semibold';
  return 'regular';
}

export function lookupFontDescriptor(
  fontFamily: string,
  fontWeight: number,
  fontStyle: 'normal' | 'italic'
): {
  descriptor: FontAssetDescriptor | null;
  compatibleReplacement: FontAssetDescriptor;
  warning: string | null;
} {
  const variant = resolveFontVariant(fontWeight, fontStyle);
  const familyEntry = EDITORIAL_FONT_REGISTRY[fontFamily as EditorialFontFamily];

  if (familyEntry) {
    const desc = familyEntry[variant] ?? familyEntry.regular;
    const italicNotice =
      fontFamily === 'IBM Plex Mono' && fontStyle === 'italic'
        ? 'IBM Plex Mono does not include a true italic face; Regular will be embedded.'
        : null;
    return {
      descriptor: desc,
      compatibleReplacement: desc,
      warning: italicNotice,
    };
  }

  // Unknown / unembeddable font: explicitly detect and propose a compatible replacement
  const lower = fontFamily.toLowerCase();
  const isMono = lower.includes('mono') || lower.includes('courier') || lower.includes('code');
  const isSans =
    lower.includes('sans') ||
    lower.includes('inter') ||
    lower.includes('helvetica') ||
    lower.includes('arial');

  const replacementFamily: EditorialFontFamily = isMono
    ? 'IBM Plex Mono'
    : isSans
    ? 'Plus Jakarta Sans'
    : 'Cormorant Garamond';

  const replacement = EDITORIAL_FONT_REGISTRY[replacementFamily][variant];
  return {
    descriptor: null,
    compatibleReplacement: replacement,
    warning: `Font "${fontFamily}" is not available for PDF embedding. Compatible replacement "${replacementFamily}" (${replacement.postScriptLabel}) will be used if you proceed.`,
  };
}

/** Custom byte loader signature so both browser fetch() and Node.js fs tests work seamlessly */
export type FontBinaryLoader = (publicUrl: string) => Promise<Uint8Array | null>;

const fontBinaryCache = new Map<string, Uint8Array>();

async function defaultBrowserFontLoader(publicUrl: string): Promise<Uint8Array | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return null;
  }
  try {
    const res = await fetch(publicUrl);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 1024) return null;
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export interface PdfFontManager {
  resolveFont: (
    fontFamily: string,
    fontWeight: number,
    fontStyle: 'normal' | 'italic'
  ) => Promise<{ font: PDFFont; summary: EmbeddedFontSummary }>;
  getEmbeddedSummaries: () => EmbeddedFontSummary[];
  getWarnings: () => string[];
}

/**
 * Creates a per-document PDF font manager backed by @pdf-lib/fontkit.
 * Embeds each needed TrueType font once per PDFDocument and explicitly tracks any fallback warnings.
 */
export function createPdfFontManager(
  pdfDoc: PDFDocument,
  customLoader?: FontBinaryLoader
): PdfFontManager {
  pdfDoc.registerFontkit(fontkit);

  const embeddedByCacheKey = new Map<string, { font: PDFFont; summary: EmbeddedFontSummary }>();
  const warnings: string[] = [];
  const loader = customLoader ?? defaultBrowserFontLoader;

  async function loadBytes(publicUrl: string): Promise<Uint8Array | null> {
    if (!customLoader && fontBinaryCache.has(publicUrl)) {
      return fontBinaryCache.get(publicUrl)!;
    }
    const bytes = await loader(publicUrl);
    if (bytes && bytes.byteLength > 1024 && !customLoader) {
      fontBinaryCache.set(publicUrl, bytes);
    }
    return bytes;
  }

  async function resolveFont(
    fontFamily: string,
    fontWeight: number,
    fontStyle: 'normal' | 'italic'
  ): Promise<{ font: PDFFont; summary: EmbeddedFontSummary }> {
    const variant = resolveFontVariant(fontWeight, fontStyle);
    const cacheKey = `${fontFamily}__${variant}`;
    const existing = embeddedByCacheKey.get(cacheKey);
    if (existing) {
      return existing;
    }

    const lookup = lookupFontDescriptor(fontFamily, fontWeight, fontStyle);
    const targetDescriptor = lookup.descriptor ?? lookup.compatibleReplacement;
    const isUnknownFamily = lookup.descriptor === null;

    const fontBytes = await loadBytes(targetDescriptor.publicUrl);

    if (fontBytes) {
      try {
        const embeddedFont = await pdfDoc.embedFont(fontBytes, { subset: true });
        const summary: EmbeddedFontSummary = {
          requestedFamily: fontFamily,
          weight: fontWeight,
          style: fontStyle,
          embeddedName: targetDescriptor.postScriptLabel,
          isCustomEmbedded: true,
          isFallback: isUnknownFamily,
          warning: lookup.warning ?? undefined,
        };
        if (lookup.warning && !warnings.includes(lookup.warning)) {
          warnings.push(lookup.warning);
        }
        const entry = { font: embeddedFont, summary };
        embeddedByCacheKey.set(cacheKey, entry);
        return entry;
      } catch {
        // Fall through to standard font fallback with explicit warning
      }
    }

    // Fallback to PDF standard font with explicit transparent warning
    const fallbackStd = targetDescriptor.standardFallback;
    const fallbackFont = await pdfDoc.embedFont(fallbackStd);
    const fallbackMsg = `Could not embed TrueType binary for "${fontFamily}" (${targetDescriptor.postScriptLabel}). Substituted standard PDF font "${fallbackStd}".`;
    if (!warnings.includes(fallbackMsg)) {
      warnings.push(fallbackMsg);
    }

    const summary: EmbeddedFontSummary = {
      requestedFamily: fontFamily,
      weight: fontWeight,
      style: fontStyle,
      embeddedName: fallbackStd,
      isCustomEmbedded: false,
      isFallback: true,
      warning: fallbackMsg,
    };
    const entry = { font: fallbackFont, summary };
    embeddedByCacheKey.set(cacheKey, entry);
    return entry;
  }

  return {
    resolveFont,
    getEmbeddedSummaries: () => Array.from(embeddedByCacheKey.values()).map((v) => v.summary),
    getWarnings: () => [...warnings],
  };
}
