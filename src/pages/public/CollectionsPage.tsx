import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { EDITORIAL_IMAGES } from '../../assets/editorialMedia';
import { EditorialImage } from '../../components/EditorialImage';
import type { AlbumCategory } from '../../types/album';

interface CategorySpec {
  category: AlbumCategory;
  subtitle: string;
  description: string;
  recommendedSize: string;
  recommendedPages: string;
  image?: string;
  numeral: string;
}

const CATEGORIES: CategorySpec[] = [
  {
    category: 'Wedding',
    subtitle: 'Heirloom Ceremony Monographs',
    description:
      'Designed for fine-art wedding studios and couples seeking museum-grade pacing, generous cotton-paper margins, and restrained serif typography.',
    recommendedSize: '12 × 12 in Square',
    recommendedPages: '40–60 pages',
    image: EDITORIAL_IMAGES.wedding,
    numeral: '01',
  },
  {
    category: 'Engagement',
    subtitle: 'Pre-Wedding Portrait Volumes',
    description:
      'Intimate portrait sequences and editorial diptychs crafted as guestbook editions or keepsake engagement stories.',
    recommendedSize: '8 × 12 in Portrait',
    recommendedPages: '20–30 pages',
    image: EDITORIAL_IMAGES.heroPhotobook,
    numeral: '02',
  },
  {
    category: 'Family',
    subtitle: 'Generational Yearbooks & Newborn',
    description:
      'Warm archival spreads combining multi-frame documentary sequences with quiet space for milestones and letters.',
    recommendedSize: '12 × 12 in Square',
    recommendedPages: '24–48 pages',
    image: EDITORIAL_IMAGES.family,
    numeral: '03',
  },
  {
    category: 'Travel',
    subtitle: 'Destination & Field Journals',
    description:
      'Panoramic landscape proportions built for coastal studies, architectural walks, and multi-chapter travel narratives.',
    recommendedSize: '12 × 8 in Landscape',
    recommendedPages: '32–56 pages',
    image: EDITORIAL_IMAGES.travel,
    numeral: '04',
  },
  {
    category: 'Graduation',
    subtitle: 'Academic Milestone Editions',
    description:
      'Crisp commemorative layouts honouring convocation portraits, studio tributes, and family celebration moments.',
    recommendedSize: '8 × 12 in Portrait',
    recommendedPages: '20–32 pages',
    numeral: '05',
  },
  {
    category: 'Birthday',
    subtitle: 'Decade & Milestone Chronicles',
    description:
      'Celebratory yet restrained typography designed for milestone birthdays, retrospective timelines, and personal tributes.',
    recommendedSize: '12 × 12 in Square',
    recommendedPages: '24–36 pages',
    numeral: '06',
  },
  {
    category: 'Lifestyle',
    subtitle: 'Everyday Documentary Essays',
    description:
      'Magazine-inspired pacing for home journals, culinary stories, creative retreats, and seasonal visual diaries.',
    recommendedSize: '8 × 12 in Portrait',
    recommendedPages: '28–44 pages',
    numeral: '07',
  },
  {
    category: 'Portfolio',
    subtitle: 'Exhibition & Studio Lookbooks',
    description:
      'Gallery-wall minimalism for commercial photographers, architects, and artists preparing client presentation books.',
    recommendedSize: '12 × 8 in Landscape',
    recommendedPages: '24–40 pages',
    image: EDITORIAL_IMAGES.portfolio,
    numeral: '08',
  },
];

export function CollectionsPage() {
  return (
    <div className="max-w-[1360px] mx-auto px-6 md:px-10 py-14 md:py-20">
      <div className="max-w-2xl mb-16">
        <p className="text-xs tracking-[0.18em] text-[#66615A] mb-3">Album Categories</p>
        <h1 className="font-serif text-4xl md:text-6xl font-normal text-[#292826] mb-5">
          Eight editorial formats for life’s defining chapters
        </h1>
        <p className="text-base text-[#66615A] leading-relaxed">
          Select a category to initialize a new photobook with tailored page proportions, bleed
          settings, and curated template recommendations.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
        {CATEGORIES.map((item) => (
          <article
            key={item.category}
            className="bg-white border border-[#E8E0D6] grid grid-cols-1 sm:grid-cols-12 overflow-hidden"
          >
            <div className="sm:col-span-5 bg-[#E8E0D6]/50 min-h-[240px]">
              {item.image ? (
                <EditorialImage
                  src={item.image}
                  alt={`${item.category} album editorial showcase`}
                  fallbackTitle={item.category}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[240px] bg-[#F7F4EF] border-b sm:border-b-0 sm:border-r border-[#E8E0D6] flex flex-col justify-between p-6">
                  <span className="font-mono text-xs text-[#66615A]">{item.numeral}</span>
                  <div className="my-6 border border-[#292826]/12 bg-white aspect-[4/3] p-4 flex flex-col justify-between">
                    <div className="w-full h-3/5 bg-[#E8E0D6]/70" />
                    <div className="space-y-1.5">
                      <div className="w-2/3 h-1.5 bg-[#292826]/25" />
                      <div className="w-1/2 h-1 bg-[#A9A39B]/40" />
                    </div>
                  </div>
                  <span className="font-serif italic text-sm text-[#66615A]">{item.subtitle}</span>
                </div>
              )}
            </div>

            <div className="sm:col-span-7 p-7 flex flex-col justify-between">
              <div>
                <p className="text-xs text-[#66615A] mb-2">
                  {item.recommendedSize} <span aria-hidden="true">·</span> {item.recommendedPages}
                </p>
                <h2 className="font-serif text-3xl text-[#292826] mb-3">{item.category}</h2>
                <p className="text-sm text-[#66615A] leading-relaxed mb-6">{item.description}</p>
              </div>

              <div className="pt-4 border-t border-[#E8E0D6] flex items-center justify-between gap-4">
                <Link
                  to={`/dashboard/new?category=${item.category}`}
                  className="inline-flex items-center gap-2 text-xs font-medium tracking-[0.06em] text-[#292826] hover:underline underline-offset-4"
                >
                  Create {item.category} Album
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
