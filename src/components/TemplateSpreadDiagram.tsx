import type { AlbumOrientation, TemplatePageBlueprint } from '../types/album';

interface TemplateSpreadDiagramProps {
  blueprint: TemplatePageBlueprint;
  orientation: AlbumOrientation;
  titleOverride?: string;
  className?: string;
}

export function TemplateSpreadDiagram({
  blueprint,
  orientation,
  titleOverride,
  className = '',
}: TemplateSpreadDiagramProps) {
  const aspectClass =
    orientation === 'landscape'
      ? 'aspect-[3/2]'
      : orientation === 'portrait'
      ? 'aspect-[2/3]'
      : 'aspect-square';

  return (
    <div
      className={`relative w-full overflow-hidden border border-[#292826]/12 shadow-[0_8px_24px_rgba(41,40,38,0.06)] ${aspectClass} ${className}`}
      style={{ backgroundColor: blueprint.backgroundColor }}
      aria-label={`${blueprint.name} editable layout preview`}
    >
      {/* Subtle safe margin hairline */}
      <div className="absolute inset-[6%] border border-dashed border-[#A9A39B]/40 pointer-events-none" />

      {blueprint.slots.map((slot) => {
        const left = `${slot.nx * 100}%`;
        const top = `${slot.ny * 100}%`;
        const width = `${slot.nw * 100}%`;
        const height = `${slot.nh * 100}%`;

        if (slot.type === 'image') {
          return (
            <div
              key={slot.id}
              style={{ left, top, width, height }}
              className="absolute bg-[#E8E0D6]/80 border border-[#A9A39B]/50 flex items-center justify-center p-1"
            >
              <span className="text-[9px] tracking-[0.08em] text-[#66615A] text-center leading-tight line-clamp-2">
                {slot.label ?? 'Photo Frame'}
              </span>
            </div>
          );
        }

        if (slot.type === 'text') {
          const text =
            titleOverride && (slot.id === 'cover-title' || slot.id === 'cover-masthead')
              ? titleOverride
              : slot.placeholderText ?? 'Caption';
          const isSerif = slot.fontFamily !== 'Plus Jakarta Sans' && slot.fontFamily !== 'IBM Plex Mono';
          return (
            <div
              key={slot.id}
              style={{
                left,
                top,
                width,
                height,
                color: slot.color ?? '#292826',
                textAlign: slot.align ?? 'left',
              }}
              className={`absolute flex items-center overflow-hidden ${
                slot.align === 'center'
                  ? 'justify-center'
                  : slot.align === 'right'
                  ? 'justify-end'
                  : 'justify-start'
              }`}
            >
              <span
                className={`truncate leading-tight ${
                  isSerif ? 'font-serif text-[11px]' : 'font-sans text-[8px] tracking-[0.14em]'
                } ${slot.fontStyle === 'italic' ? 'italic' : ''}`}
              >
                {text}
              </span>
            </div>
          );
        }

        return (
          <div
            key={slot.id}
            style={{ left, top, width, height, backgroundColor: slot.fill ?? '#E8E0D6' }}
            className="absolute"
          />
        );
      })}
    </div>
  );
}
