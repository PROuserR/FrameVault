'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useCallback, useState } from 'react';
import dynamic from 'next/dynamic';
import { LazyMotion, MotionConfig } from 'motion/react';
import { loadMotionFeatures } from '@/utils/core/motionFeatures';
import type { ClientPipelineStatusItem } from '@/utils/core/backgroundJobTypes';
import { Header } from '@/components/layout/Header';
import { StudioSidebar } from '@/components/layout/StudioSidebar';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import {
  StudioTabPanels,
  prefetchStudioChunk,
} from '@/components/layout/StudioTabPanels';
import { StudioWorkspaceModals } from '@/components/layout/StudioWorkspaceModals';
import type { FaceScanResult } from '@/utils/scraper/scraperLogic';

const MobileNavDrawer = dynamic(
  () => import('@/components/layout/MobileNavDrawer').then((mod) => mod.MobileNavDrawer),
  { ssr: false }
);
const WorkingTrayBar = dynamic(
  () => import('@/components/layout/WorkingTrayBar').then((mod) => mod.WorkingTrayBar),
  { ssr: false }
);
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { useCaptureStore } from '@/stores/useCaptureStore';
import { useAppShortcuts } from '@/hooks/useAppShortcuts';
import { useAssistantTaskExecutor } from '@/hooks/useAssistantTaskExecutor';
import { useNestedCrawler } from '@/hooks/useNestedCrawler';
import { useLinkQueueRunner } from '@/hooks/useLinkQueueRunner';
import { useDownloadPipelines } from '@/hooks/useDownloadPipelines';
import { useWorkspacePersistence } from '@/hooks/useWorkspacePersistence';
import { useWorkspaceHandoffs } from '@/hooks/useWorkspaceHandoffs';
import {
  useCaptureActions,
  type QuickHandoffRefValue,
} from '@/hooks/useCaptureActions';

