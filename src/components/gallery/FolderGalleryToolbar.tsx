'use client';

import React from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Columns2,
  Columns3,
  Copy,
  Download,
  Film,
  Gamepad2,
  Grid3X3,
  ImagePlus,
  Layers,
  LayoutGrid,
  List as ListIcon,
  Loader2,
  Maximize,
  Minimize,
  PenLine,
  RotateCcw,
  RotateCw,
  ScanFace,
  ScanSearch,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  FolderGalleryItem,
  GalleryLayoutMode,
  GalleryMediaKindFilter,
  GalleryOrientationFilter,
  GallerySortDirection,
  GallerySortField,
} from '@/utils/gallery/folderGalleryLogic';
import type { FolderBrowseMode } from '@/utils/gallery/folderTreeLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import { toScrapedImages } from '@/utils/gallery/folderGalleryHelpers';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import { FolderBreadcrumbBar } from '@/components/smb-gallery/SmbFolderExplorer';
import { GallerySmartFilterBar } from '@/components/gallery/GallerySmartFilterBar';
import {
  GalleryVisualSearchBar,
  type VisualReferencePreview,
  type VisualSearchActiveSummary,
} from '@/components/gallery/GalleryVisualSearchBar';
import { VirtualAlbumsBar } from '@/components/gallery/VirtualAlbumsPanel';
import type { GalleryToolsTab } from '@/components/gallery/GalleryToolsModal';
import {
  DEFAULT_SMART_FILTER_STATE,
  type SmartGalleryFilterState,
} from '@/utils/gallery/galleryToolsLogic';
import type {
  VisualSearchEngine,
  VisualSearchIndexStats,
  VisualSearchMatch,
  VisualSearchMode,
} from '@/utils/gallery/visualSearchLogic';
import type { VirtualAlbum } from '@/utils/core/workspaceSqliteClient';

interface FolderGalleryToolbarProps {
  folderName: string;
  currentFolderPath: string;
  browseMode: FolderBrowseMode;
  includeNestedInFolder: boolean;
  currentHasSubfolders: boolean;
  showFolderSidebar: boolean;
  itemsCount: number;
  hasNonImageMedia: boolean;
  mediaCounts: { image: number; video: number; audio: number };
  availableFormats: string[];
  availableTags: Array<{ tag: string; count: number }>;
  starredCount: number;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  mediaKindFilter: GalleryMediaKindFilter;
  onMediaKindFilterChange: (k: GalleryMediaKindFilter) => void;
  formatFilter: string;
  onFormatFilterChange: (fmt: string) => void;
  orientationFilter: GalleryOrientationFilter;
  onOrientationFilterChange: (ori: GalleryOrientationFilter) => void;
  favoritesOnly: boolean;
  onToggleFavoritesOnly: () => void;
  ratingFilter: number;
  onRatingFilterChange: (r: number) => void;
  tagFilter: string;
  onTagFilterChange: (t: string) => void;
  onlyHumanFaces: boolean;
  scannedFaceCount: number;
  humanFaceCount: number;
  faceScanStatus: { isScanning: boolean; scanned: number; total: number; error: string | null };
  onToggleOrRunFaceScan: () => void;
  showVisualSearch: boolean;
  onToggleVisualSearch: () => void;
  visualQuery: string;
  onVisualQueryChange: (q: string) => void;
  visualMode: VisualSearchMode;
  onVisualModeChange: (m: VisualSearchMode) => void;
  visualEngine: VisualSearchEngine;
  onVisualEngineChange: (e: VisualSearchEngine) => void;
  visualMinScore: number;
  onVisualMinScoreChange: (n: number) => void;
  visualReference: VisualReferencePreview | null;
  onSetVisualReference: (ref: VisualReferencePreview | null) => void;
  visualMatches: VisualSearchMatch[] | null;
  visualSummary: VisualSearchActiveSummary | null;
  visualError: string | null;
  visualIndexStats: VisualSearchIndexStats | null;
  isVisualSearching: boolean;
  isVisualIndexing: boolean;
  totalPhotoCount: number;
  onSubmitVisualSearch: (override?: {
    query?: string;
    mode?: VisualSearchMode;
    engine?: VisualSearchEngine;
    reference?: VisualReferencePreview | null;
    minScore?: number;
  }) => void;
  onIndexAllVisualSearch: () => void;
  onClearVisualIndex: () => void;
  onClearVisualSearch: () => void;
  showSmartFilters: boolean;
  onToggleSmartFilters: () => void;
  smartFilters: SmartGalleryFilterState;
  onSmartFiltersChange: (s: SmartGalleryFilterState) => void;
  activeSmartFilterCount: number;
  activeFiltersApplied: boolean;
  onResetFilters: () => void;
  sortField: GallerySortField;
  onSortFieldChange: (f: GallerySortField) => void;
  sortDirection: GallerySortDirection;
  onToggleSortDirection: () => void;
  layoutMode: GalleryLayoutMode;
  onLayoutModeChange: (m: GalleryLayoutMode) => void;
  gridZoom: number;
  onGridZoomChange: React.Dispatch<React.SetStateAction<number>>;
  gridFitMode: 'cover' | 'contain';
  onToggleGridFitMode: () => void;
  albums: VirtualAlbum[];
  activeAlbumId: string | null;
  onSelectAlbum: (id: string | null) => void;
  onCreateAlbum: (input: { name: string; color: string }) => Promise<void>;
  onDeleteAlbum: (albumId: string) => Promise<void>;
  onAddSelectionToAlbum: (albumId: string) => Promise<void>;
  visibleItems: FolderGalleryItem[];
  selectedIds: Set<string>;
  onSelectAllOrClear: () => void;
  onClearSelection: () => void;
  selectionStats: { count: number; totalBytes: number };
  actionTargets: FolderGalleryItem[];
  photoActionTargets: FolderGalleryItem[];
  compareTargetsCount: number;
  isExportingZip: boolean;
  isQueuingBatchWebp?: boolean;
  onToggleSidebar: () => void;
  onNavigateFolder: (path: string) => void;
  onChangeBrowseMode: (mode: FolderBrowseMode) => void;
  onToggleIncludeNested: () => void;
  onBatchStarSelected: () => void;
  onBatchRotateSelected: () => void;
  onOpenToolsModal: (tab: GalleryToolsTab) => void;
  onOpenCompareModal: () => void;
  onOpenContactSheetModal: () => void;
  onExportSelectionZip: () => void;
  onQueueBatchWebp?: () => void;
  onStageInTray?: (images: ScrapedImage[]) => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onSendToPixelBlast?: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
}

