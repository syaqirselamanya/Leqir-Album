import { Link } from 'react-router-dom';
import { EDITORIAL_IMAGES } from '../../assets/editorialMedia';
import { EditorialImage } from '../../components/EditorialImage';

const ARCHITECTURE_PILLARS = [
  {
    index: '01',
    title: 'Physical-Dimension Coordinate System',
    body: 'Every album is authored in true physical inches or millimetres—never browser pixels. Zoom in or switch monitors freely; exported trim boxes, bleed margins, and safe zones remain mathematically exact.',
  },
  {
    index: '02',
    title: 'Independent Editable Layer Architecture',
    body: 'Photographs, serif headlines, captions, and geometric rules are stored as structured JSON objects with unique IDs, z-index ordering, crop transforms, and non-destructive image references.',
  },
  {
    index: '03',
    title: 'Original Resolution Preservation',
    body: 'Optimized thumbnails keep multi-spread editing fluid in the browser while your original full-resolution photographs remain untouched in cloud storage for crisp 300 DPI print output.',
  },
  {
    index: '04',
    title: 'Vector PDF Publishing Engine',
    body: 'Final PDFs are composed directly from the editable document model via pdf-lib with embedded typography, exact bleed options, and choice of single-page or double-page spread layout—never canvas screenshots.',
  },
  {
    index: '05',
    title: 'Private Cloud Studio & Autosave',
    body: 'Projects persist to Cloud Firestore with debounced autosave, strict owner-only access rules, project duplication, and clear save confirmation across desktop sessions.',
  },
  {
    index: '06',
    title: 'Privacy-First Future AI Readiness',
    body: 'The core publishing workflow operates independently without external AI dependencies. Future opt-in storytelling assistance—such as sequence suggestions and layout pacing—will strictly require explicit photographer consent.',
  },
];

export function FeaturesPage() {
  return (
    <div className="max-w-[1360px] mx-auto px-6 md:px-10 py-14 md:py-20">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center mb-20">
        <div className="lg:col-span-6">
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-3">Platform Capabilities</p>
          <h1 className="font-serif text-4xl md:text-6xl font-normal text-[#292826] mb-6">
            Precision desktop publishing, delivered on the web
          </h1>
          <p className="text-base text-[#66615A] leading-relaxed mb-8">
            LEQIR ALBUM combines the editorial taste of a luxury photography monograph with the
            technical rigour professional studios demand for print-ready PDF production.
          </p>
          <Link
            to="/dashboard/new"
            className="inline-block px-7 py-3.5 bg-[#292826] text-white text-sm hover:bg-[#3f3d3a] transition-colors"
          >
            Launch Your First Project
          </Link>
        </div>
        <div className="lg:col-span-6">
          <div className="aspect-[16/10] bg-[#E8E0D6] border border-[#E8E0D6] overflow-hidden">
            <EditorialImage
              src={EDITORIAL_IMAGES.craftsmanship}
              alt="Open editorial photobook spreads on studio desk"
              fallbackTitle="Publishing Precision"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 pt-12 border-t border-[#E8E0D6]">
        {ARCHITECTURE_PILLARS.map((item) => (
          <div key={item.index} className="bg-white border border-[#E8E0D6] p-8">
            <p className="font-mono text-xs text-[#66615A] mb-4">{item.index}.</p>
            <h2 className="font-serif text-2xl text-[#292826] mb-3">{item.title}</h2>
            <p className="text-sm text-[#66615A] leading-relaxed">{item.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
