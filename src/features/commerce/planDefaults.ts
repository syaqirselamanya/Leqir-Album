import type {
  AiCreditActionType,
  PayPerExportProductConfig,
  SubscriptionPlanConfig,
  SystemSettingsRecord,
} from '../../types/commerce';

export const MALAYSIA_TIMEZONE = 'Asia/Kuala_Lumpur';
export const DEFAULT_CURRENCY = 'MYR' as const;
export const BOOTSTRAPPED_OWNER_EMAIL = 'stagsyaqir@gmail.com';

const MB = 1024 * 1024;
const GB = 1024 * MB;

/**
 * Standard AI credit cost per operation (server-enforced; refunded automatically on Gemini failure).
 */
export const AI_ACTION_CREDIT_COSTS: Record<AiCreditActionType, number> = {
  'analyze-photos': 3,
  'auto-arrange': 4,
  'layout-recommend': 2,
  storytelling: 3,
  captions: 1,
};

/**
 * Default platform system settings.
 * Payment Gateway Integration starts in HOLD mode by default — no ToyyibPay/Billplz keys required.
 */
export function createDefaultSystemSettings(nowIso = new Date().toISOString()): SystemSettingsRecord {
  return {
    paymentGatewayMode: 'hold',
    checkoutEnabled: false,
    paymentHoldNotice:
      'Online payment checkout is currently on hold while payment gateway onboarding is deferred. Plans and access are managed directly by the LEQIR ALBUM Owner Control Center.',
    allowInternalTestSubscriptions: true,
    defaultCurrency: 'MYR',
    timezone: 'Asia/Kuala_Lumpur',
    defaultWatermarkText: 'LEQIR ALBUM · FREE PROOF',
    maintenanceBanner: '',
    futureGatewayAdapter: 'unselected',
    updatedAt: nowIso,
    updatedByUid: null,
    updatedByEmail: null,
  };
}

/**
 * Default initial subscription plans for LEQIR ALBUM (Malaysia / MYR).
 * Seeded server-side ONLY on first store initialization; all live values come from Owner Control Center.
 */
