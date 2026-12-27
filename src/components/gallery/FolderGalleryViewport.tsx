'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Loader2 } from 'lucide-react';
import {
  FolderGalleryItem,
  GalleryLayoutMode,
  GallerySortDirection,
  GallerySortField,
  getGridColumnClasses,
  getMasonryColumnClasses,
} from '@/utils/gallery/folderGalleryLogic';
import type { FaceScanResult, ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { MarqueeModifier, SelectionRect } from '@/utils/gallery/marqueeSelectionLogic';
import type { VisualSearchMatch } from '@/utils/gallery/visualSearchLogic';
import type {
  FolderBrowseMode,
  FolderTreeNode,
  LocalOtherFileRecord,
} from '@/utils/gallery/folderTreeLogic';
import type { ReadyGalleryDownload } from '@/components/gallery/GalleryReadyDownloadBanner';
import { FolderGalleryCard } from '@/components/gallery/FolderGalleryCard';
import {
  FolderCardGrid,
  LocalOtherFilesSection,
} from '@/components/smb-gallery/SmbFolderExplorer';
import { MarqueeSelectionBox } from '@/components/gallery/MarqueeSelectionBox';
import { GalleryReadyDownloadBanner } from '@/components/gallery/GalleryReadyDownloadBanner';
import { GalleryListTable } from '@/components/gallery/GalleryListTable';
import { toScrapedImages } from '@/utils/gallery/folderGalleryHelpers';

interface FolderGalleryViewportProps {
  isReadingFolder: boolean;
  downloadError: string | null;
  readyDownload: ReadyGalleryDownload | null;
  onDismissError: () => void;
  onDismissReady: () => void;
  browseMode: FolderBrowseMode;
  currentFolderPath: string;
  includeNestedInFolder: boolean;
  hasAttributeOrSearchFilter: boolean;
  hasNonImageMedia: boolean;
  activeFiltersApplied: boolean;
  visibleChildFolders: FolderTreeNode[];
  visibleItems: FolderGalleryItem[];
  renderedItems: FolderGalleryItem[];
  renderedCount: number;
  hasMoreToRender: boolean;
  visibleOtherFiles: LocalOtherFileRecord[];
  layoutMode: GalleryLayoutMode;
  gridZoom: number;
  gridFitMode: 'cover' | 'contain';
  sortField: GallerySortField;
  sortDirection: GallerySortDirection;
  selectedIds: Set<string>;
  faceScanMap: Record<string, FaceScanResult>;
  visualMatchById: Map<string, VisualSearchMatch>;
  downloadingItemId: string | null;
  galleryContainerRef: React.RefObject<HTMLDivElement | null>;
  loadMoreSentinelRef: React.RefObject<HTMLDivElement | null>;
  isDraggingMarquee: boolean;
  dragBox: SelectionRect | null;
  activeModifier: MarqueeModifier;
  onContainerMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
  onContainerClickCapture: (e: React.MouseEvent<HTMLDivElement>) => void;
  onNavigateFolder: (path: string) => void;
  onChangeBrowseMode: (mode: FolderBrowseMode) => void;
  onResetFilters: () => void;
  onFindSimilarById: (id: string) => void;
  onOpenLightbox: (id: string) => void;
  onToggleSelect: (id: string, e?: React.MouseEvent) => void;
  onToggleStar: (id: string) => void;
  onRotateItem: (id: string) => void;
  onDownloadItem: (item: FolderGalleryItem) => void;
  onListColumnSort: (field: GallerySortField) => void;
  onLoadMore: (increment: number) => void;
  onShowAll: () => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
}

export const FolderGalleryViewport: React.FC<FolderGalleryViewportProps> = ({
  isReadingFolder,
  downloadError,
  readyDownload,
  onDismissError,
  onDismissReady,
  browseMode,
  currentFolderPath,
  includeNestedInFolder,
  hasAttributeOrSearchFilter,
  hasNonImageMedia,
  activeFiltersApplied,
  visibleChildFolders,
  visibleItems,
  renderedItems,
  renderedCount,
  hasMoreToRender,
  visibleOtherFiles,
  layoutMode,
  gridZoom,
  gridFitMode,
  sortField,
  sortDirection,
  selectedIds,
  faceScanMap,
  visualMatchById,
  downloadingItemId,
  galleryContainerRef,
  loadMoreSentinelRef,
  isDraggingMarquee,
  dragBox,
  activeModifier,
  onContainerMouseDown,
  onContainerClickCapture,
  onNavigateFolder,
  onChangeBrowseMode,
  onResetFilters,
  onFindSimilarById,
  onOpenLightbox,
  onToggleSelect,
  onToggleStar,
  onRotateItem,
  onDownloadItem,
  onListColumnSort,
  onLoadMore,
  onShowAll,
  onSendToImageEditor,
}) => {
  return (
    <div className="min-w-0 space-y-5">
      {isReadingFolder && (
        <div
          className="fv-surface border border-blue-500/25 rounded-xl px-4 py-3 space-y-2"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>Loading files and folders…</span>
          </div>
          <div className="h-1 w-full rounded-full bg-blue-500/15 fv-loading-bar" />
        </div>
      )}

      <GalleryReadyDownloadBanner
        error={downloadError}
        readyDownload={readyDownload}
        testIdPrefix="local"
        onDismissError={onDismissError}
        onDismissReady={onDismissReady}
      />

      {browseMode === 'folders' && visibleChildFolders.length > 0 && (
        <FolderCardGrid
          testId="local-folder-grid"
          folders={visibleChildFolders}
          onOpenFolder={onNavigateFolder}
        />
      )}

      {visibleItems.length === 0 ? (
        visibleChildFolders.length === 0 && visibleOtherFiles.length === 0 ? (
          <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-6 sm:p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
              {activeFiltersApplied
                ? 'No items match the current filter criteria.'
                : 'This folder has no media files directly inside.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {activeFiltersApplied && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
              {browseMode === 'folders' && currentFolderPath && (
                <button
                  type="button"
                  onClick={() => onNavigateFolder('')}
                  className="min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60 transition-colors cursor-pointer"
                >
                  Back to Root Folder
                </button>
              )}
              {browseMode === 'folders' && (
                <button
                  type="button"
                  onClick={() => onChangeBrowseMode('flat')}
                  className="min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60 transition-colors cursor-pointer"
                >
                  View All Flat
                </button>
              )}
            </div>
          </div>
        ) : null
      ) : (
        <div className="space-y-2.5">
          {browseMode === 'folders' && visibleChildFolders.length > 0 && (
            <h2 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 px-0.5">
              {includeNestedInFolder || hasAttributeOrSearchFilter
                ? `Matching ${hasNonImageMedia ? 'Items' : 'Photos'}`
                : `${hasNonImageMedia ? 'Items' : 'Photos'} in this Folder`}{' '}
              <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                ({visibleItems.length})
              </span>
            </h2>
          )}

          <div
            ref={galleryContainerRef}
            data-testid="folder-marquee-zone"
            onMouseDown={onContainerMouseDown}
            onClickCapture={onContainerClickCapture}
            className={`p-2 -m-2 rounded-2xl ${isDraggingMarquee ? 'select-none' : ''}`}
          >
            {layoutMode === 'grid' ? (
              <div
                data-testid="folder-gallery-grid"
                className={`grid gap-3 sm:gap-4 ${getGridColumnClasses(gridZoom)}`}
              >
                {renderedItems.map((item, cardIndex) => (
                  <FolderGalleryCard
                    key={item.id}
                    item={item}
                    cardIndex={cardIndex}
                    variant="grid"
                    gridFitMode={gridFitMode}
                    isSelected={selectedIds.has(item.id)}
                    faceScan={faceScanMap[item.id]}
                    visualMatch={visualMatchById.get(item.id)}
                    onFindSimilar={onFindSimilarById}
                    onOpenLightbox={onOpenLightbox}
                    onToggleSelect={onToggleSelect}
                    onToggleStar={onToggleStar}
                    onRotateItem={onRotateItem}
                    onDownloadItem={onDownloadItem}
                    isDownloading={downloadingItemId === item.id}
                  />
                ))}
              </div>
            ) : layoutMode === 'masonry' ? (
              <div
                data-testid="folder-gallery-masonry"
                className={`gap-3 sm:gap-4 ${getMasonryColumnClasses(gridZoom)}`}
              >
                {renderedItems.map((item, cardIndex) => (
                  <FolderGalleryCard
                    key={item.id}
                    item={item}
                    cardIndex={cardIndex}
                    variant="masonry"
                    gridFitMode={gridFitMode}
                    isSelected={selectedIds.has(item.id)}
                    faceScan={faceScanMap[item.id]}
                    visualMatch={visualMatchById.get(item.id)}
                    onFindSimilar={onFindSimilarById}
                    onOpenLightbox={onOpenLightbox}
                    onToggleSelect={onToggleSelect}
                    onToggleStar={onToggleStar}
                    onRotateItem={onRotateItem}
                    onDownloadItem={onDownloadItem}
                    isDownloading={downloadingItemId === item.id}
                  />
                ))}
              </div>
            ) : (
              <GalleryListTable
                testId="folder-gallery-list"
                items={renderedItems}
                selectedIds={selectedIds}
                sortField={sortField}
                sortDirection={sortDirection}
                downloadingItemId={downloadingItemId}
                showMpColumn
                onSortColumn={onListColumnSort}
                onRowClick={(id, e) => {
                  if (e.ctrlKey || e.metaKey || e.shiftKey) {
                    e.preventDefault();
                    onToggleSelect(id, e);
                  }
                }}
                onToggleSelect={onToggleSelect}
                onOpenLightbox={onOpenLightbox}
                onDownloadItem={onDownloadItem}
                onRotateItem={onRotateItem}
                onToggleStar={onToggleStar}
                onSendToImageEditor={
                  onSendToImageEditor
                    ? (it) => onSendToImageEditor(toScrapedImages([it]))
                    : undefined
                }
              />
            )}
          </div>
        </div>
      )}

      {visibleOtherFiles.length > 0 && (
        <LocalOtherFilesSection
          files={visibleOtherFiles}
          showFolderColumn={
            browseMode === 'flat' ||
            includeNestedInFolder ||
            hasAttributeOrSearchFilter
          }
        />
      )}

      <MarqueeSelectionBox
        box={dragBox}
        selectedCount={selectedIds.size}
        modifier={activeModifier}
      />

      {hasMoreToRender && (
        <div
          ref={loadMoreSentinelRef}
          className="flex flex-wrap items-center justify-center gap-3 py-4 text-xs text-zinc-500 dark:text-zinc-400"
        >
          <span className="font-mono tabular-nums">
            Showing {renderedCount} of {visibleItems.length}
          </span>
          <button
            type="button"
            onClick={() => onLoadMore(120)}
            className="min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 transition-colors cursor-pointer"
          >
            Load More
          </button>
          <button
            type="button"
            onClick={onShowAll}
            className="min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors cursor-pointer"
          >
            Show All ({visibleItems.length})
          </button>
        </div>
      )}
    </div>
  );
};
