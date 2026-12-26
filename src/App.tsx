'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { MotionConfig } from 'motion/react';
import {
  DEFAULT_STUDIO_THEME_CONFIG,
  STUDIO_THEME_PRESETS,
  StudioThemeConfig,
  resolveEffectiveStudioTheme,
  sanitizeStudioThemeConfig,
  toggleLightDarkThemeConfig,
} from '@/utils/settings/studioThemes';
import {
  fetchWorkspaceStateFromSqlite,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import {
  SQLITE_KV_KEYS,
  sanitizeCaptureSessionSnapshot,
  sanitizeImagesForSqliteSnapshot,
  sanitizeTabIdForSqlite,
  type PersistableCaptureMode,
} from '@/utils/core/workspacePersistenceLogic';
import {
  GALLERY_META_CHANGED_EVENT,
  replaceGalleryMetadataCache,
} from '@/utils/gallery/galleryMetadataStore';
import {
  fetchCurrentLocalSession,
  LOCAL_PROFILE_APPLIED_EVENT,
  scheduleAutoProfileSync,
  type AppliedLocalProfileDetail,
} from '@/utils/settings/localAccountClient';
import { Header, WorkspaceTabId } from '@/components/layout/Header';
import { StudioSidebar } from '@/components/layout/StudioSidebar';
import { MobileNavDrawer } from '@/components/layout/MobileNavDrawer';
import { BentoShowcase } from '@/components/scraper/BentoShowcase';
import {
  ScraperControls,
  ExtractorMode,
} from '@/components/scraper/ScraperControls';
import { NestedGalleryQueue } from '@/components/scraper/NestedGalleryQueue';
import { LinkQueuePanel } from '@/components/scraper/LinkQueuePanel';
import { GalleryView } from '@/components/scraper/GalleryView';
import { WorkingTrayBar } from '@/components/layout/WorkingTrayBar';
import {
  ScrapedImage,
  FaceScanResult,
  isBlankOrPlaceholderUrl,
} from '@/utils/scraper/scraperLogic';
import { SAMPLE_PRESETS } from '@/utils/scraper/samplePages';
import { triggerBlobDownload } from '@/utils/scraper/downloader';
import { NotificationDock } from '@/components/layout/NotificationDock';
import {
  clearNotificationsByVariant,
  dismissNotification,
  enqueueNotification,
  type NotificationInput,
  type NotificationItem,
} from '@/utils/core/notificationLogic';
import { fetchApiJson } from '@/utils/core/safeFetchJson';
import { tryCaptureBrowserPreviewDataUrl } from '@/utils/core/clientImageCache';
import {
  ACTIVE_EXPORT_PRESET_STORAGE_KEY,
  BATCH_EXPORT_PRESETS_EVENT,
  BATCH_EXPORT_PRESETS_STORAGE_KEY,
  BatchExportPreset,
  BatchExportPresetsEventDetail,
  getActiveExportPreset,
  sanitizeBatchExportPreset,
  setActiveExportPresetId,
} from '@/utils/editor/batchExportPresets';
import {
  CUSTOM_LLM_SETTINGS_EVENT,
  CUSTOM_LLM_STORAGE_KEY,
  loadCustomLlmSettings,
  sanitizeCustomLlmSettings,
  saveCustomLlmSettings,
  usesCustomEndpointLlm,
  type CustomLlmSettings,
} from '@/utils/assistant/customLlmConfig';
import {
  ensureImageDataUrlInBrowser,
  scanHumanFaceWithCustomLlm,
} from '@/utils/assistant/customLlmClient';
import {
  LOCAL_IMAGE_GEN_SETTINGS_EVENT,
  LOCAL_IMAGE_GEN_STORAGE_KEY,
  loadImageGenSettings,
  sanitizeImageGenSettings,
  saveImageGenSettings,
  type ImageGenEndpointSettings,
} from '@/utils/image-gen/localImageGenConfig';
import {
  IMAGE_GEN_PROMPT_HISTORY_STORAGE_KEY,
  IMAGE_GEN_UI_MODE_EVENT,
  MAX_PROMPT_HISTORY_ENTRIES,
  writeImageGenUiMode,
  writeSidebarCollapsedPreference,
} from '@/utils/image-gen/imageGenUxLogic';
import {
  PLAYER_MARKERS_STORAGE_KEY,
  PLAYER_POSITIONS_STORAGE_KEY,
  PLAYER_PREFS_STORAGE_KEY,
} from '@/utils/media/mediaPlayerState';
import { PIXEL_BLAST_STORAGE_KEY } from '@/utils/pixel-blast/pixelBlastLogic';
import { PIXEL_BLAST_MUSIC_STORAGE_KEY } from '@/utils/pixel-blast/pixelBlastMusicLogic';
import {
  PAUSED_ARCHIVE_STORAGE_KEY,
  PAUSED_DIRECT_STORAGE_KEY,
} from '@/utils/core/workspaceTransferHelpers';
import {
  DEFAULT_SETUP_WIZARD_STATE,
  getSetupWizardProfile,
  readSetupWizardState,
  resolveBackendBaseUrlForWizard,
  resolveLlmBaseUrlForWizard,
  sanitizeSetupWizardState,
  writeSetupWizardState,
  type SetupWizardConfig,
  type SetupWizardState,
} from '@/utils/settings/setupWizardLogic';
import {
  resolveWorkspaceTabFromUrlParam,
  type UnifiedEditorTool,
} from '@/utils/editor/unifiedEditorLogic';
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

const StudioChunkLoadingFallback = () => (
  <div className="fv-surface rounded-2xl p-6 min-h-[340px] flex items-center justify-center">
    <div className="flex items-center gap-2.5 text-xs font-mono text-[#71717A] dark:text-[#A1A1AA]">
      <span className="w-2 h-2 rounded-full bg-[#2F6BFF] animate-pulse" />
      <span>Loading studio workspace...</span>
    </div>
  </div>
);

const studioLoaders = {
  gallery: () => import('@/components/gallery/UnifiedGalleryStudio'),
  editor: () => import('@/components/editor/UnifiedPhotoEditor'),
  gif: () => import('@/components/gif-maker/GifMakerStudio'),
  classifier: () => import('@/components/face-sort/HumanClassifierStudio'),
  generate: () => import('@/components/image-gen/ImageGenStudio'),
  pixelblast: () => import('@/components/pixel-blast/PixelBlastStudio'),
  docs: () => import('@/components/docs/DeploymentDocs'),
  settings: () => import('@/components/settings/SettingsStudio'),
} as const;

const prefetchedStudioChunks = new Set<WorkspaceTabId>();

function prefetchStudioChunk(tab: WorkspaceTabId): void {
  if (tab === 'scraper' || prefetchedStudioChunks.has(tab)) return;
  prefetchedStudioChunks.add(tab);
  const loader = studioLoaders[tab];
  if (loader) {
    void loader();
  }
}

const UnifiedGalleryStudio = dynamic(
  () => studioLoaders.gallery().then((m) => m.UnifiedGalleryStudio),
  { ssr: false, loading: StudioChunkLoadingFallback }
);
const UnifiedPhotoEditor = dynamic(
  () => studioLoaders.editor().then((m) => m.UnifiedPhotoEditor),
  { ssr: false, loading: StudioChunkLoadingFallback }
);
const GifMakerStudio = dynamic(
  () => studioLoaders.gif().then((m) => m.GifMakerStudio),
  { ssr: false, loading: StudioChunkLoadingFallback }
);
const HumanClassifierStudio = dynamic(
  () => studioLoaders.classifier().then((m) => m.HumanClassifierStudio),
  { ssr: false, loading: StudioChunkLoadingFallback }
);
const ImageGenStudio = dynamic(
  () => studioLoaders.generate().then((m) => m.ImageGenStudio),
  { ssr: false, loading: StudioChunkLoadingFallback }
);
const PixelBlastStudio = dynamic(
  () => studioLoaders.pixelblast().then((m) => m.PixelBlastStudio),
  { ssr: false, loading: StudioChunkLoadingFallback }
);
const DeploymentDocs = dynamic(
  () => studioLoaders.docs().then((m) => m.DeploymentDocs),
  { ssr: false, loading: StudioChunkLoadingFallback }
);
const SettingsStudio = dynamic(
  () => studioLoaders.settings().then((m) => m.SettingsStudio),
  { ssr: false, loading: StudioChunkLoadingFallback }
);
const LightboxModal = dynamic(
  () => import('@/components/scraper/LightboxModal').then((m) => m.LightboxModal),
  { ssr: false }
);
const CommandPalette = dynamic(
  () => import('@/components/layout/CommandPalette').then((m) => m.CommandPalette),
  { ssr: false }
);
const ChecksumVerifierModal = dynamic(
  () => import('@/components/scraper/ChecksumVerifierModal').then((m) => m.ChecksumVerifierModal),
  { ssr: false }
);
const FloatingAssistant = dynamic(
  () => import('@/components/assistant/FloatingAssistant').then((m) => m.FloatingAssistant),
  { ssr: false }
);
const SetupWizardModal = dynamic(
  () => import('@/components/settings/SetupWizardModal').then((m) => m.SetupWizardModal),
  { ssr: false }
);

export default function App() {
  const [themeConfig, setThemeConfig] = useState<StudioThemeConfig>(() => ({
    ...DEFAULT_STUDIO_THEME_CONFIG,
  }));
  const [themeHydrated, setThemeHydrated] = useState<boolean>(false);
  const effectiveTheme = useMemo(
    () => resolveEffectiveStudioTheme(themeConfig),
    [themeConfig]
  );
  const theme = effectiveTheme.mode;

  const [activeTab, setActiveTab] = useState<WorkspaceTabId>('scraper');
  const [visitedTabs, setVisitedTabs] = useState<Set<WorkspaceTabId>>(() => new Set(['scraper']));
  const [hasOpenedCommandPalette, setHasOpenedCommandPalette] = useState<boolean>(false);
  const [trayImages, setTrayImages] = useState<ScrapedImage[]>([]);
  const [editorSeedImages, setEditorSeedImages] = useState<ScrapedImage[]>([]);
  const [editorRequestedTool, setEditorRequestedTool] = useState<UnifiedEditorTool | null>(null);
  const [galleryRequestedSource, setGalleryRequestedSource] = useState<'local' | 'smb' | null>(null);
  const [requestedSettingsSection, setRequestedSettingsSection] = useState<{
    id: 'settings-section-account' | 'settings-section-backup';
    nonce: number;
  } | null>(null);
  const handleClearEditorRequestedTool = useCallback(() => setEditorRequestedTool(null), []);
  const [gifSeedImages, setGifSeedImages] = useState<ScrapedImage[]>([]);
  const [classifierSeedImages, setClassifierSeedImages] = useState<ScrapedImage[]>([]);
  const [gemmaSeedImages, setGemmaSeedImages] = useState<ScrapedImage[]>([]);
  const [isAssistantOpen, setIsAssistantOpen] = useState<boolean>(false);
  const [imageGenSeedImage, setImageGenSeedImage] = useState<ScrapedImage | null>(null);
  const handleClearImageGenSeed = useCallback(() => setImageGenSeedImage(null), []);
  const [imageGenBatchSeeds, setImageGenBatchSeeds] = useState<ScrapedImage[]>([]);
  const handleClearImageGenBatchSeeds = useCallback(() => setImageGenBatchSeeds([]), []);
  const [pixelBlastIncoming, setPixelBlastIncoming] = useState<{
    item: ScrapedImage;
    nonce: number;
    sourceLabel?: string;
  } | null>(null);
  const [pendingImageGenDraft, setPendingImageGenDraft] = useState<ImageGenPromptDraft | null>(null);
  const handleClearPendingImageGenDraft = useCallback(() => setPendingImageGenDraft(null), []);
  const [seededChatPrompt, setSeededChatPrompt] = useState<{
    id: string;
    text: string;
    imageDataUrl?: string;
  } | null>(null);
  const handleClearSeededChatPrompt = useCallback(() => setSeededChatPrompt(null), []);
  const [images, setImages] = useState<ScrapedImage[]>([]);
  const [pageTitle, setPageTitle] = useState<string>('');
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [unshrunkCount, setUnshrunkCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [selectedImage, setSelectedImage] = useState<ScrapedImage | null>(null);
  const [activeExportPreset, setActiveExportPreset] = useState<BatchExportPreset | null>(null);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [relayUrl, setRelayUrl] = useState<string>('');
  const [isGeoBlocked, setIsGeoBlocked] = useState<boolean>(false);
  const [instagramSession, setInstagramSession] = useState<string>('');
  const [instagramMaxPosts, setInstagramMaxPosts] = useState<number>(200);
  const [isInstagramLoginRequired, setIsInstagramLoginRequired] = useState<boolean>(false);
  const [requestedMode, setRequestedMode] = useState<ExtractorMode | null>(null);
  const [activeCaptureMode, setActiveCaptureMode] = useState<ExtractorMode>('url');
  const [instagramContinuation, setInstagramContinuation] = useState<{
    profileUrl: string;
    userId?: string;
    nextCursor?: string;
    nextMaxId?: string;
    hasMore: boolean;
    totalProfilePosts?: number;
  } | null>(null);
  const [isLoadingMorePosts, setIsLoadingMorePosts] = useState<boolean>(false);
  const [faceScanMap, setFaceScanMap] = useState<Record<string, FaceScanResult>>({});
  const [faceScanStatus, setFaceScanStatus] = useState<{
    isScanning: boolean;
    scanned: number;
    total: number;
    error: string | null;
  }>({ isScanning: false, scanned: 0, total: 0, error: null });
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [isSetupWizardOpen, setIsSetupWizardOpen] = useState<boolean>(false);
  const [setupWizardState, setSetupWizardState] = useState<SetupWizardState>(() => ({
    ...DEFAULT_SETUP_WIZARD_STATE,
  }));
  const [checksumModalState, setChecksumModalState] = useState<ChecksumModalState | null>(null);
  const [showCapturePreviews, setShowCapturePreviews] = useState<boolean>(true);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState<boolean>(false);
  const [triageMap, setTriageMap] = useState<TriageMap>({});
  const [ratingMap, setRatingMap] = useState<RatingMap>({});

  const faceScanAbortRef = useRef<AbortController | null>(null);
  const faceScanMapRef = useRef<Record<string, FaceScanResult>>({});
  const nestedAbortRef = useRef<AbortController | null>(null);
  const sqliteWorkspaceHydratedRef = useRef<boolean>(false);
  const skipNextTraySaveRef = useRef<boolean>(false);
  const skipNextCaptureSaveRef = useRef<boolean>(false);
  const skipNextIgMaxSaveRef = useRef<boolean>(false);
  const skipFirstAutoSyncRef = useRef<boolean>(true);

  const quickHandoffRef = useRef<{
    toEditor: (items: ScrapedImage[]) => void;
    toGif: (items: ScrapedImage[]) => void;
    toImageGen: (items: ScrapedImage[]) => void;
  }>({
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
    relayUrl,
    activeExportPreset,
    setChecksumModalState,
    setErrorMessage,
    showToast,
  });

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

  const handleClearEditorSeed = useCallback(() => {
    setEditorSeedImages([]);
  }, []);

  const handleClearGifSeed = useCallback(() => {
    setGifSeedImages([]);
  }, []);

  const handleClearClassifierSeed = useCallback(() => {
    setClassifierSeedImages([]);
  }, []);

  const handleClearGemmaSeed = useCallback(() => {
    setGemmaSeedImages([]);
  }, []);

  useEffect(() => {
    return () => {
      nestedAbortRef.current?.abort();
      abortActiveDownloads();
      faceScanAbortRef.current?.abort();
    };
  }, [abortActiveDownloads]);

  const markTabVisited = useCallback((tab: WorkspaceTabId) => {
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, []);

  const handleSelectTab = useCallback(
    (nextTab: WorkspaceTabId) => {
      markTabVisited(nextTab);
      setActiveTab(nextTab);
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.lastActiveTab, nextTab, 80);
      try {
        const nextUrl = new URL(window.location.href);
        if (nextTab === 'scraper') {
          nextUrl.searchParams.delete('tab');
        } else {
          nextUrl.searchParams.set('tab', nextTab);
        }
        if (nextUrl.toString() !== window.location.href) {
          window.history.pushState({ tab: nextTab }, '', nextUrl.toString());
        }
      } catch {
        // ignore history errors inside sandboxed iframes
      }
    },
    [markTabVisited]
  );

  const handleOpenSettingsSection = useCallback(
    (sectionId: 'settings-section-account' | 'settings-section-backup') => {
      setRequestedSettingsSection({ id: sectionId, nonce: Date.now() });
      handleSelectTab('settings');
      let attempts = 0;
      const tryScroll = () => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        attempts += 1;
        if (attempts < 12) {
          window.setTimeout(tryScroll, 60);
        }
      };
      window.requestAnimationFrame(tryScroll);
    },
    [handleSelectTab]
  );

  // Resolve persisted/system theme and initial URL ?tab= on client mount
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const resolved = resolveWorkspaceTabFromUrlParam(params.get('tab'));
      if (resolved.tab !== 'scraper') {
        markTabVisited(resolved.tab);
        setActiveTab(resolved.tab);
        if (resolved.editorTool) {
          setEditorRequestedTool(resolved.editorTool);
        }
        if (resolved.gallerySource) {
          setGalleryRequestedSource(resolved.gallerySource);
        }
      }
      if (resolved.openAssistant) {
        setIsAssistantOpen(true);
      }
    } catch {
      // ignore URL parsing errors
    }

    const onPopState = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const resolved = resolveWorkspaceTabFromUrlParam(params.get('tab'));
        markTabVisited(resolved.tab);
        setActiveTab(resolved.tab);
        if (resolved.editorTool) {
          setEditorRequestedTool(resolved.editorTool);
        }
        if (resolved.gallerySource) {
          setGalleryRequestedSource(resolved.gallerySource);
        }
        if (resolved.openAssistant) {
          setIsAssistantOpen(true);
        }
      } catch {
        setActiveTab('scraper');
      }
    };
    window.addEventListener('popstate', onPopState);

    const hasExplicitTabParam = (() => {
      try {
        return new URLSearchParams(window.location.search).has('tab');
      } catch {
        return false;
      }
    })();

    let cancelled = false;
    const localWizard = readSetupWizardState();
    setSetupWizardState(localWizard);

    void fetchWorkspaceStateFromSqlite().then((state) => {
      if (cancelled) return;
      let resolvedWizard = localWizard;
      let restoredTab: WorkspaceTabId | null = null;
      if (state) {
        const s = state.settings;
        const storage = typeof window !== 'undefined' ? window.localStorage : null;

        if (s.themeConfig && typeof s.themeConfig === 'object') {
          setThemeConfig(sanitizeStudioThemeConfig(s.themeConfig as StudioThemeConfig));
        }
        if (typeof s.showCapturePreviews === 'boolean') {
          setShowCapturePreviews(s.showCapturePreviews);
        }
        if (typeof s.sidebarCollapsed === 'boolean') {
          setIsSidebarCollapsed(s.sidebarCollapsed);
        }
        if (typeof s.relayUrl === 'string') {
          setRelayUrl(s.relayUrl);
        }
        if (
          typeof s.instagramMaxPosts === 'number' &&
          Number.isFinite(s.instagramMaxPosts) &&
          s.instagramMaxPosts > 0
        ) {
          const nextMax = Math.min(1000, Math.round(s.instagramMaxPosts));
          if (nextMax !== 60) {
            skipNextIgMaxSaveRef.current = true;
            setInstagramMaxPosts(nextMax);
          }
        }
        if (s.setupWizard && typeof s.setupWizard === 'object') {
          const remoteWizard = sanitizeSetupWizardState(s.setupWizard);
          if (remoteWizard.updatedAt >= localWizard.updatedAt) {
            resolvedWizard = remoteWizard;
            setSetupWizardState(remoteWizard);
            writeSetupWizardState(remoteWizard);
          }
        }
        restoredTab = sanitizeTabIdForSqlite(s.lastActiveTab);

        // Restore Working Tray items from SQLite
        const restoredTray = sanitizeImagesForSqliteSnapshot(s.workingTray, 24);
        if (restoredTray.length > 0) {
          skipNextTraySaveRef.current = true;
          setTrayImages(restoredTray);
        }

        // Restore Capture Studio session results from SQLite
        const restoredCapture = sanitizeCaptureSessionSnapshot(s.captureSession);
        if (restoredCapture && (restoredCapture.images.length > 0 || restoredCapture.sourceUrl)) {
          skipNextCaptureSaveRef.current = true;
          setImages(restoredCapture.images);
          setPageTitle(restoredCapture.pageTitle);
          setSourceUrl(restoredCapture.sourceUrl);
          setUnshrunkCount(restoredCapture.unshrunkCount);
          setActiveCaptureMode(restoredCapture.activeCaptureMode);
          setTriageMap(restoredCapture.triageMap);
          setRatingMap(restoredCapture.ratingMap);
        }

        // Hydrate Studio preference caches from SQLite when browser storage is fresh
        if (storage) {
          try {
            if (Array.isArray(s.batchExportPresets) && s.batchExportPresets.length > 0) {
              const presets = s.batchExportPresets.map((item, idx) =>
                sanitizeBatchExportPreset(item, `preset-sqlite-${idx + 1}`)
              );
              storage.setItem(BATCH_EXPORT_PRESETS_STORAGE_KEY, JSON.stringify(presets));
              const activeId =
                typeof s.activeExportPresetId === 'string' &&
                presets.some((p) => p.id === s.activeExportPresetId)
                  ? s.activeExportPresetId
                  : null;
              if (activeId) {
                storage.setItem(ACTIVE_EXPORT_PRESET_STORAGE_KEY, activeId);
              } else {
                storage.removeItem(ACTIVE_EXPORT_PRESET_STORAGE_KEY);
              }
              const activePreset = activeId
                ? presets.find((p) => p.id === activeId) || null
                : null;
              setActiveExportPreset(activePreset);
              window.dispatchEvent(
                new CustomEvent<BatchExportPresetsEventDetail>(BATCH_EXPORT_PRESETS_EVENT, {
                  detail: { presets, activePreset },
                })
              );
            } else if (typeof s.activeExportPresetId === 'string') {
              storage.setItem(ACTIVE_EXPORT_PRESET_STORAGE_KEY, s.activeExportPresetId);
              const matched = getActiveExportPreset();
              if (matched) setActiveExportPreset(matched);
            }

            if (s.imageGenSettings && typeof s.imageGenSettings === 'object') {
              const cleanImg = sanitizeImageGenSettings(
                s.imageGenSettings as Partial<ImageGenEndpointSettings>
              );
              storage.setItem(LOCAL_IMAGE_GEN_STORAGE_KEY, JSON.stringify(cleanImg));
              window.dispatchEvent(
                new CustomEvent<ImageGenEndpointSettings>(LOCAL_IMAGE_GEN_SETTINGS_EVENT, {
                  detail: cleanImg,
                })
              );
            }

            if (s.imageGenUiMode === 'simple' || s.imageGenUiMode === 'pro') {
              writeImageGenUiMode(storage, s.imageGenUiMode);
            }

            if (Array.isArray(s.imageGenPromptHistory)) {
              storage.setItem(
                IMAGE_GEN_PROMPT_HISTORY_STORAGE_KEY,
                JSON.stringify(s.imageGenPromptHistory.slice(0, MAX_PROMPT_HISTORY_ENTRIES))
              );
            }

            if (s.customLlmSettings && typeof s.customLlmSettings === 'object') {
              const cleanLlm = sanitizeCustomLlmSettings(
                s.customLlmSettings as Partial<CustomLlmSettings>
              );
              storage.setItem(CUSTOM_LLM_STORAGE_KEY, JSON.stringify(cleanLlm));
              window.dispatchEvent(
                new CustomEvent<CustomLlmSettings>(CUSTOM_LLM_SETTINGS_EVENT, {
                  detail: cleanLlm,
                })
              );
            }

            if (s.playerPrefs && typeof s.playerPrefs === 'object') {
              storage.setItem(PLAYER_PREFS_STORAGE_KEY, JSON.stringify(s.playerPrefs));
            }
            if (s.playerPositions && typeof s.playerPositions === 'object') {
              storage.setItem(PLAYER_POSITIONS_STORAGE_KEY, JSON.stringify(s.playerPositions));
            }
            if (s.playerMarkers && typeof s.playerMarkers === 'object') {
              storage.setItem(PLAYER_MARKERS_STORAGE_KEY, JSON.stringify(s.playerMarkers));
            }
            if (s.pixelBlastRecords && typeof s.pixelBlastRecords === 'object') {
              storage.setItem(PIXEL_BLAST_STORAGE_KEY, JSON.stringify(s.pixelBlastRecords));
            }
            if (s.pixelBlastMusic && typeof s.pixelBlastMusic === 'object') {
              storage.setItem(PIXEL_BLAST_MUSIC_STORAGE_KEY, JSON.stringify(s.pixelBlastMusic));
            }
            if (s.pausedDirectSave && typeof s.pausedDirectSave === 'object') {
              storage.setItem(PAUSED_DIRECT_STORAGE_KEY, JSON.stringify(s.pausedDirectSave));
            }
            if (s.pausedArchive && typeof s.pausedArchive === 'object') {
              storage.setItem(PAUSED_ARCHIVE_STORAGE_KEY, JSON.stringify(s.pausedArchive));
            }
          } catch {
            // ignore localStorage mirror errors; runtime remains backed by SQLite
          }
          restorePausedDownloads();
        }

        replaceGalleryMetadataCache(state.galleryMeta);
      }

      if (!hasExplicitTabParam) {
        const targetTab =
          restoredTab ||
          (resolvedWizard.status === 'completed' && resolvedWizard.startingTab !== 'scraper'
            ? resolvedWizard.startingTab
            : null);
        if (targetTab && targetTab !== 'scraper') {
          markTabVisited(targetTab);
          setActiveTab(targetTab);
        }
      }
      sqliteWorkspaceHydratedRef.current = true;
      setThemeHydrated(true);
    }).catch(() => {
      if (!cancelled) {
        sqliteWorkspaceHydratedRef.current = true;
        setThemeHydrated(true);
      }
    });

    const initialPreset = getActiveExportPreset();
    if (initialPreset) {
      setActiveExportPreset(initialPreset);
    }
    const onExportPresetsChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<BatchExportPresetsEventDetail>).detail;
      setActiveExportPreset(detail?.activePreset ?? null);
      if (sqliteWorkspaceHydratedRef.current) {
        scheduleAutoProfileSync();
      }
    };
    const onImageGenUiModeChanged = () => {
      if (sqliteWorkspaceHydratedRef.current) {
        scheduleAutoProfileSync();
      }
    };
    const onGalleryMetaChanged = () => {
      if (sqliteWorkspaceHydratedRef.current) {
        scheduleAutoProfileSync();
      }
    };
    const onLocalProfileApplied = (ev: Event) => {
      const detail = (ev as CustomEvent<AppliedLocalProfileDetail>).detail;
      if (detail?.themeConfig) {
        setThemeConfig(sanitizeStudioThemeConfig(detail.themeConfig));
      }
      if (typeof detail?.sidebarCollapsed === 'boolean') {
        setIsSidebarCollapsed(detail.sidebarCollapsed);
      }
      if (typeof detail?.showCapturePreviews === 'boolean') {
        setShowCapturePreviews(detail.showCapturePreviews);
      }
      if (typeof detail?.relayUrl === 'string') {
        setRelayUrl(detail.relayUrl);
      }
      setActiveExportPreset(getActiveExportPreset());
    };

    window.addEventListener(BATCH_EXPORT_PRESETS_EVENT, onExportPresetsChanged);
    window.addEventListener(IMAGE_GEN_UI_MODE_EVENT, onImageGenUiModeChanged);
    window.addEventListener(GALLERY_META_CHANGED_EVENT, onGalleryMetaChanged);
    window.addEventListener(LOCAL_PROFILE_APPLIED_EVENT, onLocalProfileApplied);

    void fetchCurrentLocalSession();

    // Restore any paused downloads saved from earlier session
    restorePausedDownloads();

    return () => {
      cancelled = true;
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener(BATCH_EXPORT_PRESETS_EVENT, onExportPresetsChanged);
      window.removeEventListener(IMAGE_GEN_UI_MODE_EVENT, onImageGenUiModeChanged);
      window.removeEventListener(GALLERY_META_CHANGED_EVENT, onGalleryMetaChanged);
      window.removeEventListener(LOCAL_PROFILE_APPLIED_EVENT, onLocalProfileApplied);
    };
  }, [markTabVisited, restorePausedDownloads]);

  // Persist Working Tray changes into SQLite so staged images survive close/reload
  useEffect(() => {
    if (!sqliteWorkspaceHydratedRef.current) return;
    if (skipNextTraySaveRef.current) {
      skipNextTraySaveRef.current = false;
      return;
    }
    saveWorkspaceSettingToSqlite(
      SQLITE_KV_KEYS.workingTray,
      sanitizeImagesForSqliteSnapshot(trayImages, 24),
      220
    );
  }, [trayImages]);

  // Persist Capture Studio results, triage flags, and star ratings into SQLite
  useEffect(() => {
    if (!sqliteWorkspaceHydratedRef.current) return;
    if (skipNextCaptureSaveRef.current) {
      skipNextCaptureSaveRef.current = false;
      return;
    }
    const snapshot = sanitizeCaptureSessionSnapshot({
      images,
      pageTitle,
      sourceUrl,
      unshrunkCount,
      activeCaptureMode: activeCaptureMode as PersistableCaptureMode,
      triageMap,
      ratingMap,
      updatedAt: Date.now(),
    });
    if (snapshot) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.captureSession, snapshot, 300);
    }
  }, [images, pageTitle, sourceUrl, unshrunkCount, activeCaptureMode, triageMap, ratingMap]);

  // Persist Instagram max posts preference in SQLite
  useEffect(() => {
    if (!sqliteWorkspaceHydratedRef.current) return;
    if (skipNextIgMaxSaveRef.current) {
      skipNextIgMaxSaveRef.current = false;
      return;
    }
    saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.instagramMaxPosts, instagramMaxPosts, 200);
  }, [instagramMaxPosts]);

  // Sync full theme tokens, typography, radius, density & dark class after SQLite hydration
  useEffect(() => {
    if (!themeHydrated) return;
    const root = document.documentElement;
    if (effectiveTheme.mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.setAttribute('data-fv-theme', themeConfig.themeId);
    root.setAttribute('data-fv-radius', themeConfig.radius);
    root.setAttribute('data-fv-density', themeConfig.density);
    for (const [prop, val] of Object.entries(effectiveTheme.cssVars)) {
      root.style.setProperty(prop, val);
    }
    saveWorkspaceSettingToSqlite('themeConfig', themeConfig);
  }, [themeConfig, effectiveTheme, themeHydrated]);

  // Auto-sync signed-in local account profile after interactive preference changes
  useEffect(() => {
    if (!sqliteWorkspaceHydratedRef.current || !themeHydrated) return;
    if (skipFirstAutoSyncRef.current) {
      skipFirstAutoSyncRef.current = false;
      return;
    }
    scheduleAutoProfileSync();
  }, [themeConfig, isSidebarCollapsed, showCapturePreviews, relayUrl, themeHydrated]);

  const handleToggleCommandPalette = useCallback(() => {
    setHasOpenedCommandPalette(true);
    setIsCommandPaletteOpen((prev) => !prev);
  }, []);

  const handleOpenSmbGallery = useCallback(() => {
    setGalleryRequestedSource('smb');
    handleSelectTab('gallery');
  }, [handleSelectTab]);

  // Global Cmd/Ctrl+K command palette + 1-8 studio switcher shortcuts, 9 Online SMB
  useAppShortcuts({
    onSelectTab: handleSelectTab,
    onOpenSmbGallery: handleOpenSmbGallery,
    onToggleCommandPalette: handleToggleCommandPalette,
  });

  const applyScrapeResponse = useCallback(
    (data: any, fallbackUrl: string, successLabel?: string) => {
      const nextImages: ScrapedImage[] = data.images || [];
      setImages(nextImages);
      setPageTitle(data.pageTitle || fallbackUrl);
      setSourceUrl(data.url || fallbackUrl);
      setUnshrunkCount(data.stats?.unshrunkCount || 0);
      setIsGeoBlocked(Boolean(data.geoBlocked));
      setGeoNotice(data.notice || null);
      setTriageMap({});
      setRatingMap({});
      if (data.sessionExpired || data.loginRequired) {
        setIsInstagramLoginRequired(true);
      }

      if (data.hasMore && (data.nextCursor || data.nextMaxId)) {
        setInstagramContinuation({
          profileUrl: data.url || fallbackUrl,
          userId: data.userId,
          nextCursor: data.nextCursor,
          nextMaxId: data.nextMaxId,
          hasMore: true,
          totalProfilePosts: data.totalProfilePosts,
        });
      } else {
        setInstagramContinuation(null);
      }

      if (nextImages.length > 0 && !data.sessionExpired) {
        const handoffSlice = nextImages.slice(0, 12);
        showToast(
          successLabel ||
            `Successfully extracted ${nextImages.length} images (${data.stats?.unshrunkCount || 0} upgraded to master full-res)!`,
          {
            actions: [
              {
                id: 'handoff-editor',
                label: 'Photo Editor',
                variant: 'primary',
                onClick: () => quickHandoffRef.current.toEditor(handoffSlice),
              },
              {
                id: 'handoff-gif',
                label: 'GIF89a',
                onClick: () => quickHandoffRef.current.toGif(handoffSlice),
              },
              {
                id: 'handoff-ai-edit',
                label: 'AI Edit',
                onClick: () => quickHandoffRef.current.toImageGen(handoffSlice),
              },
            ],
          }
        );
      }
    },
    [showToast]
  );

  const handleScrape = useCallback(
    async (
      url: string,
      customHtml?: string,
      followLinkedPages?: boolean,
      relayOverride?: string,
      igOptions?: { sessionCookie?: string; maxPosts?: number }
    ) => {
      faceScanAbortRef.current?.abort();
      faceScanMapRef.current = {};
      setFaceScanMap({});
      setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
      resetNestedState();
      setIsLoading(true);
      setErrorMessage(null);
      setGeoNotice(null);
      setIsInstagramLoginRequired(false);

      const effectiveRelay = relayOverride !== undefined ? relayOverride : relayUrl;
      const effectiveSession =
        igOptions?.sessionCookie !== undefined ? igOptions.sessionCookie : instagramSession;
      const effectiveMaxPosts =
        igOptions?.maxPosts !== undefined ? igOptions.maxPosts : instagramMaxPosts;

      try {
        const { ok, data, error } = await fetchApiJson('/api/scrape', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url,
            customHtml,
            followLinkedPages: followLinkedPages ?? true,
            relayUrl: effectiveRelay?.trim() || undefined,
            instagramSession: effectiveSession?.trim() || undefined,
            maxPosts: effectiveMaxPosts,
          }),
        });

        if (!ok || !data) {
          if (data?.geoBlocked) setIsGeoBlocked(true);
          if (data?.loginRequired || data?.instagramProfile || /instagram\.com|^@/i.test(url)) {
            setIsInstagramLoginRequired(true);
          }
          throw new Error(data?.error || error || 'Failed to extract images from target webpage.');
        }

        if (
          data.suggestedNestedHub &&
          (data.suggestedNestedCount ?? 0) >= 2 &&
          !customHtml &&
          (followLinkedPages ?? true) &&
          discoverNestedRef.current
        ) {
          setRequestedMode('nested');
          void discoverNestedRef.current(url, {
            sameOriginOnly: true,
            maxGalleries: 30,
            followLinkedPages: true,
            autoScrape: true,
          });
          return;
        }

        applyScrapeResponse(data, url);
      } catch (err: any) {
        setErrorMessage(err.message || 'An unexpected error occurred while scraping.');
      } finally {
        setIsLoading(false);
      }
    },
    [applyScrapeResponse, discoverNestedRef, instagramMaxPosts, instagramSession, relayUrl, resetNestedState]
  );



  const handleChangeThemeConfig = useCallback((next: StudioThemeConfig) => {
    setThemeConfig(next);
  }, []);

  const handleFetchInstagramProfile = async (
    profileUrl: string,
    sessionCookie?: string,
    maxPosts?: number
  ) => {
    faceScanAbortRef.current?.abort();
    faceScanMapRef.current = {};
    setFaceScanMap({});
    setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
    resetNestedState();
    setIsLoading(true);
    setErrorMessage(null);
    setGeoNotice(null);
    setIsInstagramLoginRequired(false);
    setInstagramContinuation(null);

    try {
      const { ok, data, error } = await fetchApiJson('/api/instagram/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileUrl,
          sessionCookie: (sessionCookie ?? instagramSession).trim() || undefined,
          maxPosts: maxPosts ?? instagramMaxPosts,
          relayUrl: relayUrl.trim() || undefined,
        }),
      });

      if (!ok || !data) {
        setIsInstagramLoginRequired(true);
        throw new Error(data?.error || error || 'Failed to fetch Instagram profile photos.');
      }

      const count = (data.images || []).length;
      applyScrapeResponse(data, profileUrl, `Fetched ${count} full-resolution Instagram photos!`);
    } catch (err: any) {
      setErrorMessage(err.message || 'Instagram profile fetch failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoadMoreInstagramPosts = async () => {
    if (!instagramContinuation || isLoadingMorePosts || isLoading) return;
    setIsLoadingMorePosts(true);
    setErrorMessage(null);

    try {
      const { ok, data, error } = await fetchApiJson('/api/instagram/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileUrl: instagramContinuation.profileUrl,
          sessionCookie: instagramSession.trim() || undefined,
          maxPosts: instagramMaxPosts,
          relayUrl: relayUrl.trim() || undefined,
          resumeUserId: instagramContinuation.userId,
          resumeCursor: instagramContinuation.nextCursor,
          resumeMaxId: instagramContinuation.nextMaxId,
        }),
      });

      if (!ok || !data) {
        throw new Error(data?.error || error || 'Could not load next batch of Instagram posts.');
      }

      const incoming: ScrapedImage[] = data.images || [];
      let addedCount = 0;

      setImages((prev) => {
        const seen = new Set(prev.map((img) => img.fullUrl));
        const merged = [...prev];
        for (const item of incoming) {
          if (!seen.has(item.fullUrl)) {
            seen.add(item.fullUrl);
            merged.push({ ...item, id: `ig_${merged.length + 1}` });
            addedCount++;
          }
        }
        setUnshrunkCount(merged.filter((i) => i.isUnshrunk).length);
        return merged;
      });

      if (data.notice) setGeoNotice(data.notice);
      if (data.sessionExpired || data.loginRequired) {
        setIsInstagramLoginRequired(true);
      }

      if (data.hasMore && (data.nextCursor || data.nextMaxId) && addedCount > 0) {
        setInstagramContinuation({
          profileUrl: instagramContinuation.profileUrl,
          userId: data.userId || instagramContinuation.userId,
          nextCursor: data.nextCursor,
          nextMaxId: data.nextMaxId,
          hasMore: true,
          totalProfilePosts: data.totalProfilePosts || instagramContinuation.totalProfilePosts,
        });
      } else {
        setInstagramContinuation(null);
      }

      if (addedCount > 0) {
        showToast(`Loaded ${addedCount} more full-res Instagram photos!`);
      } else {
        showToast('No additional new photos returned for this cursor.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load next Instagram posts.');
    } finally {
      setIsLoadingMorePosts(false);
    }
  };

  const handleDeepResolve = async (image: ScrapedImage) => {
    if (!image.linkedPageUrl) return;
    try {
      const { ok, data, error } = await fetchApiJson('/api/deep-resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          linkedPageUrl: image.linkedPageUrl,
          relayUrl: relayUrl.trim() || undefined,
        }),
      });
      if (ok && data?.url) {
        setImages((prev) =>
          prev.map((img) =>
            img.id === image.id
              ? {
                  ...img,
                  fullUrl: data.url,
                  isUnshrunk: true,
                  unshrinkMethod: data.method,
                  deepScraped: true,
                  width: data.width || img.width,
                  height: data.height || img.height,
                }
              : img
          )
        );
        setSelectedImage((current) =>
          current && current.id === image.id
            ? {
                ...current,
                fullUrl: data.url,
                isUnshrunk: true,
                unshrinkMethod: data.method,
                deepScraped: true,
                width: data.width || current.width,
                height: data.height || current.height,
              }
            : current
        );
        showToast('Successfully resolved master image from linked webpage!');
      } else {
        throw new Error(data?.error || error || 'Failed to extract full resolution');
      }
    } catch (err: any) {
      setErrorMessage(`Deep resolve error: ${err.message}`);
    }
  };

  const handleScanHumanFaces = useCallback(
    async (targetImages: ScrapedImage[]): Promise<boolean> => {
      const currentMap = faceScanMapRef.current;
      const toScan = targetImages.filter(
        (img) =>
          !isBlankOrPlaceholderUrl(img.thumbnailUrl || img.fullUrl) &&
          (!currentMap[img.id] || Boolean(currentMap[img.id]?.error))
      );

      if (toScan.length === 0) {
        const usableCount = targetImages.filter((img) => {
          const entry = currentMap[img.id];
          return entry && !entry.error;
        }).length;
        if (targetImages.length > 0 && usableCount === 0) {
          const msg =
            'No scraped images could be inspected (blank placeholders or unavailable URLs).';
          setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: msg });
          return false;
        }
        return true;
      }

      faceScanAbortRef.current?.abort();
      const abortController = new AbortController();
      faceScanAbortRef.current = abortController;

      setErrorMessage(null);
      setFaceScanStatus({
        isScanning: true,
        scanned: 0,
        total: toScan.length,
        error: null,
      });

      const BATCH_SIZE = 10;
      let scannedSoFar = 0;
      const accumulatedResults: Record<string, FaceScanResult> = { ...currentMap };

      const activeCustomLlm = loadCustomLlmSettings();

      const sendFaceScanChunk = async (
        chunkItems: Array<{ img: ScrapedImage; previewDataUrl?: string }>
      ) => {
        if (usesCustomEndpointLlm(activeCustomLlm.provider)) {
          for (const { img, previewDataUrl } of chunkItems) {
            if (abortController.signal.aborted) return false;
            try {
              const targetUrl =
                previewDataUrl ||
                img.thumbnailUrl ||
                img.fullUrl ||
                img.fallbackUrl ||
                '';
              const dataUrl = await ensureImageDataUrlInBrowser(targetUrl, 512);
              const verdict = await scanHumanFaceWithCustomLlm(activeCustomLlm, {
                id: img.id,
                imageDataUrl: dataUrl,
                signal: abortController.signal,
              });
              accumulatedResults[img.id] = {
                hasHumanFace: verdict.hasHumanFace,
                faceCount: verdict.faceCount,
                confidence: verdict.confidence,
                subjectSummary: verdict.subjectSummary,
                error: verdict.error,
              };
            } catch (scanErr: any) {
              accumulatedResults[img.id] = {
                hasHumanFace: false,
                faceCount: 0,
                confidence: 0,
                subjectSummary: '',
                error: scanErr?.message || 'Failed to inspect image with custom LLM',
              };
            }
          }
          const snapshot = { ...accumulatedResults };
          faceScanMapRef.current = snapshot;
          setFaceScanMap(snapshot);
          return true;
        }

        const { ok, data, error } = await fetchApiJson('/api/ai/human-face-filter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            images: chunkItems.map(({ img, previewDataUrl }) => ({
              id: img.id,
              url: img.fullUrl || img.thumbnailUrl || img.fallbackUrl || '',
              thumbnailUrl: img.thumbnailUrl,
              fallbackUrl: img.fallbackUrl,
              linkedPageUrl: img.linkedPageUrl,
              filename: img.filename,
              referer: img.galleryUrl || sourceUrl || undefined,
              previewDataUrl,
            })),
            referer: sourceUrl || undefined,
            relayUrl: relayUrl.trim() || undefined,
          }),
          signal: abortController.signal,
        });

        if (abortController.signal.aborted) return false;

        if (!ok || !data || !Array.isArray(data.results)) {
          throw new Error(data?.error || error || 'AI face detection failed.');
        }

        for (const row of data.results as Array<FaceScanResult & { id: string }>) {
          if (row && typeof row.id === 'string') {
            accumulatedResults[row.id] = {
              hasHumanFace: Boolean(row.hasHumanFace),
              faceCount: Number(row.faceCount || 0),
              confidence: Number(row.confidence || 0),
              subjectSummary: String(row.subjectSummary || ''),
              error: row.error,
            };
          }
        }
        const snapshot = { ...accumulatedResults };
        faceScanMapRef.current = snapshot;
        setFaceScanMap(snapshot);

        return true;
      };

      try {
        for (let i = 0; i < toScan.length; i += BATCH_SIZE) {
          if (abortController.signal.aborted) return false;
          const chunk = toScan.slice(i, i + BATCH_SIZE);
          const preloadedChunk = await Promise.all(
            chunk.map(async (img) => ({
              img,
              previewDataUrl: await tryCaptureBrowserPreviewDataUrl(img),
            }))
          );
          const continued = await sendFaceScanChunk(preloadedChunk);
          if (!continued || abortController.signal.aborted) return false;

          scannedSoFar += chunk.length;
          setFaceScanStatus({
            isScanning: true,
            scanned: Math.min(scannedSoFar, toScan.length),
            total: toScan.length,
            error: null,
          });
        }

        // Fallback: if any scraped images failed server-side download (hotlink/cookie/IP lock),
        // extract compact previews from already-loaded browser cache/DOM and retry just those items.
        const failedFetchItems = toScan.filter((img) => Boolean(accumulatedResults[img.id]?.error));
        if (failedFetchItems.length > 0 && !abortController.signal.aborted) {
          const browserFallbackEntries = await Promise.all(
            failedFetchItems.map(async (img) => ({
              img,
              previewDataUrl: await tryCaptureBrowserPreviewDataUrl(img),
            }))
          );
          const recoverable = browserFallbackEntries.filter(
            (entry): entry is { img: ScrapedImage; previewDataUrl: string } =>
              Boolean(entry.previewDataUrl)
          );
          for (let i = 0; i < recoverable.length; i += BATCH_SIZE) {
            if (abortController.signal.aborted) return false;
            const retryChunk = recoverable.slice(i, i + BATCH_SIZE);
            await sendFaceScanChunk(retryChunk);
          }
        }

        if (faceScanAbortRef.current === abortController) {
          faceScanAbortRef.current = null;
        }

        const inspectedOkCount = targetImages.filter(
          (img) => accumulatedResults[img.id] && !accumulatedResults[img.id].error
        ).length;
        const fetchErrorCount = targetImages.filter((img) =>
          Boolean(accumulatedResults[img.id]?.error)
        ).length;

        if (inspectedOkCount === 0 && fetchErrorCount > 0) {
          const blockMsg =
            'Could not download the scraped images on the server to run AI face filtering (remote host blocked access or images failed to decode). Try using a Relay URL or Open-Tab Harvester.';
          setFaceScanStatus({
            isScanning: false,
            scanned: toScan.length,
            total: toScan.length,
            error: blockMsg,
          });
          setErrorMessage(blockMsg);
          return false;
        }

        const partialWarning =
          fetchErrorCount > 0
            ? `${fetchErrorCount} scraped image${fetchErrorCount === 1 ? '' : 's'} could not be fetched for AI inspection and ${fetchErrorCount === 1 ? 'was' : 'were'} excluded.`
            : null;

        setFaceScanStatus({
          isScanning: false,
          scanned: toScan.length,
          total: toScan.length,
          error: partialWarning,
        });

        const matchedFaces = targetImages.filter(
          (img) =>
            accumulatedResults[img.id] &&
            !accumulatedResults[img.id].error &&
            accumulatedResults[img.id].hasHumanFace
        ).length;
        const excludedCount = targetImages.filter(
          (img) =>
            accumulatedResults[img.id] &&
            (!accumulatedResults[img.id].hasHumanFace || Boolean(accumulatedResults[img.id].error))
        ).length;
        showToast(
          `AI face filter complete: kept ${matchedFaces} with human faces, excluded ${excludedCount} without faces.`
        );
        return true;
      } catch (err: any) {
        if (abortController.signal.aborted || err?.name === 'AbortError') {
          return false;
        }
        const msg = err?.message || 'AI human-face scan failed.';
        setFaceScanStatus({
          isScanning: false,
          scanned: scannedSoFar,
          total: toScan.length,
          error: msg,
        });
        setErrorMessage(msg);
        return false;
      }
    },
    [relayUrl, showToast, sourceUrl]
  );



  const handleExportProjectZip = async () => {
    setIsExportingZip(true);
    try {
      const response = await fetch('/api/export-full-project');
      if (!response.ok) throw new Error('Failed to create project archive.');

      const blob = await response.blob();
      triggerBlobDownload(blob, 'ultimate_image_processor_codebase.zip');
      showToast('Full codebase exported successfully as ready-to-run ZIP!');
    } catch (err: any) {
      setErrorMessage(`Export failed: ${err.message}`);
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleNavigateLightbox = (direction: number) => {
    if (!selectedImage) return;
    const currentIndex = images.findIndex((img) => img.id === selectedImage.id);
    if (currentIndex === -1) return;

    let nextIndex = currentIndex + direction;
    if (nextIndex < 0) nextIndex = images.length - 1;
    if (nextIndex >= images.length) nextIndex = 0;

    setSelectedImage(images[nextIndex]);
  };

  const handleOpenCommandPalette = useCallback(() => {
    setHasOpenedCommandPalette(true);
    setIsCommandPaletteOpen(true);
  }, []);

  const handleCloseCommandPalette = useCallback(() => {
    setIsCommandPaletteOpen(false);
  }, []);

  const handleOpenAssistant = useCallback(() => {
    setIsAssistantOpen(true);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setThemeConfig((prev) => toggleLightDarkThemeConfig(prev));
  }, []);

  const handleCycleTheme = useCallback(() => {
    setThemeConfig((prev) => {
      const idx = STUDIO_THEME_PRESETS.findIndex((p) => p.id === prev.themeId);
      const nextPreset =
        STUDIO_THEME_PRESETS[(idx + 1) % STUDIO_THEME_PRESETS.length];
      showToast(`Applied "${nextPreset.name}" studio theme.`);
      return { ...prev, themeId: nextPreset.id };
    });
  }, [showToast]);

  const handleToggleCapturePreviews = useCallback((nextValue?: boolean) => {
    setShowCapturePreviews((prev) => {
      const resolved = typeof nextValue === 'boolean' ? nextValue : !prev;
      saveWorkspaceSettingToSqlite('showCapturePreviews', resolved);
      return resolved;
    });
  }, []);

  const handleToggleSidebarCollapse = useCallback(() => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      saveWorkspaceSettingToSqlite('sidebarCollapsed', next);
      return next;
    });
  }, []);

  const handleRelayUrlChange = useCallback((nextRelay: string) => {
    setRelayUrl(nextRelay);
    saveWorkspaceSettingToSqlite('relayUrl', nextRelay);
  }, []);

  const handleOpenSetupWizard = useCallback(() => {
    setIsSetupWizardOpen(true);
  }, []);

  const handleDismissSetupWizard = useCallback((dontShowAgain: boolean) => {
    setIsSetupWizardOpen(false);
    if (dontShowAgain) {
      setSetupWizardState((prev) => {
        const next: SetupWizardState = {
          ...prev,
          status: prev.status === 'completed' ? 'completed' : 'dismissed',
          dontShowAgain: true,
          updatedAt: Date.now(),
        };
        writeSetupWizardState(next);
        saveWorkspaceSettingToSqlite('setupWizard', next);
        return next;
      });
    }
  }, []);

  const handleApplySetupWizard = useCallback(
    (config: SetupWizardConfig) => {
      setThemeConfig(sanitizeStudioThemeConfig(config.themeConfig));

      setIsSidebarCollapsed(config.sidebarCollapsed);
      writeSidebarCollapsedPreference(
        typeof window !== 'undefined' ? window.localStorage : null,
        config.sidebarCollapsed
      );
      saveWorkspaceSettingToSqlite('sidebarCollapsed', config.sidebarCollapsed);

      setShowCapturePreviews(config.showCapturePreviews);
      saveWorkspaceSettingToSqlite('showCapturePreviews', config.showCapturePreviews);

      writeImageGenUiMode(
        typeof window !== 'undefined' ? window.localStorage : null,
        config.imageGenUiMode
      );

      const currentImg = loadImageGenSettings();
      const backendChanged = currentImg.backend !== config.imageGenBackend;
      const endpointDefaults = resolveBackendBaseUrlForWizard(config.imageGenBackend);
      saveImageGenSettings({
        ...currentImg,
        backend: config.imageGenBackend,
        baseUrl: backendChanged ? endpointDefaults.baseUrl : currentImg.baseUrl,
        customEndpointPath: backendChanged
          ? endpointDefaults.customEndpointPath
          : currentImg.customEndpointPath,
        model: config.imageGenModel || (backendChanged ? '' : currentImg.model),
      });

      const currentLlm = loadCustomLlmSettings();
      const providerChanged = currentLlm.provider !== config.llmProvider;
      saveCustomLlmSettings({
        ...currentLlm,
        provider: config.llmProvider,
        baseUrl: providerChanged
          ? resolveLlmBaseUrlForWizard(config.llmProvider)
          : currentLlm.baseUrl,
        model: config.llmModel || currentLlm.model,
      });

      setActiveExportPresetId(config.activeExportPresetId);

      const nextWizardState: SetupWizardState = {
        status: 'completed',
        profileId: config.profileId,
        startingTab: config.startingTab,
        dontShowAgain: config.dontShowAgain,
        updatedAt: Date.now(),
      };
      setSetupWizardState(nextWizardState);
      writeSetupWizardState(nextWizardState);
      saveWorkspaceSettingToSqlite('setupWizard', nextWizardState);

      setIsSetupWizardOpen(false);
      markTabVisited(config.startingTab);
      setActiveTab(config.startingTab);
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.lastActiveTab, config.startingTab, 80);
      const profile = getSetupWizardProfile(config.profileId);
      showToast(`Applied "${profile.name}" setup preferences.`);
    },
    [markTabVisited, showToast]
  );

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
    },
    [handleSelectTab]
  );

  quickHandoffRef.current = {
    toEditor: handleSendToEditor,
    toGif: handleSendToGif,
    toImageGen: handleSendToImageGen,
  };

  const handleOpenSetupDocs = useCallback(() => {
    handleSelectTab('docs');
  }, [handleSelectTab]);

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
    [handleSelectTab]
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
    [handleSelectTab]
  );

  const handleClearGalleryRequestedSource = useCallback(() => {
    setGalleryRequestedSource(null);
  }, []);

  const handleOpenFormatConverter = useCallback(() => {
    setEditorRequestedTool('convert');
    handleSelectTab('editor');
  }, [handleSelectTab]);

  const {
    linkQueueItems,
    taskGalleriesById,
    activeViewedTaskId,
    setActiveViewedTaskId,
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

  const handleClearRequestedMode = useCallback(() => setRequestedMode(null), []);
  const handleOpenLinkQueueMode = useCallback(() => setRequestedMode('links'), []);
  const handleOpenNestedMode = useCallback(() => setRequestedMode('nested'), []);
  const handleOpenInstagramMode = useCallback(() => setRequestedMode('instagram'), []);
  const handleOpenHarvesterMode = useCallback(() => setRequestedMode('harvester'), []);
  const handleCloseLightbox = useCallback(() => setSelectedImage(null), []);
  const handleCloseChecksumModal = useCallback(() => setChecksumModalState(null), []);

  const firstSamplePreset = SAMPLE_PRESETS[0];

  const handleRunNatureSample = useCallback(() => {
    if (firstSamplePreset) {
      void handleScrape(firstSamplePreset.url, firstSamplePreset.html, true, relayUrl);
    }
  }, [firstSamplePreset, handleScrape, relayUrl]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex text-[var(--fv-ink)] font-sans transition-colors duration-200">
        {/* Left Studio Navigation Rail (Desktop/Tablet) */}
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

        {/* Mobile / Compact Tablet Grouped Studio Drawer */}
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

        {/* Right Fluid Workspace Column */}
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

          <main className="fv-main-workspace flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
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

            {/* Studio Tab Panels — preserve visited state in memory while lazy-loading secondary studio chunks */}
            <div className="space-y-6">
              <div
                id="tabpanel-scraper"
                role="tabpanel"
                hidden={activeTab !== 'scraper'}
                className={activeTab === 'scraper' ? 'space-y-6 animate-panel-enter' : 'hidden'}
              >
                <ScraperControls
                  onScrape={handleScrape}
                  onDiscoverNestedGalleries={handleDiscoverNestedGalleries}
                  onFetchInstagramProfile={handleFetchInstagramProfile}
                  isLoading={isLoading}
                  isDiscoveringNested={isDiscoveringNested}
                  isCrawlingNested={nestedCrawlProgress.isCrawling}
                  currentUrl={sourceUrl}
                  relayUrl={relayUrl}
                  onRelayUrlChange={handleRelayUrlChange}
                  geoBlocked={isGeoBlocked}
                  instagramSession={instagramSession}
                  onInstagramSessionChange={setInstagramSession}
                  instagramMaxPosts={instagramMaxPosts}
                  onInstagramMaxPostsChange={setInstagramMaxPosts}
                  instagramLoginRequired={isInstagramLoginRequired}
                  requestedMode={requestedMode}
                  onModeHandled={handleClearRequestedMode}
                  onModeChange={setActiveCaptureMode}
                  onAddLinksToQueue={handleAddLinksToQueue}
                  onLoadSampleLinks={handleLoadSampleLinks}
                  linkQueueCount={linkQueueItems.length}
                  compactHeader={images.length > 0 || Boolean(nestedDiscovery)}
                  onSelectTab={handleSelectTab}
                  showPreviews={showCapturePreviews}
                  onToggleShowPreviews={handleToggleCapturePreviews}
                />

                {(activeCaptureMode === 'links' || linkQueueItems.length > 0) && (
                  <LinkQueuePanel
                    items={linkQueueItems}
                    taskGalleriesById={taskGalleriesById}
                    activeViewedTaskId={activeViewedTaskId}
                    isRunning={isLinkQueueRunning}
                    isPaused={isLinkQueuePaused}
                    activeItemId={activeLinkQueueItemId}
                    taskActionMode={linkQueueActionMode}
                    onTaskActionModeChange={setLinkQueueActionMode}
                    followLinkedPages={linkQueueFollowLinkedPages}
                    onFollowLinkedPagesChange={setLinkQueueFollowLinkedPages}
                    delayMs={linkQueueDelayMs}
                    onDelayMsChange={setLinkQueueDelayMs}
                    supportsFolderPicker={linkQueueSupportsFolderPicker}
                    saveFolderName={linkQueueSaveDirHandle?.name || null}
                    onPickSaveFolder={handlePickLinkQueueFolder}
                    onClearSaveFolder={handleClearLinkQueueFolder}
                    onStartAll={handleStartLinkQueueAll}
                    onRunNextOne={handleDownloadNextQueuedLink}
                    onRunSingleTask={handleDownloadSingleQueuedLink}
                    onViewTaskGallery={handleViewSingleTaskGallery}
                    onViewCombinedGallery={handleViewCombinedTaskGalleries}
                    onDownloadTaskZip={handleDownloadSingleTaskZip}
                    onPause={handlePauseLinkQueue}
                    onResume={handleResumeLinkQueue}
                    onStop={handleStopLinkQueue}
                    onRetryFailed={handleRetryFailedLinkQueue}
                    onResetAll={handleResetAllLinkQueue}
                    onClearDone={handleClearDoneLinkQueue}
                    onClearAll={handleClearAllLinkQueue}
                    onExportLinks={handleExportLinkQueue}
                    onRemoveItem={handleRemoveLinkQueueItem}
                    onMoveItem={handleMoveLinkQueueItem}
                    onRenameItem={handleRenameLinkQueueItem}
                    onLoadSamples={handleLoadSampleLinks}
                  />
                )}

                {nestedDiscovery && nestedDiscovery.galleries.length > 0 && (
                  <NestedGalleryQueue
                    parentUrl={nestedDiscovery.parentUrl}
                    parentTitle={nestedDiscovery.parentTitle}
                    galleries={nestedDiscovery.galleries}
                    selectedIds={selectedNestedIds}
                    onToggleSelect={handleToggleNestedSelect}
                    onSelectAll={handleSelectAllNested}
                    onScrapeSelected={handleScrapeSelectedNested}
                    onCancelCrawl={handleCancelNestedCrawl}
                    onClear={handleClearNestedQueue}
                    crawlProgress={nestedCrawlProgress}
                  />
                )}

                {/* Loading Skeleton Grid matching contact-sheet cards */}
                {(isLoading || isDiscoveringNested) &&
                  !nestedCrawlProgress.isCrawling &&
                  images.length === 0 && (
                    <div
                      aria-label="Extracting images"
                      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5"
                    >
                      {Array.from({ length: 8 }).map((_, idx) => (
                        <div
                          key={idx}
                          className="fv-surface rounded-xl overflow-hidden animate-pulse"
                        >
                          <div className="aspect-[4/3] bg-[#EEEEEC] dark:bg-[#18181D]" />
                          <div className="p-3.5 space-y-2.5">
                            <div className="h-3.5 w-3/4 bg-[#EEEEEC] dark:bg-[#18181D] rounded" />
                            <div className="h-3 w-1/2 bg-[#F6F6F4] dark:bg-[#141418] rounded" />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                {/* Asymmetric Bento Studio Hub — visible before first extraction or discovery */}
                {!isLoading &&
                  !isDiscoveringNested &&
                  !nestedCrawlProgress.isCrawling &&
                  !nestedDiscovery &&
                  activeCaptureMode !== 'links' &&
                  linkQueueItems.length === 0 &&
                  images.length === 0 && (
                    <BentoShowcase
                      onSelectTab={handleSelectTab}
                      onOpenAssistant={handleOpenAssistant}
                      onRunNatureSample={firstSamplePreset ? handleRunNatureSample : undefined}
                      onOpenInstagramMode={handleOpenInstagramMode}
                      onOpenHarvesterMode={handleOpenHarvesterMode}
                    />
                  )}

                {images.length > 0 && (
                  <GalleryView
                    images={images}
                    pageTitle={pageTitle}
                    sourceUrl={sourceUrl}
                    unshrunkCount={unshrunkCount}
                    nestedGalleries={nestedSummaries}
                    onSelectImage={setSelectedImage}
                    onBatchDownloadZip={handleBatchDownloadZip}
                    onDownloadIndividually={handleDownloadIndividually}
                    isDownloadingZip={isDownloadingZip}
                    isDirectSaving={Boolean(progressiveState?.isRunning)}
                    downloadProgress={downloadProgress}
                    archiveProgress={archiveProgress}
                    onPauseArchiveDownload={handlePauseArchiveDownload}
                    onResumeArchiveDownload={handleResumeArchiveDownload}
                    onCancelArchiveDownload={handleCancelArchiveDownload}
                    onDismissArchiveDownload={handleDismissArchiveDownload}
                    onRetryMissingArchive={handleRetryMissingArchive}
                    faceScanMap={faceScanMap}
                    faceScanStatus={faceScanStatus}
                    onScanHumanFaces={handleScanHumanFaces}
                    hasMorePosts={Boolean(instagramContinuation?.hasMore)}
                    isLoadingMorePosts={isLoadingMorePosts}
                    onLoadMorePosts={handleLoadMoreInstagramPosts}
                    totalProfilePosts={instagramContinuation?.totalProfilePosts}
                    onSendToImageEditor={handleSendToEditor}
                    onSendToGifMaker={handleSendToGif}
                    onSendToHumanClassifier={handleSendToClassifier}
                    onSendToGemmaCaptioner={handleSendToVision}
                    onSendToImageGen={handleSendToImageGen}
                    onSendToPixelBlast={handleSendToPixelBlast}
                    onStageInTray={handleStageInTray}
                    onOpenChecksumVerifier={handleOpenGalleryChecksumVerifier}
                    showPreviews={showCapturePreviews}
                    onToggleShowPreviews={handleToggleCapturePreviews}
                    triageMap={triageMap}
                    ratingMap={ratingMap}
                    onSetTriage={handleSetTriage}
                    onSetRating={handleSetRating}
                  />
                )}
              </div>

              {/* Tab 2: Unified Gallery (Local Folders + Online SMB + Media Player) */}
              <div
                id="tabpanel-gallery"
                role="tabpanel"
                hidden={activeTab !== 'gallery'}
                className={activeTab === 'gallery' ? 'block animate-panel-enter' : 'hidden'}
              >
                {visitedTabs.has('gallery') && (
                  <UnifiedGalleryStudio
                    requestedSource={galleryRequestedSource}
                    onClearRequestedSource={handleClearGalleryRequestedSource}
                    onNotify={showToast}
                    onSendToImageEditor={handleSendToEditor}
                    onSendToGifMaker={handleSendToGif}
                    onSendToHumanClassifier={handleSendToClassifier}
                    onSendToGemmaCaptioner={handleSendToVision}
                    onSendToImageGen={handleSendToImageGen}
                    onSendToPixelBlast={handleSendToPixelBlast}
                    onStageInTray={handleStageInTray}
                  />
                )}
              </div>

              {/* Tab 3: Unified Photo Editor (Rotate, Paint, Text, Stickers, Crop & Filters) */}
              <div
                id="tabpanel-editor"
                role="tabpanel"
                hidden={activeTab !== 'editor'}
                className={activeTab === 'editor' ? 'block animate-panel-enter' : 'hidden'}
              >
                {visitedTabs.has('editor') && (
                  <UnifiedPhotoEditor
                    seededScrapedImages={editorSeedImages}
                    seededSourceUrl={sourceUrl}
                    requestedTool={editorRequestedTool}
                    onClearRequestedTool={handleClearEditorRequestedTool}
                    onClearSeeded={handleClearEditorSeed}
                    onNotify={showToast}
                    onStageInTray={handleStageEditedInTray}
                  />
                )}
              </div>

              {/* Tab 4: Animated GIF Maker Studio */}
              <div
                id="tabpanel-gif"
                role="tabpanel"
                hidden={activeTab !== 'gif'}
                className={activeTab === 'gif' ? 'block animate-panel-enter' : 'hidden'}
              >
                {visitedTabs.has('gif') && (
                  <GifMakerStudio
                    seededScrapedImages={gifSeedImages}
                    seededSourceUrl={sourceUrl}
                    onClearSeeded={handleClearGifSeed}
                    onNotify={showToast}
                  />
                )}
              </div>

              {/* Tab 5: AI Human Identity Classifier */}
              <div
                id="tabpanel-classifier"
                role="tabpanel"
                hidden={activeTab !== 'classifier'}
                className={activeTab === 'classifier' ? 'block animate-panel-enter' : 'hidden'}
              >
                {visitedTabs.has('classifier') && (
                  <HumanClassifierStudio
                    seededScrapedImages={classifierSeedImages}
                    seededSourceUrl={sourceUrl}
                    onClearSeeded={handleClearClassifierSeed}
                    onNotify={showToast}
                  />
                )}
              </div>

              {/* Tab 6: Local AI Image Generation Studio */}
              <div
                id="tabpanel-generate"
                role="tabpanel"
                hidden={activeTab !== 'generate'}
                className={activeTab === 'generate' ? 'block animate-panel-enter' : 'hidden'}
              >
                {visitedTabs.has('generate') && (
                  <ImageGenStudio
                    seededInitImage={imageGenSeedImage}
                    onClearSeededInit={handleClearImageGenSeed}
                    seededBatchImages={imageGenBatchSeeds}
                    onClearSeededBatch={handleClearImageGenBatchSeeds}
                    pendingPromptDraft={pendingImageGenDraft}
                    onClearPendingPromptDraft={handleClearPendingImageGenDraft}
                    onOpenChatForPrompt={handleOpenChatForPrompt}
                    onNotify={showToast}
                    onSendToImageEditor={handleSendToEditor}
                    onSendToGifMaker={handleSendToGif}
                    onSendToGemmaCaptioner={handleSendToVision}
                    onStageInTray={handleStageInTray}
                    onOpenSetupDocs={handleOpenSetupDocs}
                  />
                )}
              </div>

              {/* Pixel Blast Arcade Studio */}
              <div
                id="tabpanel-pixelblast"
                role="tabpanel"
                hidden={activeTab !== 'pixelblast'}
                className={activeTab === 'pixelblast' ? 'block animate-panel-enter' : 'hidden'}
              >
                {visitedTabs.has('pixelblast') && (
                  <PixelBlastStudio
                    extractedImages={images}
                    trayImages={trayImages}
                    incomingImage={pixelBlastIncoming}
                    onSendToImageEditor={handleSendToEditor}
                    onSendToGifMaker={handleSendToGif}
                    onSendToImageGen={handleSendToImageGen}
                    onStageInTray={handleStageInTray}
                    onNotify={showToast}
                  />
                )}
              </div>

              {/* Tab 7: Setup & Runtime Documentation */}
              <div
                id="tabpanel-docs"
                role="tabpanel"
                hidden={activeTab !== 'docs'}
                className={activeTab === 'docs' ? 'block animate-panel-enter' : 'hidden'}
              >
                {visitedTabs.has('docs') && <DeploymentDocs />}
              </div>

              {/* Tab 9: Unified Settings & Configuration */}
              <div
                id="tabpanel-settings"
                role="tabpanel"
                hidden={activeTab !== 'settings'}
                className={activeTab === 'settings' ? 'block animate-panel-enter' : 'hidden'}
              >
                {visitedTabs.has('settings') && (
                  <SettingsStudio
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
                    requestedSectionTarget={requestedSettingsSection}
                    onNotify={showToast}
                  />
                )}
              </div>
            </div>
          </main>

          {selectedImage && (
            <LightboxModal
              image={selectedImage}
              images={images}
              sourcePageUrl={sourceUrl}
              triageFlag={triageMap[selectedImage.id] || null}
              starRating={ratingMap[selectedImage.id] || 0}
              onSetTriage={(id, flag) => handleSetTriage([id], flag)}
              onSetRating={(id, stars) => handleSetRating([id], stars)}
              onClose={handleCloseLightbox}
              onNavigate={handleNavigateLightbox}
              onDeepResolve={handleDeepResolve}
              onSendToPixelBlast={(img) => handleSendToPixelBlast(img, 'Capture Studio')}
            />
          )}

          {checksumModalState?.isOpen && (
            <ChecksumVerifierModal
              isOpen={checksumModalState.isOpen}
              onClose={handleCloseChecksumModal}
              images={checksumModalState.images}
              pageTitle={pageTitle}
              sourceUrl={sourceUrl}
              relayUrl={relayUrl}
              initialEntries={checksumModalState.initialEntries}
              archiveMeta={checksumModalState.archiveMeta}
              initialTab={checksumModalState.initialTab}
              onDownloadMissing={handleDownloadMissingFromChecksum}
              onNotify={showToast}
            />
          )}

          {(hasOpenedCommandPalette || isCommandPaletteOpen) && (
            <CommandPalette
              isOpen={isCommandPaletteOpen}
              onClose={handleCloseCommandPalette}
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
            />
          )}

          {isSetupWizardOpen && (
            <SetupWizardModal
              isOpen={isSetupWizardOpen}
              initialProfileId={setupWizardState.profileId}
              initialStartingTab={setupWizardState.startingTab}
              currentThemeConfig={themeConfig}
              currentSidebarCollapsed={isSidebarCollapsed}
              currentShowCapturePreviews={showCapturePreviews}
              onPreviewThemeConfig={handleChangeThemeConfig}
              onApply={handleApplySetupWizard}
              onDismiss={handleDismissSetupWizard}
            />
          )}

          <NotificationDock
            notifications={notifications}
            onDismissNotification={handleDismissNotification}
            onClearAllNotifications={handleClearAllNotifications}
            archiveProgress={archiveProgress}
            onPauseArchiveDownload={handlePauseArchiveDownload}
            onResumeArchiveDownload={handleResumeArchiveDownload}
            onCancelArchiveDownload={handleCancelArchiveDownload}
            onDismissArchiveDownload={handleDismissArchiveDownload}
            onRetryMissingArchive={handleRetryMissingArchive}
            onDownloadArchiveChecksum={handleDownloadArchiveChecksum}
            onOpenArchiveChecksumVerifier={handleOpenArchiveChecksumVerifier}
            progressiveState={progressiveState}
            progressiveModeLabel={progressiveModeLabel}
            onPauseDirectSave={handlePauseDirectSave}
            onResumeDirectSave={handleResumeDirectSave}
            onCancelDirectSave={handleCancelDirectSave}
            onRetryFailedDirectSave={handleRetryFailedDirectSave}
            onDownloadDirectChecksum={handleDownloadDirectChecksum}
            onOpenDirectChecksumVerifier={handleOpenDirectChecksumVerifier}
            onDismissDirectSave={handleDismissDirectSave}
          />

          <FloatingAssistant
            isOpen={isAssistantOpen}
            onOpenChange={setIsAssistantOpen}
            activeTab={activeTab}
            extractedCount={images.length}
            trayCount={trayImages.length}
            seededImages={gemmaSeedImages}
            onClearSeeded={handleClearGemmaSeed}
            seededChatPrompt={seededChatPrompt}
            onClearSeededChatPrompt={handleClearSeededChatPrompt}
            onSendPromptToImageGen={handleSendPromptDraftToGen}
            onNavigateToStudio={handleNavigateFromAssistant}
            onExecuteAppAction={handleExecuteAssistantAction}
            onRouteArtifact={handleRouteAssistantArtifact}
            onNotify={showToast}
          />

          <footer className="mt-auto border-t border-[#E2E2DF] dark:border-white/[0.07] py-4 px-4 sm:px-6 lg:px-8 bg-[#F6F6F4]/80 dark:bg-[#09090B]/80 backdrop-blur-md transition-colors">
            <div className="max-w-[1440px] mx-auto sm:pr-16 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64646D] dark:text-[#8E909C]">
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
