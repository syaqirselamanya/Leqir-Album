import type { AlbumOrientation } from '../../types/album';
import type { TemplateElementBlueprint, TemplatePageDefinition } from '../../types/template';

interface TemplatePageRendererProps {
  page: Pick<TemplatePageDefinition, 'backgroundColor' | 'elements' | 'name'>;
  orientation?: AlbumOrientation;
  previewPhotos?: string[];
  showPhotos?: boolean;
  /** Compact mode for small thumbnail cards (scales text down and hides tiny sub-labels) */
  compact?: boolean;
  titleOverride?: string;
  className?: string;
}

function getAspectClass(orientation: AlbumOrientation): string {
  if (orientation === 'landscape') return 'aspect-[3/2]';
  if (orientation === 'portrait') return 'aspect-[2/3]';
  return 'aspect-square';
}

function fontCssFamily(font?: string): string {
  if (font === 'Playfair Display') return '"Playfair Display", Georgia, serif';
  if (font === 'Plus Jakarta Sans') return '"Plus Jakarta Sans", system-ui, sans-serif';
  if (font === 'IBM Plex Mono') return '"IBM Plex Mono", monospace';
  return '"Cormorant Garamond", Georgia, serif';
}

function renderElement(
  el: TemplateElementBlueprint,
  index: number,
  previewPhotos: string[],
  showPhotos: boolean,
  compact: boolean,
  titleOverride?: string
) {
  if (el.visible === false) return null;

  const baseStyle: React.CSSProperties = {
    position: 'absolute',
    left: `${el.nx * 100}%`,
    top: `${el.ny * 100}%`,
    width: `${el.nw * 100}%`,
    height: `${el.nh * 100}%`,
    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
    opacity: el.opacity ?? 1,
    zIndex: el.zIndex ?? index + 1,
  };

  if (el.type === 'image') {
    const photoUrl =
      showPhotos && previewPhotos.length > 0
        ? previewPhotos[(el.samplePhotoIndex ?? index) % previewPhotos.length]
        : null;

    return (
      <div
        key={`${el.id}-${index}`}
        style={{
          ...baseStyle,
          border:
            el.borderWidthPt && el.borderWidthPt > 0
              ? `${Math.max(1, Math.round(el.borderWidthPt * (compact ? 0.35 : 0.65)))}px solid ${
                  el.borderColor || '#E8E0D6'
                }`
              : showPhotos
              ? 'none'
              : '1px solid #CFC6BA',
          borderRadius: el.cornerRadiusPt ? `${Math.round(el.cornerRadiusPt * (compact ? 0.25 : 0.5))}px` : 0,
          overflow: 'hidden',
          backgroundColor: showPhotos ? '#EAE3D9' : '#EAE3D9',
        }}
      >
        {photoUrl ? (
          <img
            src={photoUrl}
            alt={el.label || 'Template preview frame'}
            loading="lazy"
            className="w-full h-full block"
            style={{ objectFit: el.imageFit === 'contain' ? 'contain' : 'cover' }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-[#E8E0D6]/75">
            <div className="w-3/5 h-3/5 border border-dashed border-[#A9A39B]/70" />
          </div>
        )}
      </div>
    );
  }

  if (el.type === 'text') {
    const rawText =
      titleOverride && (el.placeholderId === 'cover-title' || el.id === 'cover-title')
        ? titleOverride.toUpperCase()
        : el.defaultText || '';
    const scaleFactor = compact ? 0.22 : 0.44;
    const computedPx = Math.max(compact ? 4 : 6.5, (el.fontSizePt ?? 14) * scaleFactor);

    return (
      <div
        key={`${el.id}-${index}`}
        style={{
          ...baseStyle,
          fontFamily: fontCssFamily(el.fontFamily),
          fontSize: `${computedPx}px`,
          fontWeight: el.fontWeight ?? 400,
          fontStyle: el.fontStyle ?? 'normal',
          color: el.textColor || '#292826',
          textAlign: el.alignment || 'left',
          letterSpacing: `${el.letterSpacingEm ?? 0.02}em`,
          lineHeight: el.lineHeight ?? 1.3,
          overflow: 'hidden',
          whiteSpace: 'pre-line',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-start',
        }}
      >
        {compact && computedPx < 5.5 ? (
          <div className="w-full flex flex-col gap-0.5 mt-0.5" style={{ alignItems: el.alignment === 'center' ? 'center' : el.alignment === 'right' ? 'flex-end' : 'flex-start' }}>
            <span
              className="block h-[2px] w-4/5"
              style={{ backgroundColor: el.textColor || '#292826', opacity: 0.45 }}
            />
          </div>
        ) : (
          <span className="block w-full truncate-multiline">{rawText}</span>
        )}
      </div>
    );
  }

  if (el.type === 'line') {
    return (
      <div
        key={`${el.id}-${index}`}
        style={{
          ...baseStyle,
          height: '1px',
          backgroundColor: el.stroke || '#A9A39B',
        }}
      />
    );
  }

  if (el.type === 'circle') {
    return (
      <div
        key={`${el.id}-${index}`}
        style={{
          ...baseStyle,
          aspectRatio: '1 / 1',
          borderRadius: '9999px',
          backgroundColor: el.fill || 'transparent',
          border: `${Math.max(1, el.strokeWidthPt ?? 1)}px solid ${el.stroke || '#A9A39B'}`,
        }}
      />
    );
  }

  if (el.type === 'decorative') {
    if (el.decorativeKind === 'monogram-frame') {
      return (
        <div
          key={`${el.id}-${index}`}
          style={{
            ...baseStyle,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full overflow-visible"
            aria-label={el.monogramText || 'L·A'}
          >
            <circle
              cx="50"
              cy="50"
              r="46"
              fill={el.fill && el.fill !== 'transparent' ? el.fill : 'none'}
              stroke={el.stroke || '#A9A39B'}
              strokeWidth={compact ? 4 : 2.6}
            />
            <text
              x="50"
              y="54"
              textAnchor="middle"
              dominantBaseline="middle"
              fill={el.stroke || '#292826'}
              fontFamily="'Cormorant Garamond', Georgia, serif"
              fontSize={compact ? '30' : '28'}
              letterSpacing="3"
            >
              {el.monogramText || 'L·A'}
            </text>
          </svg>
        </div>
      );
    }

    if (el.decorativeKind === 'editorial-divider') {
      return (
        <div
          key={`${el.id}-${index}`}
          style={{
            ...baseStyle,
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          <span className="flex-1 h-px" style={{ backgroundColor: el.stroke || '#A9A39B' }} />
          <span
            className="w-1.5 h-1.5 rotate-45 border"
            style={{ borderColor: el.stroke || '#A9A39B' }}
          />
          <span className="flex-1 h-px" style={{ backgroundColor: el.stroke || '#A9A39B' }} />
        </div>
      );
    }

    if (el.decorativeKind === 'arch-frame') {
      return (
        <div
          key={`${el.id}-${index}`}
          style={{
            ...baseStyle,
            border: `1px solid ${el.stroke || '#A9A39B'}`,
            borderTopLeftRadius: '9999px',
            borderTopRightRadius: '9999px',
          }}
        />
      );
    }

    return (
      <div
        key={`${el.id}-${index}`}
        style={{
          ...baseStyle,
          border: `1px solid ${el.stroke || '#A9A39B'}`,
        }}
      />
    );
  }

  // rectangle
  return (
    <div
      key={`${el.id}-${index}`}
      style={{
        ...baseStyle,
        backgroundColor: el.fill || '#E8E0D6',
        border:
          el.strokeWidthPt && el.strokeWidthPt > 0
            ? `${Math.max(1, el.strokeWidthPt)}px solid ${el.stroke || '#A9A39B'}`
            : 'none',
        borderRadius: el.cornerRadiusPt ? `${Math.round(el.cornerRadiusPt * 0.4)}px` : 0,
      }}
    />
  );
}

export function TemplatePageRenderer({
  page,
  orientation = 'square',
  previewPhotos = [],
  showPhotos = true,
  compact = false,
  titleOverride,
  className = '',
}: TemplatePageRendererProps) {
  return (
    <div
      className={`relative w-full overflow-hidden border border-[#292826]/12 shadow-[0_8px_24px_rgba(41,40,38,0.08)] select-none ${getAspectClass(
        orientation
      )} ${className}`}
      style={{ backgroundColor: page.backgroundColor || '#FFFFFF' }}
      aria-label={page.name || 'Template page preview'}
    >
      {page.elements.map((el, idx) =>
        renderElement(el, idx, previewPhotos, showPhotos, compact, titleOverride)
      )}
    </div>
  );
}
