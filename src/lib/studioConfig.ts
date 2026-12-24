export const SOLO_STUDIO_OWNER_EMAIL = 'stagsyaqir@gmail.com';

export function isAllowedStudioUser(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === SOLO_STUDIO_OWNER_EMAIL;
}

export interface SoloStudioBranding {
  studioName: string;
  photographerName: string;
  tagline: string;
  website: string;
  contactEmail: string;
  logoDataUrl: string | null;
  primaryColor: string;
  accentColor: string;
  pdfFooterText: string;
  showColophonInPdf: boolean;
  clientPresentationEnabled: boolean;
}

const BRANDING_STORAGE_KEY = 'leqir_solo_studio_branding_v1';

export const DEFAULT_SOLO_STUDIO_BRANDING: SoloStudioBranding = {
  studioName: 'LEQIR STUDIO',
  photographerName: '',
  tagline: 'Every Photograph Deserves a Story.',
  website: '',
  contactEmail: SOLO_STUDIO_OWNER_EMAIL,
  logoDataUrl: null,
  primaryColor: '#292826',
  accentColor: '#8B7355',
  pdfFooterText: '',
  showColophonInPdf: false,
  clientPresentationEnabled: true,
};

export function loadSoloStudioBranding(): SoloStudioBranding {
  if (typeof window === 'undefined') return DEFAULT_SOLO_STUDIO_BRANDING;
  try {
    const raw = window.localStorage.getItem(BRANDING_STORAGE_KEY);
    if (!raw) return DEFAULT_SOLO_STUDIO_BRANDING;
    const parsed = JSON.parse(raw) as Partial<SoloStudioBranding>;
    return {
      ...DEFAULT_SOLO_STUDIO_BRANDING,
      ...parsed,
    };
  } catch {
    return DEFAULT_SOLO_STUDIO_BRANDING;
  }
}

export function saveSoloStudioBranding(branding: SoloStudioBranding): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(branding));
}
