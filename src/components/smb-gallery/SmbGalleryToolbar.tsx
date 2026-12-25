'use client';

import React, { type Dispatch, type SetStateAction } from 'react';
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
  Layers,
  LayoutGrid,
  List as ListIcon,
  Loader2,
  Maximize,
  Minimize,
  PenLine,
  RotateCcw,
  RotateCw,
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
import type { FolderBrowseMode, FolderTreeNode } from '@/utils/gallery/folderTreeLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import { classifyResolution, detectFormat, type ScrapedImage } from '@/utils/scraper/scraperLogic';
import {
  DEFAULT_SMART_FILTER_STATE,
  type SmartGalleryFilterState,
} from '@/utils/gallery/galleryToolsLogic';
import { FolderBreadcrumbBar } from '@/components/smb-gallery/SmbFolderExplorer';
import { GallerySmartFilterBar } from '@/components/gallery/GallerySmartFilterBar';
import { VirtualAlbumsBar } from '@/components/gallery/VirtualAlbumsPanel';
import type { GalleryToolsTab } from '@/components/gallery/GalleryToolsModal';
import type { VirtualAlbum } from '@/utils/core/workspaceSqliteClient';

export function toSmbScrapedImages(items: FolderGalleryItem[], shareLabel: string): ScrapedImage[] {
  return items.map((item) => ({
    id: item.id,
    thumbnailUrl: item.thumbnailUrl || item.previewUrl,
    fullUrl: item.previewUrl,
    altText: item.filename,
    filename: item.filename,
    format: detectFormat(item.filename),
    isUnshrunk: true,
    unshrinkMethod: `SMB Online Gallery (${shareLabel || 'NAS'})`,
    resolutionTier: classifyResolution(item.width, item.height),
    width: item.width,
    height: item.height,
  }));
}

export interface SmbGalleryToolbarProps {
  share: string;
  currentFolderPath: string;
  browseMode: FolderBrowseMode;
  includeNestedInFolder: boolean;
  currentFolderNode: FolderTreeNode;
  showFolderSidebar: boolean;
  setShowFolderSidebar: Dispatch<SetStateAction<boolean>>;
  totalItemsCount: number;
  handleNavigateFolder: (targetPath: string) => void;
  handleChangeBrowseMode: (mode: FolderBrowseMode) => void;
  setIncludeNestedInFolder: Dispatch<SetStateAction<boolean>>;
  searchQuery: string;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  hasNonImageMedia: boolean;
  mediaKindFilter: GalleryMediaKindFilter;
  setMediaKindFilter: Dispatch<SetStateAction<GalleryMediaKindFilter>>;
  mediaCounts: { image: number; video: number; audio: number };
  availableFormats: string[];
  formatFilter: string;
  setFormatFilter: Dispatch<SetStateAction<string>>;
  orientationFilter: GalleryOrientationFilter;
  setOrientationFilter: Dispatch<SetStateAction<GalleryOrientationFilter>>;
  favoritesOnly: boolean;
  setFavoritesOnly: Dispatch<SetStateAction<boolean>>;
  starredCount: number;
  ratingFilter: number;
  setRatingFilter: Dispatch<SetStateAction<number>>;
  availableTags: Array<{ tag: string; count: number }>;
  tagFilter: string;
  setTagFilter: Dispatch<SetStateAction<string>>;
  showSmartFilters: boolean;
  setShowSmartFilters: Dispatch<SetStateAction<boolean>>;
  activeSmartFilterCount: number;
  smartFilters: SmartGalleryFilterState;
  setSmartFilters: Dispatch<SetStateAction<SmartGalleryFilterState>>;
  activeFiltersApplied: boolean;
  resetGalleryFilters: () => void;
  sortField: GallerySortField;
  setSortField: Dispatch<SetStateAction<GallerySortField>>;
  sortDirection: GallerySortDirection;
  setSortDirection: Dispatch<SetStateAction<GallerySortDirection>>;
  layoutMode: GalleryLayoutMode;
  setLayoutMode: Dispatch<SetStateAction<GalleryLayoutMode>>;
  gridZoom: number;
  setGridZoom: Dispatch<SetStateAction<number>>;
  gridFitMode: 'cover' | 'contain';
  setGridFitMode: Dispatch<SetStateAction<'cover' | 'contain'>>;
  albums: VirtualAlbum[];
  activeAlbumId: string | null;
  setActiveAlbumId: Dispatch<SetStateAction<string | null>>;
  handleCreateAlbum: (input: { name: string; color: string }) => Promise<void>;
  handleDeleteAlbum: (albumId: string) => Promise<void>;
  handleAddSelectionToAlbum: (albumId: string) => Promise<void>;
  visibleItems: FolderGalleryItem[];
  selectedIds: Set<string>;
  setSelectedIds: Dispatch<SetStateAction<Set<string>>>;
  selectionStats: { count: number; totalBytes: number };
  actionTargets: FolderGalleryItem[];
  photoActionTargets: FolderGalleryItem[];
  compareTargets: FolderGalleryItem[];
  handleBatchStarSelected: () => void;
  handleBatchRotateSelected: () => void;
  setToolsModalTab: Dispatch<SetStateAction<GalleryToolsTab | null>>;
  setIsCompareOpen: Dispatch<SetStateAction<boolean>>;
  setIsContactSheetOpen: Dispatch<SetStateAction<boolean>>;
  isExportingZip: boolean;
  handleExportSelectionZip: () => Promise<void>;
  onStageInTray?: (images: ScrapedImage[]) => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onSendToPixelBlast?: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
}

