import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, Heart, Search, SlidersHorizontal } from 'lucide-react';
import {
  EDITORIAL_TEMPLATES,
  TEMPLATE_CATEGORY_SUBCOLLECTIONS,
} from '../../features/templates/templateCatalog';
import {
  filterAndSortTemplates,
  type TemplateLibraryFilters,
} from '../../features/templates/templateEngine';
import {
  loadFavouriteTemplateIds,
  toggleFavouriteTemplateId,
} from '../../features/templates/personalTemplateStore';
import { TemplatePageRenderer } from '../../components/templates/TemplatePageRenderer';
import { TemplatePreviewModal } from '../../components/templates/TemplatePreviewModal';
import type { AlbumDimensionPreset, AlbumOrientation } from '../../types/album';
import type {
  EditorialTemplate,
  TemplateCollectionCategory,
  TemplateDesignStyle,
} from '../../types/template';

const COLLECTION_TABS: Array<'All' | TemplateCollectionCategory> = [
  'All',
  'Wedding',
  'Family',
  'Travel',
  'Graduation',
  'Portfolio',
];

const STYLE_OPTIONS: Array<'All' | TemplateDesignStyle> = [
  'All',
  'Minimalist',
  'Fine Art',
  'Classic',
  'Modern Editorial',
  'Cinematic',
  'Luxury',
  'Warm Personal',
  'Documentary',
];

const DIMENSION_LABELS: Record<AlbumDimensionPreset, string> = {
  'square-12x12': '12×12 Square',
  'landscape-12x8': '12×8 Landscape',
  'portrait-8x12': '8×12 Portrait',
  custom: 'Custom',
};