export function createDefaultSubscriptionPlans(nowIso = new Date().toISOString()): SubscriptionPlanConfig[] {
  return [
    {
      id: 'free',
      name: 'Free',
      tagline: 'Explore editorial photobook creation',
      audience: 'Personal trial & casual creators',
      description:
        'Design your first monographs with core editorial templates, browser canvas tools, and watermarked digital proof exports.',
      currency: 'MYR',
      monthlyPriceSen: 0,
      annualPriceSen: 0,
      promo: null,
      version: 1,
      effectiveFrom: nowIso,
      watermarkEnabled: true,
      allowDigitalPdfExport: true,
      isActive: true,
      isHighlighted: false,
      sortOrder: 1,
      quotas: {
        maxActiveProjects: 2,
        maxStorageBytes: 500 * MB,
        maxStoredFiles: 120,
        monthlyAiCredits: 15,
        monthlyPdfExports: 5,
        maxTeamMembers: 1,
      },
      features: {
        watermarkFreeDigitalPdf: false,
        highResPrintPdf300Dpi: false,
        premiumTemplates: false,
        commercialRights: false,
        studioBranding: false,
        clientPresentationMode: false,
        teamCollaboration: false,
        prioritySupport: false,
      },
      deliverables: [
        'Up to 2 active album projects',
        '500 MB cloud photo storage',
        'Core editorial starter templates',
        'Digital PDF proof exports (LEQIR watermark)',
        '15 monthly AI Assistant credits',
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedByEmail: null,
    },
    {
      id: 'personal',
      name: 'Personal',
      tagline: 'For families, couples & personal keepsakes',
      audience: 'Families, couples & travellers',
      description:
        'Clean, watermark-free digital PDF publishing with generous storage and selected premium editorial templates.',
      currency: 'MYR',
      monthlyPriceSen: 1900, // RM19/month
      annualPriceSen: 18200, // RM182/year (~20% savings)
      promo: null,
      version: 1,
      effectiveFrom: nowIso,
      watermarkEnabled: false,
      allowDigitalPdfExport: true,
      isActive: true,
      isHighlighted: false,
      sortOrder: 2,
      quotas: {
        maxActiveProjects: 8,
        maxStorageBytes: 5 * GB,
        maxStoredFiles: 1500,
        monthlyAiCredits: 80,
        monthlyPdfExports: 25,
        maxTeamMembers: 1,
      },
      features: {
        watermarkFreeDigitalPdf: true,
        highResPrintPdf300Dpi: false,
        premiumTemplates: true,
        commercialRights: false,
        studioBranding: false,
        clientPresentationMode: false,
        teamCollaboration: false,
        prioritySupport: false,
      },
      deliverables: [
        'Up to 8 active album projects',
        '5 GB cloud photo storage',
        'Selected premium editorial templates',
        'Watermark-free Digital PDF exports',
        '80 monthly AI Assistant credits',
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedByEmail: null,
    },
    {
      id: 'creator',
      name: 'Creator',
      tagline: 'For working wedding & portrait photographers',
      audience: 'Independent photographers & creatives',
      description:
        'Full 300 DPI print-ready PDF publishing with bleed & trim marks, commercial rights, studio branding, and full template access.',
      currency: 'MYR',
      monthlyPriceSen: 3900, // RM39/month
      annualPriceSen: 37400, // RM374/year (~20% savings)
      promo: null,
      version: 1,
      effectiveFrom: nowIso,
      watermarkEnabled: false,
      allowDigitalPdfExport: true,
      isActive: true,
      isHighlighted: true,
      sortOrder: 3,
      quotas: {
        maxActiveProjects: 30,
        maxStorageBytes: 25 * GB,
        maxStoredFiles: 8000,
        monthlyAiCredits: 250,
        monthlyPdfExports: 100,
        maxTeamMembers: 1,
      },
      features: {
        watermarkFreeDigitalPdf: true,
        highResPrintPdf300Dpi: true,
        premiumTemplates: true,
        commercialRights: true,
        studioBranding: true,
        clientPresentationMode: true,
        teamCollaboration: false,
        prioritySupport: true,
      },
      deliverables: [
        'Up to 30 active album projects',
        '25 GB archival photo storage',
        'Full premium editorial template library',
        '300 DPI Print-Ready PDF (bleed, spine & trim marks)',
        '250 monthly AI Assistant credits',
        'Commercial publishing rights & custom Studio PDF branding',
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedByEmail: null,
    },
    {
      id: 'studio',
      name: 'Studio',
      tagline: 'For photography houses & multi-editor teams',
      audience: 'Studios, agencies & bridal collectives',
      description:
        'High-volume client photobook production with custom studio colophons, client presentation mode, archival storage, and team seats.',
      currency: 'MYR',
      monthlyPriceSen: 8900, // RM89/month
      annualPriceSen: 85400, // RM854/year (~20% savings)
      promo: null,
      version: 1,
      effectiveFrom: nowIso,
      watermarkEnabled: false,
      allowDigitalPdfExport: true,
      isActive: true,
      isHighlighted: false,
      sortOrder: 4,
      quotas: {
        maxActiveProjects: -1, // Unlimited
        maxStorageBytes: 100 * GB,
        maxStoredFiles: 40000,
        monthlyAiCredits: 800,
        monthlyPdfExports: -1, // Unlimited
        maxTeamMembers: 5,
      },
      features: {
        watermarkFreeDigitalPdf: true,
        highResPrintPdf300Dpi: true,
        premiumTemplates: true,
        commercialRights: true,
        studioBranding: true,
        clientPresentationMode: true,
        teamCollaboration: true,
        prioritySupport: true,
      },
      deliverables: [
        'Unlimited active album projects & PDF exports',
        '100 GB high-resolution studio storage',
        'Full studio branding, logo colophon & photographer profile',
        'Client album presentation mode',
        '800 monthly AI Assistant credits',
        'Up to 5 team collaboration seats & priority support',
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedByEmail: null,
    },
  ];
}

/**
 * Default Pay-per-Export & one-time add-on catalog (Owner-configurable in MYR).
 */
export function createDefaultPayPerExportProducts(
  nowIso = new Date().toISOString()
): PayPerExportProductConfig[] {
  return [
    {
      id: 'ppe_digital_pdf',
      type: 'digital_pdf',
      name: 'Single Digital PDF Export Pass',
      description:
        'One-time watermark-free Digital PDF export pass for a single album without needing a monthly subscription.',
      currency: 'MYR',
      priceSen: 900, // RM9
      grantQuantity: 1,
      isActive: true,
      sortOrder: 1,
      updatedAt: nowIso,
    },
    {
      id: 'ppe_high_res_pdf',
      type: 'high_res_pdf',
      name: 'Single High-Resolution 300 DPI Print PDF Pass',
      description:
        'One-time print-ready 300 DPI PDF master with full bleed, trim marks, and embedded editorial fonts.',
      currency: 'MYR',
      priceSen: 1900, // RM19
      grantQuantity: 1,
      isActive: true,
      sortOrder: 2,
      updatedAt: nowIso,
    },
    {
      id: 'ppe_premium_templates',
      type: 'premium_template_pack',
      name: 'Signature Editorial Template Pack',
      description: 'Unlock all premium wedding, family, travel, and portfolio templates permanently.',
      currency: 'MYR',
      priceSen: 2900, // RM29
      grantQuantity: 1,
      isActive: true,
      sortOrder: 3,
      updatedAt: nowIso,
    },
    {
      id: 'ppe_ai_credits_100',
      type: 'ai_credits',
      name: '+100 AI Assistant Credits Pack',
      description:
        'Top up 100 bonus AI credits for photo selection, auto-arrange, storytelling, and EN/BM captions. Never expires.',
      currency: 'MYR',
      priceSen: 1500, // RM15
      grantQuantity: 100,
      isActive: true,
      sortOrder: 4,
      updatedAt: nowIso,
    },
    {
      id: 'ppe_storage_5gb',
      type: 'storage_addon',
      name: '+5 GB Archival Storage Add-On',
      description: 'Add 5 GB of permanent high-resolution photograph storage to your studio library.',
      currency: 'MYR',
      priceSen: 1200, // RM12
      grantQuantity: 5 * GB,
      isActive: true,
      sortOrder: 5,
      updatedAt: nowIso,
    },
  ];
}

/**
 * Safely maps legacy Phase 1-6 UserProfile.plan values to Phase 7 plan IDs
 * without breaking or locking existing users out of their existing projects.
 */
export function mapLegacyPlanToPhase7PlanId(legacyPlan?: string | null): string {
  switch ((legacyPlan || '').toLowerCase().trim()) {
    case 'studio':
      return 'creator';
    case 'atelier':
      return 'studio';
    case 'creator':
      return 'creator';
    case 'personal':
      return 'free';
    case 'free':
    default:
      return 'free';
  }
}

const FREE_STARTER_TEMPLATE_IDS = new Set([
  'wedding-minimalist-editorial',
  'family-warm-keepsake',
  'travel-coastal-journal',
  'portfolio-monochrome-gallery',
]);

export function isPremiumEditorialTemplate(templateId: string): boolean {
  if (!templateId) return false;
  return !FREE_STARTER_TEMPLATE_IDS.has(templateId);
}
