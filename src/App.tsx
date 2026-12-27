'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { MotionConfig } from 'motion/react';
import { Header, type WorkspaceTabId } from '@/components/layout/Header';
import { StudioSidebar } from '@/components/layout/StudioSidebar';
import { MobileNavDrawer } from '@/components/layout/MobileNavDrawer';
import type { ExtractorMode } from '@/components/scraper/ScraperControls';
import { WorkingTrayBar } from '@/components/layout/WorkingTrayBar';
import {
  StudioTabPanels,
  prefetchStudioChunk,
} from '@/components/layout/StudioTabPanels';
import { StudioWorkspaceModals } from '@/components/layout/StudioWorkspaceModals';
import type { ScrapedImage, FaceScanResult } from '@/utils/scraper/scraperLogic';
import { SAMPLE_PRESETS } from '@/utils/scraper/samplePages';
import {
  clearNotificationsByVariant,
  dismissNotification,
  enqueueNotification,
  type NotificationInput,
  type NotificationItem,
} from '@/utils/core/notificationLogic';
import type { UnifiedEditorTool } from '@/utils/editor/unifiedEditorLogic';
import type { ImageGenPromptDraft } from '@/utils/image-gen/promptArchitectLogic';
import { mergeWorkingTrayItems } from '@/utils/core/workspaceTransferHelpers';
import type { RatingMap, TriageFlag, TriageMap } from '@/utils/gallery/galleryTriageLogic';
import { useAppShortcuts } from '@/hooks/useAppShortcuts';
import { useAssistantTaskExecutor } from '@/hooks/useAssistantTaskExecutor';
import { useNestedCrawler } from '@/hooks/useNestedCrawler';
import { useLinkQueueRunner } from '@/hooks/useLinkQueueRunner';
import {
  useDownloadPipelines,
  type ChecksumModalState,
} from '@/hooks/useDownloadPipelines';
import { useWorkspacePersistence } from '@/hooks/useWorkspacePersistence';
import {
  useCaptureActions,
  type FaceScanStatusState,
  type InstagramContinuationState,
  type QuickHandoffRefValue,
} from '@/hooks/useCaptureActions';

