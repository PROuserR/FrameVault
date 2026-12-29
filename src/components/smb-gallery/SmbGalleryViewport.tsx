'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Loader2 } from 'lucide-react';
import {
  getGridColumnClasses,
  getMasonryColumnClasses,
  type FolderGalleryItem,
  type GalleryLayoutMode,
  type GallerySortDirection,
  type GallerySortField,
} from '@/utils/gallery/folderGalleryLogic';
import type { SmbRemoteFileRecord } from '@/utils/smb/smbGalleryLogic';
import {
  normalizeFolderNodePath,
  type FolderBrowseMode,
  type FolderTreeNode,
} from '@/utils/gallery/folderTreeLogic';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import { FolderGalleryCard } from '@/components/gallery/FolderGalleryCard';
import {
  FolderCardGrid,
  FolderTreeSidebar,
  OtherFilesSection,
} from '@/components/smb-gallery/SmbFolderExplorer';
import { MarqueeSelectionBox } from '@/components/gallery/MarqueeSelectionBox';
import {
  GalleryReadyDownloadBanner,
  type ReadyGalleryDownload,
} from '@/components/gallery/GalleryReadyDownloadBanner';
import { GalleryListTable } from '@/components/gallery/GalleryListTable';
import { toSmbScrapedImages } from '@/components/smb-gallery/SmbGalleryToolbar';

export interface SmbGalleryViewportProps {
  showFolderSidebar: boolean;
  folderTree: FolderTreeNode;
  currentFolderPath: string;
  browseMode: FolderBrowseMode;
  expandedFolderPaths: Set<string>;
  handleNavigateFolder: (path: string) => void;
  handleChangeBrowseMode: (mode: FolderBrowseMode) => void;
  handleToggleExpandFolder: (path: string) => void;
  isLoadingFolder: boolean;
  currentFolderNode: FolderTreeNode;
  isVirtualDemo: boolean;
  handleLoadFullFolder: (path: string) => void;
  folderDownloadProgress: {
    folderPath: string;
    folderName: string;
    completed: number;
    total: number;
    currentFile?: string;
  } | null;
  downloadError: string | null;
  readyDownload: ReadyGalleryDownload | null;
  handleCancelFolderDownload: () => void;
  setDownloadError: React.Dispatch<React.SetStateAction<string | null>>;
  dismissReadyDownload: () => void;
  visibleChildFolders: FolderTreeNode[];
  handleDownloadFolder: (folderPath: string, folderLabel: string, isTruncated: boolean) => void;
  visibleItems: FolderGalleryItem[];
  renderedItems: FolderGalleryItem[];
  visibleOtherFiles: SmbRemoteFileRecord[];
  activeFiltersApplied: boolean;
  resetGalleryFilters: () => void;
  includeNestedInFolder: boolean;
  hasAttributeOrSearchFilter: boolean;
  galleryContainerRef: React.RefObject<HTMLDivElement | null>;
  handleContainerMouseDown: React.MouseEventHandler<HTMLDivElement>;
  handleContainerClickCapture: React.MouseEventHandler<HTMLDivElement>;
  dragBox: any;
  selectedIds: Set<string>;
  activeModifier: any;
  isDraggingMarquee: boolean;
  layoutMode: GalleryLayoutMode;
  gridZoom: number;
  gridFitMode: 'cover' | 'contain';
  setLightboxItemId: React.Dispatch<React.SetStateAction<string | null>>;
  handleToggleSelect: (id: string, event?: React.MouseEvent) => void;
  handleToggleStar: (id: string) => void;
  handleRotateItem: (id: string) => void;
  handleCardDownload: (item: FolderGalleryItem) => void;
  downloadingItemId: string | null;
  sortField: GallerySortField;
  sortDirection: GallerySortDirection;
  handleListColumnSort: (field: GallerySortField) => void;
  handleExplorerItemClick: (
    itemId: string,
    e: Pick<MouseEvent | React.MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>
  ) => void;
  share: string;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  hasMoreToRender: boolean;
  loadMoreSentinelRef: React.RefObject<HTMLDivElement | null>;
  setVisibleLimit: React.Dispatch<React.SetStateAction<number>>;
  sessionId: string;
  handleDownloadDemoOtherFile: (file: SmbRemoteFileRecord) => void;
}