export const FolderGalleryToolbar: React.FC<FolderGalleryToolbarProps> = ({
  folderName,
  currentFolderPath,
  browseMode,
  includeNestedInFolder,
  currentHasSubfolders,
  showFolderSidebar,
  itemsCount,
  hasNonImageMedia,
  mediaCounts,
  availableFormats,
  availableTags,
  starredCount,
  searchQuery,
  onSearchQueryChange,
  mediaKindFilter,
  onMediaKindFilterChange,
  formatFilter,
  onFormatFilterChange,
  orientationFilter,
  onOrientationFilterChange,
  favoritesOnly,
  onToggleFavoritesOnly,
  ratingFilter,
  onRatingFilterChange,
  tagFilter,
  onTagFilterChange,
  onlyHumanFaces,
  scannedFaceCount,
  humanFaceCount,
  faceScanStatus,
  onToggleOrRunFaceScan,
  showVisualSearch,
  onToggleVisualSearch,
  visualQuery,
  onVisualQueryChange,
  visualMode,
  onVisualModeChange,
  visualEngine,
  onVisualEngineChange,
  visualMinScore,
  onVisualMinScoreChange,
  visualReference,
  onSetVisualReference,
  visualMatches,
  visualSummary,
  visualError,
  visualIndexStats,
  isVisualSearching,
  isVisualIndexing,
  totalPhotoCount,
  onSubmitVisualSearch,
  onIndexAllVisualSearch,
  onClearVisualIndex,
  onClearVisualSearch,
  showSmartFilters,
  onToggleSmartFilters,
  smartFilters,
  onSmartFiltersChange,
  activeSmartFilterCount,
  activeFiltersApplied,
  onResetFilters,
  sortField,
  onSortFieldChange,
  sortDirection,
  onToggleSortDirection,
  layoutMode,
  onLayoutModeChange,
  gridZoom,
  onGridZoomChange,
  gridFitMode,
  onToggleGridFitMode,
  albums,
  activeAlbumId,
  onSelectAlbum,
  onCreateAlbum,
  onDeleteAlbum,
  onAddSelectionToAlbum,
  visibleItems,
  selectedIds,
  onSelectAllOrClear,
  onClearSelection,
  selectionStats,
  actionTargets,
  photoActionTargets,
  compareTargetsCount,
  isExportingZip,
  isQueuingBatchWebp = false,
  onToggleSidebar,
  onNavigateFolder,
  onChangeBrowseMode,
  onToggleIncludeNested,
  onBatchStarSelected,
  onBatchRotateSelected,
  onOpenToolsModal,
  onOpenCompareModal,
  onOpenContactSheetModal,
  onExportSelectionZip,
  onQueueBatchWebp,
  onStageInTray,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onSendToPixelBlast,
}) => {
  return (
    <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06] overflow-hidden">
      <FolderBreadcrumbBar
        rootLabel={folderName || 'Local Folder'}
        currentFolderPath={currentFolderPath}
        browseMode={browseMode}
        includeNestedInFolder={includeNestedInFolder}
        currentHasSubfolders={currentHasSubfolders}
        showSidebar={showFolderSidebar}
        totalCount={itemsCount}
        ariaLabel="Local folder breadcrumbs"
        itemNoun={hasNonImageMedia ? 'items' : 'photos'}
        nestedToggleLabel={hasNonImageMedia ? 'Show nested items' : 'Show nested photos'}
        nestedToggleShortLabel="Nested"
        onToggleSidebar={onToggleSidebar}
        onNavigateFolder={onNavigateFolder}
        onChangeBrowseMode={onChangeBrowseMode}
        onToggleIncludeNested={onToggleIncludeNested}
      />

      {/* Row 1: Search, Filters, Sort, Zoom & View Switch */}
      <div className="p-3 sm:px-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0 basis-full xl:basis-auto">
          <div className="relative w-full sm:w-44 lg:w-52">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Search name or tag..."
              aria-label="Search gallery images"
              className="w-full h-8.5 pl-8 pr-7 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {hasNonImageMedia && (
            <select
              aria-label="Filter by media type"
              value={mediaKindFilter}
              onChange={(e) => onMediaKindFilterChange(e.target.value as GalleryMediaKindFilter)}
              className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
            >
              <option value="all">All Media ({itemsCount})</option>
              {mediaCounts.image > 0 && <option value="image">Photos ({mediaCounts.image})</option>}
              {mediaCounts.video > 0 && <option value="video">Videos ({mediaCounts.video})</option>}
              {mediaCounts.audio > 0 && <option value="audio">Audio ({mediaCounts.audio})</option>}
            </select>
          )}

          {availableFormats.length > 1 && (
            <select
              aria-label="Filter by image format"
              value={formatFilter}
              onChange={(e) => onFormatFilterChange(e.target.value)}
              className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
            >
              <option value="all">All Formats</option>
              {availableFormats.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {fmt}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filter by orientation"
            value={orientationFilter}
            onChange={(e) => onOrientationFilterChange(e.target.value as GalleryOrientationFilter)}
            className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
          >
            <option value="all">All Ratios</option>
            <option value="landscape">Landscape</option>
            <option value="portrait">Portrait</option>
            <option value="square">Square</option>
          </select>

          <button
            type="button"
            onClick={onToggleFavoritesOnly}
            aria-pressed={favoritesOnly}
            aria-label="Filter starred favorites"
            className={`h-8.5 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              favoritesOnly
                ? 'bg-amber-500/15 border-amber-400/60 text-amber-700 dark:text-amber-300'
                : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-amber-400' : ''}`} />
            <span className="font-mono tabular-nums">{starredCount}</span>
          </button>

          <select
            aria-label="Filter by minimum rating"
            value={ratingFilter}
            onChange={(e) => onRatingFilterChange(Number(e.target.value) || 0)}
            className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
          >
            <option value={0}>All Ratings</option>
            <option value={5}>5 ★</option>
            <option value={4}>4+ ★</option>
            <option value={3}>3+ ★</option>
            <option value={2}>2+ ★</option>
            <option value={1}>1+ ★</option>
          </select>

          {availableTags.length > 0 && (
            <select
              aria-label="Filter by tag"
              value={tagFilter}
              onChange={(e) => onTagFilterChange(e.target.value)}
              className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer max-w-[140px]"
            >
              <option value="all">All Tags</option>
              {availableTags.map((entry) => (
                <option key={entry.tag} value={entry.tag}>
                  #{entry.tag} ({entry.count})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onToggleOrRunFaceScan}
            aria-pressed={onlyHumanFaces}
            title="Scan images with AI to isolate photos with human faces"
            className={`h-8.5 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              onlyHumanFaces
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                : faceScanStatus.isScanning
                  ? 'bg-blue-600/10 border-blue-500/40 text-blue-700 dark:text-blue-300'
                  : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
            }`}
          >
            {faceScanStatus.isScanning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                <span className="font-mono tabular-nums">
                  {faceScanStatus.scanned}/{faceScanStatus.total}
                </span>
              </>
            ) : (
              <>
                <ScanFace
                  className={`w-3.5 h-3.5 ${
                    onlyHumanFaces
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-blue-600 dark:text-blue-400'
                  }`}
                />
                <span>{scannedFaceCount > 0 ? `Person (${humanFaceCount})` : 'AI Person'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            aria-expanded={showVisualSearch}
            data-testid="local-visual-search-toggle"
            onClick={onToggleVisualSearch}
            className={`h-8.5 inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showVisualSearch || visualMatches !== null
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60'
            }`}
          >
            <ScanSearch className="w-3.5 h-3.5" />
            <span>Visual Search</span>
            {visualMatches !== null && (
              <span className="font-mono tabular-nums text-[10px] px-1 rounded bg-white/20">
                {visualMatches.length}
              </span>
            )}
          </button>

          <button
            type="button"
            aria-expanded={showSmartFilters}
            data-testid="local-smart-filters-toggle"
            onClick={onToggleSmartFilters}
            className={`h-8.5 inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showSmartFilters || activeSmartFilterCount > 0
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeSmartFilterCount > 0 && (
              <span className="font-mono tabular-nums text-[10px] px-1 rounded bg-white/20">
                {activeSmartFilterCount}
              </span>
            )}
          </button>

          {(activeFiltersApplied || visualMatches !== null) && (
            <button
              type="button"
              onClick={onResetFilters}
              aria-label="Reset all gallery filters"
              className="h-8.5 px-2.5 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Sort, Thumbnail Zoom & Layout Group */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
          <div className="inline-flex items-center gap-1 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl p-0.5">
            <select
              aria-label="Sort gallery by"
              value={sortField}
              onChange={(e) => onSortFieldChange(e.target.value as GallerySortField)}
              className="h-7 px-2 bg-transparent text-xs font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none cursor-pointer"
            >
              <option value="name">Name</option>
              <option value="date">Date</option>
              <option value="size">Size</option>
              <option value="resolution">Resolution</option>
              <option value="aspect">Aspect</option>
              <option value="rating">Rating</option>
              <option value="folder">Folder</option>
            </select>
            <button
              type="button"
              onClick={onToggleSortDirection}
              aria-label={`Sort direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
              title={sortDirection === 'asc' ? 'Ascending' : 'Descending'}
              className="h-7 px-2 rounded-lg bg-white dark:bg-[#27272F] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {sortDirection === 'asc' ? (
                <>
                  <ArrowUpNarrowWide className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Asc</span>
                </>
              ) : (
                <>
                  <ArrowDownWideNarrow className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Desc</span>
                </>
              )}
            </button>
          </div>

          {layoutMode !== 'list' && (
            <div className="inline-flex items-center gap-1.5 h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => onGridZoomChange((z) => Math.min(5, z + 1))}
                aria-label="Smaller thumbnails"
                title="Smaller thumbnails (more columns)"
                className="text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={6 - gridZoom}
                onChange={(e) => onGridZoomChange(6 - Number(e.target.value))}
                aria-label="Thumbnail zoom size"
                className="w-14 accent-blue-600 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => onGridZoomChange((z) => Math.max(1, z - 1))}
                aria-label="Larger thumbnails"
                title="Larger thumbnails"
                className="text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {layoutMode === 'grid' && (
            <button
              type="button"
              onClick={onToggleGridFitMode}
              aria-label={`Thumbnail framing: ${gridFitMode}`}
              className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {gridFitMode === 'cover' ? (
                <>
                  <Maximize className="w-3.5 h-3.5 text-zinc-500" />
                  <span>Fill</span>
                </>
              ) : (
                <>
                  <Minimize className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Fit</span>
                </>
              )}
            </button>
          )}

          <div
            role="group"
            aria-label="Gallery layout mode"
            className="inline-flex items-center p-0.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl"
          >
            {(
              [
                { id: 'grid', label: 'Grid', icon: LayoutGrid },
                { id: 'masonry', label: 'Masonry', icon: Columns3 },
                { id: 'list', label: 'List', icon: ListIcon },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = layoutMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onLayoutModeChange(id)}
                  aria-pressed={active}
                  className={`relative inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {showVisualSearch && (
        <GalleryVisualSearchBar
          query={visualQuery}
          mode={visualMode}
          engine={visualEngine}
          minScore={visualMinScore}
          reference={visualReference}
          availableTags={availableTags.map((t) => t.tag)}
          totalPhotoCount={totalPhotoCount}
          isSearching={isVisualSearching}
          isIndexing={isVisualIndexing}
          error={visualError}
          activeSummary={visualSummary}
          indexStats={visualIndexStats}
          onChangeQuery={onVisualQueryChange}
          onChangeMode={onVisualModeChange}
          onChangeEngine={onVisualEngineChange}
          onChangeMinScore={(next) => {
            onVisualMinScoreChange(next);
            if (visualMatches !== null) {
              onSubmitVisualSearch({ minScore: next });
            }
          }}
          onSetReference={onSetVisualReference}
          onSubmitSearch={onSubmitVisualSearch}
          onIndexAll={onIndexAllVisualSearch}
          onClearIndex={onClearVisualIndex}
          onClearSearch={onClearVisualSearch}
          onClosePanel={onToggleVisualSearch}
        />
      )}

      {showSmartFilters && (
        <GallerySmartFilterBar
          state={smartFilters}
          availableTags={availableTags}
          onChange={onSmartFiltersChange}
          onReset={() => onSmartFiltersChange(DEFAULT_SMART_FILTER_STATE)}
        />
      )}

      <VirtualAlbumsBar
        albums={albums}
        activeAlbumId={activeAlbumId}
        selectedItemCount={selectedIds.size > 0 ? actionTargets.length : 0}
        onSelectAlbum={onSelectAlbum}
        onCreateAlbum={onCreateAlbum}
        onDeleteAlbum={onDeleteAlbum}
        onAddSelectionToAlbum={onAddSelectionToAlbum}
      />

      {/* Row 2: Selection & Studio Handoff Dock */}
      <div className="px-3.5 sm:px-4 py-2 bg-[#F6F6F4]/60 dark:bg-white/[0.015] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onSelectAllOrClear}
            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
          >
            {visibleItems.length > 0 && visibleItems.every((it) => selectedIds.has(it.id))
              ? 'Deselect All'
              : `Select Visible (${visibleItems.length})`}
          </button>
          {selectionStats.count > 0 && (
            <span className="inline-flex items-center gap-1.5 animate-fadeIn">
              <span
                data-testid="folder-selection-summary"
                className="font-mono tabular-nums text-slate-700 dark:text-slate-200 font-medium"
              >
                · {selectionStats.count} selected
                {selectionStats.totalBytes > 0
                  ? ` (${formatBytesCompact(selectionStats.totalBytes)})`
                  : ''}
              </span>
              <button
                type="button"
                onClick={onClearSelection}
                className="text-rose-600 dark:text-rose-400 hover:underline font-medium cursor-pointer"
              >
                Clear
              </button>
            </span>
          )}

          {actionTargets.length > 0 && (
            <div className="inline-flex flex-wrap items-center gap-1 sm:gap-0.5 sm:pl-2 sm:border-l border-[#E2E2DF] dark:border-white/[0.1]">
              <button
                type="button"
                onClick={onBatchStarSelected}
                title="Toggle star on selected or visible images"
                className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2 sm:px-1.5 py-1.5 sm:py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap transition-colors"
              >
                <Star className="w-3 h-3 text-amber-500" />
                <span className="hidden sm:inline">Star</span>
              </button>
              <button
                type="button"
                onClick={onBatchRotateSelected}
                title="Rotate selected or visible images 90° clockwise"
                className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2 sm:px-1.5 py-1.5 sm:py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap transition-colors"
              >
                <RotateCw className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span className="hidden sm:inline">Rotate 90°</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenToolsModal('duplicates')}
                data-testid="local-open-duplicates-btn"
                title="Find duplicate files in this folder"
                className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2 sm:px-1.5 py-1.5 sm:py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap transition-colors"
              >
                <Copy className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span className="hidden sm:inline">Duplicates</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenToolsModal('rename')}
                data-testid="local-open-rename-btn"
                title="Bulk rename selected or visible items"
                className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2 sm:px-1.5 py-1.5 sm:py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap transition-colors"
              >
                <PenLine className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span className="hidden sm:inline">Rename</span>
              </button>
              <button
                type="button"
                onClick={onOpenCompareModal}
                disabled={compareTargetsCount < 2}
                data-testid="local-open-compare-btn"
                title="Compare two images side by side or split wipe"
                className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2 sm:px-1.5 py-1.5 sm:py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap disabled:opacity-40"
              >
                <Columns2 className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span className="hidden sm:inline">Compare</span>
              </button>
              <button
                type="button"
                onClick={onOpenContactSheetModal}
                disabled={compareTargetsCount === 0}
                data-testid="local-open-contact-sheet-btn"
                title="Build and export a contact sheet grid"
                className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2 sm:px-1.5 py-1.5 sm:py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap disabled:opacity-40"
              >
                <Grid3X3 className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span className="hidden sm:inline">Contact Sheet</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 min-w-0">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-1">
            Send {selectedIds.size > 0 ? `${actionTargets.length}` : `visible (${actionTargets.length})`} to:
          </span>
          {onStageInTray && (
            <button
              type="button"
              onClick={() => onStageInTray(toScrapedImages(photoActionTargets))}
              disabled={photoActionTargets.length === 0}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
              title="Stage images into cross-studio Working Tray"
            >
              <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>+ Tray</span>
            </button>
          )}

          {onSendToImageEditor && (
            <button
              type="button"
              onClick={() => onSendToImageEditor(toScrapedImages(photoActionTargets))}
              disabled={photoActionTargets.length === 0}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Edit Photo</span>
            </button>
          )}

          {onSendToGifMaker && (
            <button
              type="button"
              onClick={() => onSendToGifMaker(toScrapedImages(photoActionTargets))}
              disabled={photoActionTargets.length === 0}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              <Film className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>GIF89a</span>
            </button>
          )}

          {onSendToHumanClassifier && (
            <button
              type="button"
              onClick={() => onSendToHumanClassifier(toScrapedImages(photoActionTargets))}
              disabled={photoActionTargets.length === 0}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Face Sort</span>
            </button>
          )}

          {onSendToGemmaCaptioner && (
            <button
              type="button"
              onClick={() => onSendToGemmaCaptioner(toScrapedImages(photoActionTargets))}
              disabled={photoActionTargets.length === 0}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>AI Assistant</span>
            </button>
          )}

          {onSendToImageGen && (
            <button
              type="button"
              onClick={() => {
                const mapped = toScrapedImages(photoActionTargets);
                if (mapped.length > 1) {
                  onSendToImageGen(mapped);
                } else if (mapped[0]) {
                  onSendToImageGen(mapped[0]);
                }
              }}
              disabled={photoActionTargets.length === 0}
              title="Send selected or visible photos to AI Edit (single or Batch Queue)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{photoActionTargets.length > 1 ? 'Batch AI Edit' : 'AI Edit'}</span>
            </button>
          )}

          {onSendToPixelBlast && (
            <button
              type="button"
              onClick={() => {
                const mapped = toScrapedImages(photoActionTargets);
                if (mapped[0]) {
                  onSendToPixelBlast(mapped[0], 'Local Gallery');
                }
              }}
              disabled={photoActionTargets.length === 0}
              title="Play Pixel Blast with the selected or first visible photo"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Pixel Blast</span>
            </button>
          )}

          {onQueueBatchWebp && (
            <button
              type="button"
              onClick={onQueueBatchWebp}
              disabled={photoActionTargets.length === 0 || isQueuingBatchWebp}
              data-testid="local-webp-queue-btn"
              title="Run background server WebP conversion with live SSE progress and ZIP export"
              className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              {isQueuingBatchWebp ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>WebP Queue</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExportSelectionZip}
            disabled={actionTargets.length === 0 || isExportingZip}
            title="Download selected or visible images as a clean .ZIP archive preserving subfolder structure"
            className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 rounded-lg bg-[#111113] dark:bg-white text-white dark:text-[#111113] hover:opacity-90 font-semibold transition-opacity whitespace-nowrap cursor-pointer disabled:opacity-40"
          >
            {isExportingZip ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Export .ZIP</span>
          </button>
        </div>
      </div>
    </div>
  );
};