export default function App() {
  const [hasOpenedCommandPalette, setHasOpenedCommandPalette] = useState<boolean>(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState<boolean>(false);

  const [trayImages, setTrayImages] = useState<ScrapedImage[]>([]);
  const [editorSeedImages, setEditorSeedImages] = useState<ScrapedImage[]>([]);
  const [gifSeedImages, setGifSeedImages] = useState<ScrapedImage[]>([]);
  const [classifierSeedImages, setClassifierSeedImages] = useState<ScrapedImage[]>([]);
  const [gemmaSeedImages, setGemmaSeedImages] = useState<ScrapedImage[]>([]);
  const [isAssistantOpen, setIsAssistantOpen] = useState<boolean>(false);
  const [imageGenSeedImage, setImageGenSeedImage] = useState<ScrapedImage | null>(null);
  const [imageGenBatchSeeds, setImageGenBatchSeeds] = useState<ScrapedImage[]>([]);
  const [pixelBlastIncoming, setPixelBlastIncoming] = useState<{
    item: ScrapedImage;
    nonce: number;
    sourceLabel?: string;
  } | null>(null);
  const [pendingImageGenDraft, setPendingImageGenDraft] = useState<ImageGenPromptDraft | null>(null);
  const [seededChatPrompt, setSeededChatPrompt] = useState<{
    id: string;
    text: string;
    imageDataUrl?: string;
  } | null>(null);

  const [images, setImages] = useState<ScrapedImage[]>([]);
  const [pageTitle, setPageTitle] = useState<string>('');
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [unshrunkCount, setUnshrunkCount] = useState<number>(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [selectedImage, setSelectedImage] = useState<ScrapedImage | null>(null);
  const [isGeoBlocked, setIsGeoBlocked] = useState<boolean>(false);
  const [instagramSession, setInstagramSession] = useState<string>('');
  const [isInstagramLoginRequired, setIsInstagramLoginRequired] = useState<boolean>(false);
  const [requestedMode, setRequestedMode] = useState<ExtractorMode | null>(null);
  const [activeCaptureMode, setActiveCaptureMode] = useState<ExtractorMode>('url');
  const [instagramContinuation, setInstagramContinuation] =
    useState<InstagramContinuationState | null>(null);
  const [faceScanMap, setFaceScanMap] = useState<Record<string, FaceScanResult>>({});
  const [faceScanStatus, setFaceScanStatus] = useState<FaceScanStatusState>({
    isScanning: false,
    scanned: 0,
    total: 0,
    error: null,
  });
  const [checksumModalState, setChecksumModalState] = useState<ChecksumModalState | null>(null);
  const [triageMap, setTriageMap] = useState<TriageMap>({});
  const [ratingMap, setRatingMap] = useState<RatingMap>({});

  const faceScanAbortRef = useRef<AbortController | null>(null);
  const faceScanMapRef = useRef<Record<string, FaceScanResult>>({});
  const nestedAbortRef = useRef<AbortController | null>(null);
  const quickHandoffRef = useRef<QuickHandoffRefValue>({
    toEditor: () => {},
    toGif: () => {},
    toImageGen: () => {},
  });

  useEffect(() => {
    faceScanMapRef.current = faceScanMap;
  }, [faceScanMap]);

  const showToast = useCallback(
    (message: string, options?: Omit<NotificationInput, 'message'>) => {
      setNotifications((prev) => enqueueNotification(prev, { message, ...options }));
    },
    []
  );

  const setErrorMessage = useCallback((message: string | null) => {
    setNotifications((prev) => {
      const withoutErrors = clearNotificationsByVariant(prev, 'error');
      return message
        ? enqueueNotification(withoutErrors, { variant: 'error', message })
        : withoutErrors;
    });
  }, []);

  const setGeoNotice = useCallback((message: string | null) => {
    setNotifications((prev) => {
      const withoutWarnings = clearNotificationsByVariant(prev, 'warning');
      return message
        ? enqueueNotification(withoutWarnings, {
            variant: 'warning',
            title: 'Notice',
            message,
          })
        : withoutWarnings;
    });
  }, []);

  const handleDismissNotification = useCallback((id: string) => {
    setNotifications((prev) => dismissNotification(prev, id));
  }, []);

  const handleClearAllNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const handleClearImageGenSeed = useCallback(() => setImageGenSeedImage(null), []);
  const handleClearImageGenBatchSeeds = useCallback(() => setImageGenBatchSeeds([]), []);
  const handleClearPendingImageGenDraft = useCallback(() => setPendingImageGenDraft(null), []);
  const handleClearSeededChatPrompt = useCallback(() => setSeededChatPrompt(null), []);
  const handleClearEditorSeed = useCallback(() => setEditorSeedImages([]), []);
  const handleClearGifSeed = useCallback(() => setGifSeedImages([]), []);
  const handleClearClassifierSeed = useCallback(() => setClassifierSeedImages([]), []);
  const handleClearGemmaSeed = useCallback(() => setGemmaSeedImages([]), []);

  // Placeholder setter wiring: useDownloadPipelines runs before useWorkspacePersistence so restorePausedDownloads can be passed into initial hydration
  const [downloadPipelineBridge, setDownloadPipelineBridge] = useState<{
    relayUrl: string;
    activeExportPreset: ReturnType<typeof useWorkspacePersistence>['activeExportPreset'];
  }>({ relayUrl: '', activeExportPreset: null });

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
  } = useDownloadPipelines({
    images,
    pageTitle,
    sourceUrl,
    relayUrl: downloadPipelineBridge.relayUrl,
    activeExportPreset: downloadPipelineBridge.activeExportPreset,
    setChecksumModalState,
    setErrorMessage,
    showToast,
  });

  const {
    themeConfig,
    setThemeConfig,
    effectiveTheme,
    theme,
    activeTab,
    visitedTabs,
    editorRequestedTool,
    setEditorRequestedTool,
    handleClearEditorRequestedTool,
    galleryRequestedSource,
    setGalleryRequestedSource,
    handleClearGalleryRequestedSource,
    requestedSettingsSection,
    activeExportPreset,
    relayUrl,
    instagramMaxPosts,
    setInstagramMaxPosts,
    showCapturePreviews,
    isSidebarCollapsed,
    isSetupWizardOpen,
    setupWizardState,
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
  } = useWorkspacePersistence({
    trayImages,
    setTrayImages,
    images,
    setImages,
    pageTitle,
    setPageTitle,
    sourceUrl,
    setSourceUrl,
    unshrunkCount,
    setUnshrunkCount,
    activeCaptureMode,
    setActiveCaptureMode,
    triageMap,
    setTriageMap,
    ratingMap,
    setRatingMap,
    setIsAssistantOpen,
    restorePausedDownloads,
    showToast,
  });

  useEffect(() => {
    setDownloadPipelineBridge((prev) =>
      prev.relayUrl === relayUrl && prev.activeExportPreset === activeExportPreset
        ? prev
        : { relayUrl, activeExportPreset }
    );
  }, [relayUrl, activeExportPreset]);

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

  const handleToggleCommandPalette = useCallback(() => {
    setHasOpenedCommandPalette(true);
    setIsCommandPaletteOpen((prev) => !prev);
  }, []);

  const handleOpenSmbGallery = useCallback(() => {
    setGalleryRequestedSource('smb');
    handleSelectTab('gallery');
  }, [handleSelectTab, setGalleryRequestedSource]);

  useAppShortcuts({
    onSelectTab: handleSelectTab,
    onOpenSmbGallery: handleOpenSmbGallery,
    onToggleCommandPalette: handleToggleCommandPalette,
  });

  const handleSetTriage = useCallback((ids: string[], flag: TriageFlag) => {
    setTriageMap((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        if (!flag) delete next[id];
        else next[id] = flag;
      }
      return next;
    });
  }, []);

  const handleSetRating = useCallback((ids: string[], rating: number) => {
    setRatingMap((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        if (rating <= 0) delete next[id];
        else next[id] = rating;
      }
      return next;
    });
  }, []);

  const handleStageInTray = useCallback(
    (targets: ScrapedImage[], customNotice?: string) => {
      if (!targets.length) return;
      setTrayImages((prev) => mergeWorkingTrayItems(prev, targets).next);
      showToast(customNotice || `Staged ${targets.length} image(s) in Working Tray.`);
    },
    [showToast]
  );

  const handleStageEditedInTray = useCallback(
    (targets: ScrapedImage[]) => {
      handleStageInTray(targets, `Staged ${targets.length} edited image(s) in Working Tray.`);
    },
    [handleStageInTray]
  );

  const handleRemoveTrayItem = useCallback((id: string) => {
    setTrayImages((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleClearTray = useCallback(() => {
    setTrayImages([]);
    showToast('Cleared Working Tray.');
  }, [showToast]);

  const handleSendToEditor = useCallback(
    (targets: ScrapedImage[]) => {
      setEditorSeedImages(targets);
      handleSelectTab('editor');
    },
    [handleSelectTab]
  );

  const handleSendToGif = useCallback(
    (targets: ScrapedImage[]) => {
      setGifSeedImages(targets);
      handleSelectTab('gif');
    },
    [handleSelectTab]
  );

  const handleSendToClassifier = useCallback(
    (targets: ScrapedImage[]) => {
      setClassifierSeedImages(targets);
      handleSelectTab('classifier');
    },
    [handleSelectTab]
  );

  const handleSendToVision = useCallback((targets: ScrapedImage[]) => {
    setGemmaSeedImages(targets);
    setIsAssistantOpen(true);
  }, []);

  const handleSendToImageGen = useCallback(
    (target: ScrapedImage | ScrapedImage[]) => {
      if (Array.isArray(target)) {
        if (target.length > 1) {
          setImageGenBatchSeeds(target);
        } else if (target[0]) {
          setImageGenSeedImage(target[0]);
        } else {
          return;
        }
      } else {
        setImageGenSeedImage(target);
      }
      handleSelectTab('generate');
    },
    [handleSelectTab]
  );

  const handleSendToPixelBlast = useCallback(
    (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => {
      const chosen = Array.isArray(target) ? target[0] : target;
      if (!chosen) return;
      setPixelBlastIncoming({
        item: chosen,
        nonce: Date.now(),
        sourceLabel: sourceLabel || 'FrameVault Studio',
      });
      handleSelectTab('pixelblast');
      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }
    },
    [handleSelectTab]
  );

  quickHandoffRef.current = {
    toEditor: handleSendToEditor,
    toGif: handleSendToGif,
    toImageGen: handleSendToImageGen,
  };

  const handleOpenSetupDocs = useCallback(() => handleSelectTab('docs'), [handleSelectTab]);
  const handleOpenCommandPalette = useCallback(() => {
    setHasOpenedCommandPalette(true);
    setIsCommandPaletteOpen(true);
  }, []);
  const handleCloseCommandPalette = useCallback(() => setIsCommandPaletteOpen(false), []);
  const handleOpenAssistant = useCallback(() => setIsAssistantOpen(true), []);

  const handleOpenChatForPrompt = useCallback(
    (seedPrompt: string, initImageDataUrl?: string) => {
      setSeededChatPrompt({
        id: `seed-${Date.now()}`,
        text: seedPrompt,
        imageDataUrl: initImageDataUrl,
      });
      setIsAssistantOpen(true);
    },
    []
  );

  const handleSendPromptDraftToGen = useCallback(
    (draft: ImageGenPromptDraft) => {
      setPendingImageGenDraft(draft);
      handleSelectTab('generate');
    },
    [handleSelectTab]
  );

  const handleNavigateFromAssistant = useCallback(
    (tab: WorkspaceTabId, editorTool?: UnifiedEditorTool) => {
      if (editorTool) {
        setEditorRequestedTool(editorTool);
      }
      handleSelectTab(tab);
    },
    [handleSelectTab, setEditorRequestedTool]
  );

  const {
    handleRouteAssistantArtifact,
    handleExecuteAssistantAction,
  } = useAssistantTaskExecutor({
    relayUrl,
    imagesCount: images.length,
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
    handleSendToEditor,
    handleSendToGif,
    handleSendToClassifier,
    handleSendToImageGen,
    handleStageInTray,
    showToast,
  });

  const handleOpenGallerySource = useCallback(
    (source: 'local' | 'smb') => {
      setGalleryRequestedSource(source);
      handleSelectTab('gallery');
    },
    [handleSelectTab, setGalleryRequestedSource]
  );

  const handleOpenFormatConverter = useCallback(() => {
    setEditorRequestedTool('convert');
    handleSelectTab('editor');
  }, [handleSelectTab, setEditorRequestedTool]);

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

  const handleNavigateLightbox = useCallback(
    (direction: number) => {
      if (!selectedImage || images.length === 0) return;
      const currentIndex = images.findIndex((img) => img.id === selectedImage.id);
      if (currentIndex === -1) return;
      const nextIndex = (currentIndex + direction + images.length) % images.length;
      setSelectedImage(images[nextIndex]);
    },
    [images, selectedImage]
  );

  const handleClearRequestedMode = useCallback(() => setRequestedMode(null), []);
  const handleOpenLinkQueueMode = useCallback(() => setRequestedMode('links'), []);
  const handleOpenNestedMode = useCallback(() => setRequestedMode('nested'), []);
  const handleOpenInstagramMode = useCallback(() => setRequestedMode('instagram'), []);
  const handleCloseLightbox = useCallback(() => setSelectedImage(null), []);
  const handleCloseChecksumModal = useCallback(() => setChecksumModalState(null), []);

  const firstSamplePreset = SAMPLE_PRESETS[0];
  const handleRunNatureSample = useCallback(() => {
    if (firstSamplePreset) {
      handleSelectTab('scraper');
      void handleScrape(firstSamplePreset.url, firstSamplePreset.html, true, relayUrl);
    }
  }, [firstSamplePreset, handleScrape, handleSelectTab, relayUrl]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex text-[var(--fv-ink)] font-sans transition-colors duration-200">
        <StudioSidebar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onPrefetchTab={prefetchStudioChunk}
          onOpenCommandPalette={handleOpenCommandPalette}
          extractedCount={images.length}
          collapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebarCollapse}
          themeName={effectiveTheme.preset.name}
          onOpenSettingsSection={handleOpenSettingsSection}
          onNotify={showToast}
        />

        <MobileNavDrawer
          isOpen={isMobileNavOpen}
          onClose={() => setIsMobileNavOpen(false)}
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onPrefetchTab={prefetchStudioChunk}
          onOpenCommandPalette={handleOpenCommandPalette}
          extractedCount={images.length}
          themeName={effectiveTheme.preset.name}
          onOpenSettingsSection={handleOpenSettingsSection}
          onNotify={showToast}
        />

        <div className="flex-1 min-w-0 flex flex-col min-h-screen">
          <Header
            theme={theme}
            onToggleTheme={handleToggleTheme}
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            onOpenCommandPalette={handleOpenCommandPalette}
            onOpenMobileMenu={() => setIsMobileNavOpen(true)}
            isMobileMenuOpen={isMobileNavOpen}
          />

          <main className="fv-main-workspace flex-1 w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
            <WorkingTrayBar
              items={trayImages}
              onRemoveItem={handleRemoveTrayItem}
              onClearAll={handleClearTray}
              onSendToEditor={handleSendToEditor}
              onSendToGif={handleSendToGif}
              onSendToClassifier={handleSendToClassifier}
              onSendToVision={handleSendToVision}
              onSendToImageGen={handleSendToImageGen}
              onSendToPixelBlast={(items) => handleSendToPixelBlast(items, 'Working Tray')}
            />

            <StudioTabPanels
              activeTab={activeTab}
              visitedTabs={visitedTabs}
              showLinkQueuePanel={activeCaptureMode === 'links' || linkQueueItems.length > 0}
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
                currentUrl: sourceUrl,
                relayUrl,
                onRelayUrlChange: handleRelayUrlChange,
                geoBlocked: isGeoBlocked,
                instagramSession,
                onInstagramSessionChange: setInstagramSession,
                instagramMaxPosts,
                onInstagramMaxPostsChange: setInstagramMaxPosts,
                instagramLoginRequired: isInstagramLoginRequired,
                requestedMode,
                onModeHandled: handleClearRequestedMode,
                onModeChange: setActiveCaptureMode,
                onAddLinksToQueue: handleAddLinksToQueue,
                onLoadSampleLinks: handleLoadSampleLinks,
                linkQueueCount: linkQueueItems.length,
                compactHeader: images.length > 0 || Boolean(nestedDiscovery),
                onSelectTab: handleSelectTab,
                showPreviews: showCapturePreviews,
                onToggleShowPreviews: handleToggleCapturePreviews,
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
                images,
                pageTitle,
                sourceUrl,
                unshrunkCount,
                nestedGalleries: nestedSummaries,
                onSelectImage: setSelectedImage,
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
                faceScanMap,
                faceScanStatus,
                onScanHumanFaces: handleScanHumanFaces,
                hasMorePosts: Boolean(instagramContinuation?.hasMore),
                isLoadingMorePosts,
                onLoadMorePosts: handleLoadMoreInstagramPosts,
                totalProfilePosts: instagramContinuation?.totalProfilePosts,
                onSendToImageEditor: handleSendToEditor,
                onSendToGifMaker: handleSendToGif,
                onSendToHumanClassifier: handleSendToClassifier,
                onSendToGemmaCaptioner: handleSendToVision,
                onSendToImageGen: handleSendToImageGen,
                onSendToPixelBlast: handleSendToPixelBlast,
                onStageInTray: handleStageInTray,
                onOpenChecksumVerifier: handleOpenGalleryChecksumVerifier,
                showPreviews: showCapturePreviews,
                onToggleShowPreviews: handleToggleCapturePreviews,
                triageMap,
                ratingMap,
                onSetTriage: handleSetTriage,
                onSetRating: handleSetRating,
              }}
              images={images}
              trayImages={trayImages}
              sourceUrl={sourceUrl}
              galleryRequestedSource={galleryRequestedSource}
              onClearGalleryRequestedSource={handleClearGalleryRequestedSource}
              editorSeedImages={editorSeedImages}
              editorRequestedTool={editorRequestedTool}
              onClearEditorRequestedTool={handleClearEditorRequestedTool}
              onClearEditorSeed={handleClearEditorSeed}
              gifSeedImages={gifSeedImages}
              onClearGifSeed={handleClearGifSeed}
              classifierSeedImages={classifierSeedImages}
              onClearClassifierSeed={handleClearClassifierSeed}
              imageGenSeedImage={imageGenSeedImage}
              onClearImageGenSeed={handleClearImageGenSeed}
              imageGenBatchSeeds={imageGenBatchSeeds}
              onClearImageGenBatchSeeds={handleClearImageGenBatchSeeds}
              pendingImageGenDraft={pendingImageGenDraft}
              onClearPendingImageGenDraft={handleClearPendingImageGenDraft}
              onOpenChatForPrompt={handleOpenChatForPrompt}
              onOpenSetupDocs={handleOpenSetupDocs}
              pixelBlastIncoming={pixelBlastIncoming}
              themeConfig={themeConfig}
              onChangeThemeConfig={handleChangeThemeConfig}
              onToggleLightDark={handleToggleTheme}
              isSidebarCollapsed={isSidebarCollapsed}
              onToggleSidebarCollapsed={handleToggleSidebarCollapse}
              showCapturePreviews={showCapturePreviews}
              onToggleCapturePreviews={handleToggleCapturePreviews}
              relayUrl={relayUrl}
              onRelayUrlChange={handleRelayUrlChange}
              instagramSession={instagramSession}
              onInstagramSessionChange={setInstagramSession}
              instagramMaxPosts={instagramMaxPosts}
              onInstagramMaxPostsChange={setInstagramMaxPosts}
              onExportProjectZip={handleExportProjectZip}
              isExportingZip={isExportingZip}
              onSelectTab={handleSelectTab}
              onOpenSetupWizard={handleOpenSetupWizard}
              requestedSettingsSection={requestedSettingsSection}
              onSendToEditor={handleSendToEditor}
              onSendToGif={handleSendToGif}
              onSendToClassifier={handleSendToClassifier}
              onSendToVision={handleSendToVision}
              onSendToImageGen={handleSendToImageGen}
              onSendToPixelBlast={handleSendToPixelBlast}
              onStageInTray={handleStageInTray}
              onStageEditedInTray={handleStageEditedInTray}
              showToast={showToast}
            />
          </main>

          <StudioWorkspaceModals
            selectedImage={selectedImage}
            images={images}
            trayImages={trayImages}
            pageTitle={pageTitle}
            sourceUrl={sourceUrl}
            relayUrl={relayUrl}
            triageMap={triageMap}
            ratingMap={ratingMap}
            onSetTriage={handleSetTriage}
            onSetRating={handleSetRating}
            onCloseLightbox={handleCloseLightbox}
            onNavigateLightbox={handleNavigateLightbox}
            onDeepResolve={handleDeepResolve}
            onSendToPixelBlast={handleSendToPixelBlast}
            checksumModalState={checksumModalState}
            onCloseChecksumModal={handleCloseChecksumModal}
            onDownloadMissingFromChecksum={handleDownloadMissingFromChecksum}
            hasOpenedCommandPalette={hasOpenedCommandPalette}
            isCommandPaletteOpen={isCommandPaletteOpen}
            onCloseCommandPalette={handleCloseCommandPalette}
            theme={theme}
            themeName={effectiveTheme.preset.name}
            onToggleTheme={handleToggleTheme}
            onCycleTheme={handleCycleTheme}
            onSelectTab={handleSelectTab}
            onOpenGallerySource={handleOpenGallerySource}
            onOpenFormatConverter={handleOpenFormatConverter}
            onOpenAssistant={handleOpenAssistant}
            onRunNatureSample={handleRunNatureSample}
            onOpenLinkQueueMode={handleOpenLinkQueueMode}
            onOpenNestedMode={handleOpenNestedMode}
            onOpenInstagramMode={handleOpenInstagramMode}
            onOpenSetupWizard={handleOpenSetupWizard}
            onExportProjectZip={handleExportProjectZip}
            isSetupWizardOpen={isSetupWizardOpen}
            setupWizardState={setupWizardState}
            themeConfig={themeConfig}
            isSidebarCollapsed={isSidebarCollapsed}
            showCapturePreviews={showCapturePreviews}
            onChangeThemeConfig={handleChangeThemeConfig}
            onApplySetupWizard={handleApplySetupWizard}
            onDismissSetupWizard={handleDismissSetupWizard}
            notificationDockProps={{
              notifications,
              onDismissNotification: handleDismissNotification,
              onClearAllNotifications: handleClearAllNotifications,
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
            isAssistantOpen={isAssistantOpen}
            onAssistantOpenChange={setIsAssistantOpen}
            activeTab={activeTab}
            gemmaSeedImages={gemmaSeedImages}
            onClearGemmaSeed={handleClearGemmaSeed}
            seededChatPrompt={seededChatPrompt}
            onClearSeededChatPrompt={handleClearSeededChatPrompt}
            onSendPromptDraftToGen={handleSendPromptDraftToGen}
            onNavigateFromAssistant={handleNavigateFromAssistant}
            onExecuteAssistantAction={handleExecuteAssistantAction}
            onRouteAssistantArtifact={handleRouteAssistantArtifact}
            showToast={showToast}
          />

          <footer className="mt-auto border-t border-[#E2E2DF] dark:border-white/[0.07] py-4 px-4 sm:px-6 lg:px-8 bg-[#F6F6F4]/80 dark:bg-[#09090B]/80 backdrop-blur-md transition-colors">
            <div className="w-full sm:pr-16 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64646D] dark:text-[#8E909C]">
              <div className="flex items-center gap-2">
                <span className="font-display font-semibold text-[#111113] dark:text-[#F4F4F6]">
                  FrameVault
                </span>
                <span aria-hidden="true">·</span>
                <span>Capture, Local AI Synthesis &amp; Precision Grading Suite</span>
              </div>
              <div className="font-mono text-[11px]">
                Press ⌘K to switch studios or launch actions
              </div>
            </div>
          </footer>
        </div>
      </div>
    </MotionConfig>
  );
}
