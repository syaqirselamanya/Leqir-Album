import type { AlbumDimensions } from '../../types/album';
import type { PdfExportConfig } from '../../types/pdfExport';
import { resolveBleedMetrics } from '../../features/pdf/coordinateConverter';
import { formatPhysicalDimensions } from '../../utils/albumGeometry';
import { getPageSizePt } from '../../features/editor/coordinates';

interface ExportConfigPanelProps {
  config: PdfExportConfig;
  dimensions: AlbumDimensions;
  totalAlbumPages: number;
  selectedSheetCount: number;
  onChange: (updater: (prev: PdfExportConfig) => PdfExportConfig) => void;
}

export function ExportConfigPanel({
  config,
  dimensions,
  totalAlbumPages,
  selectedSheetCount,
  onChange,
}: ExportConfigPanelProps) {
  const { bleedMm, bleedPt } = resolveBleedMetrics(config);
  const pageGeom = getPageSizePt(dimensions);
  const sheetTrimW =
    config.impositionMode === 'double-spread' ? pageGeom.widthPt * 2 : pageGeom.widthPt;
  const mediaW = Math.round((sheetTrimW + bleedPt * 2) * 100) / 100;
  const mediaH = Math.round((pageGeom.heightPt + bleedPt * 2) * 100) / 100;

  return (
    <div data-testid="export-config-panel" className="space-y-5 text-xs">
      {/* 1. EXPORT PROFILE SELECTION */}
      <section className="space-y-2">
        <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] font-medium">
          1. Export Profile
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            data-testid="profile-digital"
            onClick={() =>
              onChange((prev) => ({
                ...prev,
                profile: 'digital',
                imageQuality: 0.82,
                minWarningDpi: 120,
              }))
            }
            className={`text-left p-4 border transition-colors cursor-pointer ${
              config.profile === 'digital'
                ? 'border-[#292826] bg-[#FAF7F2]'
                : 'border-[#E8E0D6] bg-white hover:border-[#A9A39B]'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-serif text-base text-[#292826]">Profile A · Digital PDF</span>
              <span className="font-mono text-[10px] text-[#66615A]">150 DPI Target</span>
            </div>
            <p className="text-[11px] text-[#66615A] leading-relaxed">
              Optimized for digital viewing, client review, and personal archives with embedded
              vector fonts and compact image compression.
            </p>
          </button>

          <button
            type="button"
            data-testid="profile-print-300dpi"
            onClick={() =>
              onChange((prev) => ({
                ...prev,
                profile: 'print-300dpi',
                imageQuality: 0.96,
                minWarningDpi: 240,
              }))
            }
            className={`text-left p-4 border transition-colors cursor-pointer ${
              config.profile === 'print-300dpi'
                ? 'border-[#292826] bg-[#FAF7F2]'
                : 'border-[#E8E0D6] bg-white hover:border-[#A9A39B]'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-serif text-base text-[#292826]">
                Profile B · High Resolution PDF
              </span>
              <span className="font-mono text-[10px] text-[#8B7355] font-medium">
                300 DPI Print
              </span>
            </div>
            <p className="text-[11px] text-[#66615A] leading-relaxed">
              Print-oriented master preserving untouched original high-resolution photographs,
              exact physical TrimBox/BleedBox boundaries, and embedded TrueType typography.
            </p>
          </button>
        </div>
      </section>

      {/* 2. IMPOSITION, PAGE RANGE & ORDERING */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#E8E0D6]">
        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] font-medium">
            2. Page Imposition & Range
          </p>

          <div>
            <span className="block text-[11px] text-[#66615A] mb-1">Layout Imposition</span>
            <div className="grid grid-cols-2 border border-[#E8E0D6]">
              <button
                type="button"
                data-testid="imposition-single"
                onClick={() => onChange((prev) => ({ ...prev, impositionMode: 'single-page' }))}
                className={`py-2 cursor-pointer ${
                  config.impositionMode === 'single-page'
                    ? 'bg-[#292826] text-white'
                    : 'bg-white text-[#66615A] hover:text-[#292826]'
                }`}
              >
                Single Pages (Default)
              </button>
              <button
                type="button"
                data-testid="imposition-spread"
                onClick={() => onChange((prev) => ({ ...prev, impositionMode: 'double-spread' }))}
                className={`py-2 cursor-pointer ${
                  config.impositionMode === 'double-spread'
                    ? 'bg-[#292826] text-white'
                    : 'bg-white text-[#66615A] hover:text-[#292826]'
                }`}
              >
                Double-Page Spreads
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="pdf-page-scope" className="block text-[11px] text-[#66615A] mb-1">
              Page Scope
            </label>
            <select
              id="pdf-page-scope"
              value={config.pageScope}
              onChange={(e) => {
                const scope = e.target.value as PdfExportConfig['pageScope'];
                onChange((prev) => ({
                  ...prev,
                  pageScope: scope,
                  coverMode:
                    scope === 'cover-only'
                      ? 'cover-separate'
                      : scope === 'interior-only'
                      ? 'interior-only'
                      : 'included',
                }));
              }}
              className="w-full px-3 py-2 bg-white border border-[#E8E0D6] text-[#292826]"
            >
              <option value="all">All Album Pages ({totalAlbumPages})</option>
              <option value="custom-range">Custom Page Range</option>
              <option value="cover-only">Cover Only (Separate PDF)</option>
              <option value="interior-only">Interior Pages Only</option>
            </select>
          </div>

          {config.pageScope === 'custom-range' && (
            <div>
              <label htmlFor="pdf-custom-range" className="block text-[11px] text-[#66615A] mb-1">
                Page Numbers / Ranges (1–{totalAlbumPages})
              </label>
              <input
                id="pdf-custom-range"
                data-testid="input-custom-page-range"
                type="text"
                placeholder="e.g. 1, 2-4, 6"
                value={config.customPageRange}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, customPageRange: e.target.value }))
                }
                className="w-full px-3 py-2 bg-white border border-[#E8E0D6] font-mono text-xs text-[#292826]"
              />
            </div>
          )}

          <div>
            <label htmlFor="pdf-page-order" className="block text-[11px] text-[#66615A] mb-1">
              Page Ordering
            </label>
            <select
              id="pdf-page-order"
              value={config.pageOrder}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  pageOrder: e.target.value as 'normal' | 'reverse',
                }))
              }
              className="w-full px-3 py-2 bg-white border border-[#E8E0D6] text-[#292826]"
            >
              <option value="normal">Standard Sequence (1 → {totalAlbumPages})</option>
              <option value="reverse">Reverse Sequence ({totalAlbumPages} → 1)</option>
            </select>
          </div>
        </div>

        {/* 3. BLEED & SAFE MARGINS */}
        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] font-medium">
            3. Bleed & Print Boundaries
          </p>

          <div>
            <span className="block text-[11px] text-[#66615A] mb-1">Bleed Specification</span>
            <div className="grid grid-cols-3 border border-[#E8E0D6]">
              {(['none', '3mm', 'custom'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  data-testid={`bleed-${preset}`}
                  onClick={() => onChange((prev) => ({ ...prev, bleedPreset: preset }))}
                  className={`py-2 cursor-pointer ${
                    config.bleedPreset === preset
                      ? 'bg-[#292826] text-white'
                      : 'bg-white text-[#66615A] hover:text-[#292826]'
                  }`}
                >
                  {preset === 'none' ? 'No Bleed' : preset === '3mm' ? '3 mm Bleed' : 'Custom'}
                </button>
              ))}
            </div>
          </div>

          {config.bleedPreset === 'custom' && (
            <div>
              <label htmlFor="pdf-custom-bleed" className="block text-[11px] text-[#66615A] mb-1">
                Custom Bleed (mm per outer edge, 0–25 mm)
              </label>
              <input
                id="pdf-custom-bleed"
                type="number"
                min={0}
                max={25}
                step={0.5}
                value={config.customBleedMm}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    customBleedMm: Math.max(0, Math.min(25, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full px-3 py-1.5 bg-white border border-[#E8E0D6] font-mono text-[#292826]"
              />
            </div>
          )}

          <div className="space-y-1.5 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.showTrimMarks}
                disabled={bleedMm <= 0}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, showTrimMarks: e.target.checked }))
                }
                className="accent-[#292826]"
              />
              <span className={bleedMm <= 0 ? 'text-[#A9A39B]' : 'text-[#292826]'}>
                Include corner trim marks in bleed zone
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.showSafeMarginGuides}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, showSafeMarginGuides: e.target.checked }))
                }
                className="accent-[#292826]"
              />
              <span className="text-[#292826]">
                Render safe margin proof guides ({dimensions.safeMarginIn}" inset)
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.includePageNumbers}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, includePageNumbers: e.target.checked }))
                }
                className="accent-[#292826]"
              />
              <span className="text-[#292826]">Include editorial page numbers on interior pages</span>
            </label>
          </div>

          {/* Live Physical Geometry Readout */}
          <div className="p-2.5 bg-[#F7F4EF] border border-[#E8E0D6] font-mono text-[10px] text-[#292826] space-y-0.5">
            <p>Trim: {formatPhysicalDimensions(dimensions)}</p>
            <p>
              PDF MediaBox: {mediaW} × {mediaH} pt ({bleedMm} mm bleed) · {selectedSheetCount}{' '}
              {selectedSheetCount === 1 ? 'sheet' : 'sheets'}
            </p>
          </div>
        </div>
      </section>

      {/* 4. COVER & SPINE CONFIGURATION */}
      <section className="pt-3 border-t border-[#E8E0D6] space-y-3">
        <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] font-medium">
          4. Cover & Optional Spine Configuration
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label htmlFor="pdf-cover-mode" className="block text-[11px] text-[#66615A] mb-1">
              Cover Export Mode
            </label>
            <select
              id="pdf-cover-mode"
              value={config.coverMode}
              onChange={(e) => {
                const mode = e.target.value as PdfExportConfig['coverMode'];
                onChange((prev) => ({
                  ...prev,
                  coverMode: mode,
                  pageScope:
                    mode === 'cover-separate'
                      ? 'cover-only'
                      : mode === 'interior-only'
                      ? 'interior-only'
                      : prev.pageScope === 'cover-only' || prev.pageScope === 'interior-only'
                      ? 'all'
                      : prev.pageScope,
                }));
              }}
              className="w-full px-3 py-2 bg-white border border-[#E8E0D6] text-[#292826]"
            >
              <option value="included">Include Cover in Complete PDF</option>
              <option value="cover-separate">Export Cover as Separate PDF</option>
              <option value="interior-only">Export Interior Pages Only</option>
            </select>
          </div>

          <div>
            <label htmlFor="pdf-spine-width" className="block text-[11px] text-[#66615A] mb-1">
              Spine Width (mm · Optional)
            </label>
            <input
              id="pdf-spine-width"
              data-testid="input-spine-width"
              type="number"
              min={0}
              max={120}
              step={0.5}
              placeholder="Unconfigured (leave blank)"
              value={config.spineWidthMm === null ? '' : config.spineWidthMm}
              onChange={(e) => {
                const raw = e.target.value.trim();
                onChange((prev) => ({
                  ...prev,
                  spineWidthMm: raw === '' ? null : Math.max(0, Math.min(120, Number(raw) || 0)),
                }));
              }}
              className="w-full px-3 py-2 bg-white border border-[#E8E0D6] font-mono text-[#292826]"
            />
          </div>

          <div className="flex flex-col justify-center gap-1.5 pt-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeFrontCover}
                disabled={config.coverMode === 'interior-only'}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, includeFrontCover: e.target.checked }))
                }
                className="accent-[#292826]"
              />
              <span>Include Front Cover</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeBackCover}
                disabled={config.coverMode === 'interior-only'}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, includeBackCover: e.target.checked }))
                }
                className="accent-[#292826]"
              />
              <span>Include Back Cover</span>
            </label>
          </div>
        </div>

        {config.spineWidthMm !== null && config.spineWidthMm > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-[#FAF7F2] border border-[#E8E0D6] p-3">
            <div>
              <label htmlFor="pdf-spine-title" className="block text-[11px] text-[#66615A] mb-1">
                Vertical Spine Title
              </label>
              <input
                id="pdf-spine-title"
                type="text"
                maxLength={80}
                value={config.spineTitleText}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, spineTitleText: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8E0D6] text-[#292826]"
              />
            </div>
            <div>
              <label htmlFor="pdf-spine-bg" className="block text-[11px] text-[#66615A] mb-1">
                Spine Background Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="pdf-spine-bg"
                  type="color"
                  value={config.spineBackgroundColor || '#FAF7F2'}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, spineBackgroundColor: e.target.value }))
                  }
                  className="w-8 h-7 border border-[#E8E0D6] bg-white cursor-pointer"
                />
                <span className="font-mono text-[11px] text-[#292826]">
                  {config.spineBackgroundColor}
                </span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 5. IMAGE QUALITY & PDF METADATA */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#E8E0D6]">
        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] font-medium">
            5. Image Quality & DPI Warning
          </p>

          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <label htmlFor="pdf-img-quality" className="text-[#66615A]">
                {config.profile === 'digital'
                  ? 'Digital JPEG Optimization Quality'
                  : 'Format Conversion Quality (WebP/TIFF)'}
              </label>
              <span className="font-mono text-[#292826]">
                {Math.round(config.imageQuality * 100)}%
              </span>
            </div>
            <input
              id="pdf-img-quality"
              type="range"
              min={0.65}
              max={1}
              step={0.01}
              value={config.imageQuality}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, imageQuality: Number(e.target.value) }))
              }
              className="w-full accent-[#292826]"
            />
            <p className="text-[10px] text-[#66615A] mt-0.5">
              {config.profile === 'print-300dpi'
                ? 'Native JPEG & PNG originals are embedded directly without re-compression.'
                : 'Balances crisp screen viewing with shareable file size.'}
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <label htmlFor="pdf-min-dpi" className="text-[#66615A]">
                Low-Resolution Warning Threshold
              </label>
              <span className="font-mono text-[#292826]">{config.minWarningDpi} DPI</span>
            </div>
            <input
              id="pdf-min-dpi"
              type="range"
              min={120}
              max={300}
              step={10}
              value={config.minWarningDpi}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, minWarningDpi: Number(e.target.value) }))
              }
              className="w-full accent-[#292826]"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] font-medium">
            6. PDF Document Metadata
          </p>
          <div>
            <label htmlFor="pdf-meta-title" className="block text-[11px] text-[#66615A] mb-0.5">
              Document Title
            </label>
            <input
              id="pdf-meta-title"
              type="text"
              maxLength={160}
              value={config.metadata.title}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  metadata: { ...prev.metadata, title: e.target.value },
                }))
              }
              className="w-full px-2.5 py-1.5 bg-white border border-[#E8E0D6] text-[#292826]"
            />
          </div>
          <div>
            <label htmlFor="pdf-meta-author" className="block text-[11px] text-[#66615A] mb-0.5">
              Author / Studio (Optional — never auto-fills private email)
            </label>
            <input
              id="pdf-meta-author"
              data-testid="input-pdf-author"
              type="text"
              maxLength={120}
              placeholder="e.g. Atelier Studio Photography"
              value={config.metadata.author}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  metadata: { ...prev.metadata, author: e.target.value },
                }))
              }
              className="w-full px-2.5 py-1.5 bg-white border border-[#E8E0D6] text-[#292826]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="pdf-meta-subject" className="block text-[11px] text-[#66615A] mb-0.5">
                Subject
              </label>
              <input
                id="pdf-meta-subject"
                type="text"
                maxLength={200}
                value={config.metadata.subject}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    metadata: { ...prev.metadata, subject: e.target.value },
                  }))
                }
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8E0D6] text-[#292826]"
              />
            </div>
            <div>
              <label htmlFor="pdf-meta-keywords" className="block text-[11px] text-[#66615A] mb-0.5">
                Keywords
              </label>
              <input
                id="pdf-meta-keywords"
                type="text"
                maxLength={200}
                value={config.metadata.keywords}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    metadata: { ...prev.metadata, keywords: e.target.value },
                  }))
                }
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8E0D6] text-[#292826]"
              />
            </div>
          </div>
          <p className="text-[10px] text-[#66615A]">
            Creator Application: <span className="font-mono text-[#292826]">LEQIR ALBUM</span>
          </p>
        </div>
      </section>
    </div>
  );
}