export function TemplatesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCol = (searchParams.get('collection') as 'All' | TemplateCollectionCategory) || 'All';

  const [category, setCategory] = useState<'All' | TemplateCollectionCategory>(
    COLLECTION_TABS.includes(initialCol) ? initialCol : 'All'
  );
  const [subCategory, setSubCategory] = useState<string>('All');
  const [style, setStyle] = useState<'All' | TemplateDesignStyle>('All');
  const [orientation, setOrientation] = useState<'all' | AlbumOrientation>('all');
  const [dimensionPreset, setDimensionPreset] = useState<'all' | AlbumDimensionPreset>('all');
  const [pageRange, setPageRange] = useState<'all' | 'short' | 'medium' | 'long'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [favouriteIds, setFavouriteIds] = useState<string[]>(() => loadFavouriteTemplateIds());
  const [sortBy, setSortBy] = useState<'popular' | 'recent' | 'alphabetical'>('popular');
  const [previewTemplate, setPreviewTemplate] = useState<EditorialTemplate | null>(null);

  useEffect(() => {
    const param = searchParams.get('collection') as 'All' | TemplateCollectionCategory | null;
    if (param && COLLECTION_TABS.includes(param)) {
      setCategory(param);
      setSubCategory('All');
    }
  }, [searchParams]);

  const handleCategoryChange = (col: 'All' | TemplateCollectionCategory) => {
    setCategory(col);
    setSubCategory('All');
    if (col === 'All') {
      searchParams.delete('collection');
    } else {
      searchParams.set('collection', col);
    }
    setSearchParams(searchParams, { replace: true });
  };

  const handleToggleFavourite = (id: string) => {
    setFavouriteIds(toggleFavouriteTemplateId(id));
  };

  const filters: TemplateLibraryFilters = useMemo(
    () => ({
      category,
      subCategory,
      style,
      orientation,
      dimensionPreset,
      pageRange,
      searchQuery,
      favouritesOnly,
      favouriteIds,
      sortBy,
    }),
    [
      category,
      subCategory,
      style,
      orientation,
      dimensionPreset,
      pageRange,
      searchQuery,
      favouritesOnly,
      favouriteIds,
      sortBy,
    ]
  );

  const filteredTemplates = useMemo(
    () => filterAndSortTemplates(EDITORIAL_TEMPLATES, filters),
    [filters]
  );

  const activeSubCollections =
    category !== 'All' ? TEMPLATE_CATEGORY_SUBCOLLECTIONS[category] ?? [] : [];

  const resetAllFilters = () => {
    handleCategoryChange('All');
    setSubCategory('All');
    setStyle('All');
    setOrientation('all');
    setDimensionPreset('all');
    setPageRange('all');
    setSearchQuery('');
    setFavouritesOnly(false);
    setSortBy('popular');
  };

  return (
    <div className="max-w-[1360px] mx-auto px-6 md:px-10 py-14 md:py-20">
      {/* Editorial Header + Search */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 mb-12">
        <div className="max-w-2xl">
          <p className="text-xs uppercase tracking-[0.18em] text-[#66615A] mb-3">
            Template Library · {EDITORIAL_TEMPLATES.length} Structured Editions
          </p>
          <h1 className="font-serif text-4xl md:text-6xl font-normal text-[#292826] mb-4 leading-[1.08]">
            Editorial books built from editable layers
          </h1>
          <p className="text-base text-[#66615A] leading-relaxed">
            Every template combines a curated cover design with eight non-repeating interior layouts.
            Frames, typography, paper grounds, and ornaments remain 100% editable inside the Konva studio.
          </p>
        </div>

        <div className="w-full lg:w-[340px]">
          <label htmlFor="template-search" className="sr-only">
            Search templates
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#66615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="template-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search wedding, fine art, travel, serif..."
              data-testid="template-search-input"
              className="w-full bg-white border border-[#E8E0D6] pl-10 pr-4 py-3 text-xs text-[#292826] placeholder:text-[#A9A39B] focus:outline-none focus:border-[#292826]"
            />
          </div>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-col gap-4 pb-6 mb-8 border-b border-[#E8E0D6]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Filter templates by category"
            className="flex flex-wrap items-center gap-1 bg-white border border-[#E8E0D6] p-1"
          >
            {COLLECTION_TABS.map((col) => (
              <button
                key={col}
                type="button"
                role="tab"
                aria-selected={category === col}
                onClick={() => handleCategoryChange(col)}
                data-testid={`category-tab-${col.toLowerCase()}`}
                className={`px-4 py-2 text-xs transition-colors whitespace-nowrap cursor-pointer ${
                  category === col
                    ? 'bg-[#292826] text-white'
                    : 'text-[#66615A] hover:text-[#292826]'
                }`}
              >
                {col}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setFavouritesOnly((prev) => !prev)}
              data-testid="favourites-only-toggle"
              aria-pressed={favouritesOnly}
              className={`px-3.5 py-2 border text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                favouritesOnly
                  ? 'bg-[#292826] text-white border-[#292826]'
                  : 'bg-white text-[#292826] border-[#E8E0D6] hover:border-[#292826]'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${favouritesOnly ? 'fill-current' : ''}`} />
              Favourites ({favouriteIds.length})
            </button>

            <span className="font-mono tabular-nums text-xs text-[#66615A]" data-testid="template-result-count">
              {filteredTemplates.length} {filteredTemplates.length === 1 ? 'edition' : 'editions'}
            </span>
          </div>
        </div>

        {/* Sub-category selector when inside a category */}
        {activeSubCollections.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mr-1">
              Sub-Collection:
            </span>
            <button
              type="button"
              onClick={() => setSubCategory('All')}
              className={`px-3 py-1 text-xs border transition-colors cursor-pointer ${
                subCategory === 'All'
                  ? 'border-[#292826] bg-[#292826] text-white'
                  : 'border-[#E8E0D6] bg-white text-[#66615A] hover:text-[#292826]'
              }`}
            >
              All {category}
            </button>
            {activeSubCollections.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => setSubCategory(sub)}
                className={`px-3 py-1 text-xs border transition-colors cursor-pointer ${
                  subCategory === sub
                    ? 'border-[#292826] bg-[#292826] text-white'
                    : 'border-[#E8E0D6] bg-white text-[#66615A] hover:text-[#292826]'
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        )}

        {/* Refine & Sort Row */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <span className="inline-flex items-center gap-1.5 text-xs text-[#66615A] mr-1">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Refine:
          </span>

          <select
            aria-label="Filter by design style"
            value={style}
            onChange={(e) => setStyle(e.target.value as 'All' | TemplateDesignStyle)}
            className="bg-white border border-[#E8E0D6] px-3 py-1.5 text-xs text-[#292826] cursor-pointer"
          >
            {STYLE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt === 'All' ? 'All Styles' : opt}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by orientation"
            value={orientation}
            onChange={(e) => setOrientation(e.target.value as 'all' | AlbumOrientation)}
            className="bg-white border border-[#E8E0D6] px-3 py-1.5 text-xs text-[#292826] cursor-pointer"
          >
            <option value="all">All Orientations</option>
            <option value="square">Square</option>
            <option value="landscape">Landscape</option>
            <option value="portrait">Portrait</option>
          </select>

          <select
            aria-label="Filter by dimensions"
            value={dimensionPreset}
            onChange={(e) => setDimensionPreset(e.target.value as 'all' | AlbumDimensionPreset)}
            className="bg-white border border-[#E8E0D6] px-3 py-1.5 text-xs text-[#292826] cursor-pointer"
          >
            <option value="all">All Dimensions</option>
            <option value="square-12x12">12 × 12 in Square</option>
            <option value="landscape-12x8">12 × 8 in Landscape</option>
            <option value="portrait-8x12">8 × 12 in Portrait</option>
            <option value="custom">Custom Dimensions</option>
          </select>

          <select
            aria-label="Filter by page count"
            value={pageRange}
            onChange={(e) => setPageRange(e.target.value as 'all' | 'short' | 'medium' | 'long')}
            className="bg-white border border-[#E8E0D6] px-3 py-1.5 text-xs text-[#292826] cursor-pointer"
          >
            <option value="all">Any Page Count</option>
            <option value="short">Short (≤ 28 pages)</option>
            <option value="medium">Standard (30 – 40 pages)</option>
            <option value="long">Extended (42+ pages)</option>
          </select>

          <div className="ml-auto flex items-center gap-2">
            <label htmlFor="template-sort" className="text-xs text-[#66615A]">
              Sort:
            </label>
            <select
              id="template-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'popular' | 'recent' | 'alphabetical')}
              data-testid="template-sort-select"
              className="bg-white border border-[#E8E0D6] px-3 py-1.5 text-xs text-[#292826] cursor-pointer"
            >
              <option value="popular">Most Popular</option>
              <option value="recent">Recently Added</option>
              <option value="alphabetical">Alphabetical (A–Z)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Template Grid */}
      {filteredTemplates.length === 0 ? (
        <div className="bg-white border border-[#E8E0D6] p-16 text-center">
          <p className="font-serif text-2xl text-[#292826] mb-2">No templates match these filters</p>
          <p className="text-sm text-[#66615A] mb-6">
            Try clearing your search query or viewing all categories and dimensions.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="px-6 py-2.5 bg-[#292826] text-white text-xs cursor-pointer"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8" data-testid="template-grid">
          {filteredTemplates.map((tpl) => {
            const isFav = favouriteIds.includes(tpl.id);
            return (
              <article
                key={tpl.id}
                data-testid={`template-card-${tpl.id}`}
                className="bg-white border border-[#E8E0D6] flex flex-col justify-between group"
              >
                <div>
                  {/* Live Structured Cover Stage */}
                  <div className="relative bg-[#F7F4EF] border-b border-[#E8E0D6] p-7 flex items-center justify-center min-h-[272px]">
                    <button
                      type="button"
                      onClick={() => handleToggleFavourite(tpl.id)}
                      aria-label={isFav ? `Remove ${tpl.name} from favourites` : `Save ${tpl.name} to favourites`}
                      data-testid={`fav-btn-${tpl.id}`}
                      className={`absolute top-3 right-3 p-2 border transition-colors cursor-pointer z-10 ${
                        isFav
                          ? 'bg-[#292826] text-white border-[#292826]'
                          : 'bg-white/95 text-[#66615A] border-[#E8E0D6] hover:text-[#292826] hover:border-[#292826]'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setPreviewTemplate(tpl)}
                      aria-label={`Preview ${tpl.name}`}
                      className={`w-full cursor-pointer transition-transform duration-300 group-hover:scale-[1.02] ${
                        tpl.orientation === 'landscape'
                          ? 'max-w-[248px]'
                          : tpl.orientation === 'portrait'
                          ? 'max-w-[154px]'
                          : 'max-w-[205px]'
                      }`}
                    >
                      <TemplatePageRenderer
                        page={tpl.coverDesign}
                        orientation={tpl.orientation}
                        previewPhotos={tpl.previewPhotos}
                        showPhotos={true}
                      />
                    </button>
                  </div>

                  {/* Metadata */}
                  <div className="p-6">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#66615A] mb-2">
                      <span className="uppercase tracking-[0.12em]">
                        {tpl.collection} · {tpl.style}
                      </span>
                      <span className="font-mono tabular-nums">{tpl.defaultPageCount}p</span>
                    </div>
                    <h2 className="font-serif text-2xl text-[#292826] mb-1.5">{tpl.name}</h2>
                    <p className="text-xs text-[#66615A] leading-relaxed mb-4 line-clamp-2">
                      {tpl.description}
                    </p>
                    <p className="text-[11px] text-[#66615A] font-mono">
                      {tpl.supportedDimensions.map((d) => DIMENSION_LABELS[d]).join(' · ')}
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="px-6 py-4 border-t border-[#E8E0D6] flex items-center justify-between gap-2 bg-[#FAF8F5]">
                  <button
                    type="button"
                    onClick={() => setPreviewTemplate(tpl)}
                    data-testid={`preview-btn-${tpl.id}`}
                    className="inline-flex items-center gap-1.5 text-xs text-[#292826] hover:underline underline-offset-4 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview ({tpl.pages.length})
                  </button>

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/editor/demo?template=${tpl.id}`}
                      data-testid={`try-editor-btn-${tpl.id}`}
                      className="px-3 py-2 border border-[#292826]/20 bg-white text-xs text-[#292826] hover:border-[#292826] transition-colors whitespace-nowrap"
                    >
                      Try Live
                    </Link>
                    <Link
                      to={`/dashboard/new?template=${tpl.id}&category=${tpl.category}`}
                      className="px-3.5 py-2 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a] transition-colors whitespace-nowrap"
                    >
                      Use Template
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Multi-Page Interactive Template Preview Modal */}
      <TemplatePreviewModal
        template={previewTemplate}
        onClose={() => setPreviewTemplate(null)}
      />
    </div>
  );
}
