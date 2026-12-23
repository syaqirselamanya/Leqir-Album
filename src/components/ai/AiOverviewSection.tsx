import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  History,
  Images,
  LayoutGrid,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Type,
  Wand2,
} from 'lucide-react';
import type { AiAssistantTab, AiServiceStatus, AlbumContextSnapshot } from '../../types/aiAssistant';
import { useAiAssistantStore } from '../../store/aiAssistantStore';

interface AiOverviewSectionProps {
  context: AlbumContextSnapshot;
  serviceStatus: AiServiceStatus | null;
  statusLoading: boolean;
  onRefreshStatus: () => void;
  onNavigate: (tab: AiAssistantTab) => void;
  onCloseAssistant: () => void;
}

export function AiOverviewSection({
  context,
  serviceStatus,
  statusLoading,
  onRefreshStatus,
  onNavigate,
  onCloseAssistant,
}: AiOverviewSectionProps) {
  const {
    analysisByAssetId,
    decisionByAssetId,
    privacyConsentAccepted,
    setPrivacyConsentAccepted,
    aiHistory,
  } = useAiAssistantStore();

  const analyzedCount = Object.keys(analysisByAssetId).length;
  const acceptedCount = Object.values(decisionByAssetId).filter((d) => d === 'accepted').length;

  const quickTools: Array<{
    tab: AiAssistantTab;
    title: string;
    desc: string;
    icon: typeof Images;
  }> = [
    {
      tab: 'selection',
      title: 'Photo Selection',
      desc: 'Review orientation, sharpness, duplicates, and Gemini hero recommendations.',
      icon: Images,
    },
    {
      tab: 'auto-arrange',
      title: 'Auto Arrange',
      desc: 'Build a complete multi-page arrangement in your chosen editorial style before applying.',
      icon: Wand2,
    },
    {
      tab: 'layouts',
      title: 'Layout Suggestions',
      desc: 'Preview ranked Phase 3 layout presets matched to your photos and aspect ratios.',
      icon: LayoutGrid,
    },
    {
      tab: 'storytelling',
      title: 'Storytelling & Chapters',
      desc: 'Structure custom chapters, hero pacing, and verified chronological flow.',
      icon: BookOpen,
    },
    {
      tab: 'captions',
      title: 'Caption Generator',
      desc: 'Draft titles and captions in English or Bahasa Melayu for any text layer.',
      icon: Type,
    },
    {
      tab: 'history',
      title: 'AI Activity History',
      desc: `${aiHistory.length} logged suggestions, proposals, and review decisions.`,
      icon: History,
    },
  ];

  return (
    <div data-testid="ai-overview-section" className="space-y-4">
      {/* Service Status Banner */}
      <div className="bg-white border border-[#E8E0D6] p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            {serviceStatus?.configured ? (
              <CheckCircle2 className="w-4 h-4 text-[#2E6B47] shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-[#8B7355] shrink-0 mt-0.5" />
            )}
            <div className="text-xs">
              <p className="font-medium text-[#292826]">
                {statusLoading
                  ? 'Checking AI Studio service…'
                  : serviceStatus?.configured
                  ? `AI Creative Assistant Active (${serviceStatus.model})`
                  : 'External AI Service Unavailable'}
              </p>
              <p className="text-[11px] text-[#66615A] mt-0.5 leading-relaxed">
                {serviceStatus?.configured
                  ? 'Connected via secure server-side Gemini integration. Only explicitly selected thumbnails and metadata are analyzed.'
                  : serviceStatus?.error ||
                    'Configure GEMINI_API_KEY in server settings to enable multimodal AI. All manual layout, storytelling, and PDF tools remain 100% functional.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefreshStatus}
            aria-label="Refresh AI service status"
            className="p-1 text-[#66615A] hover:text-[#292826] cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Live Album Context Summary */}
      <div className="bg-white border border-[#E8E0D6] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] font-medium">
            Active Album Context
          </h3>
          <span className="font-mono text-[10px] text-[#8B7355]">
            {context.dimensionsLabel}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="bg-[#FAF7F2] border border-[#E8E0D6] p-2.5">
            <p className="text-[10px] text-[#66615A] uppercase tracking-wider">Pages & Active</p>
            <p className="font-medium text-[#292826] mt-0.5 truncate">
              {context.pageCount} pages · {context.activePageName}
            </p>
          </div>
          <div className="bg-[#FAF7F2] border border-[#E8E0D6] p-2.5">
            <p className="text-[10px] text-[#66615A] uppercase tracking-wider">Photo Library</p>
            <p className="font-medium text-[#292826] mt-0.5">
              {context.libraryPhotos.length} photos ({context.portraitCount}P / {context.landscapeCount}L)
            </p>
          </div>
          <div className="bg-[#FAF7F2] border border-[#E8E0D6] p-2.5">
            <p className="text-[10px] text-[#66615A] uppercase tracking-wider">AI Reviewed</p>
            <p className="font-medium text-[#292826] mt-0.5">
              {analyzedCount} analyzed · {acceptedCount} accepted
            </p>
          </div>
          <div className="bg-[#FAF7F2] border border-[#E8E0D6] p-2.5">
            <p className="text-[10px] text-[#66615A] uppercase tracking-wider">Print Guardrails</p>
            <p className="font-medium text-[#292826] mt-0.5">
              {context.targetDpi} DPI · {context.duplicateClusterCount} dup groups
            </p>
          </div>
        </div>
      </div>

      {/* Explicit Privacy Disclosure & Opt-In Consent */}
      <div className="bg-[#FAF7F2] border border-[#8B7355]/40 p-3.5 space-y-2.5">
        <div className="flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-[#8B7355] shrink-0 mt-0.5" />
          <div className="text-[11px] text-[#292826] leading-relaxed">
            <p className="font-medium">Privacy & Creative Control</p>
            <p className="text-[#66615A] mt-0.5">
              LEQIR ALBUM never uploads your library automatically or overwrites pages without
              confirmation. When you trigger AI analysis, only compact thumbnails (&le;480px) of
              photographs you explicitly select are sent to Google Gemini via our server.
            </p>
          </div>
        </div>

        <label className="flex items-start gap-2 text-[11px] text-[#292826] cursor-pointer pt-1">
          <input
            type="checkbox"
            data-testid="ai-privacy-consent-checkbox"
            checked={privacyConsentAccepted}
            onChange={(e) => setPrivacyConsentAccepted(e.target.checked)}
            className="mt-0.5 accent-[#292826]"
          />
          <span>
            I understand selected photo thumbnails and album context will be sent to the AI
            service only when I click an AI generate or analyze action.
          </span>
        </label>
      </div>

      {/* Creative Studio Workflows */}
      <div className="space-y-2">
        <h3 className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] font-medium">
          Assistant Workflows
        </h3>
        <div className="space-y-1.5">
          {quickTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.tab}
                type="button"
                onClick={() => onNavigate(tool.tab)}
                className="w-full text-left bg-white border border-[#E8E0D6] hover:border-[#292826] p-3 flex items-start gap-3 transition-colors cursor-pointer"
              >
                <Icon className="w-4 h-4 text-[#8B7355] shrink-0 mt-0.5" strokeWidth={1.6} />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#292826]">{tool.title}</p>
                  <p className="text-[11px] text-[#66615A] mt-0.5 leading-snug">{tool.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Non-AI Manual Option */}
      <div className="border-t border-[#E8E0D6] pt-3 flex items-center justify-between gap-2 text-[11px] text-[#66615A]">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#8B7355]" />
          AI is optional — every tool remains manually editable.
        </span>
        <button
          type="button"
          onClick={onCloseAssistant}
          className="text-[#292826] underline underline-offset-2 hover:opacity-75 whitespace-nowrap cursor-pointer"
        >
          Design Manually
        </button>
      </div>
    </div>
  );
}