export default function App() {
  // Narrow scalar/action selectors so overlay toggles, seeds, tray items, and capture arrays never re-render App
  const isMobileNavOpen = useWorkspaceStore((s) => s.isMobileNavOpen);
  const setIsMobileNavOpen = useWorkspaceStore((s) => s.setIsMobileNavOpen);
  const [hasOpenedMobileNav, setHasOpenedMobileNav] = useState(false);
  const hasTrayImages = useWorkspaceStore((s) => s.trayImages.length > 0);

  useEffect(() => {
    if (isMobileNavOpen) {
      setHasOpenedMobileNav(true);
    }
  }, [isMobileNavOpen]);
  const openCommandPalette = useWorkspaceStore((s) => s.openCommandPalette);
  const handleToggleCommandPalette = useWorkspaceStore((s) => s.toggleCommandPalette);
  const setPendingImageGenDraft = useWorkspaceStore((s) => s.setPendingImageGenDraft);
  const showToast = useWorkspaceStore((s) => s.showToast);
  const setErrorMessage = useWorkspaceStore((s) => s.setErrorMessage);
  const setGeoNotice = useWorkspaceStore((s) => s.setGeoNotice);
  const relayUrl = useWorkspaceStore((s) => s.relayUrl);
  const instagramMaxPosts = useWorkspaceStore((s) => s.instagramMaxPosts);

  const extractedCount = useCaptureStore((s) => s.images.length);
  const sourceUrl = useCaptureStore((s) => s.sourceUrl);
  const instagramSession = useCaptureStore((s) => s.instagramSession);
  const instagramContinuation = useCaptureStore((s) => s.instagramContinuation);

  const setImages = useCaptureStore((s) => s.setImages);
  const setPageTitle = useCaptureStore((s) => s.setPageTitle);
  const setSourceUrl = useCaptureStore((s) => s.setSourceUrl);
  const setUnshrunkCount = useCaptureStore((s) => s.setUnshrunkCount);
  const setSelectedImage = useCaptureStore((s) => s.setSelectedImage);
  const setIsGeoBlocked = useCaptureStore((s) => s.setIsGeoBlocked);
  const setIsInstagramLoginRequired = useCaptureStore((s) => s.setIsInstagramLoginRequired);
  const setRequestedMode = useCaptureStore((s) => s.setRequestedMode);
  const setInstagramContinuation = useCaptureStore((s) => s.setInstagramContinuation);
  const setFaceScanMap = useCaptureStore((s) => s.setFaceScanMap);
  const setFaceScanStatus = useCaptureStore((s) => s.setFaceScanStatus);
  const setTriageMap = useCaptureStore((s) => s.setTriageMap);
  const setRatingMap = useCaptureStore((s) => s.setRatingMap);

  const faceScanAbortRef = useRef<AbortController | null>(null);
  const faceScanMapRef = useRef<Record<string, FaceScanResult>>({});
  const nestedAbortRef = useRef<AbortController | null>(null);
  const quickHandoffRef = useRef<QuickHandoffRefValue>({
    toEditor: () => {},
    toGif: () => {},
    toImageGen: () => {},
  });

  // Mirror faceScanMap imperatively so progress ticks never re-render App
  useEffect(() => {
    faceScanMapRef.current = useCaptureStore.getState().faceScanMap;
    return useCaptureStore.subscribe(
      (s) => s.faceScanMap,
      (map) => {
        faceScanMapRef.current = map;
      }
    );
  }, []);

  const {
    isDownloadingZip,
    downloadProgress,
    archiveProgress,
    progressiveState,
    progressiveModeLabel,
    restorePausedDownloads,
    abortActiveDownloads,
    handleBatchDownloadZip,
    handlePauseArchiveDownload,
    handleResumeArchiveDownload,
    handleCancelArchiveDownload,
    handleDismissArchiveDownload,
    handleDownloadIndividually,
    handlePauseDirectSave,
    handleResumeDirectSave,
    handleCancelDirectSave,
    handleRetryFailedDirectSave,
    handleRetryMissingArchive,
    handleDismissDirectSave,
    handleDownloadArchiveChecksum,
    handleDownloadDirectChecksum,
    handleOpenArchiveChecksumVerifier,
    handleOpenDirectChecksumVerifier,
    handleOpenGalleryChecksumVerifier,
    handleDownloadMissingFromChecksum,
  } = useDownloadPipelines();

  const {
    themeConfig,
    setThemeConfig,
    effectiveTheme,
    theme,
    activeTab,
    isSidebarCollapsed,
    setEditorRequestedTool,
    setGalleryRequestedSource,
    setInstagramMaxPosts,
    handleSelectTab,
    handleOpenSettingsSection,
    handleChangeThemeConfig,
    handleToggleTheme,
    handleCycleTheme,
    handleToggleCapturePreviews,
    handleToggleSidebarCollapse,
    handleRelayUrlChange,
    handleOpenSetupWizard,
    handleDismissSetupWizard,
    handleApplySetupWizard,
  } = useWorkspacePersistence({ restorePausedDownloads });

  useEffect(() => {
    return () => {
      nestedAbortRef.current?.abort();
      abortActiveDownloads();
      faceScanAbortRef.current?.abort();
    };
  }, [abortActiveDownloads]);

  const {
    nestedDiscovery,
    selectedNestedIds,
    isDiscoveringNested,
    nestedCrawlProgress,
    nestedSummaries,
    setNestedSummaries,
    discoverNestedRef,
    handleDiscoverNestedGalleries,
    handleToggleNestedSelect,
    handleSelectAllNested,
    handleScrapeSelectedNested,
    handleCancelNestedCrawl,
    handleClearNestedQueue,
    resetNestedState,
  } = useNestedCrawler({
    relayUrl,
    nestedAbortRef,
    faceScanAbortRef,
    faceScanMapRef,
    setFaceScanMap,
    setFaceScanStatus,
    setImages,
    setPageTitle,
    setSourceUrl,
    setUnshrunkCount,
    setIsGeoBlocked,
    setGeoNotice,
    setIsInstagramLoginRequired,
    setInstagramContinuation,
    setErrorMessage,
    showToast,
  });

  const {
    isLoading,
    isLoadingMorePosts,
    isExportingZip,
    handleScrape,
    handleFetchInstagramProfile,
    handleLoadMoreInstagramPosts,
    handleDeepResolve,
    handleScanHumanFaces,
    handleExportProjectZip,
  } = useCaptureActions({
    relayUrl,
    instagramSession,
    instagramMaxPosts,
    sourceUrl,
    discoverNestedRef,
    resetNestedState,
    faceScanAbortRef,
    faceScanMapRef,
    setFaceScanMap,
    setFaceScanStatus,
    setImages,
    setPageTitle,
    setSourceUrl,
    setUnshrunkCount,
    setIsGeoBlocked,
    setGeoNotice,
    setIsInstagramLoginRequired,
    instagramContinuation,
    setInstagramContinuation,
    setRequestedMode,
    setTriageMap,
    setRatingMap,
    setSelectedImage,
    setErrorMessage,
    showToast,
    quickHandoffRef,
  });

  const handoffs = useWorkspaceHandoffs(handleSelectTab);

  quickHandoffRef.current = {
    toEditor: handoffs.handleSendToEditor,
    toGif: handoffs.handleSendToGif,
    toImageGen: handoffs.handleSendToImageGen,
  };

  useAppShortcuts({
    onSelectTab: handleSelectTab,
    onOpenSmbGallery: handoffs.handleOpenSmbGallery,
    onToggleCommandPalette: handleToggleCommandPalette,
  });

  const {
    handleRouteAssistantArtifact,
    handleExecuteAssistantAction,
  } = useAssistantTaskExecutor({
    relayUrl,
    imagesCount: extractedCount,
    setThemeConfig,
    setEditorRequestedTool,
    setGalleryRequestedSource,
    setRequestedMode,
    setPendingImageGenDraft,
    handleSelectTab,
    handleToggleTheme,
    handleCycleTheme,
    handleScrape,
    handleExportProjectZip,
    handleSendToEditor: handoffs.handleSendToEditor,
    handleSendToGif: handoffs.handleSendToGif,
    handleSendToClassifier: handoffs.handleSendToClassifier,
    handleSendToImageGen: handoffs.handleSendToImageGen,
    handleStageInTray: handoffs.handleStageInTray,
    showToast,
  });

  const {
    linkQueueItems,
    taskGalleriesById,
    activeViewedTaskId,
    linkQueueActionMode,
    setLinkQueueActionMode,
    linkQueueFollowLinkedPages,
    setLinkQueueFollowLinkedPages,
    linkQueueDelayMs,
    setLinkQueueDelayMs,
    isLinkQueueRunning,
    isLinkQueuePaused,
    activeLinkQueueItemId,
    linkQueueSaveDirHandle,
    linkQueueSupportsFolderPicker,
    handleAddLinksToQueue,
    handleLoadSampleLinks,
    handlePickLinkQueueFolder,
    handleClearLinkQueueFolder,
    handleViewSingleTaskGallery,
    handleViewCombinedTaskGalleries,
    handleDownloadSingleTaskZip,
    handleStartLinkQueueAll,
    handleDownloadNextQueuedLink,
    handleDownloadSingleQueuedLink,
    handlePauseLinkQueue,
    handleResumeLinkQueue,
    handleStopLinkQueue,
    handleRetryFailedLinkQueue,
    handleResetAllLinkQueue,
    handleClearDoneLinkQueue,
    handleClearAllLinkQueue,
    handleExportLinkQueue,
    handleRemoveLinkQueueItem,
    handleMoveLinkQueueItem,
    handleRenameLinkQueueItem,
  } = useLinkQueueRunner({
    relayUrl,
    instagramSession,
    instagramMaxPosts,
    setImages,
    setPageTitle,
    setSourceUrl,
    setUnshrunkCount,
    setNestedSummaries,
    setTriageMap,
    setRatingMap,
    setIsGeoBlocked,
    setIsInstagramLoginRequired,
    handleBatchDownloadZip,
    showToast,
  });

  const handleRunNatureSample = useCallback(() => {
    void import('@/utils/scraper/samplePages').then(({ SAMPLE_PRESETS }) => {
      const firstSamplePreset = SAMPLE_PRESETS[0];
      if (firstSamplePreset) {
        handleSelectTab('scraper');
        void handleScrape(
          firstSamplePreset.url,
          firstSamplePreset.html,
          true,
          useWorkspaceStore.getState().relayUrl
        );
      }
    });
  }, [handleScrape, handleSelectTab]);

  const clientPipelines = useMemo<ClientPipelineStatusItem[]>(() => {
    const list: ClientPipelineStatusItem[] = [];

    if (archiveProgress) {
      const status: ClientPipelineStatusItem['status'] = archiveProgress.isPaused
        ? 'paused'
        : archiveProgress.stage === 'cancelled'
          ? 'cancelled'
          : archiveProgress.stage === 'error'
            ? 'error'
            : archiveProgress.stage === 'complete'
              ? 'completed'
              : 'running';
      list.push({
        id: 'capture-archive',
        label: `ZIP Archive · ${archiveProgress.filename || 'bundle.zip'}`,
        subtitle: archiveProgress.message,
        status,
        progress: archiveProgress.percent,
        completedItems: archiveProgress.fetchedImages,
        totalItems: archiveProgress.totalImages,
        canPause: Boolean(archiveProgress.isRunning && !archiveProgress.isPaused),
        canResume: Boolean(archiveProgress.isPaused),
        canCancel: Boolean(archiveProgress.isRunning || archiveProgress.isPaused),
        onPause: handlePauseArchiveDownload,
        onResume: handleResumeArchiveDownload,
        onCancel: handleCancelArchiveDownload,
        onDismiss: handleDismissArchiveDownload,
      });
    }

    if (progressiveState) {
      const status: ClientPipelineStatusItem['status'] = progressiveState.isPaused
        ? 'paused'
        : progressiveState.isCancelled
          ? 'cancelled'
          : progressiveState.phase === 'complete'
            ? 'completed'
            : 'running';
      list.push({
        id: 'capture-direct-save',
        label: progressiveModeLabel || 'Direct Folder Save',
        subtitle: `${progressiveState.saved}/${progressiveState.total} saved${
          progressiveState.failed > 0 ? ` · ${progressiveState.failed} failed` : ''
        }`,
        status,
        progress: progressiveState.percent,
        completedItems: progressiveState.completed,
        totalItems: progressiveState.total,
        canPause: Boolean(progressiveState.isRunning && !progressiveState.isPaused),
        canResume: Boolean(progressiveState.isPaused),
        canCancel: Boolean(progressiveState.isRunning || progressiveState.isPaused),
        onPause: handlePauseDirectSave,
        onResume: handleResumeDirectSave,
        onCancel: handleCancelDirectSave,
        onDismiss: handleDismissDirectSave,
      });
    }

    if (nestedCrawlProgress.isCrawling) {
      const pct =
        nestedCrawlProgress.totalCount > 0
          ? Math.round(
              (nestedCrawlProgress.completedCount / nestedCrawlProgress.totalCount) * 100
            )
          : 0;
      list.push({
        id: 'capture-nested-crawl',
        label: 'Nested Gallery Crawl',
        subtitle: nestedCrawlProgress.activeTitle
          ? `${nestedCrawlProgress.activeTitle} · ${nestedCrawlProgress.extractedImagesCount} images`
          : `${nestedCrawlProgress.completedCount}/${nestedCrawlProgress.totalCount} galleries`,
        status: 'running',
        progress: pct,
        completedItems: nestedCrawlProgress.completedCount,
        totalItems: nestedCrawlProgress.totalCount,
        canCancel: true,
        onCancel: handleCancelNestedCrawl,
      });
    }

    if (isLinkQueueRunning || isLinkQueuePaused) {
      const doneCount = linkQueueItems.filter(
        (it) => it.status === 'done' || it.status === 'error'
      ).length;
      const pct =
        linkQueueItems.length > 0
          ? Math.round((doneCount / linkQueueItems.length) * 100)
          : 0;
      list.push({
        id: 'capture-link-queue',
        label: 'Link Queue Batch',
        subtitle: `${doneCount}/${linkQueueItems.length} links processed`,
        status: isLinkQueuePaused ? 'paused' : 'running',
        progress: pct,
        completedItems: doneCount,
        totalItems: linkQueueItems.length,
        canPause: isLinkQueueRunning && !isLinkQueuePaused,
        canResume: isLinkQueuePaused,
        canCancel: true,
        onPause: handlePauseLinkQueue,
        onResume: handleResumeLinkQueue,
        onCancel: handleStopLinkQueue,
      });
    }

    return list;
  }, [
    archiveProgress,
    progressiveState,
    progressiveModeLabel,
    nestedCrawlProgress,
    isLinkQueueRunning,
    isLinkQueuePaused,
    linkQueueItems,
    handlePauseArchiveDownload,
    handleResumeArchiveDownload,
    handleCancelArchiveDownload,
    handleDismissArchiveDownload,
    handlePauseDirectSave,
    handleResumeDirectSave,
    handleCancelDirectSave,
    handleDismissDirectSave,
    handleCancelNestedCrawl,
    handlePauseLinkQueue,
    handleResumeLinkQueue,
    handleStopLinkQueue,
  ]);

  const activeClientJobsCount = useMemo(
    () => clientPipelines.filter((p) => p.status === 'running' || p.status === 'paused').length,
    [clientPipelines]
  );

  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen flex text-[var(--fv-ink)] font-sans transition-colors duration-200">
          <StudioSidebar
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            onPrefetchTab={prefetchStudioChunk}
            onOpenCommandPalette={openCommandPalette}
            extractedCount={extractedCount}
            collapsed={isSidebarCollapsed}
            onToggleCollapse={handleToggleSidebarCollapse}
            themeName={effectiveTheme.preset.name}
            onOpenSettingsSection={handleOpenSettingsSection}
            onNotify={showToast}
          />

          {(hasOpenedMobileNav || isMobileNavOpen) && (
            <MobileNavDrawer
              isOpen={isMobileNavOpen}
              onClose={() => setIsMobileNavOpen(false)}
              activeTab={activeTab}
              onSelectTab={handleSelectTab}
              onPrefetchTab={prefetchStudioChunk}
              onOpenCommandPalette={openCommandPalette}
              extractedCount={extractedCount}
              themeName={effectiveTheme.preset.name}
              onOpenSettingsSection={handleOpenSettingsSection}
              onNotify={showToast}
            />
          )}

          <div className="flex-1 min-w-0 flex flex-col min-h-screen">
            <Header
              theme={theme}
              onToggleTheme={handleToggleTheme}
              activeTab={activeTab}
              onSelectTab={handleSelectTab}
              onOpenCommandPalette={openCommandPalette}
              onOpenMobileMenu={() => setIsMobileNavOpen(true)}
              isMobileMenuOpen={isMobileNavOpen}
              activeClientJobsCount={activeClientJobsCount}
            />

            <main className="fv-main-workspace flex-1 w-full px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 lg:pt-8 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-8 space-y-4 sm:space-y-6">
              {hasTrayImages && (
                <WorkingTrayBar
                  onSendToEditor={handoffs.handleSendToEditor}
                  onSendToGif={handoffs.handleSendToGif}
                  onSendToClassifier={handoffs.handleSendToClassifier}
                  onSendToVision={handoffs.handleSendToVision}
                  onSendToImageGen={handoffs.handleSendToImageGen}
                  onSendToPixelBlast={(items) => handoffs.handleSendToPixelBlast(items, 'Working Tray')}
                />
              )}

            <StudioTabPanels
              activeTab={activeTab}
              hasLinkQueueItems={linkQueueItems.length > 0}
              isLoadingCapture={
                (isLoading || isDiscoveringNested) && !nestedCrawlProgress.isCrawling
              }
              scraperControlsProps={{
                onScrape: handleScrape,
                onDiscoverNestedGalleries: handleDiscoverNestedGalleries,
                onFetchInstagramProfile: handleFetchInstagramProfile,
                isLoading,
                isDiscoveringNested,
                isCrawlingNested: nestedCrawlProgress.isCrawling,
                onRelayUrlChange: handleRelayUrlChange,
                onAddLinksToQueue: handleAddLinksToQueue,
                onLoadSampleLinks: handleLoadSampleLinks,
                linkQueueCount: linkQueueItems.length,
                onSelectTab: handleSelectTab,
              }}
              linkQueuePanelProps={{
                items: linkQueueItems,
                taskGalleriesById,
                activeViewedTaskId,
                isRunning: isLinkQueueRunning,
                isPaused: isLinkQueuePaused,
                activeItemId: activeLinkQueueItemId,
                taskActionMode: linkQueueActionMode,
                onTaskActionModeChange: setLinkQueueActionMode,
                followLinkedPages: linkQueueFollowLinkedPages,
                onFollowLinkedPagesChange: setLinkQueueFollowLinkedPages,
                delayMs: linkQueueDelayMs,
                onDelayMsChange: setLinkQueueDelayMs,
                supportsFolderPicker: linkQueueSupportsFolderPicker,
                saveFolderName: linkQueueSaveDirHandle?.name || null,
                onPickSaveFolder: handlePickLinkQueueFolder,
                onClearSaveFolder: handleClearLinkQueueFolder,
                onStartAll: handleStartLinkQueueAll,
                onRunNextOne: handleDownloadNextQueuedLink,
                onRunSingleTask: handleDownloadSingleQueuedLink,
                onViewTaskGallery: handleViewSingleTaskGallery,
                onViewCombinedGallery: handleViewCombinedTaskGalleries,
                onDownloadTaskZip: handleDownloadSingleTaskZip,
                onPause: handlePauseLinkQueue,
                onResume: handleResumeLinkQueue,
                onStop: handleStopLinkQueue,
                onRetryFailed: handleRetryFailedLinkQueue,
                onResetAll: handleResetAllLinkQueue,
                onClearDone: handleClearDoneLinkQueue,
                onClearAll: handleClearAllLinkQueue,
                onExportLinks: handleExportLinkQueue,
                onRemoveItem: handleRemoveLinkQueueItem,
                onMoveItem: handleMoveLinkQueueItem,
                onRenameItem: handleRenameLinkQueueItem,
                onLoadSamples: handleLoadSampleLinks,
              }}
              nestedGalleryQueueProps={
                nestedDiscovery
                  ? {
                      hasResults: nestedDiscovery.galleries.length > 0,
                      parentUrl: nestedDiscovery.parentUrl,
                      parentTitle: nestedDiscovery.parentTitle,
                      galleries: nestedDiscovery.galleries,
                      selectedIds: selectedNestedIds,
                      onToggleSelect: handleToggleNestedSelect,
                      onSelectAll: handleSelectAllNested,
                      onScrapeSelected: handleScrapeSelectedNested,
                      onCancelCrawl: handleCancelNestedCrawl,
                      onClear: handleClearNestedQueue,
                      crawlProgress: nestedCrawlProgress,
                    }
                  : null
              }
              galleryViewProps={{
                nestedGalleries: nestedSummaries,
                onBatchDownloadZip: handleBatchDownloadZip,
                onDownloadIndividually: handleDownloadIndividually,
                isDownloadingZip,
                isDirectSaving: Boolean(progressiveState?.isRunning),
                downloadProgress,
                archiveProgress,
                onPauseArchiveDownload: handlePauseArchiveDownload,
                onResumeArchiveDownload: handleResumeArchiveDownload,
                onCancelArchiveDownload: handleCancelArchiveDownload,
                onDismissArchiveDownload: handleDismissArchiveDownload,
                onRetryMissingArchive: handleRetryMissingArchive,
                onScanHumanFaces: handleScanHumanFaces,
                isLoadingMorePosts,
                onLoadMorePosts: handleLoadMoreInstagramPosts,
                onSendToImageEditor: handoffs.handleSendToEditor,
                onSendToGifMaker: handoffs.handleSendToGif,
                onSendToHumanClassifier: handoffs.handleSendToClassifier,
                onSendToGemmaCaptioner: handoffs.handleSendToVision,
                onSendToImageGen: handoffs.handleSendToImageGen,
                onSendToPixelBlast: handoffs.handleSendToPixelBlast,
                onStageInTray: handoffs.handleStageInTray,
                onOpenChecksumVerifier: handleOpenGalleryChecksumVerifier,
              }}
              onOpenChatForPrompt={handoffs.handleOpenChatForPrompt}
              onOpenSetupDocs={handoffs.handleOpenSetupDocs}
              themeConfig={themeConfig}
              onChangeThemeConfig={handleChangeThemeConfig}
              onToggleLightDark={handleToggleTheme}
              isSidebarCollapsed={isSidebarCollapsed}
              onToggleSidebarCollapsed={handleToggleSidebarCollapse}
              onToggleCapturePreviews={handleToggleCapturePreviews}
              onRelayUrlChange={handleRelayUrlChange}
              onInstagramMaxPostsChange={setInstagramMaxPosts}
              onExportProjectZip={handleExportProjectZip}
              isExportingZip={isExportingZip}
              onSelectTab={handleSelectTab}
              onOpenSetupWizard={handleOpenSetupWizard}
              onSendToEditor={handoffs.handleSendToEditor}
              onSendToGif={handoffs.handleSendToGif}
              onSendToClassifier={handoffs.handleSendToClassifier}
              onSendToVision={handoffs.handleSendToVision}
              onSendToImageGen={handoffs.handleSendToImageGen}
              onSendToPixelBlast={handoffs.handleSendToPixelBlast}
              onStageInTray={handoffs.handleStageInTray}
              onStageEditedInTray={handoffs.handleStageEditedInTray}
              showToast={showToast}
            />
          </main>

          <StudioWorkspaceModals
            onDeepResolve={handleDeepResolve}
            onSendToPixelBlast={handoffs.handleSendToPixelBlast}
            onDownloadMissingFromChecksum={handleDownloadMissingFromChecksum}
            theme={theme}
            themeName={effectiveTheme.preset.name}
            onToggleTheme={handleToggleTheme}
            onCycleTheme={handleCycleTheme}
            onSelectTab={handleSelectTab}
            onOpenGallerySource={handoffs.handleOpenGallerySource}
            onOpenFormatConverter={handoffs.handleOpenFormatConverter}
            onOpenAssistant={handoffs.handleOpenAssistant}
            onRunNatureSample={handleRunNatureSample}
            onOpenLinkQueueMode={handoffs.handleOpenLinkQueueMode}
            onOpenNestedMode={handoffs.handleOpenNestedMode}
            onOpenInstagramMode={handoffs.handleOpenInstagramMode}
            onOpenSetupWizard={handleOpenSetupWizard}
            onExportProjectZip={handleExportProjectZip}
            themeConfig={themeConfig}
            isSidebarCollapsed={isSidebarCollapsed}
            onChangeThemeConfig={handleChangeThemeConfig}
            onApplySetupWizard={handleApplySetupWizard}
            onDismissSetupWizard={handleDismissSetupWizard}
            notificationDockProps={{
              archiveProgress,
              onPauseArchiveDownload: handlePauseArchiveDownload,
              onResumeArchiveDownload: handleResumeArchiveDownload,
              onCancelArchiveDownload: handleCancelArchiveDownload,
              onDismissArchiveDownload: handleDismissArchiveDownload,
              onRetryMissingArchive: handleRetryMissingArchive,
              onDownloadArchiveChecksum: handleDownloadArchiveChecksum,
              onOpenArchiveChecksumVerifier: handleOpenArchiveChecksumVerifier,
              progressiveState,
              progressiveModeLabel,
              onPauseDirectSave: handlePauseDirectSave,
              onResumeDirectSave: handleResumeDirectSave,
              onCancelDirectSave: handleCancelDirectSave,
              onRetryFailedDirectSave: handleRetryFailedDirectSave,
              onDownloadDirectChecksum: handleDownloadDirectChecksum,
              onOpenDirectChecksumVerifier: handleOpenDirectChecksumVerifier,
              onDismissDirectSave: handleDismissDirectSave,
            }}
            clientPipelines={clientPipelines}
            activeTab={activeTab}
            onSendPromptDraftToGen={handoffs.handleSendPromptDraftToGen}
            onNavigateFromAssistant={handoffs.handleNavigateFromAssistant}
            onExecuteAssistantAction={handleExecuteAssistantAction}
            onRouteAssistantArtifact={handleRouteAssistantArtifact}
            showToast={showToast}
          />



            <MobileBottomNav
              activeTab={activeTab}
              isDrawerOpen={isMobileNavOpen}
              onSelectTab={handleSelectTab}
              onPrefetchTab={prefetchStudioChunk}
              onOpenMore={() => setIsMobileNavOpen(true)}
            />
          </div>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
