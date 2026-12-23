import { AlertOctagon, AlertTriangle, CheckCircle2, ExternalLink, Image, Type } from 'lucide-react';
import type { PreflightIssue, PreflightReport } from '../../types/pdfExport';

interface PreflightPanelProps {
  report: PreflightReport;
  warningsAcknowledged: boolean;
  onToggleAcknowledge: (checked: boolean) => void;
  onJumpToIssue: (issue: PreflightIssue) => void;
}

export function PreflightPanel({
  report,
  warningsAcknowledged,
  onToggleAcknowledge,
  onJumpToIssue,
}: PreflightPanelProps) {
  const hasBlocking = report.blockingErrors.length > 0;
  const hasWarnings = report.warnings.length > 0;

  return (
    <div data-testid="preflight-panel" className="space-y-5">
      {/* Top Status Banner */}
      <div
        className={`p-4 border flex flex-wrap items-center justify-between gap-3 ${
          hasBlocking
            ? 'bg-[#FDF4F3] border-[#8F352E]/50'
            : hasWarnings
            ? 'bg-[#FAF6EE] border-[#8B7355]/50'
            : 'bg-[#F4F8F4] border-[#2E6B47]/40'
        }`}
      >
        <div className="flex items-start gap-3">
          {hasBlocking ? (
            <AlertOctagon className="w-5 h-5 text-[#8F352E] shrink-0 mt-0.5" />
          ) : hasWarnings ? (
            <AlertTriangle className="w-5 h-5 text-[#8B7355] shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-[#2E6B47] shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-serif text-lg text-[#292826]">
              {hasBlocking
                ? `${report.blockingErrors.length} Blocking ${
                    report.blockingErrors.length === 1 ? 'Issue' : 'Issues'
                  } Found`
                : hasWarnings
                ? `Preflight Passed with ${report.warnings.length} ${
                    report.warnings.length === 1 ? 'Warning' : 'Warnings'
                  }`
                : 'Preflight Passed — Ready for PDF Publishing'}
            </p>
            <p className="text-xs text-[#66615A] mt-0.5">
              {hasBlocking
                ? 'Resolve all blocking errors below before generating the PDF. LEQIR never silently omits photographs.'
                : hasWarnings
                ? 'Review non-critical print & layout warnings below. You may acknowledge them to continue.'
                : `All ${report.selectedPageCount} album pages (${report.outputSheetCount} output sheets), images, fonts, and boundaries verified.`}
            </p>
          </div>
        </div>

        <dl className="flex items-center gap-5 text-xs">
          <div>
            <dt className="text-[#66615A] text-[10px] uppercase tracking-wider">Sheets</dt>
            <dd className="font-mono text-[#292826] font-medium">{report.outputSheetCount}</dd>
          </div>
          <div>
            <dt className="text-[#66615A] text-[10px] uppercase tracking-wider">Min DPI</dt>
            <dd className="font-mono text-[#292826] font-medium">
              {report.minEffectiveDpi !== null ? `${report.minEffectiveDpi} DPI` : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[#66615A] text-[10px] uppercase tracking-wider">Fonts</dt>
            <dd className="font-mono text-[#292826] font-medium">{report.fontAudits.length}</dd>
          </div>
        </dl>
      </div>

      {/* Blocking Errors */}
      {hasBlocking && (
        <section className="space-y-2">
          <h3 className="text-[11px] uppercase tracking-[0.14em] text-[#8F352E] font-medium">
            Blocking Errors ({report.blockingErrors.length})
          </h3>
          <div className="space-y-2">
            {report.blockingErrors.map((issue) => (
              <div
                key={issue.id}
                data-testid={`preflight-blocking-${issue.code}`}
                className="p-3 bg-white border border-[#8F352E]/40 flex items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-medium text-[#8F352E]">{issue.title}</p>
                  <p className="text-[#292826]">{issue.message}</p>
                  {issue.suggestedFix && (
                    <p className="text-[11px] text-[#66615A]">Action: {issue.suggestedFix}</p>
                  )}
                </div>
                {issue.pageId && (
                  <button
                    type="button"
                    onClick={() => onJumpToIssue(issue)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 border border-[#8F352E] text-[#8F352E] hover:bg-[#FDF4F3] text-[11px] cursor-pointer"
                  >
                    <span>Fix Pg {issue.pageNumber}</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Non-Critical Warnings */}
      {hasWarnings && (
        <section className="space-y-2">
          <h3 className="text-[11px] uppercase tracking-[0.14em] text-[#8B7355] font-medium">
            Preflight Warnings ({report.warnings.length})
          </h3>
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {report.warnings.map((issue) => (
              <div
                key={issue.id}
                data-testid={`preflight-warning-${issue.code}`}
                className="p-3 bg-white border border-[#E8E0D6] flex items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] uppercase text-[#8B7355]">
                      {issue.category}
                    </span>
                    <p className="font-medium text-[#292826]">{issue.title}</p>
                  </div>
                  <p className="text-[#66615A]">{issue.message}</p>
                </div>
                {issue.pageId && (
                  <button
                    type="button"
                    onClick={() => onJumpToIssue(issue)}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 border border-[#E8E0D6] text-[#292826] hover:bg-[#F7F4EF] text-[11px] cursor-pointer"
                  >
                    <span>Inspect Pg {issue.pageNumber}</span>
                  </button>
                )}
              </div>
            ))}
          </div>

          {!hasBlocking && (
            <label className="flex items-start gap-2.5 p-3 bg-[#FAF7F2] border border-[#8B7355]/40 text-xs text-[#292826] cursor-pointer">
              <input
                type="checkbox"
                data-testid="checkbox-acknowledge-warnings"
                checked={warningsAcknowledged}
                onChange={(e) => onToggleAcknowledge(e.target.checked)}
                className="mt-0.5 accent-[#292826]"
              />
              <span>
                I have reviewed the {report.warnings.length} preflight{' '}
                {report.warnings.length === 1 ? 'warning' : 'warnings'} above and want to proceed
                with PDF export.
              </span>
            </label>
          )}
        </section>
      )}

      {/* Image Resolution & Typography Audit Summary Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Image DPI Audit */}
        <div className="bg-white border border-[#E8E0D6] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-medium text-[#292826] flex items-center gap-1.5">
              <Image className="w-3.5 h-3.5 text-[#8B7355]" />
              <span>Cropped Image Resolution Audit ({report.imageAudits.length})</span>
            </h4>
            <span className="font-mono text-[10px] text-[#66615A]">Actual cropped DPI</span>
          </div>

          {report.imageAudits.length === 0 ? (
            <p className="text-xs text-[#66615A]">No placed photographs in selected pages.</p>
          ) : (
            <div className="max-h-36 overflow-y-auto divide-y divide-[#E8E0D6]/70 text-[11px]">
              {report.imageAudits.map((img) => (
                <div
                  key={`${img.pageId}_${img.objectId}`}
                  className="py-1.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[#292826] truncate">
                      Pg {img.pageNumber} · {img.objectLabel}
                    </p>
                    <p className="font-mono text-[10px] text-[#66615A]">
                      {img.croppedWidthPx}×{img.croppedHeightPx} px → {img.frameWidthIn}"×
                      {img.frameHeightIn}"
                    </p>
                  </div>
                  <span
                    className={`font-mono text-[11px] shrink-0 font-medium ${
                      img.meetsTarget
                        ? 'text-[#2E6B47]'
                        : img.meetsWarningThreshold
                        ? 'text-[#8B7355]'
                        : 'text-[#8F352E]'
                    }`}
                  >
                    {img.effectiveDpi} DPI
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Typography & Font Embedding Audit */}
        <div className="bg-white border border-[#E8E0D6] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-medium text-[#292826] flex items-center gap-1.5">
              <Type className="w-3.5 h-3.5 text-[#8B7355]" />
              <span>Typography & Font Embedding ({report.fontAudits.length})</span>
            </h4>
            <span className="font-mono text-[10px] text-[#66615A]">SIL OFL TrueType</span>
          </div>

          {report.fontAudits.length === 0 ? (
            <p className="text-xs text-[#66615A]">No text layers in selected pages.</p>
          ) : (
            <div className="max-h-36 overflow-y-auto divide-y divide-[#E8E0D6]/70 text-[11px]">
              {report.fontAudits.map((font) => (
                <div
                  key={`${font.fontFamily}_${font.fontWeight}_${font.fontStyle}`}
                  className="py-1.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[#292826] truncate">
                      {font.fontFamily}{' '}
                      <span className="text-[#66615A]">
                        ({font.fontWeight} {font.fontStyle})
                      </span>
                    </p>
                    <p className="font-mono text-[10px] text-[#66615A] truncate">
                      {font.embeddable
                        ? `Embeds ${font.embeddedFontName}`
                        : `Replacement: ${font.fallbackFontName}`}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-[10px] shrink-0 ${
                      font.embeddable ? 'text-[#2E6B47]' : 'text-[#8B7355]'
                    }`}
                  >
                    {font.embeddable ? 'EMBEDDED' : 'FALLBACK'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
