'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, FolderX, ImagePlus, RefreshCw } from 'lucide-react';
import { FolderGalleryItem, getGalleryMediaKind } from '@/utils/gallery/folderGalleryLogic';
import type { FolderBrowseMode, LocalOtherFileRecord } from '@/utils/gallery/folderTreeLogic';
import { formatGallerySummaryLine } from '@/utils/gallery/galleryToolbarLogic';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import { FolderTreeSidebar } from '@/components/smb-gallery/SmbFolderExplorer';
import { useExplorerSelection } from '@/hooks/useExplorerSelection';
import { useVirtualAlbums } from '@/hooks/useVirtualAlbums';
import { useFolderGalleryVisualSearch } from '@/hooks/gallery/useFolderGalleryVisualSearch';
import { useFolderGalleryMediaActions } from '@/hooks/gallery/useFolderGalleryMediaActions';
import { useFolderGalleryFiltering } from '@/hooks/gallery/useFolderGalleryFiltering';
import { useFolderGallerySession } from '@/hooks/gallery/useFolderGallerySession';
import { FolderGalleryEmptyState } from '@/components/gallery/FolderGalleryEmptyState';
import { FolderGalleryToolbar } from '@/components/gallery/FolderGalleryToolbar';
import { FolderGalleryViewport } from '@/components/gallery/FolderGalleryViewport';
import { FolderGalleryModals } from '@/components/gallery/FolderGalleryModals';
import type { GalleryToolsTab } from '@/components/gallery/GalleryToolsModal';
import { enqueueGalleryBatchWebpJob } from '@/utils/core/backgroundJobsClient';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

interface FolderGalleryStudioProps {
  embedded?: boolean;
  onNotify?: (msg: string) => void;
  onOpenSmbGallery?: () => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onSendToPixelBlast?: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
  onStageInTray?: (images: ScrapedImage[]) => void;
}

