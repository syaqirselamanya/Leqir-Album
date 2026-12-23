import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { EDITORIAL_IMAGES } from '../../assets/editorialMedia';
import { EditorialImage } from '../../components/EditorialImage';
import { TemplateSpreadDiagram } from '../../components/TemplateSpreadDiagram';
import { TEMPLATE_CATALOG } from '../../data/templates';

const COLLECTION_CARDS = [
  {
    name: 'Wedding',
    count: '6 Editorial Templates',
    formats: '12 × 12 in · 12 × 8 in · 8 × 12 in',
    description: 'Generous ivory margins and quiet serif pacing tailored for heirloom wedding monographs.',
    image: EDITORIAL_IMAGES.wedding,
    to: '/templates?collection=Wedding',
  },
  {
    name: 'Family',
    count: '3 Archival Templates',
    formats: '12 × 12 in · 12 × 8 in',
    description: 'Warm documentary spreads designed to preserve newborn seasons, anniversaries, and yearbooks.',
    image: EDITORIAL_IMAGES.family,
    to: '/templates?collection=Family',
  },
  {
    name: 'Travel',
    count: '3 Journal Templates',
    formats: '12 × 8 in · 8 × 12 in',
    description: 'Architectural landscape plates and field-note columns inspired by independent travel quarterlies.',
    image: EDITORIAL_IMAGES.travel,
    to: '/templates?collection=Travel',
  },
  {
    name: 'Portfolio',
    count: '2 Exhibition Templates',
    formats: '12 × 8 in · 8 × 12 in',
    description: 'Uninterrupted gallery framing built for studio client presentations and commissioned lookbooks.',
    image: EDITORIAL_IMAGES.portfolio,
    to: '/templates?collection=Portfolio',
  },
];

const WORKFLOW_STEPS = [
  {
    index: '01',
    title: 'Define Physical Proportions',
    body: 'Choose signature square, landscape, or portrait book sizes—or enter custom dimensions in inches or millimetres. Every coordinate is anchored to true physical print units.',
  },
  {
    index: '02',
    title: 'Compose Editable Spreads',
    body: 'Start from a clean slate or load a structured non-flattened template. Adjust photography frames, editorial typography, margins, and paper grounds with total layer control.',
  },
  {
    index: '03',
    title: 'Publish Print-Ready PDF',
    body: 'Export crisp 300 DPI single-page or double-page spread PDFs with embedded typography, exact bleed, and safe margins—ready for any bindery or digital client delivery.',
  },
];

const TESTIMONIALS = [
  {
    quote:
      'Moving our wedding album workflow to LEQIR ALBUM cut spread revision time from two evenings to under an hour, while letting us send true 300 DPI PDFs directly to our preferred Italian bindery.',
    name: 'Nadia Rahman',
    role: 'Principal Photographer',
    studio: 'Atelier Utara, Kuala Lumpur',
  },
  {
    quote:
      'Every template respects white space and typographic restraint. Our couples finally feel like they are commissioning an art monograph rather than filling a generic photo grid.',
    name: 'Daniel Lindholm',
    role: 'Creative Director',
    studio: 'Lindholm Fine Art Weddings',
  },
  {
    quote:
      'Because LEQIR ALBUM never locks us into a single printer, we design annual family volumes online and keep archival PDF masters that look impeccable both on screen and on cotton rag paper.',
    name: 'Hannah Al-Mansoor',
    role: 'Documentary Photographer',
    studio: 'Studio Maris',
  },
];

type PreviewCollection = 'Wedding' | 'Family' | 'Travel' | 'Portfolio';