export const SmbGalleryViewport: React.FC<SmbGalleryViewportProps> = ({
  showFolderSidebar,
  folderTree,
  currentFolderPath,
  browseMode,
  expandedFolderPaths,
  handleNavigateFolder,
  handleChangeBrowseMode,
  handleToggleExpandFolder,
  isLoadingFolder,
  currentFolderNode,
  isVirtualDemo,
  handleLoadFullFolder,
  folderDownloadProgress,
  downloadError,
  readyDownload,
  handleCancelFolderDownload,
  setDownloadError,
  dismissReadyDownload,
  visibleChildFolders,
  handleDownloadFolder,
  visibleItems,
  renderedItems,
  visibleOtherFiles,
  activeFiltersApplied,
  resetGalleryFilters,
  includeNestedInFolder,
  hasAttributeOrSearchFilter,
  galleryContainerRef,
  handleContainerMouseDown,
  handleContainerClickCapture,
  dragBox,
  selectedIds,
  activeModifier,
  isDraggingMarquee,
  layoutMode,
  gridZoom,
  gridFitMode,
  setLightboxItemId,
  handleToggleSelect,
  handleToggleStar,
  handleRotateItem,
  handleCardDownload,
  downloadingItemId,
  sortField,
  sortDirection,
  handleListColumnSort,
  handleExplorerItemClick,
  share,
  onSendToImageEditor,
  hasMoreToRender,
  loadMoreSentinelRef,
  setVisibleLimit,
  sessionId,
  handleDownloadDemoOtherFile,
}) => {
  return (
    <div
      className={`grid grid-cols-1 gap-5 items-start ${
        showFolderSidebar ? 'lg:grid-cols-[248px_minmax(0,1fr)]' : ''
      }`}
    >
      {showFolderSidebar && (
        <div className="min-w-0">
          <FolderTreeSidebar
            root={folderTree}
            currentFolderPath={currentFolderPath}
            browseMode={browseMode}
            expandedPaths={expandedFolderPaths}
            onSelectFolder={handleNavigateFolder}
            onSelectAllFlat={() => handleChangeBrowseMode('flat')}
            onToggleExpand={handleToggleExpandFolder}
          />
        </div>
      )}

      <div className="min-w-0 space-y-5">
        {isLoadingFolder && (
          <div className="fv-surface border border-blue-500/25 rounded-xl px-4 py-3 space-y-2" role="status" aria-live="polite">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>Loading folder contents…</span>
            </div>
            <div className="h-1 w-full rounded-full bg-blue-500/15 fv-loading-bar" />
          </div>
        )}
        {browseMode === 'folders' && currentFolderNode.folderTruncated && !isVirtualDemo && !isLoadingFolder && (
          <div className="fv-surface border border-blue-500/30 bg-blue-50/40 dark:bg-blue-950/20 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-zinc-700 dark:text-zinc-300">
              Some items in this folder could not be loaded automatically.
            </span>
            <button
              type="button"
              onClick={() => handleLoadFullFolder(currentFolderPath)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Retry Loading Folder</span>
            </button>
          </div>
        )}

        <GalleryReadyDownloadBanner
          progress={folderDownloadProgress}
          error={downloadError}
          readyDownload={readyDownload}
          testIdPrefix="smb"
          onCancelProgress={handleCancelFolderDownload}
          onDismissError={() => setDownloadError(null)}
          onDismissReady={dismissReadyDownload}
        />

        {browseMode === 'folders' && visibleChildFolders.length > 0 && (
          <FolderCardGrid
            folders={visibleChildFolders}
            onOpenFolder={handleNavigateFolder}
            onDownloadFolder={(folder: FolderTreeNode) =>
              void handleDownloadFolder(
                folder.path,
                folder.name,
                Boolean(folder.folderTruncated)
              )
            }
            downloadingFolderPath={folderDownloadProgress?.folderPath ?? null}
          />
        )}

        {visibleItems.length === 0 ? (
          visibleChildFolders.length === 0 && visibleOtherFiles.length === 0 ? (
            <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-[#111113] dark:text-[#F4F4F6]">
                {activeFiltersApplied
                  ? 'No remote photos match your current filter.'
                  : currentFolderNode.folderSkipped
                    ? 'Access to this folder was denied by the SMB server.'
                    : 'This folder has no photos directly inside.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {activeFiltersApplied && (
                  <button
                    type="button"
                    onClick={resetGalleryFilters}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
                {browseMode === 'folders' && currentFolderPath && (
                  <button
                    type="button"
                    onClick={() => handleNavigateFolder('')}
                    className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60 transition-colors cursor-pointer"
                  >
                    Back to Share Root
                  </button>
                )}
                {browseMode === 'folders' && (
                  <button
                    type="button"
                    onClick={() => handleChangeBrowseMode('flat')}
                    className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60 transition-colors cursor-pointer"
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
                  ? 'Matching Photos'
                  : 'Photos in this Folder'}{' '}
                <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                  ({visibleItems.length})
                </span>
              </h2>
            )}

            <div
              ref={galleryContainerRef}
              onMouseDown={handleContainerMouseDown}
              onClickCapture={handleContainerClickCapture}
              className="relative select-none"
            >
              <MarqueeSelectionBox
                box={dragBox}
                selectedCount={selectedIds.size}
                modifier={activeModifier}
              />
              {isDraggingMarquee && (
                <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 right-4 z-40 px-3 py-1.5 rounded-full bg-[#111113] text-white text-[11px] font-mono shadow-lg pointer-events-none">
                  Selecting ({selectedIds.size})
                </div>
              )}

              {layoutMode === 'grid' && (
                <div
                  data-testid="smb-gallery-grid"
                  className={`grid ${getGridColumnClasses(gridZoom)} gap-4`}
                >
                  {renderedItems.map((item, idx) => (
                    <FolderGalleryCard
                      key={item.id}
                      item={item}
                      cardIndex={idx}
                      variant="grid"
                      gridFitMode={gridFitMode}
                      isSelected={selectedIds.has(item.id)}
                      onOpenLightbox={setLightboxItemId}
                      onToggleSelect={handleToggleSelect}
                      onToggleStar={handleToggleStar}
                      onRotateItem={handleRotateItem}
                      onDownloadItem={handleCardDownload}
                      isDownloading={downloadingItemId === item.id}
                    />
                  ))}
                </div>
              )}

              {layoutMode === 'masonry' && (
                <div
                  data-testid="smb-gallery-masonry"
                  className={`${getMasonryColumnClasses(gridZoom)} gap-4`}
                >
                  {renderedItems.map((item, idx) => (
                    <FolderGalleryCard
                      key={item.id}
                      item={item}
                      cardIndex={idx}
                      variant="masonry"
                      gridFitMode={gridFitMode}
                      isSelected={selectedIds.has(item.id)}
                      onOpenLightbox={setLightboxItemId}
                      onToggleSelect={handleToggleSelect}
                      onToggleStar={handleToggleStar}
                      onRotateItem={handleRotateItem}
                      onDownloadItem={handleCardDownload}
                      isDownloading={downloadingItemId === item.id}
                    />
                  ))}
                </div>
              )}

              {layoutMode === 'list' && (
                <GalleryListTable
                  testId="smb-gallery-list"
                  items={renderedItems}
                  selectedIds={selectedIds}
                  sortField={sortField}
                  sortDirection={sortDirection}
                  downloadingItemId={downloadingItemId}
                  onSortColumn={handleListColumnSort}
                  onRowClick={handleExplorerItemClick}
                  onToggleSelect={handleToggleSelect}
                  onOpenLightbox={setLightboxItemId}
                  onDownloadItem={handleCardDownload}
                  onRotateItem={handleRotateItem}
                  onToggleStar={handleToggleStar}
                  onSendToImageEditor={
                    onSendToImageEditor
                      ? (it) => onSendToImageEditor(toSmbScrapedImages([it], share))
                      : undefined
                  }
                />
              )}

              {hasMoreToRender && (
                <div
                  ref={loadMoreSentinelRef}
                  className="pt-5 flex flex-col items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400"
                >
                  <span className="font-mono tabular-nums">
                    Showing {renderedItems.length} of {visibleItems.length} remote images
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 60)}
                    className="px-4 py-1.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] transition-colors cursor-pointer"
                  >
                    Load Next {Math.min(60, visibleItems.length - renderedItems.length)}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {visibleOtherFiles.length > 0 && (
          <OtherFilesSection
            files={visibleOtherFiles}
            sessionId={sessionId}
            isVirtualDemo={isVirtualDemo}
            onDownloadDemoFile={handleDownloadDemoOtherFile}
          />
        )}
      </div>
    </div>
  );
};
