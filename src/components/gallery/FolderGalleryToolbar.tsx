'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ChevronDown,
  Columns3,
  LayoutGrid,
  List as ListIcon,
  Loader2,
  Maximize,
  Minimize,
  RotateCcw,
  ScanFace,
  ScanSearch,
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
import type { FolderBrowseMode } from '@/utils/gallery/folderTreeLogic';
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
import { GallerySelectionActionBar } from '@/components/gallery/GallerySelectionActionBar';
import type { GalleryToolsTab } from '@/components/gallery/GalleryToolsModal';
import {
  DEFAULT_SMART_FILTER_STATE,
  type SmartGalleryFilterState,
} from '@/utils/gallery/galleryToolsLogic';
import {
  countHiddenGalleryFilters,
  shouldShowAlbumsRow,
  shouldShowSelectionBar,
  shouldShowVisualSearchBar,
} from '@/utils/gallery/galleryToolbarLogic';
import type {
  VisualSearchEngine,
  VisualSearchIndexStats,
  VisualSearchMatch,
  VisualSearchMode,
} from '@/utils/gallery/visualSearchLogic';
import type { LocalLlmVisualBackendInfo } from '@/utils/gallery/localLlmVisualSearchLogic';
import type { LocalLlmVisualProgress } from '@/utils/gallery/localLlmVisualSearch';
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
  visualProgress?: LocalLlmVisualProgress | null;
  localLlmBackend?: LocalLlmVisualBackendInfo;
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
  onCancelVisualSearch?: () => void;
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
  visualProgress,
  localLlmBackend,
  isVisualSearching,
  isVisualIndexing,
  totalPhotoCount,
  onSubmitVisualSearch,
  onCancelVisualSearch,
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
  const [showMoreControls, setShowMoreControls] = useState<boolean>(false);

  const hiddenFilterCount = countHiddenGalleryFilters({
    mediaKindFilter,
    formatFilter,
    orientationFilter,
    ratingFilter,
    tagFilter,
    activeSmartFilterCount,
    onlyHumanFaces,
    activeAlbumId,
    hasActiveVisualSearch: visualMatches !== null,
  });

  const showSelectionRow = shouldShowSelectionBar(selectedIds.size, showMoreControls);
  const showAlbumsRow = shouldShowAlbumsRow(showMoreControls, activeAlbumId);
  const showVisualPanel = shouldShowVisualSearchBar(showVisualSearch, visualMatches !== null);

  return (
    <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06] overflow-hidden">
      {/* Upper Zone: Folder Navigation */}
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
        nestedToggleLabel={hasNonImageMedia ? 'Include subfolders' : 'Include subfolders'}
        nestedToggleShortLabel="Subfolders"
        onToggleSidebar={onToggleSidebar}
        onNavigateFolder={onNavigateFolder}
        onChangeBrowseMode={onChangeBrowseMode}
        onToggleIncludeNested={onToggleIncludeNested}
      />

      {/* Primary Basic Row: Search, Favorites, Sort, Zoom, View & More */}
      <div className="px-3 sm:px-3.5 py-2.5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-1.5 w-full sm:w-auto sm:flex-1 sm:min-w-[200px] sm:max-w-md">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Search photos or tags…"
              aria-label="Search gallery images"
              className="w-full h-10 sm:h-9 pl-8.5 pr-8 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleFavoritesOnly}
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
              aria-label="Sort gallery by"
              value={sortField}
              onChange={(e) => onSortFieldChange(e.target.value as GallerySortField)}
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
              onClick={onToggleSortDirection}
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

          {/* Thumbnail Zoom Slider (macOS Photos style, shown on md+ desktop) */}
          {layoutMode !== 'list' && (
            <div className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => onGridZoomChange((z) => Math.min(5, z + 1))}
                aria-label="Smaller thumbnails"
                title="Smaller thumbnails"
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
                className="w-16 accent-blue-600 cursor-pointer"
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

          {/* Layout Segmented Switch */}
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
                  aria-label={`${label} view`}
                  title={label}
                  className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Progressive Disclosure Toggle: Show More Controls */}
          <button
            type="button"
            aria-expanded={showMoreControls}
            data-testid="local-more-controls-toggle"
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

          {(activeFiltersApplied || visualMatches !== null) && (
            <button
              type="button"
              onClick={onResetFilters}
              aria-label="Reset all gallery filters"
              className="h-9 px-2.5 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
          data-testid="local-more-controls-panel"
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
                  onChange={(e) => onMediaKindFilterChange(e.target.value as GalleryMediaKindFilter)}
                  className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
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
                onChange={(e) => onOrientationFilterChange(e.target.value as GalleryOrientationFilter)}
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
                onChange={(e) => onRatingFilterChange(Number(e.target.value) || 0)}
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
                  onChange={(e) => onTagFilterChange(e.target.value)}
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
                onClick={onToggleOrRunFaceScan}
                aria-pressed={onlyHumanFaces}
                title="Scan images with AI to isolate photos with human faces"
                className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  onlyHumanFaces
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                    : faceScanStatus.isScanning
                      ? 'bg-blue-600/10 border-blue-500/40 text-blue-700 dark:text-blue-300'
                      : 'bg-white dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.1] text-zinc-700 dark:text-zinc-200 hover:border-blue-500/50'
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
                    <span>{scannedFaceCount > 0 ? `People (${humanFaceCount})` : 'Find People'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                aria-expanded={showVisualSearch}
                data-testid="local-visual-search-toggle"
                onClick={onToggleVisualSearch}
                className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showVisualSearch || visualMatches !== null
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.1] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/50'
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

            {/* Display Options: Framing & Mobile Zoom */}
            <div className="flex items-center gap-2 shrink-0">
              {layoutMode !== 'list' && (
                <div className="flex md:hidden items-center gap-1.5 h-8 px-2 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1]">
                  <ZoomOut className="w-3.5 h-3.5 text-zinc-400" />
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={1}
                    value={6 - gridZoom}
                    onChange={(e) => onGridZoomChange(6 - Number(e.target.value))}
                    aria-label="Thumbnail zoom size"
                    className="w-16 accent-blue-600 cursor-pointer"
                  />
                  <ZoomIn className="w-3.5 h-3.5 text-zinc-400" />
                </div>
              )}

              {layoutMode === 'grid' && (
                <button
                  type="button"
                  onClick={onToggleGridFitMode}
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

      {/* Visual Search Panel (shown when opened or actively filtering results) */}
      {showVisualPanel && (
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
          localLlmBackend={localLlmBackend}
          progress={visualProgress}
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
          onCancelSearch={onCancelVisualSearch}
          onIndexAll={onIndexAllVisualSearch}
          onClearIndex={onClearVisualIndex}
          onClearSearch={onClearVisualSearch}
          onClosePanel={onToggleVisualSearch}
        />
      )}

      {/* Smart Filters Panel (Date, Size, Multi-Tag) */}
      {showSmartFilters && (
        <GallerySmartFilterBar
          state={smartFilters}
          availableTags={availableTags}
          onChange={onSmartFiltersChange}
          onReset={() => onSmartFiltersChange(DEFAULT_SMART_FILTER_STATE)}
        />
      )}

      {/* Virtual Albums Row (inside More, or whenever an album is actively selected) */}
      {showAlbumsRow && (
        <VirtualAlbumsBar
          albums={albums}
          activeAlbumId={activeAlbumId}
          selectedItemCount={selectedIds.size > 0 ? actionTargets.length : 0}
          onSelectAlbum={onSelectAlbum}
          onCreateAlbum={onCreateAlbum}
          onDeleteAlbum={onDeleteAlbum}
          onAddSelectionToAlbum={onAddSelectionToAlbum}
        />
      )}

      {/* Contextual Selection Bar (when items selected) OR Expanded Tools & Send To */}
      {showSelectionRow && (
        <GallerySelectionActionBar
          variant="local"
          isContextualSelection={selectedIds.size > 0 && !showMoreControls}
          visibleItems={visibleItems}
          selectedIds={selectedIds}
          selectionStats={selectionStats}
          actionTargets={actionTargets}
          photoActionTargets={photoActionTargets}
          compareTargetsCount={compareTargetsCount}
          isExportingZip={isExportingZip}
          isQueuingBatchWebp={isQueuingBatchWebp}
          onSelectAllOrClear={onSelectAllOrClear}
          onClearSelection={onClearSelection}
          onBatchStarSelected={onBatchStarSelected}
          onBatchRotateSelected={onBatchRotateSelected}
          onOpenToolsModal={onOpenToolsModal}
          onOpenCompareModal={onOpenCompareModal}
          onOpenContactSheetModal={onOpenContactSheetModal}
          onExportSelectionZip={onExportSelectionZip}
          onQueueBatchWebp={onQueueBatchWebp}
          mapToScrapedImages={toScrapedImages}
          pixelBlastLabel="Local Gallery"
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