export const SmbGalleryToolbar: React.FC<SmbGalleryToolbarProps> = ({
  share,
  currentFolderPath,
  browseMode,
  includeNestedInFolder,
  currentFolderNode,
  showFolderSidebar,
  setShowFolderSidebar,
  totalItemsCount,
  handleNavigateFolder,
  handleChangeBrowseMode,
  setIncludeNestedInFolder,
  searchQuery,
  setSearchQuery,
  hasNonImageMedia,
  mediaKindFilter,
  setMediaKindFilter,
  mediaCounts,
  availableFormats,
  formatFilter,
  setFormatFilter,
  orientationFilter,
  setOrientationFilter,
  favoritesOnly,
  setFavoritesOnly,
  starredCount,
  ratingFilter,
  setRatingFilter,
  availableTags,
  tagFilter,
  setTagFilter,
  showSmartFilters,
  setShowSmartFilters,
  activeSmartFilterCount,
  smartFilters,
  setSmartFilters,
  activeFiltersApplied,
  resetGalleryFilters,
  sortField,
  setSortField,
  sortDirection,
  setSortDirection,
  layoutMode,
  setLayoutMode,
  gridZoom,
  setGridZoom,
  gridFitMode,
  setGridFitMode,
  albums,
  activeAlbumId,
  setActiveAlbumId,
  handleCreateAlbum,
  handleDeleteAlbum,
  handleAddSelectionToAlbum,
  visibleItems,
  selectedIds,
  setSelectedIds,
  selectionStats,
  actionTargets,
  photoActionTargets,
  compareTargets,
  handleBatchStarSelected,
  handleBatchRotateSelected,
  setToolsModalTab,
  setIsCompareOpen,
  setIsContactSheetOpen,
  isExportingZip,
  handleExportSelectionZip,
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
      {/* Folder Breadcrumb Bar & Organization Mode Toggle */}
      <FolderBreadcrumbBar
        rootLabel={share || 'Share Root'}
        currentFolderPath={currentFolderPath}
        browseMode={browseMode}
        includeNestedInFolder={includeNestedInFolder}
        currentHasSubfolders={currentFolderNode.subfolderCount > 0}
        showSidebar={showFolderSidebar}
        totalCount={totalItemsCount}
        onToggleSidebar={() => setShowFolderSidebar((v) => !v)}
        onNavigateFolder={handleNavigateFolder}
        onChangeBrowseMode={handleChangeBrowseMode}
        onToggleIncludeNested={() => setIncludeNestedInFolder((v) => !v)}
      />

      {/* Row 1: Search, Filters, Sort, Zoom & Layout Switch */}
      <div className="p-3 sm:px-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0 basis-full xl:basis-auto">
          <div className="relative w-full sm:w-52 lg:w-60">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name or tag..."
              aria-label="Search remote SMB images"
              className="w-full h-8.5 pl-8 pr-7 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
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
              onChange={(e) => setMediaKindFilter(e.target.value as GalleryMediaKindFilter)}
              className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Media ({totalItemsCount})</option>
              {mediaCounts.image > 0 && (
                <option value="image">Photos ({mediaCounts.image})</option>
              )}
              {mediaCounts.video > 0 && (
                <option value="video">Videos ({mediaCounts.video})</option>
              )}
              {mediaCounts.audio > 0 && (
                <option value="audio">Audio ({mediaCounts.audio})</option>
              )}
            </select>
          )}

          {availableFormats.length > 1 && (
            <select
              aria-label="Filter by image format"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value)}
              className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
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
            onChange={(e) =>
              setOrientationFilter(e.target.value as GalleryOrientationFilter)
            }
            className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">All Ratios</option>
            <option value="landscape">Landscape</option>
            <option value="portrait">Portrait</option>
            <option value="square">Square</option>
          </select>

          <button
            type="button"
            onClick={() => setFavoritesOnly((prev) => !prev)}
            aria-pressed={favoritesOnly}
            aria-label="Filter starred favorites"
            className={`h-8.5 inline-flex items-center gap-1.5 px-2.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              favoritesOnly
                ? 'bg-amber-500 border-amber-500 text-white'
                : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:border-amber-400'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-white' : ''}`} />
            <span className="font-mono tabular-nums">{starredCount}</span>
          </button>

          <select
            aria-label="Filter by minimum rating"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(Number(e.target.value) || 0)}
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
              onChange={(e) => setTagFilter(e.target.value)}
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
            aria-expanded={showSmartFilters}
            data-testid="smb-smart-filters-toggle"
            onClick={() => setShowSmartFilters((prev) => !prev)}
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

          {activeFiltersApplied && (
            <button
              type="button"
              onClick={resetGalleryFilters}
              aria-label="Reset all gallery filters"
              className="h-8.5 inline-flex items-center gap-1 px-2.5 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
          <div className="flex items-center">
            <select
              aria-label="Sort SMB gallery by"
              value={sortField}
              onChange={(e) => setSortField(e.target.value as GallerySortField)}
              className="h-8.5 px-2.5 rounded-l-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="name">Name</option>
              <option value="date">Date</option>
              <option value="size">Size</option>
              <option value="resolution">Resolution</option>
              <option value="aspect">Aspect Ratio</option>
              <option value="rating">Rating</option>
              <option value="folder">Folder</option>
            </select>
            <button
              type="button"
              onClick={() =>
                setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))
              }
              aria-label={`Sort direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
              className="h-8.5 inline-flex items-center gap-1 px-2.5 rounded-r-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-l-0 border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
            >
              {sortDirection === 'asc' ? (
                <ArrowUpNarrowWide className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              ) : (
                <ArrowDownWideNarrow className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              )}
              <span className="hidden sm:inline">
                {sortDirection === 'asc' ? 'Asc' : 'Desc'}
              </span>
            </button>
          </div>

          {layoutMode !== 'list' && (
            <div className="flex items-center gap-1 px-2 h-8.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setGridZoom((z) => Math.max(1, z - 1))}
                aria-label="Smaller thumbnails"
                className="text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={gridZoom}
                onChange={(e) => setGridZoom(Number(e.target.value))}
                aria-label="Thumbnail zoom size"
                className="w-12 sm:w-14 accent-blue-600 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setGridZoom((z) => Math.min(5, z + 1))}
                aria-label="Larger thumbnails"
                className="text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {layoutMode === 'grid' && (
            <button
              type="button"
              onClick={() =>
                setGridFitMode((m) => (m === 'cover' ? 'contain' : 'cover'))
              }
              aria-label={`Thumbnail framing: ${gridFitMode}`}
              className="h-8.5 inline-flex items-center gap-1 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {gridFitMode === 'cover' ? (
                <Maximize className="w-3.5 h-3.5 text-zinc-500" />
              ) : (
                <Minimize className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              )}
              <span>{gridFitMode === 'cover' ? 'Fill' : 'Fit'}</span>
            </button>
          )}

          <div
            role="group"
            aria-label="SMB gallery layout mode"
            className="inline-flex p-0.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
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
                  onClick={() => setLayoutMode(id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#1E1E26] text-[#111113] dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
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

      {showSmartFilters && (
        <GallerySmartFilterBar
          state={smartFilters}
          availableTags={availableTags}
          onChange={setSmartFilters}
          onReset={() => setSmartFilters(DEFAULT_SMART_FILTER_STATE)}
        />
      )}

      <VirtualAlbumsBar
        albums={albums}
        activeAlbumId={activeAlbumId}
        selectedItemCount={selectedIds.size > 0 ? actionTargets.length : 0}
        onSelectAlbum={setActiveAlbumId}
        onCreateAlbum={handleCreateAlbum}
        onDeleteAlbum={handleDeleteAlbum}
        onAddSelectionToAlbum={handleAddSelectionToAlbum}
      />

      {/* Row 2: Curation, Studio Handoffs & ZIP Export */}
      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#F6F6F4]/60 dark:bg-white/[0.015]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              const visibleIds = visibleItems.map((i) => i.id);
              const allSelected =
                visibleIds.length > 0 &&
                visibleIds.every((id) => selectedIds.has(id));
              if (allSelected) {
                setSelectedIds(new Set());
              } else {
                setSelectedIds(new Set(visibleIds));
              }
            }}
            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            {visibleItems.length > 0 &&
            visibleItems.every((it) => selectedIds.has(it.id))
              ? `Deselect All (${visibleItems.length})`
              : `Select Visible (${visibleItems.length})`}
          </button>

          {selectionStats.count > 0 && (
            <>
              <span
                data-testid="smb-selection-summary"
                className="text-zinc-600 dark:text-zinc-300 font-mono tabular-nums text-[11px]"
              >
                · {selectionStats.count} selected
                {selectionStats.totalBytes > 0
                  ? ` (${formatBytesCompact(selectionStats.totalBytes)})`
                  : ''}
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-zinc-500 hover:text-[#111113] dark:hover:text-white font-medium cursor-pointer"
              >
                Clear
              </button>
            </>
          )}

          <span aria-hidden="true" className="hidden sm:inline text-zinc-300 dark:text-zinc-700">
            ·
          </span>

          <button
            type="button"
            onClick={handleBatchStarSelected}
            disabled={actionTargets.length === 0}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-amber-600 dark:hover:text-amber-400 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Star className="w-3.5 h-3.5 text-amber-500" />
            <span>Star</span>
          </button>

          <button
            type="button"
            onClick={handleBatchRotateSelected}
            disabled={actionTargets.length === 0}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Rotate 90°</span>
          </button>

          <button
            type="button"
            onClick={() => setToolsModalTab('duplicates')}
            data-testid="smb-open-duplicates-btn"
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicates</span>
          </button>

          <button
            type="button"
            onClick={() => setToolsModalTab('rename')}
            disabled={totalItemsCount === 0}
            data-testid="smb-open-rename-btn"
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PenLine className="w-3.5 h-3.5" />
            <span>Rename</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCompareOpen(true)}
            disabled={compareTargets.length < 2}
            data-testid="smb-open-compare-btn"
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>Compare</span>
          </button>

          <button
            type="button"
            onClick={() => setIsContactSheetOpen(true)}
            disabled={compareTargets.length === 0}
            data-testid="smb-open-contact-sheet-btn"
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>Contact Sheet</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-0.5">
            Send {selectedIds.size > 0 ? selectedIds.size : `visible (${actionTargets.length})`} to:
          </span>

          {onStageInTray && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => onStageInTray(toSmbScrapedImages(photoActionTargets, share))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>+ Tray</span>
            </button>
          )}

          {onSendToImageEditor && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => onSendToImageEditor(toSmbScrapedImages(photoActionTargets, share))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Edit Photo</span>
            </button>
          )}

          {onSendToGifMaker && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => onSendToGifMaker(toSmbScrapedImages(photoActionTargets, share))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Film className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>GIF89a</span>
            </button>
          )}

          {onSendToHumanClassifier && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => onSendToHumanClassifier(toSmbScrapedImages(photoActionTargets, share))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Face Sort</span>
            </button>
          )}

          {onSendToGemmaCaptioner && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => onSendToGemmaCaptioner(toSmbScrapedImages(photoActionTargets, share))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>AI Assistant</span>
            </button>
          )}

          {onSendToImageGen && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => {
                const converted = toSmbScrapedImages(photoActionTargets, share);
                onSendToImageGen(converted.length === 1 ? converted[0] : converted);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{photoActionTargets.length > 1 ? 'Batch AI Edit' : 'AI Edit'}</span>
            </button>
          )}

          {onSendToPixelBlast && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => {
                const converted = toSmbScrapedImages(photoActionTargets, share);
                if (converted[0]) onSendToPixelBlast(converted[0], 'SMB Gallery');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Pixel Blast</span>
            </button>
          )}

          <button
            type="button"
            disabled={actionTargets.length === 0 || isExportingZip}
            onClick={() => void handleExportSelectionZip()}
            className="inline-flex items-center gap-1.5 sm:ml-1.5 sm:pl-2 sm:border-l sm:border-[#E2E2DF] sm:dark:border-white/[0.08] px-2.5 py-1 rounded-lg bg-[#111113] dark:bg-white text-white dark:text-[#111113] hover:opacity-90 disabled:opacity-40 text-xs font-semibold transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExportingZip ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>{isExportingZip ? 'Zipping...' : 'Export .ZIP'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
