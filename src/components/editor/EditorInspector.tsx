import {
  AlertTriangle,
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  Camera,
  Copy,
  Crop,
  Eye,
  EyeOff,
  ImageOff,
  Italic,
  Lock,
  RotateCcw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useEditorStore } from '../../store/editorStore';
import { useAssetLibraryStore } from '../../store/assetLibraryStore';
import { evaluateCroppedFrameResolution } from '../../features/assets/resolutionEngine';
import type {
  EditorialFontFamily,
  ImageCanvasObject,
  ShapeCanvasObject,
  TextCanvasObject,
} from '../../types/album';
import {
  displayUnitToPt,
  ptToDisplayUnit,
  round2,
  type DisplayUnit,
} from '../../features/editor/coordinates';
import { computeSpreadGeometry, formatPhysicalDimensions } from '../../utils/albumGeometry';

const FONT_FAMILIES: EditorialFontFamily[] = [
  'Cormorant Garamond',
  'Playfair Display',
  'Plus Jakarta Sans',
  'IBM Plex Mono',
];

const TEXT_SWATCHES = ['#292826', '#66615A', '#8F352E', '#FFFFFF', '#A9A39B'];

export function EditorInspector() {
  const {
    project,
    pages,
    activePageId,
    selectedObjectIds,
    croppingObjectId,
    displayUnit,
    snapEnabled,
    photos,
    setDisplayUnit,
    toggleSnap,
    setCroppingObjectId,
    setEditingTextId,
    updateObjectProps,
    replaceImageSrc,
    clearImageFromFrame,
    alignSelected,
    duplicateSelectedObjects,
    deleteSelectedObjects,
    toggleLockLayer,
    toggleHideLayer,
    renamePage,
    updatePageBackground,
  } = useEditorStore();

  const libraryAssets = useAssetLibraryStore((s) => s.assets);
  const minWarningDpi = useAssetLibraryStore((s) => s.minWarningDpi);
  const setMinWarningDpi = useAssetLibraryStore((s) => s.setMinWarningDpi);

  if (!project) return null;
  const activePage = pages.find((p) => p.id === activePageId);
  if (!activePage) return null;

  const selectedObjects = activePage.objects.filter((o) => selectedObjectIds.includes(o.id));
  const singleObj = selectedObjects.length === 1 ? selectedObjects[0] : null;
  const geometry = computeSpreadGeometry(project.dimensions);

  const unitLabel = displayUnit;

  // ============================================================================
  // MULTI-SELECTION INSPECTOR
  // ============================================================================
  if (selectedObjects.length > 1) {
    return (
      <aside className="hidden lg:block w-72 shrink-0 bg-white border-l border-[#E8E0D6] p-4 overflow-y-auto z-10">
        <div className="space-y-4">
          <div>
            <p className="text-[10px] uppercase tracking-[0.16em] text-[#66615A]">Multi-Selection</p>
            <h2 className="font-serif text-xl text-[#292826] mt-0.5">
              {selectedObjects.length} Objects Selected
            </h2>
          </div>

          <div className="pt-3 border-t border-[#E8E0D6] space-y-2">
            <p className="text-[11px] font-medium text-[#292826]">Align Selection</p>
            <div className="grid grid-cols-6 gap-1">
              <button type="button" onClick={() => alignSelected('left')} title="Align Left" className="p-2 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignStartVertical className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => alignSelected('center-h')} title="Center Horizontally" className="p-2 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignCenterVertical className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => alignSelected('right')} title="Align Right" className="p-2 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignEndVertical className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => alignSelected('top')} title="Align Top" className="p-2 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignStartHorizontal className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => alignSelected('center-v')} title="Center Vertically" className="p-2 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignCenterHorizontal className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => alignSelected('bottom')} title="Align Bottom" className="p-2 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignEndHorizontal className="w-3.5 h-3.5" /></button>
            </div>
          </div>

          <div className="pt-3 border-t border-[#E8E0D6] grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={duplicateSelectedObjects}
              className="inline-flex items-center justify-center gap-1.5 py-2 border border-[#E8E0D6] hover:border-[#292826] text-xs text-[#292826] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Duplicate
            </button>
            <button
              type="button"
              onClick={deleteSelectedObjects}
              className="inline-flex items-center justify-center gap-1.5 py-2 border border-[#E8E0D6] hover:border-[#8F352E] text-xs text-[#8F352E] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>
      </aside>
    );
  }

  // ============================================================================
  // PAGE PROPERTIES INSPECTOR (NOTHING SELECTED)
  // ============================================================================
  if (!singleObj) {
    return (
      <aside
        data-testid="inspector-page"
        className="hidden lg:block w-72 shrink-0 bg-white border-l border-[#E8E0D6] p-4 overflow-y-auto z-10"
      >
        <div className="space-y-4">
          <div>
            <p className="text-[10px] uppercase tracking-[0.16em] text-[#66615A]">Page Properties</p>
            <h2 className="font-serif text-xl text-[#292826] mt-0.5">
              {activePage.type === 'cover'
                ? 'Front Cover'
                : activePage.type === 'backCover'
                ? 'Back Cover'
                : `Inside Page ${activePage.pageNumber}`}
            </h2>
          </div>

          {/* Page Name */}
          <div className="pt-3 border-t border-[#E8E0D6] space-y-1.5">
            <label htmlFor="inspector-page-name" className="block text-[11px] text-[#66615A]">
              Page Label
            </label>
            <input
              id="inspector-page-name"
              type="text"
              value={activePage.name ?? ''}
              maxLength={80}
              placeholder={`Page ${activePage.pageNumber}`}
              onChange={(e) => renamePage(activePage.id, e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-[#E8E0D6] focus:border-[#292826] outline-none bg-white"
            />
          </div>

          {/* Background Colour */}
          <div className="space-y-1.5">
            <label htmlFor="inspector-page-bg" className="block text-[11px] text-[#66615A]">
              Paper Ground Colour
            </label>
            <div className="flex items-center gap-2">
              <input
                id="inspector-page-bg"
                type="color"
                value={activePage.backgroundColor || '#FFFFFF'}
                onChange={(e) => updatePageBackground(e.target.value, activePage.id)}
                className="w-8 h-8 border border-[#E8E0D6] cursor-pointer bg-white"
              />
              <span className="font-mono text-xs text-[#292826]">
                {activePage.backgroundColor}
              </span>
            </div>
          </div>

          {/* Measurement Unit & Snapping */}
          <div className="pt-3 border-t border-[#E8E0D6] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#66615A]">Inspector Unit</span>
              <div className="inline-flex border border-[#E8E0D6]">
                {(['in', 'mm', 'pt'] as DisplayUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setDisplayUnit(u)}
                    className={`px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                      displayUnit === u
                        ? 'bg-[#292826] text-white'
                        : 'bg-white text-[#66615A] hover:text-[#292826]'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#66615A]">Smart Object Snapping</span>
              <button
                type="button"
                onClick={toggleSnap}
                className={`px-2.5 py-0.5 text-[11px] border cursor-pointer ${
                  snapEnabled
                    ? 'border-[#292826] bg-[#292826] text-white'
                    : 'border-[#E8E0D6] bg-white text-[#66615A]'
                }`}
              >
                {snapEnabled ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          {/* Physical Document Spec */}
          <dl className="space-y-2 pt-3 border-t border-[#E8E0D6] text-xs">
            <div className="flex justify-between">
              <dt className="text-[#66615A]">Trim Size</dt>
              <dd className="font-mono tabular-nums text-[#292826]">
                {formatPhysicalDimensions(project.dimensions)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#66615A]">PDF Media Box</dt>
              <dd className="font-mono tabular-nums text-[#292826]">
                {geometry.pdfWidthPt} × {geometry.pdfHeightPt} pt
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#66615A]">Bleed / Safe</dt>
              <dd className="font-mono tabular-nums text-[#292826]">
                {project.dimensions.bleedIn}" / {project.dimensions.safeMarginIn}"
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#66615A]">300 DPI Raster</dt>
              <dd className="font-mono tabular-nums text-[#292826]">
                {geometry.printWidthPx} × {geometry.printHeightPx} px
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#66615A]">Editable Layers</dt>
              <dd className="font-mono tabular-nums text-[#292826]">{activePage.objects.length}</dd>
            </div>
          </dl>
        </div>
      </aside>
    );
  }

  // ============================================================================
  // SINGLE OBJECT INSPECTOR
  // ============================================================================

  const handleNumberChange = (field: 'x' | 'y' | 'width' | 'height', raw: string) => {
    const num = parseFloat(raw);
    if (!Number.isFinite(num)) return;
    let ptVal = displayUnitToPt(num, displayUnit);
    if (field === 'width') ptVal = Math.max(12, ptVal);
    if (field === 'height') ptVal = Math.max(singleObj.type === 'line' ? 2 : 10, ptVal);
    updateObjectProps(singleObj.id, { [field]: ptVal }, `Update ${field}`);
  };

  const isCroppingThis = croppingObjectId === singleObj.id;

  return (
    <aside
      data-testid="inspector-object"
      className="hidden lg:block w-72 shrink-0 bg-white border-l border-[#E8E0D6] p-4 overflow-y-auto z-10"
    >
      <div className="space-y-4">
        {/* Header + Lock / Hide / Duplicate / Delete */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.16em] text-[#66615A] capitalize">
              {singleObj.type} Object
            </p>
            <h2 className="font-serif text-lg text-[#292826] truncate">
              {singleObj.label || singleObj.type}
            </h2>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => toggleHideLayer(singleObj.id, activePage.id)}
              title={singleObj.visible ? 'Hide' : 'Show'}
              className="p-1.5 text-[#66615A] hover:text-[#292826] cursor-pointer"
            >
              {singleObj.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => toggleLockLayer(singleObj.id, activePage.id)}
              title={singleObj.locked ? 'Unlock' : 'Lock'}
              className="p-1.5 text-[#66615A] hover:text-[#292826] cursor-pointer"
            >
              {singleObj.locked ? <Lock className="w-3.5 h-3.5 text-[#292826]" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={duplicateSelectedObjects}
              title="Duplicate (Ctrl+D)"
              className="p-1.5 text-[#66615A] hover:text-[#292826] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={deleteSelectedObjects}
              disabled={singleObj.locked}
              title="Delete"
              className="p-1.5 text-[#66615A] hover:text-[#8F352E] disabled:opacity-30 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* ALIGN TO PAGE */}
        <div className="grid grid-cols-6 gap-1 pt-2 border-t border-[#E8E0D6]">
          <button type="button" onClick={() => alignSelected('left')} title="Align Page Left" className="p-1.5 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignStartVertical className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => alignSelected('center-h')} title="Center Horizontally on Page" className="p-1.5 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignCenterVertical className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => alignSelected('right')} title="Align Page Right" className="p-1.5 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignEndVertical className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => alignSelected('top')} title="Align Page Top" className="p-1.5 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignStartHorizontal className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => alignSelected('center-v')} title="Center Vertically on Page" className="p-1.5 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignCenterHorizontal className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => alignSelected('bottom')} title="Align Page Bottom" className="p-1.5 border border-[#E8E0D6] hover:border-[#292826] flex justify-center cursor-pointer"><AlignEndHorizontal className="w-3.5 h-3.5" /></button>
        </div>

        {/* GEOMETRY CONTROLS */}
        <div className="pt-2 border-t border-[#E8E0D6] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#292826]">Position & Size</span>
            <div className="inline-flex border border-[#E8E0D6]">
              {(['in', 'mm', 'pt'] as DisplayUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setDisplayUnit(u)}
                  className={`px-1.5 py-0.5 font-mono text-[10px] cursor-pointer ${
                    displayUnit === u ? 'bg-[#292826] text-white' : 'text-[#66615A]'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="block">
              <span className="text-[10px] text-[#66615A]">X ({unitLabel})</span>
              <input
                type="number"
                step={displayUnit === 'in' ? 0.1 : 1}
                disabled={singleObj.locked}
                value={ptToDisplayUnit(singleObj.x, displayUnit)}
                onChange={(e) => handleNumberChange('x', e.target.value)}
                className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6] focus:border-[#292826] outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-[#66615A]">Y ({unitLabel})</span>
              <input
                type="number"
                step={displayUnit === 'in' ? 0.1 : 1}
                disabled={singleObj.locked}
                value={ptToDisplayUnit(singleObj.y, displayUnit)}
                onChange={(e) => handleNumberChange('y', e.target.value)}
                className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6] focus:border-[#292826] outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-[#66615A]">W ({unitLabel})</span>
              <input
                type="number"
                step={displayUnit === 'in' ? 0.1 : 1}
                disabled={singleObj.locked}
                value={ptToDisplayUnit(singleObj.width, displayUnit)}
                onChange={(e) => handleNumberChange('width', e.target.value)}
                className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6] focus:border-[#292826] outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-[#66615A]">H ({unitLabel})</span>
              <input
                type="number"
                step={displayUnit === 'in' ? 0.1 : 1}
                disabled={singleObj.locked}
                value={ptToDisplayUnit(singleObj.height, displayUnit)}
                onChange={(e) => handleNumberChange('height', e.target.value)}
                className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6] focus:border-[#292826] outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10px] text-[#66615A]">Rotation (°)</span>
              <input
                type="number"
                step={1}
                disabled={singleObj.locked}
                value={Math.round(singleObj.rotation)}
                onChange={(e) =>
                  updateObjectProps(
                    singleObj.id,
                    { rotation: round2(parseFloat(e.target.value) || 0) },
                    'Rotate object'
                  )
                }
                className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6] focus:border-[#292826] outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-[#66615A]">
                Opacity ({Math.round(singleObj.opacity * 100)}%)
              </span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                disabled={singleObj.locked}
                value={singleObj.opacity}
                onChange={(e) =>
                  updateObjectProps(
                    singleObj.id,
                    { opacity: parseFloat(e.target.value) },
                    'Change opacity'
                  )
                }
                className="w-full mt-2 accent-[#292826] cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* ================================================================ */}
        {/* IMAGE PROPERTIES */}
        {/* ================================================================ */}
        {singleObj.type === 'image' && (() => {
          const imgObj = singleObj as ImageCanvasObject;
          const linkedAsset =
            libraryAssets.find((a) => imgObj.assetId && a.id === imgObj.assetId) ??
            libraryAssets.find(
              (a) =>
                !a.isTrashed &&
                imgObj.src &&
                (a.originalUrl === imgObj.src ||
                  a.previewUrl === imgObj.src ||
                  a.thumbnailUrl === imgObj.src)
            ) ??
            null;
          const isMissingAsset = Boolean(
            (imgObj.assetId && !linkedAsset) ||
              (linkedAsset && linkedAsset.isTrashed) ||
              (imgObj.src && imgObj.src.startsWith('missing://'))
          );
          const effectiveWidthPx = imgObj.originalWidthPx || linkedAsset?.widthPx || 1800;
          const effectiveHeightPx = imgObj.originalHeightPx || linkedAsset?.heightPx || 1200;
          const resolutionReport = imgObj.src
            ? evaluateCroppedFrameResolution(
                {
                  width: imgObj.width,
                  height: imgObj.height,
                  originalWidthPx: effectiveWidthPx,
                  originalHeightPx: effectiveHeightPx,
                  fitMode: imgObj.fitMode,
                  cropScale: imgObj.cropScale,
                },
                {
                  targetDpi: project.dimensions.targetDpi,
                  minWarningDpi,
                }
              )
            : null;
          const dpiToneClass = !resolutionReport
            ? ''
            : resolutionReport.tier === 'excellent'
              ? 'bg-[#F2F7F4] border-[#2F5E45]/30 text-[#2F5E45]'
              : resolutionReport.tier === 'good'
                ? 'bg-[#F7F4EF] border-[#E8E0D6] text-[#292826]'
                : resolutionReport.tier === 'low'
                  ? 'bg-[#FDF8EE] border-[#C99B52]/50 text-[#7A541C]'
                  : 'bg-[#FDF4F3] border-[#8F352E]/40 text-[#8F352E]';
          const activeReplaceChoices = libraryAssets
            .filter((a) => !a.isTrashed)
            .slice(0, 6)
            .map((a) => ({
              id: a.id,
              name: a.fileName,
              src: a.previewUrl || a.originalUrl || a.thumbnailUrl || '',
              thumbnailUrl: a.thumbnailUrl || a.previewUrl || a.originalUrl || '',
              widthPx: a.widthPx,
              heightPx: a.heightPx,
              source: (a.id.startsWith('sample_') ? 'studio-sample' : 'uploaded') as
                | 'uploaded'
                | 'studio-sample',
            }));
          const quickReplaceList = activeReplaceChoices.length > 0 ? activeReplaceChoices : photos.slice(0, 6);

          return (
            <div className="pt-3 border-t border-[#E8E0D6] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-[#292826]">Photograph & Framing</p>
                {imgObj.src && (
                  <button
                    type="button"
                    data-testid="btn-toggle-crop"
                    onClick={() => setCroppingObjectId(isCroppingThis ? null : imgObj.id)}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] border cursor-pointer ${
                      isCroppingThis
                        ? 'border-[#8F352E] bg-[#8F352E] text-white'
                        : 'border-[#292826] bg-[#F7F4EF] text-[#292826]'
                    }`}
                  >
                    <Crop className="w-3 h-3" />
                    {isCroppingThis ? 'Done Crop' : 'Crop / Pan'}
                  </button>
                )}
              </div>

              {/* Missing / Trashed Asset Warning */}
              {isMissingAsset && (
                <div
                  role="alert"
                  data-testid="inspector-missing-asset"
                  className="p-2.5 bg-[#FDF4F3] border border-[#8F352E]/40 text-[11px] text-[#8F352E] space-y-1"
                >
                  <p className="font-medium flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {linkedAsset?.isTrashed
                        ? 'Linked photograph is in Trash'
                        : 'Linked photograph is missing'}
                    </span>
                  </p>
                  <p className="text-[10px] leading-snug">
                    Select a replacement below or restore the photograph in the Image Library.
                  </p>
                </div>
              )}

              {/* Live Cropped-Area Print Resolution Audit (Phase 4) */}
              {resolutionReport && (
                <div
                  data-testid="inspector-dpi-audit"
                  className={`p-2.5 border text-[11px] space-y-1.5 ${dpiToneClass}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-medium uppercase tracking-[0.08em] text-[10px]">
                      Print Audit · {resolutionReport.label}
                    </span>
                    <span
                      data-testid="inspector-effective-dpi"
                      className="font-mono font-semibold"
                    >
                      {resolutionReport.effectiveDpi} DPI
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-mono text-[10px] opacity-85">
                    <span>
                      Cropped {resolutionReport.croppedSourceWidthPx}×
                      {resolutionReport.croppedSourceHeightPx}px
                    </span>
                    <span>
                      {resolutionReport.frameWidthIn}×{resolutionReport.frameHeightIn}″
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-current/15 text-[10px]">
                    <span>Warning threshold</span>
                    <label className="flex items-center gap-1">
                      <input
                        type="number"
                        min={150}
                        max={300}
                        step={10}
                        aria-label="Minimum DPI threshold"
                        value={minWarningDpi}
                        onChange={(e) => setMinWarningDpi(Number(e.target.value) || 220)}
                        className="w-12 h-5 px-1 bg-white/90 border border-current/30 font-mono text-[10px] text-[#292826] text-right"
                      />
                      <span>DPI</span>
                    </label>
                  </div>
                  {resolutionReport.warningMessage && (
                    <p className="text-[10px] leading-snug pt-0.5 flex items-start gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>{resolutionReport.warningMessage}</span>
                    </p>
                  )}
                </div>
              )}

              {imgObj.src && !imgObj.locked && (
                <button
                  type="button"
                  data-testid="btn-remove-photo-keep-frame"
                  onClick={() => clearImageFromFrame(imgObj.id, activePage.id)}
                  className="w-full py-1.5 px-2.5 border border-[#E8E0D6] hover:border-[#8F352E] text-[11px] text-[#66615A] hover:text-[#8F352E] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ImageOff className="w-3.5 h-3.5" />
                  Remove Photo (Keep Frame)
                </button>
              )}

              {/* Fit Mode */}
              <div>
                <span className="block text-[10px] text-[#66615A] mb-1">Fit Mode</span>
                <div className="grid grid-cols-2 border border-[#E8E0D6]">
                  {(['cover', 'contain'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        updateObjectProps(imgObj.id, { fitMode: mode }, `Set image fit ${mode}`)
                      }
                      className={`py-1.5 text-xs capitalize cursor-pointer ${
                        imgObj.fitMode === mode
                          ? 'bg-[#292826] text-white'
                          : 'bg-white text-[#66615A] hover:text-[#292826]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {/* Non-destructive Crop Zoom & Pan Controls */}
              {imgObj.src && imgObj.fitMode === 'cover' && (
                <div className="space-y-2 bg-[#FAF8F5] border border-[#E8E0D6] p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-[0.12em] text-[#66615A]">
                      Non-Destructive Crop
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateObjectProps(
                          imgObj.id,
                          { cropX: 0, cropY: 0, cropScale: 1 },
                          'Reset image crop'
                        )
                      }
                      className="inline-flex items-center gap-1 text-[10px] text-[#292826] hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      Reset
                    </button>
                  </div>

                  <label className="block">
                    <div className="flex justify-between text-[10px] text-[#66615A]">
                      <span>Crop Zoom</span>
                      <span className="font-mono">{(imgObj.cropScale ?? 1).toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      data-testid="input-crop-zoom"
                      min={1}
                      max={3}
                      step={0.05}
                      value={imgObj.cropScale ?? 1}
                      onChange={(e) =>
                        updateObjectProps(
                          imgObj.id,
                          { cropScale: parseFloat(e.target.value) },
                          'Zoom image crop'
                        )
                      }
                      className="w-full accent-[#292826] cursor-pointer"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[10px] text-[#66615A]">
                      <span>Pan Horizontal</span>
                      <span className="font-mono">{Math.round((imgObj.cropX ?? 0) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={imgObj.cropX ?? 0}
                      onChange={(e) =>
                        updateObjectProps(
                          imgObj.id,
                          { cropX: parseFloat(e.target.value) },
                          'Pan image horizontally'
                        )
                      }
                      className="w-full accent-[#292826] cursor-pointer"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[10px] text-[#66615A]">
                      <span>Pan Vertical</span>
                      <span className="font-mono">{Math.round((imgObj.cropY ?? 0) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={imgObj.cropY ?? 0}
                      onChange={(e) =>
                        updateObjectProps(
                          imgObj.id,
                          { cropY: parseFloat(e.target.value) },
                          'Pan image vertically'
                        )
                      }
                      className="w-full accent-[#292826] cursor-pointer"
                    />
                  </label>
                </div>
              )}

              {/* Border & Corner Radius */}
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] text-[#66615A]">Border (pt)</span>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    step={0.5}
                    value={imgObj.borderWidthPt ?? 0}
                    onChange={(e) =>
                      updateObjectProps(
                        imgObj.id,
                        { borderWidthPt: Math.max(0, parseFloat(e.target.value) || 0) },
                        'Update border width'
                      )
                    }
                    className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6]"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-[#66615A]">Radius (pt)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={imgObj.cornerRadiusPt ?? 0}
                    onChange={(e) =>
                      updateObjectProps(
                        imgObj.id,
                        { cornerRadiusPt: Math.max(0, parseFloat(e.target.value) || 0) },
                        'Update corner radius'
                      )
                    }
                    className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6]"
                  />
                </label>
              </div>

              {imgObj.borderWidthPt > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-[#66615A]">Border Colour</span>
                  <input
                    type="color"
                    value={imgObj.borderColor || '#E8E0D6'}
                    onChange={(e) =>
                      updateObjectProps(
                        imgObj.id,
                        { borderColor: e.target.value },
                        'Change border colour'
                      )
                    }
                    className="w-7 h-7 border border-[#E8E0D6] cursor-pointer"
                  />
                </div>
              )}

              {/* Source Asset & Camera EXIF Summary */}
              {linkedAsset && (
                <div className="pt-2 border-t border-[#E8E0D6] space-y-1 text-[10px] text-[#66615A]">
                  <p className="uppercase tracking-[0.12em]">Source Asset</p>
                  <p className="text-[11px] text-[#292826] truncate font-medium">
                    {linkedAsset.fileName}
                  </p>
                  <p className="font-mono">
                    Original: {linkedAsset.widthPx} × {linkedAsset.heightPx} px
                  </p>
                  {linkedAsset.exif?.cameraModel && (
                    <p className="flex items-center gap-1 text-[#66615A]">
                      <Camera className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {linkedAsset.exif.cameraModel}
                        {linkedAsset.exif.focalLengthMm ? ` · ${linkedAsset.exif.focalLengthMm}mm` : ''}
                        {linkedAsset.exif.aperture ? ` · ${linkedAsset.exif.aperture}` : ''}
                        {linkedAsset.exif.iso ? ` · ISO ${linkedAsset.exif.iso}` : ''}
                      </span>
                    </p>
                  )}
                </div>
              )}

              {/* Quick Replace Image */}
              <div className="pt-2 border-t border-[#E8E0D6]">
                <p className="text-[10px] uppercase tracking-[0.12em] text-[#66615A] mb-1.5">
                  Replace Photograph
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {quickReplaceList.map((photo) => (
                    <button
                      key={`rep_${photo.id}`}
                      type="button"
                      onClick={() => replaceImageSrc(imgObj.id, photo, activePage.id)}
                      title={`Replace with ${photo.name}`}
                      className="aspect-[4/3] overflow-hidden border border-[#E8E0D6] hover:border-[#292826] cursor-pointer"
                    >
                      <img
                        src={photo.thumbnailUrl}
                        alt={photo.name}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}

        {/* ================================================================ */}
        {/* TEXT PROPERTIES */}
        {/* ================================================================ */}
        {singleObj.type === 'text' && (() => {
          const txtObj = singleObj as TextCanvasObject;
          return (
            <div className="pt-3 border-t border-[#E8E0D6] space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-medium text-[#292826]">Typography</p>
                <button
                  type="button"
                  onClick={() => setEditingTextId(txtObj.id)}
                  className="text-[11px] text-[#292826] underline cursor-pointer"
                >
                  Edit on Canvas
                </button>
              </div>

              <textarea
                data-testid="inspector-text-content"
                rows={3}
                value={txtObj.content}
                onChange={(e) =>
                  updateObjectProps(txtObj.id, { content: e.target.value }, 'Edit text content')
                }
                className="w-full p-2 text-xs border border-[#E8E0D6] focus:border-[#292826] outline-none resize-y"
              />

              <label className="block">
                <span className="text-[10px] text-[#66615A]">Typeface</span>
                <select
                  value={txtObj.fontFamily}
                  onChange={(e) =>
                    updateObjectProps(
                      txtObj.id,
                      { fontFamily: e.target.value as EditorialFontFamily },
                      'Change font family'
                    )
                  }
                  className="w-full mt-0.5 px-2 py-1.5 text-xs border border-[#E8E0D6] bg-white"
                >
                  {FONT_FAMILIES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] text-[#66615A]">Size (pt)</span>
                  <input
                    type="number"
                    min={6}
                    max={144}
                    value={txtObj.fontSizePt}
                    onChange={(e) =>
                      updateObjectProps(
                        txtObj.id,
                        { fontSizePt: Math.max(6, parseFloat(e.target.value) || 12) },
                        'Change font size'
                      )
                    }
                    className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6]"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-[#66615A]">Weight</span>
                  <select
                    value={txtObj.fontWeight}
                    onChange={(e) =>
                      updateObjectProps(
                        txtObj.id,
                        { fontWeight: Number(e.target.value) as 400 | 500 | 600 | 700 },
                        'Change font weight'
                      )
                    }
                    className="w-full mt-0.5 px-2 py-1 text-xs border border-[#E8E0D6] bg-white"
                  >
                    <option value={400}>Regular (400)</option>
                    <option value={500}>Medium (500)</option>
                    <option value={600}>SemiBold (600)</option>
                    <option value={700}>Bold (700)</option>
                  </select>
                </label>
              </div>

              {/* Alignment & Italic */}
              <div className="flex items-center gap-1">
                <div className="flex-1 grid grid-cols-3 border border-[#E8E0D6]">
                  {(
                    [
                      ['left', AlignLeft],
                      ['center', AlignCenter],
                      ['right', AlignRight],
                    ] as const
                  ).map(([align, Icon]) => (
                    <button
                      key={align}
                      type="button"
                      onClick={() => updateObjectProps(txtObj.id, { align }, 'Change text align')}
                      className={`py-1.5 flex justify-center cursor-pointer ${
                        txtObj.align === align
                          ? 'bg-[#292826] text-white'
                          : 'bg-white text-[#66615A]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateObjectProps(
                      txtObj.id,
                      { fontStyle: txtObj.fontStyle === 'italic' ? 'normal' : 'italic' },
                      'Toggle italic'
                    )
                  }
                  title="Italic"
                  className={`p-1.5 border cursor-pointer ${
                    txtObj.fontStyle === 'italic'
                      ? 'border-[#292826] bg-[#292826] text-white'
                      : 'border-[#E8E0D6] text-[#66615A]'
                  }`}
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Letter Spacing & Line Height */}
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] text-[#66615A]">Tracking (em)</span>
                  <input
                    type="number"
                    step={0.02}
                    min={-0.05}
                    max={0.5}
                    value={txtObj.letterSpacingEm}
                    onChange={(e) =>
                      updateObjectProps(
                        txtObj.id,
                        { letterSpacingEm: parseFloat(e.target.value) || 0 },
                        'Update letter spacing'
                      )
                    }
                    className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6]"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-[#66615A]">Line Height</span>
                  <input
                    type="number"
                    step={0.05}
                    min={0.9}
                    max={2.4}
                    value={txtObj.lineHeight}
                    onChange={(e) =>
                      updateObjectProps(
                        txtObj.id,
                        { lineHeight: Math.max(0.9, parseFloat(e.target.value) || 1.2) },
                        'Update line height'
                      )
                    }
                    className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6]"
                  />
                </label>
              </div>

              {/* Text Color */}
              <div>
                <span className="block text-[10px] text-[#66615A] mb-1.5">Ink Colour</span>
                <div className="flex items-center gap-1.5">
                  {TEXT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateObjectProps(txtObj.id, { color: hex }, 'Change text colour')}
                      style={{ backgroundColor: hex }}
                      className={`w-6 h-6 border cursor-pointer ${
                        txtObj.color.toLowerCase() === hex.toLowerCase()
                          ? 'border-[#292826] ring-1 ring-[#292826]'
                          : 'border-[#A9A39B]'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={txtObj.color}
                    onChange={(e) =>
                      updateObjectProps(txtObj.id, { color: e.target.value }, 'Change text colour')
                    }
                    className="w-6 h-6 border border-[#E8E0D6] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          );
        })()}

        {/* ================================================================ */}
        {/* SHAPE / DECORATIVE PROPERTIES */}
        {/* ================================================================ */}
        {singleObj.type !== 'image' && singleObj.type !== 'text' && (() => {
          const shapeObj = singleObj as ShapeCanvasObject;
          return (
            <div className="pt-3 border-t border-[#E8E0D6] space-y-3">
              <p className="text-[11px] font-medium text-[#292826]">Appearance</p>

              {shapeObj.type === 'decorative' && shapeObj.decorativeKind === 'monogram-frame' && (
                <label className="block">
                  <span className="text-[10px] text-[#66615A]">Monogram Initials</span>
                  <input
                    type="text"
                    maxLength={8}
                    value={shapeObj.monogramText || 'L·A'}
                    onChange={(e) =>
                      updateObjectProps(
                        shapeObj.id,
                        { monogramText: e.target.value },
                        'Edit monogram'
                      )
                    }
                    className="w-full mt-0.5 px-2 py-1 text-xs border border-[#E8E0D6]"
                  />
                </label>
              )}

              {shapeObj.type !== 'line' && shapeObj.type !== 'decorative' && (
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#66615A]">Fill</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateObjectProps(
                          shapeObj.id,
                          { fill: shapeObj.fill === 'transparent' ? '#E8E0D6' : 'transparent' },
                          'Toggle fill'
                        )
                      }
                      className="text-[10px] text-[#66615A] underline cursor-pointer"
                    >
                      {shapeObj.fill === 'transparent' ? 'Add Fill' : 'None'}
                    </button>
                    {shapeObj.fill !== 'transparent' && (
                      <input
                        type="color"
                        value={shapeObj.fill}
                        onChange={(e) =>
                          updateObjectProps(shapeObj.id, { fill: e.target.value }, 'Change fill')
                        }
                        className="w-7 h-7 border border-[#E8E0D6] cursor-pointer"
                      />
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#66615A]">Stroke Colour</span>
                <input
                  type="color"
                  value={shapeObj.stroke || '#A9A39B'}
                  onChange={(e) =>
                    updateObjectProps(shapeObj.id, { stroke: e.target.value }, 'Change stroke')
                  }
                  className="w-7 h-7 border border-[#E8E0D6] cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] text-[#66615A]">Stroke (pt)</span>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={0.5}
                    value={shapeObj.strokeWidthPt}
                    onChange={(e) =>
                      updateObjectProps(
                        shapeObj.id,
                        { strokeWidthPt: Math.max(0, parseFloat(e.target.value) || 0) },
                        'Change stroke width'
                      )
                    }
                    className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6]"
                  />
                </label>

                {shapeObj.type === 'rectangle' && (
                  <label className="block">
                    <span className="text-[10px] text-[#66615A]">Radius (pt)</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={shapeObj.cornerRadiusPt ?? 0}
                      onChange={(e) =>
                        updateObjectProps(
                          shapeObj.id,
                          { cornerRadiusPt: Math.max(0, parseFloat(e.target.value) || 0) },
                          'Change corner radius'
                        )
                      }
                      className="w-full mt-0.5 px-2 py-1 font-mono text-xs border border-[#E8E0D6]"
                    />
                  </label>
                )}
              </div>
            </div>
          );
        })()}
      </div>
    </aside>
  );
}
