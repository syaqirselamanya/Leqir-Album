import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Loader2,
  PlusSquare,
  RefreshCw,
  Sparkles,
  Type,
} from 'lucide-react';
import {
  AI_CAPTION_TARGETS,
  AI_WRITING_STYLES,
  type AlbumContextSnapshot,
  type CaptionSuggestion,
} from '../../types/aiAssistant';
import { useAiAssistantStore } from '../../store/aiAssistantStore';
import { useEditorStore } from '../../store/editorStore';
import { requestAiCaptions } from '../../features/ai/aiApiClient';

interface AiCaptionGeneratorSectionProps {
  context: AlbumContextSnapshot;
}

export function AiCaptionGeneratorSection({ context }: AiCaptionGeneratorSectionProps) {
  const {
    serviceStatus,
    analysisByAssetId,
    captionTarget,
    captionStyle,
    captionLanguage,
    captionUserContext,
    captionSuggestions,
    setCaptionTarget,
    setCaptionStyle,
    setCaptionLanguage,
    setCaptionUserContext,
    bumpCaptionVariationSeed,
    setCaptionSuggestions,
    updateCaptionDraftText,
    recordHistory,
  } = useAiAssistantStore();

  const applyAiCaptionToCanvas = useEditorStore((s) => s.applyAiCaptionToCanvas);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  const visualSummaries = useMemo(() => {
    return Object.values(analysisByAssetId)
      .map((a) => a.visualSummary)
      .filter(Boolean)
      .slice(0, 6);
  }, [analysisByAssetId]);

  const handleGenerate = async (isRegenerate = false) => {
    setErrorMsg(null);
    setAppliedNotice(null);
    setLoading(true);
    try {
      const variationSeed = isRegenerate ? bumpCaptionVariationSeed() : 1;
      const resp = await requestAiCaptions({
        target: captionTarget,
        writingStyle: captionStyle,
        language: captionLanguage,
        albumTitle: context.title,
        albumCategory: context.category,
        pageName: context.activePageName,
        userContext: captionUserContext,
        visualSummaries,
        existingText: context.selectedTextContent || undefined,
        variationSeed,
      });

      const now = new Date().toISOString();
      const mapped: CaptionSuggestion[] = resp.suggestions.map((s, idx) => ({
        id: `cap_${Date.now().toString(36)}_${idx}`,
        target: captionTarget,
        writingStyle: captionStyle,
        language: captionLanguage,
        text: s.text,
        editedText: s.text,
        rationale: s.rationale,
        createdAt: now,
      }));

      setCaptionSuggestions(mapped);
      recordHistory({
        actionType: 'caption-generated',
        status: 'generated',
        title: `${isRegenerate ? 'Regenerated' : 'Generated'} ${
          captionLanguage === 'ms' ? 'Bahasa Melayu' : 'English'
        } Captions`,
        summary: `Drafted ${mapped.length} ${captionStyle.toLowerCase()} options for ${captionTarget.replace('-', ' ')}.`,
        meta: {
          language: captionLanguage,
          style: captionStyle,
          target: captionTarget,
        },
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate captions right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (item: CaptionSuggestion) => {
    try {
      await navigator.clipboard.writeText(item.editedText);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
    } catch {
      setErrorMsg('Clipboard access is unavailable in this browser context.');
    }
  };

  const handleApply = (item: CaptionSuggestion, mode: 'update-selected' | 'insert-new') => {
    const clean = item.editedText.trim();
    if (!clean) return;
    applyAiCaptionToCanvas(clean, item.target, mode);
    setAppliedNotice(
      mode === 'update-selected'
        ? 'Applied to selected text layer (Undo available).'
        : `Inserted editable text layer on ${context.activePageName} (Undo available).`
    );
    recordHistory({
      actionType: 'caption-applied',
      status: 'applied',
      title: mode === 'update-selected' ? 'Updated Text Layer' : 'Inserted AI Text Box',
      summary: `“${clean.slice(0, 80)}${clean.length > 80 ? '…' : ''}” (${
        item.language === 'ms' ? 'Bahasa Melayu' : 'English'
      }).`,
      meta: { mode, language: item.language, target: item.target },
    });
  };

  return (
    <div data-testid="ai-caption-generator-section" className="space-y-3.5">
      {/* Configuration Card */}
      <div className="bg-white border border-[#E8E0D6] p-3.5 space-y-3">
        <div>
          <h3 className="text-xs font-medium text-[#292826]">AI Caption &amp; Title Studio</h3>
          <p className="text-[11px] text-[#66615A] mt-0.5 leading-relaxed">
            Generate publication-grade copy in English or Bahasa Melayu. Edit freely before
            inserting onto the canvas.
          </p>
        </div>

        {/* Language Toggle */}
        <div>
          <span className="text-[10px] uppercase tracking-wider text-[#66615A] block mb-1">
            Language
          </span>
          <div className="grid grid-cols-2 border border-[#E8E0D6] bg-[#FAF7F2] p-0.5">
            <button
              type="button"
              data-testid="btn-caption-lang-en"
              onClick={() => setCaptionLanguage('en')}
              className={`py-1.5 text-xs font-medium cursor-pointer ${
                captionLanguage === 'en'
                  ? 'bg-[#292826] text-white'
                  : 'text-[#66615A] hover:text-[#292826]'
              }`}
            >
              English
            </button>
            <button
              type="button"
              data-testid="btn-caption-lang-ms"
              onClick={() => setCaptionLanguage('ms')}
              className={`py-1.5 text-xs font-medium cursor-pointer ${
                captionLanguage === 'ms'
                  ? 'bg-[#292826] text-white'
                  : 'text-[#66615A] hover:text-[#292826]'
              }`}
            >
              Bahasa Melayu
            </button>
          </div>
        </div>

        {/* Target & Writing Style */}
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <label className="block">
            <span className="text-[10px] uppercase tracking-wider text-[#66615A]">Text Type</span>
            <select
              data-testid="select-caption-target"
              value={captionTarget}
              onChange={(e) => setCaptionTarget(e.target.value as typeof captionTarget)}
              className="mt-1 w-full border border-[#E8E0D6] bg-white px-2 py-1.5 text-xs text-[#292826]"
            >
              {AI_CAPTION_TARGETS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[10px] uppercase tracking-wider text-[#66615A]">
              Writing Tone
            </span>
            <select
              data-testid="select-caption-style"
              value={captionStyle}
              onChange={(e) => setCaptionStyle(e.target.value as typeof captionStyle)}
              className="mt-1 w-full border border-[#E8E0D6] bg-white px-2 py-1.5 text-xs text-[#292826]"
            >
              {AI_WRITING_STYLES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Optional User Factual Context */}
        <label className="block">
          <span className="text-[10px] uppercase tracking-wider text-[#66615A]">
            Optional Context (Names, mood, or moment)
          </span>
          <textarea
            rows={2}
            data-testid="textarea-caption-context"
            value={captionUserContext}
            onChange={(e) => setCaptionUserContext(e.target.value)}
            placeholder={
              captionLanguage === 'ms'
                ? 'Contoh: Majlis resepsi di taman, detik penuh syukur bersama keluarga…'
                : 'Optional: e.g. Quiet sunset portrait along the colonnade, joyful family toast…'
            }
            maxLength={350}
            className="mt-1 w-full border border-[#E8E0D6] bg-white px-2.5 py-1.5 text-xs text-[#292826] placeholder:text-[#9A948C] focus:border-[#292826] outline-none resize-none"
          />
        </label>

        {/* Active Canvas Text Selection Indicator */}
        <div className="bg-[#FAF7F2] border border-[#E8E0D6] px-2.5 py-2 text-[11px] flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[#66615A] min-w-0">
            <Type className="w-3.5 h-3.5 text-[#8B7355] shrink-0" />
            <span className="truncate">
              {context.selectedTextObjectId
                ? `Selected text: “${context.selectedTextContent.slice(0, 32)}”`
                : `No text layer selected on ${context.activePageName} — inserts as new box`}
            </span>
          </span>
        </div>

        {/* Generate / Regenerate */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="btn-ai-generate-captions"
            onClick={() => void handleGenerate(false)}
            disabled={loading || serviceStatus?.configured === false}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#292826] text-white text-xs font-medium hover:bg-[#3F3D3A] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Drafting with Gemini…</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Generate Captions</span>
              </>
            )}
          </button>

          {captionSuggestions.length > 0 && (
            <button
              type="button"
              data-testid="btn-ai-regenerate-captions"
              onClick={() => void handleGenerate(true)}
              disabled={loading || serviceStatus?.configured === false}
              title="Generate fresh variations"
              className="inline-flex items-center gap-1 px-2.5 py-2 border border-[#E8E0D6] text-xs text-[#292826] hover:border-[#292826] disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="text-[11px] text-[#8F352E] bg-[#FDF4F3] border border-[#8F352E]/40 p-2 flex items-start gap-1.5"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {appliedNotice && (
          <div
            data-testid="caption-applied-notice"
            className="text-[11px] text-[#2E6B47] bg-[#F2F8F4] border border-[#2E6B47]/30 p-2"
          >
            {appliedNotice}
          </div>
        )}
      </div>

      {/* Editable Suggestion Cards */}
      {captionSuggestions.length > 0 && (
        <div className="space-y-2.5">
          {captionSuggestions.map((item, idx) => (
            <div
              key={item.id}
              data-testid={`ai-caption-card-${idx}`}
              className="bg-white border border-[#E8E0D6] p-3 space-y-2"
            >
              <div className="flex items-center justify-between text-[10px] font-mono text-[#8B7355]">
                <span>
                  Option {idx + 1} · {item.writingStyle} ·{' '}
                  {item.language === 'ms' ? 'Bahasa Melayu' : 'English'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy(item)}
                  className="inline-flex items-center gap-1 text-[#66615A] hover:text-[#292826] cursor-pointer"
                >
                  {copiedId === item.id ? (
                    <>
                      <Check className="w-3 h-3 text-[#2E6B47]" />
                      <span className="text-[#2E6B47]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <textarea
                rows={2}
                value={item.editedText}
                onChange={(e) => updateCaptionDraftText(item.id, e.target.value)}
                aria-label={`Editable caption option ${idx + 1}`}
                className="w-full border border-[#E8E0D6] bg-[#FAF7F2] px-2.5 py-2 font-serif text-sm text-[#292826] focus:border-[#292826] focus:bg-white outline-none resize-y"
              />

              <p className="text-[11px] text-[#66615A] leading-snug">{item.rationale}</p>

              <div className="flex items-center gap-1.5 pt-1 border-t border-[#F0EAE1]">
                {context.selectedTextObjectId && (
                  <button
                    type="button"
                    data-testid={`btn-apply-caption-selected-${idx}`}
                    onClick={() => handleApply(item, 'update-selected')}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 bg-[#292826] text-white text-[11px] hover:bg-[#3F3D3A] cursor-pointer"
                  >
                    <Type className="w-3 h-3" />
                    <span>Replace Selected</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid={`btn-insert-caption-new-${idx}`}
                  onClick={() => handleApply(item, 'insert-new')}
                  className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] cursor-pointer ${
                    context.selectedTextObjectId
                      ? 'border border-[#292826] text-[#292826] hover:bg-[#FAF7F2]'
                      : 'bg-[#292826] text-white hover:bg-[#3F3D3A]'
                  }`}
                >
                  <PlusSquare className="w-3 h-3" />
                  <span>Insert Text Box</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
