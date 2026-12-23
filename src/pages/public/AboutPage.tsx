import { Link } from 'react-router-dom';
import { EDITORIAL_IMAGES } from '../../assets/editorialMedia';
import { EditorialImage } from '../../components/EditorialImage';

export function AboutPage() {
  return (
    <div className="max-w-[1120px] mx-auto px-6 md:px-10 py-14 md:py-24">
      <div className="max-w-2xl mb-16">
        <p className="text-xs tracking-[0.18em] text-[#66615A] mb-3">About LEQIR ALBUM</p>
        <h1 className="font-serif text-4xl md:text-6xl font-normal text-[#292826] mb-6">
          Every photograph deserves quiet space, lasting rhythm, and permanent ownership.
        </h1>
        <p className="font-serif italic text-xl text-[#66615A]">
          “Every Photograph Deserves a Story.”
        </p>
      </div>

      <div className="aspect-[16/9] bg-[#E8E0D6] border border-[#E8E0D6] overflow-hidden mb-16">
        <EditorialImage
          src={EDITORIAL_IMAGES.heroPhotobook}
          alt="Open fine-art linen wedding album resting on travertine stone"
          fallbackTitle="LEQIR ALBUM Philosophy"
          className="w-full h-full object-cover"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-12 pb-16 border-b border-[#E8E0D6]">
        <div className="md:col-span-5">
          <h2 className="font-serif text-3xl text-[#292826]">
            Why digital-first PDF publishing matters
          </h2>
        </div>
        <div className="md:col-span-7 space-y-5 text-base text-[#66615A] leading-relaxed">
          <p>
            Traditional online album builders trap photographers inside closed printing storefronts—
            compressing images, restricting typography, and forcing every project through a single
            fulfilment vendor.
          </p>
          <p>
            LEQIR ALBUM takes a different path. We build an editorial-grade browser design studio
            dedicated exclusively to crafting and exporting high-resolution PDF masters. Wedding
            studios retain complete freedom to print with bespoke European or local binderies, while
            families preserve archival digital books that remain crisp decades from now.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-10 py-16 border-b border-[#E8E0D6]">
        <div>
          <p className="font-mono text-xs text-[#66615A] mb-2">01.</p>
          <h3 className="font-serif text-2xl text-[#292826] mb-2">Restrained Typography</h3>
          <p className="text-sm text-[#66615A] leading-relaxed">
            Editorial serif titles and measured margins ensure the photography—never decorative UI
            clutter—remains the focal anchor.
          </p>
        </div>
        <div>
          <p className="font-mono text-xs text-[#66615A] mb-2">02.</p>
          <h3 className="font-serif text-2xl text-[#292826] mb-2">True Print Geometry</h3>
          <p className="text-sm text-[#66615A] leading-relaxed">
            Dimensions, bleed, and safe margins are governed by physical inches and millimetres so
            your layout translates faithfully to paper.
          </p>
        </div>
        <div>
          <p className="font-mono text-xs text-[#66615A] mb-2">03.</p>
          <h3 className="font-serif text-2xl text-[#292826] mb-2">Creative Independence</h3>
          <p className="text-sm text-[#66615A] leading-relaxed">
            Your photographs stay private, uncompressed, and yours to export whenever your story is
            ready to be published.
          </p>
        </div>
      </div>

      <div className="pt-14 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div>
          <h2 className="font-serif text-3xl text-[#292826]">Ready to begin your first monograph?</h2>
          <p className="text-sm text-[#66615A] mt-1">
            Open your studio dashboard and create a new album in under a minute.
          </p>
        </div>
        <Link
          to="/dashboard/new"
          className="px-7 py-3.5 bg-[#292826] text-white text-sm hover:bg-[#3f3d3a] transition-colors whitespace-nowrap"
        >
          Create New Album
        </Link>
      </div>
    </div>
  );
}