export function HomePage() {
  const [activeCollection, setActiveCollection] = useState<PreviewCollection>('Wedding');

  const previewTemplates = TEMPLATE_CATALOG.filter((t) => t.collection === activeCollection).slice(
    0,
    3
  );

  return (
    <div>
      {/* Hero Split — Strict items-stretch alignment */}
      <section className="max-w-[1360px] mx-auto px-6 md:px-10 pt-10 pb-14 md:pt-16 md:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center py-4 lg:py-8">
            <p className="text-xs tracking-[0.18em] text-[#66615A] mb-6">
              Digital Photobook Publishing Studio
            </p>
            <h1 className="font-serif text-[clamp(2.6rem,4.6vw,4.25rem)] leading-[1.06] font-normal text-[#292826] mb-6">
              Every Photograph Deserves a Story.
            </h1>
            <p className="text-base text-[#66615A] leading-relaxed max-w-md mb-10">
              Compose museum-grade wedding monographs, family heirlooms, and editorial portfolios in
              your browser. Built on physical document dimensions for uncompromising 300 DPI PDF
              publishing.
            </p>
            <div className="flex flex-wrap items-center gap-6">
              <Link
                to="/dashboard/new"
                className="inline-flex items-center gap-2.5 px-7 py-3.5 bg-[#292826] text-white text-sm tracking-[0.04em] hover:bg-[#3f3d3a] transition-colors whitespace-nowrap"
              >
                Create Your Album
                <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
              </Link>
              <Link
                to="/templates"
                className="text-sm text-[#292826] border-b border-[#292826]/40 pb-1 hover:border-[#292826] transition-colors whitespace-nowrap"
              >
                Explore 14 Templates
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="w-full h-full min-h-[340px] lg:min-h-[520px] bg-[#E8E0D6] border border-[#E8E0D6] overflow-hidden">
              <EditorialImage
                src={EDITORIAL_IMAGES.heroPhotobook}
                alt="Open linen-bound fine-art wedding photobook on travertine stone in morning light"
                fallbackTitle="LEQIR ALBUM Monograph"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Full-Width Key Specifications Strip below Hero Split */}
        <div className="mt-14 pt-8 border-t border-[#E8E0D6] grid grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <p className="font-mono tabular-nums text-lg text-[#292826]">300 DPI</p>
            <p className="text-xs text-[#66615A] mt-1">Print-oriented vector PDF standard</p>
          </div>
          <div>
            <p className="font-mono tabular-nums text-lg text-[#292826]">14 Editions</p>
            <p className="text-xs text-[#66615A] mt-1">Structured non-flattened templates</p>
          </div>
          <div>
            <p className="font-mono tabular-nums text-lg text-[#292826]">in / mm</p>
            <p className="text-xs text-[#66615A] mt-1">Resolution-independent physical geometry</p>
          </div>
          <div>
            <p className="font-mono tabular-nums text-lg text-[#292826]">100% Digital</p>
            <p className="text-xs text-[#66615A] mt-1">Export your masters for any bindery</p>
          </div>
        </div>
      </section>

      {/* Curated Collections Showcase */}
      <section className="border-t border-[#E8E0D6] bg-white">
        <div className="max-w-[1360px] mx-auto px-6 md:px-10 py-20 md:py-28">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
            <div className="max-w-xl">
              <p className="text-xs tracking-[0.18em] text-[#66615A] mb-3">Album Collections</p>
              <h2 className="font-serif text-3xl md:text-5xl font-normal text-[#292826]">
                Curated proportions for every chapter
              </h2>
            </div>
            <Link
              to="/collections"
              className="text-sm text-[#292826] border-b border-[#292826]/40 pb-1 hover:border-[#292826] transition-colors self-start md:self-auto whitespace-nowrap"
            >
              View all 8 categories
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {COLLECTION_CARDS.map((card) => (
              <Link
                key={card.name}
                to={card.to}
                className="group block focus-visible:outline-2 focus-visible:outline-offset-4"
              >
                <div className="aspect-[3/4] bg-[#F7F4EF] overflow-hidden mb-5 border border-[#E8E0D6]">
                  <EditorialImage
                    src={card.image}
                    alt={`${card.name} fine-art photobook editorial cover`}
                    fallbackTitle={card.name}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>
                <p className="text-xs text-[#66615A] mb-1.5">
                  {card.count} <span aria-hidden="true">·</span> {card.formats}
                </p>
                <h3 className="font-serif text-2xl text-[#292826] mb-2 group-hover:underline decoration-[#292826]/40 underline-offset-4">
                  {card.name}
                </h3>
                <p className="text-sm text-[#66615A] leading-relaxed">{card.description}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Editorial Craft & 3-Step Workflow */}
      <section className="border-t border-[#E8E0D6] bg-[#F7F4EF]">
        <div className="max-w-[1360px] mx-auto px-6 md:px-10 py-20 md:py-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center mb-16">
            <div className="lg:col-span-5">
              <p className="text-xs tracking-[0.18em] text-[#66615A] mb-3">
                Desktop-Grade Browser Architecture
              </p>
              <h2 className="font-serif text-3xl md:text-5xl font-normal text-[#292826] mb-5">
                Designed like a publishing house, not a consumer toy
              </h2>
              <p className="text-sm md:text-base text-[#66615A] leading-relaxed">
                Every photograph, headline, and caption lives as an independent structured layer
                measured in physical inches—never a flattened screenshot. Save drafts securely to
                cloud storage and reopen them across sessions without sacrificing original file
                fidelity.
              </p>
            </div>
            <div className="lg:col-span-7">
              <div className="aspect-[16/9] bg-[#E8E0D6] border border-[#E8E0D6] overflow-hidden">
                <EditorialImage
                  src={EDITORIAL_IMAGES.craftsmanship}
                  alt="Overhead flat-lay of open fine-art photography book spreads with linen swatches and medium-format camera"
                  fallbackTitle="Editorial Craft"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-10 pt-10 border-t border-[#E8E0D6]">
            {WORKFLOW_STEPS.map((step) => (
              <div key={step.index}>
                <p className="font-mono text-xs text-[#66615A] mb-3">{step.index}.</p>
                <h3 className="font-serif text-2xl text-[#292826] mb-3">{step.title}</h3>
                <p className="text-sm text-[#66615A] leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive Structured Template Blueprints Preview */}
      <section className="border-t border-[#E8E0D6] bg-white">
        <div className="max-w-[1360px] mx-auto px-6 md:px-10 py-20 md:py-28">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
            <div>
              <p className="text-xs tracking-[0.18em] text-[#66615A] mb-3">
                Editable Template Engine
              </p>
              <h2 className="font-serif text-3xl md:text-5xl font-normal text-[#292826]">
                Inspect the living grid beneath every edition
              </h2>
            </div>

            {/* Functional filter control */}
            <div
              role="tablist"
              aria-label="Filter template previews by collection"
              className="inline-flex items-center border border-[#E8E0D6] bg-[#F7F4EF] p-1 self-start"
            >
              {(['Wedding', 'Family', 'Travel', 'Portfolio'] as PreviewCollection[]).map((col) => (
                <button
                  key={col}
                  type="button"
                  role="tab"
                  aria-selected={activeCollection === col}
                  onClick={() => setActiveCollection(col)}
                  className={`px-4 py-2 text-xs transition-colors whitespace-nowrap cursor-pointer ${
                    activeCollection === col
                      ? 'bg-[#292826] text-white'
                      : 'text-[#66615A] hover:text-[#292826]'
                  }`}
                >
                  {col}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            {previewTemplates.map((tpl) => (
              <article
                key={tpl.id}
                className="border border-[#E8E0D6] bg-[#F7F4EF] p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="mb-6 flex items-center justify-center bg-[#E8E0D6]/50 p-6">
                    <div className="w-full max-w-[220px]">
                      <TemplateSpreadDiagram
                        blueprint={tpl.coverLayout}
                        orientation={tpl.recommendedOrientation}
                        titleOverride={tpl.name}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-[#66615A] mb-1.5">
                    {tpl.collection} <span aria-hidden="true">·</span> {tpl.recommendedPages} pages{' '}
                    <span aria-hidden="true">·</span> {tpl.recommendedOrientation}
                  </p>
                  <h3 className="font-serif text-2xl text-[#292826] mb-2">{tpl.name}</h3>
                  <p className="text-sm text-[#66615A] leading-relaxed mb-6">{tpl.tagline}</p>
                </div>

                <div className="pt-4 border-t border-[#E8E0D6] flex items-center justify-between gap-4">
                  <Link
                    to={`/dashboard/new?template=${tpl.id}&category=${tpl.category}`}
                    className="text-xs tracking-[0.06em] text-[#292826] font-medium hover:underline underline-offset-4"
                  >
                    Use This Template
                  </Link>
                  <Link
                    to={`/templates?collection=${tpl.collection}`}
                    className="text-xs text-[#66615A] hover:text-[#292826]"
                  >
                    All {tpl.collection}
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Attributable Studio Voices */}
      <section className="border-t border-[#E8E0D6] bg-[#F7F4EF]">
        <div className="max-w-[1360px] mx-auto px-6 md:px-10 py-20 md:py-24">
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-3">Studio Endorsements</p>
          <h2 className="font-serif text-3xl md:text-4xl font-normal text-[#292826] mb-12">
            Trusted by contemporary studios and independent storytellers
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            {TESTIMONIALS.map((item) => (
              <figure key={item.name} className="bg-white border border-[#E8E0D6] p-8 flex flex-col justify-between">
                <blockquote className="font-serif text-xl leading-relaxed text-[#292826] mb-8">
                  “{item.quote}”
                </blockquote>
                <figcaption className="pt-4 border-t border-[#E8E0D6]">
                  <p className="text-sm font-medium text-[#292826]">{item.name}</p>
                  <p className="text-xs text-[#66615A] mt-0.5">
                    {item.role} <span aria-hidden="true">·</span> {item.studio}
                  </p>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* Calm Closing Invitation */}
      <section className="border-t border-[#E8E0D6] bg-[#E8E0D6]/55">
        <div className="max-w-[960px] mx-auto px-6 md:px-10 py-20 md:py-24 text-center">
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-4">Begin Your First Edition</p>
          <h2 className="font-serif text-3xl md:text-5xl font-normal text-[#292826] mb-5">
            Turn loose galleries into lasting editorial volumes
          </h2>
          <p className="text-sm md:text-base text-[#66615A] max-w-xl mx-auto leading-relaxed mb-10">
            Create an account in seconds, configure your exact album format, and save structured
            photobook projects directly to your private cloud studio.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-6">
            <Link
              to="/dashboard/new"
              className="px-8 py-3.5 bg-[#292826] text-white text-sm tracking-[0.04em] hover:bg-[#3f3d3a] transition-colors whitespace-nowrap"
            >
              Start a New Album
            </Link>
            <Link
              to="/pricing"
              className="px-8 py-3.5 border border-[#292826]/30 text-[#292826] text-sm hover:border-[#292826] transition-colors whitespace-nowrap"
            >
              View Publishing Plans
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
