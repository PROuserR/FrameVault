'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, type Dispatch, type SetStateAction } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ChevronDown,
  Columns3,
  LayoutGrid,
  List as ListIcon,
  Maximize,
  Minimize,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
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
import { classifyResolution, detectFormat, type ScrapedImage } from '@/utils/scraper/scraperLogic';
import {
  DEFAULT_SMART_FILTER_STATE,
  type SmartGalleryFilterState,
} from '@/utils/gallery/galleryToolsLogic';
import {
  countHiddenGalleryFilters,
  shouldShowAlbumsRow,
  shouldShowSelectionBar,
} from '@/utils/gallery/galleryToolbarLogic';
import { FolderBreadcrumbBar } from '@/components/smb-gallery/SmbFolderExplorer';
import { GallerySmartFilterBar } from '@/components/gallery/GallerySmartFilterBar';
import { VirtualAlbumsBar } from '@/components/gallery/VirtualAlbumsPanel';
import { GallerySelectionActionBar } from '@/components/gallery/GallerySelectionActionBar';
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
  const [showMoreControls, setShowMoreControls] = useState<boolean>(false);

  const hiddenFilterCount = countHiddenGalleryFilters({
    mediaKindFilter,
    formatFilter,
    orientationFilter,
    ratingFilter,
    tagFilter,
    activeSmartFilterCount,
    activeAlbumId,
  });

  const showSelectionRow = shouldShowSelectionBar(selectedIds.size, showMoreControls);
  const showAlbumsRow = shouldShowAlbumsRow(showMoreControls, activeAlbumId);

  return (
    <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06] overflow-hidden">
      {/* Upper Zone: Folder Navigation */}
      <FolderBreadcrumbBar
        rootLabel={share || 'Share Root'}
        currentFolderPath={currentFolderPath}
        browseMode={browseMode}
        includeNestedInFolder={includeNestedInFolder}
        currentHasSubfolders={currentFolderNode.subfolderCount > 0}
        showSidebar={showFolderSidebar}
        totalCount={totalItemsCount}
        nestedToggleLabel="Include subfolders"
        nestedToggleShortLabel="Subfolders"
        onToggleSidebar={() => setShowFolderSidebar((v) => !v)}
        onNavigateFolder={handleNavigateFolder}
        onChangeBrowseMode={handleChangeBrowseMode}
        onToggleIncludeNested={() => setIncludeNestedInFolder((v) => !v)}
      />

      {/* Primary Basic Row: Search, Favorites, Sort, Zoom, View & More */}
      <div className="px-3 sm:px-3.5 py-2.5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-1.5 w-full sm:w-auto sm:flex-1 sm:min-w-[200px] sm:max-w-md">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search photos or tags…"
              aria-label="Search remote SMB images"
              className="w-full h-10 sm:h-9 pl-8.5 pr-8 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFavoritesOnly((prev) => !prev)}
            aria-pressed={favoritesOnly}
            aria-label="Filter starred favorites"
            title="Show starred favorites"
            className={`h-10 sm:h-9 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              favoritesOnly
                ? 'bg-amber-500/15 border-amber-400/60 text-amber-700 dark:text-amber-300'
                : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-amber-400' : ''}`} />
            <span className="font-mono tabular-nums">{starredCount}</span>
          </button>
        </div>

        <div className="fv-mobile-rail flex flex-nowrap sm:flex-wrap items-center justify-between sm:justify-end gap-1.5 min-w-0">
          {/* Sort Control */}
          <div className="inline-flex items-center gap-0.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl p-0.5">
            <select
              aria-label="Sort SMB gallery by"
              value={sortField}
              onChange={(e) => setSortField(e.target.value as GallerySortField)}
              className="h-7.5 px-2 bg-transparent text-xs font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none cursor-pointer"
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
              onClick={() => setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))}
              aria-label={`Sort direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
              title={sortDirection === 'asc' ? 'Ascending' : 'Descending'}
              className="h-7.5 w-7.5 rounded-lg hover:bg-white dark:hover:bg-[#27272F] text-zinc-700 dark:text-zinc-200 inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              {sortDirection === 'asc' ? (
                <ArrowUpNarrowWide className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              ) : (
                <ArrowDownWideNarrow className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              )}
            </button>
          </div>

          {/* Thumbnail Zoom Slider */}
          {layoutMode !== 'list' && (
            <div className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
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
                className="w-16 accent-blue-600 cursor-pointer"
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

          {/* Layout Switch */}
          <div
            role="group"
            aria-label="SMB gallery layout mode"
            className="inline-flex items-center p-0.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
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
                  aria-pressed={active}
                  aria-label={`${label} view`}
                  title={label}
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Progressive Disclosure Toggle */}
          <button
            type="button"
            aria-expanded={showMoreControls}
            data-testid="smb-more-controls-toggle"
            onClick={() => setShowMoreControls((prev) => !prev)}
            className={`h-9 inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showMoreControls || hiddenFilterCount > 0
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{showMoreControls ? 'Less' : 'More'}</span>
            {hiddenFilterCount > 0 && !showMoreControls && (
              <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-white/20 leading-none">
                {hiddenFilterCount}
              </span>
            )}
            <ChevronDown
              className={`hidden sm:inline w-3.5 h-3.5 transition-transform duration-150 ${
                showMoreControls ? 'rotate-180' : ''
              }`}
            />
          </button>

          {activeFiltersApplied && (
            <button
              type="button"
              onClick={resetGalleryFilters}
              aria-label="Reset all gallery filters"
              className="h-9 inline-flex items-center gap-1 px-2.5 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Advanced Controls Panel */}
      {showMoreControls && (
        <div
          data-testid="smb-more-controls-panel"
          className="px-3.5 py-3 bg-[#F6F6F4]/60 dark:bg-white/[0.02] space-y-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mr-1">
                Filter
              </span>

              {hasNonImageMedia && (
                <select
                  aria-label="Filter by media type"
                  value={mediaKindFilter}
                  onChange={(e) => setMediaKindFilter(e.target.value as GalleryMediaKindFilter)}
                  className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                >
                  <option value="all">All Media ({totalItemsCount})</option>
                  {mediaCounts.image > 0 && <option value="image">Photos ({mediaCounts.image})</option>}
                  {mediaCounts.video > 0 && <option value="video">Videos ({mediaCounts.video})</option>}
                  {mediaCounts.audio > 0 && <option value="audio">Audio ({mediaCounts.audio})</option>}
                </select>
              )}

              {availableFormats.length > 1 && (
                <select
                  aria-label="Filter by image format"
                  value={formatFilter}
                  onChange={(e) => setFormatFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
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
                onChange={(e) => setOrientationFilter(e.target.value as GalleryOrientationFilter)}
                className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
              >
                <option value="all">All Ratios</option>
                <option value="landscape">Landscape</option>
                <option value="portrait">Portrait</option>
                <option value="square">Square</option>
              </select>

              <select
                aria-label="Filter by minimum rating"
                value={ratingFilter}
                onChange={(e) => setRatingFilter(Number(e.target.value) || 0)}
                className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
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
                  className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer max-w-[140px]"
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
                className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showSmartFilters || activeSmartFilterCount > 0
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.1] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/50'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Date &amp; Size</span>
                {activeSmartFilterCount > 0 && (
                  <span className="font-mono tabular-nums text-[10px] px-1 rounded bg-white/20">
                    {activeSmartFilterCount}
                  </span>
                )}
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {layoutMode !== 'list' && (
                <div className="flex md:hidden items-center gap-1.5 h-8 px-2 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1]">
                  <ZoomOut className="w-3.5 h-3.5 text-zinc-400" />
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={1}
                    value={gridZoom}
                    onChange={(e) => setGridZoom(Number(e.target.value))}
                    aria-label="Thumbnail zoom size"
                    className="w-16 accent-blue-600 cursor-pointer"
                  />
                  <ZoomIn className="w-3.5 h-3.5 text-zinc-400" />
                </div>
              )}

              {layoutMode === 'grid' && (
                <button
                  type="button"
                  onClick={() => setGridFitMode((m) => (m === 'cover' ? 'contain' : 'cover'))}
                  aria-label={`Thumbnail framing: ${gridFitMode}`}
                  className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 hover:border-blue-500/50"
                >
                  {gridFitMode === 'cover' ? (
                    <>
                      <Maximize className="w-3.5 h-3.5 text-zinc-500" />
                      <span>Crop to Fill</span>
                    </>
                  ) : (
                    <>
                      <Minimize className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Fit Full Image</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showSmartFilters && (
        <GallerySmartFilterBar
          state={smartFilters}
          availableTags={availableTags}
          onChange={setSmartFilters}
          onReset={() => setSmartFilters(DEFAULT_SMART_FILTER_STATE)}
        />
      )}

      {showAlbumsRow && (
        <VirtualAlbumsBar
          albums={albums}
          activeAlbumId={activeAlbumId}
          selectedItemCount={selectedIds.size > 0 ? actionTargets.length : 0}
          onSelectAlbum={setActiveAlbumId}
          onCreateAlbum={handleCreateAlbum}
          onDeleteAlbum={handleDeleteAlbum}
          onAddSelectionToAlbum={handleAddSelectionToAlbum}
        />
      )}

      {showSelectionRow && (
        <GallerySelectionActionBar
          variant="smb"
          isContextualSelection={selectedIds.size > 0 && !showMoreControls}
          visibleItems={visibleItems}
          selectedIds={selectedIds}
          selectionStats={selectionStats}
          actionTargets={actionTargets}
          photoActionTargets={photoActionTargets}
          compareTargetsCount={compareTargets.length}
          isExportingZip={isExportingZip}
          onSelectAllOrClear={() => {
            const visibleIds = visibleItems.map((i) => i.id);
            const allSelected =
              visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
            setSelectedIds(allSelected ? new Set() : new Set(visibleIds));
          }}
          onClearSelection={() => setSelectedIds(new Set())}
          onBatchStarSelected={handleBatchStarSelected}
          onBatchRotateSelected={handleBatchRotateSelected}
          onOpenToolsModal={(tab) => setToolsModalTab(tab)}
          onOpenCompareModal={() => setIsCompareOpen(true)}
          onOpenContactSheetModal={() => setIsContactSheetOpen(true)}
          onExportSelectionZip={() => void handleExportSelectionZip()}
          mapToScrapedImages={(items) => toSmbScrapedImages(items, share)}
          pixelBlastLabel="SMB Gallery"
          onStageInTray={onStageInTray}
          onSendToImageEditor={onSendToImageEditor}
          onSendToGifMaker={onSendToGifMaker}
          onSendToHumanClassifier={onSendToHumanClassifier}
          onSendToGemmaCaptioner={onSendToGemmaCaptioner}
          onSendToImageGen={onSendToImageGen}
          onSendToPixelBlast={onSendToPixelBlast}
        />
      )}
    </div>
  );
};