export const FolderGalleryStudio: React.FC<FolderGalleryStudioProps> = ({
  embedded = false,
  onNotify,
  onOpenSmbGallery,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onSendToPixelBlast,
  onStageInTray,
}) => {
  const [items, setItems] = useState<FolderGalleryItem[]>([]);
  const [otherFiles, setOtherFiles] = useState<LocalOtherFileRecord[]>([]);
  const [folderName, setFolderName] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lightboxItemId, setLightboxItemId] = useState<string | null>(null);
  const [browseMode, setBrowseMode] = useState<FolderBrowseMode>('folders');
  const [includeNestedInFolder, setIncludeNestedInFolder] = useState<boolean>(false);

  const [toolsModalTab, setToolsModalTab] = useState<GalleryToolsTab | null>(null);
  const [isCompareOpen, setIsCompareOpen] = useState<boolean>(false);
  const [isContactSheetOpen, setIsContactSheetOpen] = useState<boolean>(false);
  const [isQueuingBatchWebp, setIsQueuingBatchWebp] = useState<boolean>(false);

  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const galleryContainerRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<FolderGalleryItem[]>(items);
  itemsRef.current = items;
  const actionTargetsRef = useRef<FolderGalleryItem[]>([]);
  const [actionTargetsStateSnapshot, setActionTargetsStateSnapshot] = useState<FolderGalleryItem[]>([]);
  const applyFocusCallbackRef = useRef<(opts: { tag: string | null; query: string }) => void>(() => {});

  const getLocalScope = useCallback(() => 'local', []);
  const handleApplyFocusFilter = useCallback(
    ({ tag, query }: { albumId: string | null; tag: string | null; query: string }) => {
      applyFocusCallbackRef.current({ tag, query });
    },
    []
  );

  const {
    albums,
    activeAlbumId,
    setActiveAlbumId,
    activeAlbumKeySet,
    handleCreateAlbum,
    handleDeleteAlbum,
    handleAddSelectionToAlbum,
  } = useVirtualAlbums({
    source: 'local',
    getScope: getLocalScope,
    actionTargetsRef,
    onNotify,
    onApplyFocusFilter: handleApplyFocusFilter,
  });

  const visualSearch = useFolderGalleryVisualSearch({
    items,
    itemsRef,
    browseMode,
    setBrowseMode,
    setIncludeNestedInFolder,
    onNotify,
  });

  const mediaActions = useFolderGalleryMediaActions({
    items,
    setItems,
    itemsRef,
    folderName,
    actionTargets: actionTargetsStateSnapshot,
    onNotify,
  });

  const filtering = useFolderGalleryFiltering({
    items,
    otherFiles,
    folderName,
    selectedIds,
    setSelectedIds,
    browseMode,
    setBrowseMode,
    includeNestedInFolder,
    setIncludeNestedInFolder,
    activeAlbumId,
    activeAlbumKeySet,
    onlyHumanFaces: mediaActions.onlyHumanFaces,
    faceScanMap: mediaActions.faceScanMap,
    visualMatches: visualSearch.visualMatches,
  });

  applyFocusCallbackRef.current = ({ tag, query }) => {
    if (tag) filtering.setTagFilter(tag);
    if (query) filtering.setSearchQuery(query);
  };

  const session = useFolderGallerySession({
    items,
    setItems,
    otherFiles,
    setOtherFiles,
    folderName,
    setFolderName,
    setSelectedIds,
    setLightboxItemId,
    setActiveAlbumId,
    setOnlyHumanFaces: mediaActions.setOnlyHumanFaces,
    faceScanMap: mediaActions.faceScanMap,
    setFaceScanMap: mediaActions.setFaceScanMap,
    viewFields: {
      browseMode: filtering.browseMode,
      currentFolderPath: filtering.currentFolderPath,
      includeNestedInFolder: filtering.includeNestedInFolder,
      showFolderSidebar: filtering.showFolderSidebar,
      expandedFolderPaths: filtering.expandedFolderPaths,
      layoutMode: filtering.layoutMode,
      gridZoom: filtering.gridZoom,
      gridFitMode: filtering.gridFitMode,
      sortField: filtering.sortField,
      sortDirection: filtering.sortDirection,
      searchQuery: filtering.searchQuery,
      subfolderFilter: filtering.subfolderFilter,
      formatFilter: filtering.formatFilter,
      mediaKindFilter: filtering.mediaKindFilter,
      orientationFilter: filtering.orientationFilter,
      favoritesOnly: filtering.favoritesOnly,
      ratingFilter: filtering.ratingFilter,
      tagFilter: filtering.tagFilter,
      smartFilters: filtering.smartFilters,
      showSmartFilters: filtering.showSmartFilters,
      onlyHumanFaces: mediaActions.onlyHumanFaces,
      activeAlbumId,
      selectedIds,
      lightboxItemId,
      visibleLimit: filtering.visibleLimit,
    },
    expandedFolderPathsRef: filtering.expandedFolderPathsRef,
    setExpandedFolderPaths: filtering.setExpandedFolderPaths,
    applyRestoredSnapshotView: filtering.applyRestoredSnapshotView,
    resetIngestViewState: filtering.resetIngestViewState,
    abortFaceScanAndReset: mediaActions.abortFaceScanAndReset,
    onNotify,
  });

  const setHeaderFolderNav = useWorkspaceStore((s) => s.setHeaderFolderNav);
  const hasLoadedLocalFolder = items.length > 0 || otherFiles.length > 0;

  useEffect(() => {
    if (!hasLoadedLocalFolder) {
      setHeaderFolderNav('local', null);
      return;
    }
    setHeaderFolderNav('local', {
      source: 'local',
      rootLabel: folderName || 'Local Folder',
      currentFolderPath: filtering.currentFolderPath,
      browseMode: filtering.browseMode,
      totalCount: items.length,
      itemNoun: filtering.hasNonImageMedia ? 'items' : 'photos',
      onNavigateFolder: filtering.handleNavigateFolder,
    });
  }, [
    hasLoadedLocalFolder,
    folderName,
    filtering.currentFolderPath,
    filtering.browseMode,
    items.length,
    filtering.hasNonImageMedia,
    filtering.handleNavigateFolder,
    setHeaderFolderNav,
  ]);

  useEffect(() => {
    return () => {
      setHeaderFolderNav('local', null);
    };
  }, [setHeaderFolderNav]);

  const humanFaceCount = useMemo(
    () =>
      items.filter((it) => {
        const scan = mediaActions.faceScanMap[it.id];
        return Boolean(scan && !scan.error && scan.hasHumanFace);
      }).length,
    [items, mediaActions.faceScanMap]
  );
  const scannedFaceCount = useMemo(
    () => items.filter((it) => Boolean(mediaActions.faceScanMap[it.id])).length,
    [items, mediaActions.faceScanMap]
  );

  const {
    dragBox,
    activeModifier,
    isDraggingMarquee,
    handleContainerMouseDown,
    handleContainerClickCapture,
    handleExplorerItemClick,
  } = useExplorerSelection({
    orderedVisibleIds: filtering.orderedVisibleIds,
    selectedIds,
    setSelectedIds,
    containerRef: galleryContainerRef,
  });

  const handleToggleSelect = useCallback(
    (id: string, e?: React.MouseEvent) => {
      handleExplorerItemClick(id, e || { shiftKey: false, ctrlKey: false, metaKey: false });
    },
    [handleExplorerItemClick]
  );

  const activeLightboxItem = useMemo(
    () =>
      lightboxItemId
        ? filtering.visibleItems.find((it) => it.id === lightboxItemId) || null
        : null,
    [lightboxItemId, filtering.visibleItems]
  );

  const handleResetFilters = useCallback(() => {
    filtering.resetFilterCriteriaOnly();
    mediaActions.setOnlyHumanFaces(false);
    setActiveAlbumId(null);
    visualSearch.handleClearVisualSearch();
  }, [filtering, mediaActions, setActiveAlbumId, visualSearch]);

  const actionTargets = useMemo(() => {
    if (selectedIds.size > 0) {
      return filtering.visibleItems.filter((it) => selectedIds.has(it.id));
    }
    return filtering.visibleItems;
  }, [selectedIds, filtering.visibleItems]);
  actionTargetsRef.current = actionTargets;

  useEffect(() => {
    setActionTargetsStateSnapshot(actionTargets);
  }, [actionTargets]);

  const photoActionTargets = useMemo(
    () => actionTargets.filter((it) => getGalleryMediaKind(it) === 'image'),
    [actionTargets]
  );

  const compareTargets = useMemo(
    () =>
      photoActionTargets.length >= 2
        ? photoActionTargets
        : items.filter((it) => getGalleryMediaKind(it) === 'image'),
    [photoActionTargets, items]
  );

  const handleQueueBatchWebp = useCallback(async () => {
    if (photoActionTargets.length === 0 || isQueuingBatchWebp) return;
    setIsQueuingBatchWebp(true);
    try {
      const job = await enqueueGalleryBatchWebpJob(photoActionTargets, folderName);
      onNotify?.(
        `Queued WebP conversion for ${job.totalItems} photo${job.totalItems === 1 ? '' : 's'} (live SSE progress active).`
      );
    } catch (err: unknown) {
      onNotify?.(
        err instanceof Error ? err.message : 'Failed to queue WebP conversion job.'
      );
    } finally {
      setIsQueuingBatchWebp(false);
    }
  }, [folderName, isQueuingBatchWebp, onNotify, photoActionTargets]);

  return (
    <section
      aria-label="Local Folder Gallery Studio"
      onDragOver={(e) => {
        e.preventDefault();
        session.setIsDragActive(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          session.setIsDragActive(false);
        }
      }}
      onDrop={session.handleDrop}
      className="space-y-5"
    >
      <input
        ref={folderInputRef}
        type="file"
        multiple
        onChange={session.handleFolderInputChange}
        className="hidden"
        aria-hidden="true"
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*,audio/*"
        multiple
        onChange={session.handleFilesInputChange}
        className="hidden"
        aria-hidden="true"
      />

      {items.length === 0 && otherFiles.length === 0 ? (
        <FolderGalleryEmptyState
          embedded={embedded}
          isDragActive={session.isDragActive}
          isReadingFolder={session.isReadingFolder}
          pendingReconnect={session.pendingReconnect}
          onReconnectFolder={() =>
            void session.handleReconnectPendingFolder(() => folderInputRef.current?.click())
          }
          onDismissReconnect={session.handleDismissPendingReconnect}
          onPickFolder={() =>
            void session.handlePickFolder(() => folderInputRef.current?.click())
          }
          onPickFiles={() => fileInputRef.current?.click()}
          onOpenSmbGallery={onOpenSmbGallery}
          onLoadSampleFolder={() => void session.handleLoadSampleFolder()}
        />
      ) : (
        <>
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-0.5">
            <div className="space-y-0.5 min-w-0">
              {embedded ? (
                <h2 className="font-display text-lg sm:text-xl font-semibold text-[#111113] dark:text-[#F4F4F6] tracking-tight truncate">
                  {folderName || 'Local Folder'}
                </h2>
              ) : (
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight truncate">
                  {folderName || 'Folder Gallery'}
                </h1>
              )}
              <p className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
                {formatGallerySummaryLine({
                  visibleCount:
                    filtering.browseMode === 'folders' &&
                    !filtering.includeNestedInFolder &&
                    !filtering.hasAttributeOrSearchFilter
                      ? items.length
                      : filtering.visibleItems.length,
                  totalCount: items.length,
                  itemNoun: filtering.hasNonImageMedia ? 'items' : 'photos',
                  folderCount: filtering.totalFolderCount,
                  otherFilesCount: otherFiles.length,
                  totalBytes: filtering.totalBytes,
                  starredCount: filtering.starredCount,
                })}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {session.hasActiveHandle && (
                <button
                  type="button"
                  onClick={() => void session.handleReloadActiveFolder()}
                  disabled={session.isReadingFolder}
                  title="Rescan this folder directly from the filesystem"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 disabled:opacity-50 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-blue-600 dark:text-blue-400 ${
                      session.isReadingFolder ? 'animate-spin' : ''
                    }`}
                  />
                  <span>Reload</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  void session.handlePickFolder(() => folderInputRef.current?.click())
                }
                disabled={session.isReadingFolder}
                className="fv-press inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Open Folder</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={session.isReadingFolder}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                <span className="hidden sm:inline">Add Files</span>
                <span className="sm:hidden">Files</span>
              </button>

              <button
                type="button"
                onClick={session.handleClearGallery}
                aria-label="Close loaded folder"
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-2.5 py-2 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderX className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
          </header>

          <FolderGalleryToolbar
            folderName={folderName}
            browseMode={filtering.browseMode}
            includeNestedInFolder={filtering.includeNestedInFolder}
            currentHasSubfolders={filtering.currentFolderNode.children.length > 0}
            showFolderSidebar={filtering.showFolderSidebar}
            itemsCount={items.length}
            hasNonImageMedia={filtering.hasNonImageMedia}
            mediaCounts={filtering.mediaCounts}
            availableFormats={filtering.availableFormats}
            availableTags={filtering.availableTags}
            starredCount={filtering.starredCount}
            searchQuery={filtering.searchQuery}
            onSearchQueryChange={filtering.setSearchQuery}
            mediaKindFilter={filtering.mediaKindFilter}
            onMediaKindFilterChange={filtering.setMediaKindFilter}
            formatFilter={filtering.formatFilter}
            onFormatFilterChange={filtering.setFormatFilter}
            orientationFilter={filtering.orientationFilter}
            onOrientationFilterChange={filtering.setOrientationFilter}
            favoritesOnly={filtering.favoritesOnly}
            onToggleFavoritesOnly={() => filtering.setFavoritesOnly((f) => !f)}
            ratingFilter={filtering.ratingFilter}
            onRatingFilterChange={filtering.setRatingFilter}
            tagFilter={filtering.tagFilter}
            onTagFilterChange={filtering.setTagFilter}
            onlyHumanFaces={mediaActions.onlyHumanFaces}
            scannedFaceCount={scannedFaceCount}
            humanFaceCount={humanFaceCount}
            faceScanStatus={mediaActions.faceScanStatus}
            onToggleOrRunFaceScan={() => {
              if (scannedFaceCount >= items.length && !mediaActions.faceScanStatus.isScanning) {
                mediaActions.setOnlyHumanFaces((prev) => !prev);
              } else {
                void mediaActions.handleScanHumanFaces();
              }
            }}
            showVisualSearch={visualSearch.showVisualSearch}
            onToggleVisualSearch={() => visualSearch.setShowVisualSearch((prev) => !prev)}
            visualQuery={visualSearch.visualQuery}
            onVisualQueryChange={visualSearch.setVisualQuery}
            visualMode={visualSearch.visualMode}
            onVisualModeChange={visualSearch.setVisualMode}
            visualEngine={visualSearch.visualEngine}
            onVisualEngineChange={visualSearch.setVisualEngine}
            visualMinScore={visualSearch.visualMinScore}
            onVisualMinScoreChange={visualSearch.setVisualMinScore}
            visualReference={visualSearch.visualReference}
            onSetVisualReference={visualSearch.setVisualReference}
            visualMatches={visualSearch.visualMatches}
            visualSummary={visualSearch.visualSummary}
            visualError={visualSearch.visualError}
            visualIndexStats={visualSearch.visualIndexStats}
            visualProgress={visualSearch.visualProgress}
            localLlmBackend={visualSearch.localLlmBackend}
            isVisualSearching={visualSearch.isVisualSearching}
            isVisualIndexing={visualSearch.isVisualIndexing}
            totalPhotoCount={visualSearch.totalPhotoCount}
            onSubmitVisualSearch={(override) =>
              void visualSearch.handleExecuteVisualSearch(override)
            }
            onCancelVisualSearch={visualSearch.handleCancelVisualSearch}
            onIndexAllVisualSearch={() => void visualSearch.handlePreIndexVisualSearch()}
            onClearVisualIndex={() => void visualSearch.handleClearVisualIndex()}
            onClearVisualSearch={visualSearch.handleClearVisualSearch}
            showSmartFilters={filtering.showSmartFilters}
            onToggleSmartFilters={() => filtering.setShowSmartFilters((prev) => !prev)}
            smartFilters={filtering.smartFilters}
            onSmartFiltersChange={filtering.setSmartFilters}
            activeSmartFilterCount={filtering.activeSmartFilterCount}
            activeFiltersApplied={filtering.activeFiltersApplied}
            onResetFilters={handleResetFilters}
            sortField={filtering.sortField}
            onSortFieldChange={filtering.setSortField}
            sortDirection={filtering.sortDirection}
            onToggleSortDirection={() =>
              filtering.setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))
            }
            layoutMode={filtering.layoutMode}
            onLayoutModeChange={filtering.setLayoutMode}
            gridZoom={filtering.gridZoom}
            onGridZoomChange={filtering.setGridZoom}
            gridFitMode={filtering.gridFitMode}
            onToggleGridFitMode={() =>
              filtering.setGridFitMode((m) => (m === 'cover' ? 'contain' : 'cover'))
            }
            albums={albums}
            activeAlbumId={activeAlbumId}
            onSelectAlbum={setActiveAlbumId}
            onCreateAlbum={handleCreateAlbum}
            onDeleteAlbum={handleDeleteAlbum}
            onAddSelectionToAlbum={handleAddSelectionToAlbum}
            visibleItems={filtering.visibleItems}
            selectedIds={selectedIds}
            onSelectAllOrClear={() => {
              if (
                filtering.visibleItems.length > 0 &&
                filtering.visibleItems.every((it) => selectedIds.has(it.id))
              ) {
                setSelectedIds(new Set());
              } else {
                setSelectedIds(new Set(filtering.visibleItems.map((it) => it.id)));
              }
            }}
            onClearSelection={() => setSelectedIds(new Set())}
            selectionStats={filtering.selectionStats}
            actionTargets={actionTargets}
            photoActionTargets={photoActionTargets}
            compareTargetsCount={compareTargets.length}
            isExportingZip={mediaActions.isExportingZip}
            isQueuingBatchWebp={isQueuingBatchWebp}
            onToggleSidebar={() => filtering.setShowFolderSidebar((s) => !s)}
            onChangeBrowseMode={filtering.handleChangeBrowseMode}
            onToggleIncludeNested={() => setIncludeNestedInFolder((v) => !v)}
            onBatchStarSelected={mediaActions.handleBatchStarSelected}
            onBatchRotateSelected={mediaActions.handleBatchRotateSelected}
            onOpenToolsModal={setToolsModalTab}
            onOpenCompareModal={() => setIsCompareOpen(true)}
            onOpenContactSheetModal={() => setIsContactSheetOpen(true)}
            onExportSelectionZip={() => void mediaActions.handleExportSelectionZip()}
            onQueueBatchWebp={() => void handleQueueBatchWebp()}
            onStageInTray={onStageInTray}
            onSendToImageEditor={onSendToImageEditor}
            onSendToGifMaker={onSendToGifMaker}
            onSendToHumanClassifier={onSendToHumanClassifier}
            onSendToGemmaCaptioner={onSendToGemmaCaptioner}
            onSendToImageGen={onSendToImageGen}
            onSendToPixelBlast={onSendToPixelBlast}
          />

          <div
            className={`grid grid-cols-1 gap-5 items-start ${
              filtering.showFolderSidebar ? 'lg:grid-cols-[248px_minmax(0,1fr)]' : ''
            }`}
          >
            {filtering.showFolderSidebar && (
              <div className="min-w-0">
                <FolderTreeSidebar
                  root={filtering.folderTree}
                  currentFolderPath={filtering.currentFolderPath}
                  browseMode={filtering.browseMode}
                  expandedPaths={filtering.expandedFolderPaths}
                  ariaLabel="Local folder structure"
                  allLabel={filtering.hasNonImageMedia ? 'All Media' : 'All Photos'}
                  onSelectFolder={filtering.handleNavigateFolder}
                  onSelectAllFlat={() => filtering.handleChangeBrowseMode('flat')}
                  onToggleExpand={filtering.handleToggleExpandFolder}
                  onExpandAll={filtering.handleExpandAllFolders}
                  onCollapseAll={filtering.handleCollapseAllFolders}
                />
              </div>
            )}

            <FolderGalleryViewport
              isReadingFolder={session.isReadingFolder}
              downloadError={mediaActions.downloadError}
              readyDownload={mediaActions.readyDownload}
              onDismissError={() => mediaActions.setDownloadError(null)}
              onDismissReady={mediaActions.dismissReadyDownload}
              browseMode={filtering.browseMode}
              currentFolderPath={filtering.currentFolderPath}
              includeNestedInFolder={filtering.includeNestedInFolder}
              hasAttributeOrSearchFilter={filtering.hasAttributeOrSearchFilter}
              hasNonImageMedia={filtering.hasNonImageMedia}
              activeFiltersApplied={filtering.activeFiltersApplied}
              visibleChildFolders={filtering.visibleChildFolders}
              visibleItems={filtering.visibleItems}
              renderedItems={filtering.renderedItems}
              renderedCount={filtering.renderedCount}
              hasMoreToRender={filtering.hasMoreToRender}
              visibleOtherFiles={filtering.visibleOtherFiles}
              layoutMode={filtering.layoutMode}
              gridZoom={filtering.gridZoom}
              gridFitMode={filtering.gridFitMode}
              sortField={filtering.sortField}
              sortDirection={filtering.sortDirection}
              selectedIds={selectedIds}
              faceScanMap={mediaActions.faceScanMap}
              visualMatchById={visualSearch.visualMatchById}
              downloadingItemId={mediaActions.downloadingItemId}
              galleryContainerRef={galleryContainerRef}
              loadMoreSentinelRef={filtering.loadMoreSentinelRef}
              isDraggingMarquee={isDraggingMarquee}
              dragBox={dragBox}
              activeModifier={activeModifier}
              onContainerMouseDown={handleContainerMouseDown}
              onContainerClickCapture={handleContainerClickCapture}
              onNavigateFolder={filtering.handleNavigateFolder}
              onChangeBrowseMode={filtering.handleChangeBrowseMode}
              onResetFilters={handleResetFilters}
              onFindSimilarById={visualSearch.handleFindSimilarById}
              onOpenLightbox={setLightboxItemId}
              onToggleSelect={handleToggleSelect}
              onToggleStar={mediaActions.handleToggleStar}
              onRotateItem={mediaActions.handleRotateItem}
              onDownloadItem={mediaActions.handleCardDownload}
              onListColumnSort={filtering.handleListColumnSort}
              onLoadMore={(inc) => filtering.setVisibleLimit((prev) => prev + inc)}
              onShowAll={() => filtering.setVisibleLimit(filtering.visibleItems.length)}
              onSendToImageEditor={onSendToImageEditor}
            />
          </div>
        </>
      )}

      <FolderGalleryModals
        items={items}
        visibleItems={filtering.visibleItems}
        actionTargets={actionTargets}
        compareTargets={compareTargets}
        activeLightboxItem={activeLightboxItem}
        selectedIds={selectedIds}
        availableTags={filtering.availableTags}
        faceScanMap={mediaActions.faceScanMap}
        downloadingItemId={mediaActions.downloadingItemId}
        readyDownload={mediaActions.readyDownload}
        toolsModalTab={toolsModalTab}
        isCompareOpen={isCompareOpen}
        isContactSheetOpen={isContactSheetOpen}
        onCloseLightbox={() => setLightboxItemId(null)}
        onSelectLightboxItem={(next) => setLightboxItemId(next.id)}
        onToggleSelect={(id) => handleToggleSelect(id)}
        onToggleStar={mediaActions.handleToggleStar}
        onSetRating={mediaActions.handleSetRating}
        onSetTags={mediaActions.handleSetTags}
        onRotateItem={mediaActions.handleRotateItem}
        onDownloadItem={mediaActions.handleCardDownload}
        onMediaMetadata={mediaActions.handleMediaMetadata}
        onFindSimilar={(it) => visualSearch.handleFindSimilarById(it.id)}
        onCloseToolsModal={() => setToolsModalTab(null)}
        onCloseCompareModal={() => setIsCompareOpen(false)}
        onOpenCompareWithIds={(ids) => {
          setSelectedIds(ids);
          setIsCompareOpen(true);
        }}
        onCloseContactSheetModal={() => setIsContactSheetOpen(false)}
        onSetSelectedIds={(ids, summary) => {
          setSelectedIds(ids);
          if (summary) onNotify?.(summary);
        }}
        onApplyBulkRename={mediaActions.handleApplyBulkRename}
        onExportRenamedZip={(plan) => void mediaActions.handleExportSelectionZip(plan)}
        onNotify={onNotify}
        onSendToImageEditor={onSendToImageEditor}
        onSendToGifMaker={onSendToGifMaker}
        onSendToHumanClassifier={onSendToHumanClassifier}
        onSendToGemmaCaptioner={onSendToGemmaCaptioner}
        onSendToImageGen={onSendToImageGen}
        onSendToPixelBlast={onSendToPixelBlast}
        onStageInTray={onStageInTray}
      />
    </section>
  );
};
