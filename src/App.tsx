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
} from './utils/studioThemes';
import {
  createVirtualAlbum,
  fetchWorkspaceStateFromSqlite,
  saveWorkspaceSettingToSqlite,
  searchWorkspaceSqlite,
} from './utils/workspaceSqliteClient';
import { classifyResolution } from './utils/scraperLogic';
import type {
  AssistantTaskAction,
  AssistantTaskArtifactPreview,
} from './utils/assistantTaskRunner';
import type {
  AssistantActionExecutionContext,
  AssistantActionExecutionOutcome,
} from './components/FloatingAssistant';
import { replaceGalleryMetadataCache } from './utils/galleryMetadataStore';
import { Header, WorkspaceTabId } from './components/Header';
import { StudioSidebar } from './components/StudioSidebar';
import { BentoShowcase } from './components/BentoShowcase';
import {
  ScraperControls,
  ExtractorMode,
  NestedDiscoverOptions,
} from './components/ScraperControls';
import {
  NestedGalleryQueue,
  NestedCrawlProgressState,
} from './components/NestedGalleryQueue';
import { LinkQueuePanel } from './components/LinkQueuePanel';
import {
  SAMPLE_GALLERY_TASK_LINKS,
  appendLinksToQueue,
  clearCompletedLinks,
  formatLinkQueueAsText,
  loadPersistedLinkQueue,
  moveLinkInQueue,
  parseLinkListInput,
  removeLinkFromQueue,
  resetAllLinks,
  resetFailedLinks,
  runSequentialLinkQueue,
  savePersistedLinkQueue,
  updateLinkFilename,
  type LinkQueueItem,
  type LinkTaskActionMode,
  type TaskProgressUpdate,
} from './utils/linkQueueLogic';
import { GalleryView } from './components/GalleryView';
import { WorkingTrayBar } from './components/WorkingTrayBar';
import {
  ScrapedImage,
  FaceScanResult,
  isBlankOrPlaceholderUrl,
} from './utils/scraperLogic';
import {
  DiscoveredGallery,
  NestedGallerySummary,
  NestedGalleryRunInput,
  mergeNestedGalleryResults,
} from './utils/nestedGalleryLogic';
import { SAMPLE_PRESETS } from './utils/samplePages';
import {
  ArchiveFormat,
  triggerBlobDownload,
  triggerTextDownload,
} from './utils/downloader';
import {
  downloadCompressedArchiveWithProgress,
  formatArchiveStatusLine,
  cleanupStagedArchiveToken,
  ArchiveDownloadProgress,
  ResumableArchiveState,
} from './utils/archiveDownloader';
import {
  runProgressiveDownloads,
  ProgressiveDownloadProgress,
  DownloadItemInput,
} from './utils/progressiveDownloader';
import {
  buildChecksumManifestFilename,
  computeSha256Hex,
  formatArchiveSidecarSha256Text,
  formatSha256SumsText,
  type ChecksumEntry,
} from './utils/checksumUtils';
import type { ArchiveChecksumMeta } from './components/ChecksumVerifierModal';
import { NotificationDock } from './components/NotificationDock';
import {
  clearNotificationsByVariant,
  dismissNotification,
  enqueueNotification,
  type NotificationInput,
  type NotificationItem,
} from './utils/notificationLogic';
import { fetchApiJson } from './utils/safeFetchJson';
import { tryCaptureBrowserPreviewDataUrl } from './utils/clientImageCache';
import {
  loadCustomLlmSettings,
  usesCustomEndpointLlm,
} from './utils/customLlmConfig';
import {
  ensureImageDataUrlInBrowser,
  scanHumanFaceWithCustomLlm,
} from './utils/customLlmClient';
import {
  BATCH_EXPORT_PRESETS_EVENT,
  BatchExportPreset,
  BatchExportPresetsEventDetail,
  getActiveExportPreset,
} from './utils/batchExportPresets';
import { buildOutputFilename } from './utils/imageTransformLogic';
import {
  resolveWorkspaceTabFromUrlParam,
  type UnifiedEditorTool,
} from './utils/unifiedEditorLogic';
import type { ImageGenPromptDraft } from './utils/promptArchitectLogic';
import {
  clearPausedArchiveStorage,
  clearPausedDirectSaveStorage,
  mergeWorkingTrayItems,
  readPausedArchiveFromStorage,
  readPausedDirectSaveFromStorage,
  writePausedArchiveToStorage,
  writePausedDirectSaveToStorage,
} from './utils/workspaceTransferHelpers';
import type { RatingMap, TriageFlag, TriageMap } from './utils/galleryTriageLogic';

const StudioChunkLoadingFallback = () => (
  <div className="fv-surface rounded-2xl p-6 min-h-[340px] flex items-center justify-center">
    <div className="flex items-center gap-2.5 text-xs font-mono text-[#71717A] dark:text-[#A1A1AA]">
      <span className="w-2 h-2 rounded-full bg-[#2F6BFF] animate-pulse" />
      <span>Loading studio workspace...</span>
    </div>
  </div>
);

const studioLoaders = {
  gallery: () => import('./components/UnifiedGalleryStudio'),
  editor: () => import('./components/UnifiedPhotoEditor'),
  gif: () => import('./components/GifMakerStudio'),
  classifier: () => import('./components/HumanClassifierStudio'),
  generate: () => import('./components/ImageGenStudio'),
  docs: () => import('./components/DeploymentDocs'),
  settings: () => import('./components/SettingsStudio'),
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
const DeploymentDocs = dynamic(
  () => studioLoaders.docs().then((m) => m.DeploymentDocs),
  { ssr: false, loading: StudioChunkLoadingFallback }
);
const SettingsStudio = dynamic(
  () => studioLoaders.settings().then((m) => m.SettingsStudio),
  { ssr: false, loading: StudioChunkLoadingFallback }
);
const LightboxModal = dynamic(
  () => import('./components/LightboxModal').then((m) => m.LightboxModal),
  { ssr: false }
);
const CommandPalette = dynamic(
  () => import('./components/CommandPalette').then((m) => m.CommandPalette),
  { ssr: false }
);
const ChecksumVerifierModal = dynamic(
  () => import('./components/ChecksumVerifierModal').then((m) => m.ChecksumVerifierModal),
  { ssr: false }
);
const FloatingAssistant = dynamic(
  () => import('./components/FloatingAssistant').then((m) => m.FloatingAssistant),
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
  const handleClearEditorRequestedTool = useCallback(() => setEditorRequestedTool(null), []);
  const [gifSeedImages, setGifSeedImages] = useState<ScrapedImage[]>([]);
  const [classifierSeedImages, setClassifierSeedImages] = useState<ScrapedImage[]>([]);
  const [gemmaSeedImages, setGemmaSeedImages] = useState<ScrapedImage[]>([]);
  const [isAssistantOpen, setIsAssistantOpen] = useState<boolean>(false);
  const [imageGenSeedImage, setImageGenSeedImage] = useState<ScrapedImage | null>(null);
  const handleClearImageGenSeed = useCallback(() => setImageGenSeedImage(null), []);
  const [imageGenBatchSeeds, setImageGenBatchSeeds] = useState<ScrapedImage[]>([]);
  const handleClearImageGenBatchSeeds = useCallback(() => setImageGenBatchSeeds([]), []);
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
  const [isDownloadingZip, setIsDownloadingZip] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<string | null>(null);
  const [archiveProgress, setArchiveProgress] = useState<ArchiveDownloadProgress | null>(null);
  const [activeExportPreset, setActiveExportPreset] = useState<BatchExportPreset | null>(null);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [relayUrl, setRelayUrl] = useState<string>('');
  const [isGeoBlocked, setIsGeoBlocked] = useState<boolean>(false);
  const [instagramSession, setInstagramSession] = useState<string>('');
  const [instagramMaxPosts, setInstagramMaxPosts] = useState<number>(200);
  const [isInstagramLoginRequired, setIsInstagramLoginRequired] = useState<boolean>(false);
  const [requestedMode, setRequestedMode] = useState<ExtractorMode | null>(null);
  const [activeCaptureMode, setActiveCaptureMode] = useState<ExtractorMode>('url');
  const [linkQueueItems, setLinkQueueItems] = useState<LinkQueueItem[]>([]);
  const [taskGalleriesById, setTaskGalleriesById] = useState<Record<string, ScrapedImage[]>>({});
  const [activeViewedTaskId, setActiveViewedTaskId] = useState<string | null>(null);
  const [linkQueueHydrated, setLinkQueueHydrated] = useState<boolean>(false);
  const [linkQueueActionMode, setLinkQueueActionMode] =
    useState<LinkTaskActionMode>('extract-zip');
  const [linkQueueFollowLinkedPages, setLinkQueueFollowLinkedPages] = useState<boolean>(true);
  const [linkQueueDelayMs, setLinkQueueDelayMs] = useState<number>(500);
  const [isLinkQueueRunning, setIsLinkQueueRunning] = useState<boolean>(false);
  const [isLinkQueuePaused, setIsLinkQueuePaused] = useState<boolean>(false);
  const [activeLinkQueueItemId, setActiveLinkQueueItemId] = useState<string | null>(null);
  const [linkQueueSaveDirHandle, setLinkQueueSaveDirHandle] = useState<any>(null);
  const [linkQueueSupportsFolderPicker, setLinkQueueSupportsFolderPicker] = useState<boolean>(false);
  const linkQueueAbortRef = useRef<AbortController | null>(null);
  const linkQueuePauseRef = useRef<boolean>(false);
  const linkQueueItemsRef = useRef<LinkQueueItem[]>([]);
  const taskGalleriesRef = useRef<Record<string, ScrapedImage[]>>({});
  const [nestedDiscovery, setNestedDiscovery] = useState<{
    parentUrl: string;
    parentTitle: string;
    galleries: DiscoveredGallery[];
    followLinkedPages: boolean;
  } | null>(null);
  const [selectedNestedIds, setSelectedNestedIds] = useState<Set<string>>(new Set());
  const [isDiscoveringNested, setIsDiscoveringNested] = useState<boolean>(false);
  const [nestedCrawlProgress, setNestedCrawlProgress] = useState<NestedCrawlProgressState>({
    isCrawling: false,
    completedCount: 0,
    totalCount: 0,
    extractedImagesCount: 0,
    statusById: {},
  });
  const [nestedSummaries, setNestedSummaries] = useState<NestedGallerySummary[]>([]);
  const [instagramContinuation, setInstagramContinuation] = useState<{
    profileUrl: string;
    userId?: string;
    nextCursor?: string;
    nextMaxId?: string;
    hasMore: boolean;
    totalProfilePosts?: number;
  } | null>(null);
  const [isLoadingMorePosts, setIsLoadingMorePosts] = useState<boolean>(false);
  const [progressiveState, setProgressiveState] = useState<ProgressiveDownloadProgress | null>(null);
  const [progressiveModeLabel, setProgressiveModeLabel] = useState<string>('Progressive Direct Save');
  const [faceScanMap, setFaceScanMap] = useState<Record<string, FaceScanResult>>({});
  const [faceScanStatus, setFaceScanStatus] = useState<{
    isScanning: boolean;
    scanned: number;
    total: number;
    error: string | null;
  }>({ isScanning: false, scanned: 0, total: 0, error: null });
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [checksumModalState, setChecksumModalState] = useState<{
    isOpen: boolean;
    images: ScrapedImage[];
    initialEntries?: ChecksumEntry[];
    archiveMeta?: ArchiveChecksumMeta | null;
    initialTab: 'manifest' | 'verify';
  } | null>(null);
  const [showCapturePreviews, setShowCapturePreviews] = useState<boolean>(true);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [triageMap, setTriageMap] = useState<TriageMap>({});
  const [ratingMap, setRatingMap] = useState<RatingMap>({});

  const directSaveAbortRef = useRef<AbortController | null>(null);
  const archiveAbortRef = useRef<AbortController | null>(null);
  const faceScanAbortRef = useRef<AbortController | null>(null);
  const faceScanMapRef = useRef<Record<string, FaceScanResult>>({});
  const lastDirectSaveImagesRef = useRef<ScrapedImage[]>([]);
  const lastArchiveImagesRef = useRef<ScrapedImage[]>([]);
  const pausedDirectContextRef = useRef<{
    images: ScrapedImage[];
    sourceUrl: string;
    relayUrl: string;
    directoryHandle?: any;
    modeLabel: string;
  } | null>(null);
  const pausedArchiveResumeRef = useRef<ResumableArchiveState | null>(null);
  const pausedArchiveContextRef = useRef<{
    images: ScrapedImage[];
    pageTitle: string;
    sourceUrl: string;
    relayUrl: string;
    format: ArchiveFormat;
  } | null>(null);
  const nestedAbortRef = useRef<AbortController | null>(null);
  const discoverNestedRef = useRef<
    ((url: string, options: NestedDiscoverOptions) => Promise<void>) | null
  >(null);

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

  const clearPersistedDirectPause = useCallback(() => {
    clearPausedDirectSaveStorage(typeof window !== 'undefined' ? window.localStorage : null);
  }, []);

  const persistDirectPause = useCallback(
    (
      progress: ProgressiveDownloadProgress,
      targetImages: ScrapedImage[],
      srcUrl: string,
      rUrl: string,
      modeLabel: string
    ) => {
      writePausedDirectSaveToStorage(
        typeof window !== 'undefined' ? window.localStorage : null,
        progress,
        {
          images: targetImages,
          sourceUrl: srcUrl,
          relayUrl: rUrl,
          modeLabel,
        }
      );
    },
    []
  );

  const clearPersistedArchivePause = useCallback(() => {
    clearPausedArchiveStorage(typeof window !== 'undefined' ? window.localStorage : null);
  }, []);

  const persistArchivePause = useCallback(
    (
      snapshot: ResumableArchiveState,
      ctx: {
        images: ScrapedImage[];
        pageTitle: string;
        sourceUrl: string;
        relayUrl: string;
        format: ArchiveFormat;
      }
    ) => {
      writePausedArchiveToStorage(
        typeof window !== 'undefined' ? window.localStorage : null,
        snapshot,
        ctx
      );
    },
    []
  );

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
      archiveAbortRef.current?.abort();
      directSaveAbortRef.current?.abort();
      faceScanAbortRef.current?.abort();
    };
  }, []);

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

    let cancelled = false;
    void fetchWorkspaceStateFromSqlite().then((state) => {
      if (cancelled) return;
      if (state) {
        const s = state.settings;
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
        replaceGalleryMetadataCache(state.galleryMeta);
      }
      setThemeHydrated(true);
    }).catch(() => {
      if (!cancelled) setThemeHydrated(true);
    });

    const initialPreset = getActiveExportPreset();
    if (initialPreset) {
      setActiveExportPreset(initialPreset);
    }
    const onExportPresetsChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<BatchExportPresetsEventDetail>).detail;
      setActiveExportPreset(detail?.activePreset ?? null);
    };
    window.addEventListener(BATCH_EXPORT_PRESETS_EVENT, onExportPresetsChanged);

    // Restore any paused downloads saved from earlier session
    const restoredDirect = readPausedDirectSaveFromStorage(window.localStorage);
    if (restoredDirect) {
      lastDirectSaveImagesRef.current = restoredDirect.context.images;
      pausedDirectContextRef.current = restoredDirect.context;
      setProgressiveModeLabel(restoredDirect.context.modeLabel);
      setProgressiveState(restoredDirect.progress);
    }

    const restoredArchive = readPausedArchiveFromStorage(window.localStorage);
    if (restoredArchive) {
      const snap = restoredArchive.resumeState;
      pausedArchiveResumeRef.current = snap;
      pausedArchiveContextRef.current = restoredArchive.context;
      setArchiveProgress({
        format: 'zip',
        filename: snap.filename,
        stage: 'paused',
        percent: snap.percent || 0,
        fetchedImages: snap.fetchedImages || 0,
        validImages: snap.validImages || 0,
        totalImages: snap.totalImages,
        bytesLoaded: 0,
        bytesTotal: snap.totalBytes,
        isRunning: false,
        isPaused: true,
        message: `Paused .ZIP download (${snap.percent || 0}%) · Ready to resume`,
      });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener(BATCH_EXPORT_PRESETS_EVENT, onExportPresetsChanged);
    };
  }, []);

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

  // Global Cmd/Ctrl+K command palette + 1-8 studio switcher shortcuts, 9 Online SMB
  useEffect(() => {
    const tabByKey: Record<string, WorkspaceTabId> = {
      '1': 'scraper',
      '2': 'gallery',
      '3': 'editor',
      '4': 'gif',
      '5': 'classifier',
      '6': 'generate',
      '7': 'docs',
      '8': 'settings',
    };
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setHasOpenedCommandPalette(true);
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '9') {
        setGalleryRequestedSource('smb');
        handleSelectTab('gallery');
        return;
      }
      const mapped = tabByKey[e.key];
      if (mapped) {
        handleSelectTab(mapped);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [handleSelectTab]);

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
      nestedAbortRef.current?.abort();
      faceScanAbortRef.current?.abort();
      faceScanMapRef.current = {};
      setFaceScanMap({});
      setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
      setNestedDiscovery(null);
      setSelectedNestedIds(new Set());
      setNestedSummaries([]);
      setNestedCrawlProgress({
        isCrawling: false,
        completedCount: 0,
        totalCount: 0,
        extractedImagesCount: 0,
        statusById: {},
      });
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
    [applyScrapeResponse, instagramMaxPosts, instagramSession, relayUrl]
  );

  const crawlNestedGalleries = useCallback(
    async (
      galleriesToCrawl: DiscoveredGallery[],
      parentUrl: string,
      parentTitle: string,
      followLinkedPages: boolean
    ) => {
      if (galleriesToCrawl.length === 0) return;

      nestedAbortRef.current?.abort();
      faceScanAbortRef.current?.abort();
      faceScanMapRef.current = {};
      setFaceScanMap({});
      setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
      const abortController = new AbortController();
      nestedAbortRef.current = abortController;

      setErrorMessage(null);
      setGeoNotice(null);
      setIsInstagramLoginRequired(false);
      setInstagramContinuation(null);
      setImages([]);
      setNestedSummaries([]);
      setPageTitle(parentTitle || parentUrl);
      setSourceUrl(parentUrl);
      setUnshrunkCount(0);

      const initialStatuses: NestedCrawlProgressState['statusById'] = {};
      for (const g of galleriesToCrawl) {
        initialStatuses[g.id] = { status: 'queued' };
      }

      setNestedCrawlProgress({
        isCrawling: true,
        completedCount: 0,
        totalCount: galleriesToCrawl.length,
        activeTitle: galleriesToCrawl[0]?.title,
        extractedImagesCount: 0,
        statusById: initialStatuses,
      });

      const runByIndex: (NestedGalleryRunInput | null)[] = new Array(galleriesToCrawl.length).fill(null);
      let completedCount = 0;
      let anyGeoBlocked = false;
      let cursor = 0;

      const worker = async () => {
        while (!abortController.signal.aborted) {
          const idx = cursor++;
          if (idx >= galleriesToCrawl.length) break;

          const gal = galleriesToCrawl[idx];
          setNestedCrawlProgress((prev) => ({
            ...prev,
            activeTitle: gal.title,
            statusById: {
              ...prev.statusById,
              [gal.id]: { status: 'crawling' },
            },
          }));

          try {
            const resp = await fetch('/api/scrape', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                url: gal.url,
                followLinkedPages,
                relayUrl: relayUrl.trim() || undefined,
              }),
              signal: abortController.signal,
            });

            const data = await resp.json().catch(() => null);

            if (resp.ok && data && Array.isArray(data.images)) {
              if (data.geoBlocked) anyGeoBlocked = true;
              runByIndex[idx] = {
                gallery: gal,
                result: {
                  url: data.url || gal.url,
                  pageTitle: data.pageTitle || gal.title,
                  images: data.images,
                  stats: data.stats || {
                    totalFound: data.images.length,
                    unshrunkCount: 0,
                    formats: {},
                  },
                },
                geoBlocked: Boolean(data.geoBlocked),
              };
            } else {
              if (data?.geoBlocked) anyGeoBlocked = true;
              runByIndex[idx] = {
                gallery: gal,
                result: null,
                error: data?.error || `HTTP ${resp.status}`,
                geoBlocked: Boolean(data?.geoBlocked),
              };
            }
          } catch (err: any) {
            if (abortController.signal.aborted || err?.name === 'AbortError') {
              break;
            }
            runByIndex[idx] = {
              gallery: gal,
              result: null,
              error: err?.message || 'Network failure',
            };
          }

          if (abortController.signal.aborted) break;

          completedCount++;
          const completedRuns = runByIndex.filter(
            (r): r is NestedGalleryRunInput => r !== null
          );
          const merged = mergeNestedGalleryResults(parentUrl, parentTitle, completedRuns);

          setImages(merged.images);
          setPageTitle(merged.pageTitle);
          setSourceUrl(merged.url);
          setUnshrunkCount(merged.stats.unshrunkCount);
          setNestedSummaries(merged.galleries);

          const finishedRun = runByIndex[idx];
          const finishedCount = finishedRun?.result?.images?.length ?? 0;
          setNestedCrawlProgress((prev) => ({
            ...prev,
            completedCount,
            extractedImagesCount: merged.images.length,
            statusById: {
              ...prev.statusById,
              [gal.id]:
                finishedRun && finishedRun.result && !finishedRun.error
                  ? { status: 'completed', count: finishedCount }
                  : {
                      status: 'failed',
                      error: finishedRun?.error || 'Extraction failed',
                    },
            },
          }));
        }
      };

      const concurrency = Math.min(4, galleriesToCrawl.length);
      await Promise.all(Array.from({ length: concurrency }, () => worker()));

      if (nestedAbortRef.current === abortController) {
        nestedAbortRef.current = null;
      }

      const finalRuns = runByIndex.filter((r): r is NestedGalleryRunInput => r !== null);
      const finalMerged = mergeNestedGalleryResults(parentUrl, parentTitle, finalRuns);

      setImages(finalMerged.images);
      setPageTitle(finalMerged.pageTitle);
      setSourceUrl(finalMerged.url);
      setUnshrunkCount(finalMerged.stats.unshrunkCount);
      setNestedSummaries(finalMerged.galleries);
      if (anyGeoBlocked) {
        setIsGeoBlocked(true);
      }

      setNestedCrawlProgress((prev) => ({
        ...prev,
        isCrawling: false,
        activeTitle: undefined,
        completedCount,
        extractedImagesCount: finalMerged.images.length,
      }));

      if (abortController.signal.aborted) {
        showToast(
          `Stopped nested crawl (${finalMerged.images.length} images kept from ${finalMerged.stats.completedGalleries} galleries).`
        );
      } else if (finalMerged.images.length > 0) {
        showToast(
          `Extracted ${finalMerged.images.length} full-res images across ${finalMerged.stats.completedGalleries} nested galleries (${finalMerged.stats.unshrunkCount} upgraded to master full-res)!`
        );
      } else {
        setErrorMessage(
          'Could not extract images from the selected child galleries. Try toggling "Follow Linked Detail Webpages" or configuring a Relay URL.'
        );
      }
    },
    [relayUrl, showToast]
  );

  const handleDiscoverNestedGalleries = useCallback(
    async (url: string, options: NestedDiscoverOptions) => {
      nestedAbortRef.current?.abort();
      setIsDiscoveringNested(true);
      setErrorMessage(null);
      setGeoNotice(null);
      setIsInstagramLoginRequired(false);
      setInstagramContinuation(null);

      try {
        const { ok, data, error } = await fetchApiJson('/api/scrape/discover-galleries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url,
            relayUrl: relayUrl.trim() || undefined,
            urlPatternFilter: options.urlPatternFilter || '',
            sameOriginOnly: options.sameOriginOnly,
            maxGalleries: options.maxGalleries,
          }),
        });

        if (!ok || !data) {
          if (data?.geoBlocked) setIsGeoBlocked(true);
          throw new Error(data?.error || error || 'Failed to discover child galleries from webpage.');
        }

        const discovered: DiscoveredGallery[] = data.galleries || [];
        const resolvedParentUrl = data.parentUrl || url;
        const resolvedParentTitle = data.parentTitle || url;

        setNestedDiscovery({
          parentUrl: resolvedParentUrl,
          parentTitle: resolvedParentTitle,
          galleries: discovered,
          followLinkedPages: options.followLinkedPages,
        });
        setSelectedNestedIds(new Set(discovered.map((g) => g.id)));
        setNestedSummaries([]);
        setNestedCrawlProgress({
          isCrawling: false,
          completedCount: 0,
          totalCount: discovered.length,
          extractedImagesCount: 0,
          statusById: {},
        });

        if (discovered.length === 0) {
          setGeoNotice(
            data.notice ||
              'No child gallery URLs were detected on this webpage. Try unchecking "Same domain only" or adding a custom URL filter.'
          );
          return;
        }

        if (options.autoScrape) {
          setIsDiscoveringNested(false);
          await crawlNestedGalleries(
            discovered,
            resolvedParentUrl,
            resolvedParentTitle,
            options.followLinkedPages
          );
          return;
        }

        showToast(
          `Discovered ${discovered.length} child galleries on ${resolvedParentTitle}. Select galleries to scrape.`
        );
      } catch (err: any) {
        setErrorMessage(err?.message || 'Failed to discover nested galleries.');
      } finally {
        setIsDiscoveringNested(false);
      }
    },
    [crawlNestedGalleries, relayUrl, showToast]
  );

  useEffect(() => {
    discoverNestedRef.current = handleDiscoverNestedGalleries;
  }, [handleDiscoverNestedGalleries]);

  const handleToggleNestedSelect = useCallback((id: string) => {
    setSelectedNestedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleSelectAllNested = useCallback(() => {
    if (!nestedDiscovery) return;
    setSelectedNestedIds((prev) =>
      prev.size === nestedDiscovery.galleries.length
        ? new Set()
        : new Set(nestedDiscovery.galleries.map((g) => g.id))
    );
  }, [nestedDiscovery]);

  const handleScrapeSelectedNested = useCallback(() => {
    if (!nestedDiscovery) return;
    const targets = nestedDiscovery.galleries.filter((g) => selectedNestedIds.has(g.id));
    if (targets.length === 0) return;
    crawlNestedGalleries(
      targets,
      nestedDiscovery.parentUrl,
      nestedDiscovery.parentTitle,
      nestedDiscovery.followLinkedPages
    );
  }, [crawlNestedGalleries, nestedDiscovery, selectedNestedIds]);

  const handleCancelNestedCrawl = useCallback(() => {
    nestedAbortRef.current?.abort();
  }, []);

  const handleClearNestedQueue = useCallback(() => {
    nestedAbortRef.current?.abort();
    setNestedDiscovery(null);
    setSelectedNestedIds(new Set());
    setNestedCrawlProgress({
      isCrawling: false,
      completedCount: 0,
      totalCount: 0,
      extractedImagesCount: 0,
      statusById: {},
    });
  }, []);

  const handleChangeThemeConfig = useCallback((next: StudioThemeConfig) => {
    setThemeConfig(next);
  }, []);

  const handleFetchInstagramProfile = async (
    profileUrl: string,
    sessionCookie?: string,
    maxPosts?: number
  ) => {
    nestedAbortRef.current?.abort();
    faceScanAbortRef.current?.abort();
    faceScanMapRef.current = {};
    setFaceScanMap({});
    setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
    setNestedDiscovery(null);
    setSelectedNestedIds(new Set());
    setNestedSummaries([]);
    setNestedCrawlProgress({
      isCrawling: false,
      completedCount: 0,
      totalCount: 0,
      extractedImagesCount: 0,
      statusById: {},
    });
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

  const handleBatchDownloadZip = async (
    selectedImages: ScrapedImage[],
    requestedFormat?: ArchiveFormat,
    resumeOptions?: {
      resumeState?: ResumableArchiveState | null;
      overrideContext?: {
        pageTitle: string;
        sourceUrl: string;
        relayUrl: string;
        format: ArchiveFormat;
      };
    }
  ) => {
    if (selectedImages.length === 0 || isDownloadingZip) return;
    const ctxPageTitle = resumeOptions?.overrideContext?.pageTitle ?? pageTitle;
    const ctxSourceUrl = resumeOptions?.overrideContext?.sourceUrl ?? sourceUrl;
    const ctxRelayUrl = resumeOptions?.overrideContext?.relayUrl ?? relayUrl;
    const format: ArchiveFormat =
      resumeOptions?.overrideContext?.format || requestedFormat || 'zip';
    const formatUpper = format.toUpperCase();

    if (!resumeOptions?.resumeState && pausedArchiveResumeRef.current?.token) {
      cleanupStagedArchiveToken(pausedArchiveResumeRef.current.token);
      pausedArchiveResumeRef.current = null;
      clearPersistedArchivePause();
    }

    archiveAbortRef.current?.abort('CANCELLED');
    const abortController = new AbortController();
    archiveAbortRef.current = abortController;

    const activeContext = {
      images: selectedImages,
      pageTitle: ctxPageTitle,
      sourceUrl: ctxSourceUrl,
      relayUrl: ctxRelayUrl,
      format,
    };
    lastArchiveImagesRef.current = selectedImages;
    pausedArchiveContextRef.current = activeContext;

    setIsDownloadingZip(true);
    setDownloadProgress(
      resumeOptions?.resumeState
        ? `${resumeOptions.resumeState.percent}% · Resuming .${formatUpper}...`
        : `0% · Connecting to server .${formatUpper}...`
    );
    setErrorMessage(null);

    const result = await downloadCompressedArchiveWithProgress({
      images: selectedImages,
      pageTitle: ctxPageTitle,
      sourceUrl: ctxSourceUrl,
      relayUrl: ctxRelayUrl,
      format,
      onlyFullRes: true,
      signal: abortController.signal,
      resumeState: resumeOptions?.resumeState || null,
      onPauseSnapshot: (snapshot) => {
        pausedArchiveResumeRef.current = snapshot;
        persistArchivePause(snapshot, activeContext);
      },
      onProgress: (snapshot) => {
        setArchiveProgress(snapshot);
        setDownloadProgress(snapshot.isRunning ? formatArchiveStatusLine(snapshot) : null);
      },
    });

    if (archiveAbortRef.current === abortController) {
      archiveAbortRef.current = null;
    }

    setIsDownloadingZip(false);
    setDownloadProgress(null);

    if (result.paused) {
      showToast(
        `${formatUpper} download paused at ${pausedArchiveResumeRef.current?.percent ?? 0}%. Click Resume anytime.`
      );
    } else if (result.cancelled) {
      pausedArchiveResumeRef.current = null;
      pausedArchiveContextRef.current = null;
      clearPersistedArchivePause();
      showToast(`${formatUpper} archive download cancelled.`);
    } else if (result.success) {
      pausedArchiveResumeRef.current = null;
      pausedArchiveContextRef.current = null;
      clearPersistedArchivePause();
      const verifiedTotal = result.verifiedImages ?? result.fileCount;
      const missingCount = result.skippedCount ?? 0;
      if (missingCount > 0) {
        showToast(
          `ZIP "${result.filename}" verified ${verifiedTotal} lossless image(s), while ${missingCount} failed to download. Use Retry Missing in the download bar.`,
          {
            variant: 'warning',
            title: 'Archive Completed With Missing Files',
          }
        );
      } else {
        const label = result.usedBrowserCache
          ? `ZIP "${result.filename}" verified (${verifiedTotal}/${result.fileCount} lossless images packaged from cache)!`
          : result.usedFallback
            ? `Browser ZIP "${result.filename}" verified with all ${verifiedTotal} lossless images!`
            : `${result.format.toUpperCase()} "${result.filename}" verified with all ${verifiedTotal} lossless images!`;
        showToast(label);
      }
    } else if (result.error) {
      pausedArchiveResumeRef.current = null;
      clearPersistedArchivePause();
      setErrorMessage(`Batch download failed: ${result.error}`);
    }
  };

  const handlePauseArchiveDownload = useCallback(() => {
    archiveAbortRef.current?.abort('PAUSED');
  }, []);

  const handleResumeArchiveDownload = useCallback(() => {
    const resumeState = pausedArchiveResumeRef.current;
    const ctx = pausedArchiveContextRef.current;
    if (!ctx || ctx.images.length === 0) return;
    void handleBatchDownloadZip(ctx.images, ctx.format, {
      resumeState,
      overrideContext: {
        pageTitle: ctx.pageTitle,
        sourceUrl: ctx.sourceUrl,
        relayUrl: ctx.relayUrl,
        format: ctx.format,
      },
    });
  }, []);

  const handleCancelArchiveDownload = useCallback(() => {
    if (archiveAbortRef.current) {
      archiveAbortRef.current.abort('CANCELLED');
    } else if (archiveProgress?.stage === 'paused') {
      cleanupStagedArchiveToken(pausedArchiveResumeRef.current?.token);
      pausedArchiveResumeRef.current = null;
      pausedArchiveContextRef.current = null;
      clearPersistedArchivePause();
      setArchiveProgress(null);
    }
  }, [archiveProgress?.stage, clearPersistedArchivePause]);

  const handleDismissArchiveDownload = useCallback(() => {
    if (!archiveProgress?.isRunning) {
      if (pausedArchiveResumeRef.current?.token) {
        cleanupStagedArchiveToken(pausedArchiveResumeRef.current.token);
      }
      pausedArchiveResumeRef.current = null;
      pausedArchiveContextRef.current = null;
      clearPersistedArchivePause();
      setArchiveProgress(null);
    }
  }, [archiveProgress?.isRunning, clearPersistedArchivePause]);

  const handleDownloadIndividually = async (
    targetImages: ScrapedImage[],
    options?: {
      saveToFolder?: boolean;
      resumeFrom?: ProgressiveDownloadProgress;
      overrideContext?: {
        sourceUrl?: string;
        relayUrl?: string;
        directoryHandle?: any;
        modeLabel?: string;
      };
    }
  ) => {
    if (targetImages.length === 0 || progressiveState?.isRunning) return;

    let directoryHandle: any = options?.overrideContext?.directoryHandle ?? null;
    if (
      !directoryHandle &&
      !options?.resumeFrom &&
      options?.saveToFolder &&
      typeof (window as any).showDirectoryPicker === 'function'
    ) {
      try {
        directoryHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setErrorMessage(`Could not open folder picker: ${err?.message || 'Permission denied'}. Falling back to browser downloads.`);
      }
    }

    const effectiveSourceUrl = options?.overrideContext?.sourceUrl ?? sourceUrl;
    const effectiveRelayUrl = options?.overrideContext?.relayUrl ?? relayUrl;
    const effectiveModeLabel =
      options?.overrideContext?.modeLabel ??
      (directoryHandle ? 'Saving to Folder' : 'Progressive Direct Save');

    if (!options?.resumeFrom) {
      clearPersistedDirectPause();
    }

    const abortController = new AbortController();
    directSaveAbortRef.current = abortController;
    lastDirectSaveImagesRef.current = targetImages;
    pausedDirectContextRef.current = {
      images: targetImages,
      sourceUrl: effectiveSourceUrl,
      relayUrl: effectiveRelayUrl,
      directoryHandle,
      modeLabel: effectiveModeLabel,
    };
    setErrorMessage(null);
    setProgressiveModeLabel(effectiveModeLabel);

    const downloadItems: DownloadItemInput[] = targetImages.map((img, idx) => {
      const rawFilename = img.filename || `image_${idx + 1}.jpg`;
      const resolvedFilename = activeExportPreset?.namingTemplate
        ? buildOutputFilename(
            rawFilename,
            {
              format: 'keep',
              quality: activeExportPreset.quality,
              suffix: '',
              namingTemplate: activeExportPreset.namingTemplate,
              preserveSubfolders: false,
            },
            {
              index: idx + 1,
              width: img.width,
              height: img.height,
            }
          )
        : rawFilename;
      return {
        id: img.id || `img-${idx}`,
        url: img.fullUrl,
        filename: resolvedFilename,
        fallbackUrl: img.fallbackUrl,
        linkedPageUrl: img.linkedPageUrl,
        referer: effectiveSourceUrl,
        relayUrl: effectiveRelayUrl.trim() || undefined,
      };
    });

    const saveBlobFn = directoryHandle
      ? async (blob: Blob, filename: string) => {
          const fileHandle = await directoryHandle.getFileHandle(filename, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(blob);
          await writable.close();
        }
      : undefined;

    const verifySavedBlobFn = directoryHandle
      ? async (blob: Blob, filename: string, expectedSha256: string) => {
          const fileHandle = await directoryHandle.getFileHandle(filename, { create: false });
          const writtenFile = await fileHandle.getFile();
          if (writtenFile.size !== blob.size) {
            return false;
          }
          const actualSha256 = await computeSha256Hex(writtenFile);
          return actualSha256 === expectedSha256;
        }
      : undefined;

    const finalResult = await runProgressiveDownloads(downloadItems, {
      concurrency: directoryHandle ? 6 : 4,
      staggerMs: directoryHandle ? 0 : 180,
      timeoutMs: 12000,
      signal: abortController.signal,
      initialProgress: options?.resumeFrom
        ? {
            savedItemIds: options.resumeFrom.savedItemIds,
            bytesSaved: options.resumeFrom.bytesSaved,
            itemStatuses: options.resumeFrom.itemStatuses,
          }
        : undefined,
      saveBlobFn,
      verifySavedBlobFn,
      onProgress: (snapshot) => {
        setProgressiveState(snapshot);
      },
    });

    if (directSaveAbortRef.current === abortController) {
      directSaveAbortRef.current = null;
    }

    if (
      directoryHandle &&
      !finalResult.isPaused &&
      !finalResult.isCancelled &&
      finalResult.checksumEntries.length > 0
    ) {
      try {
        const sumsText = formatSha256SumsText(finalResult.checksumEntries, [
          `Ultimate Image Processor Folder Download Checksums`,
          `Title: ${pageTitle || sourceUrl || 'Gallery'}`,
          `Saved: ${finalResult.saved} of ${finalResult.total} images`,
          `Verify locally with: sha256sum -c SHA256SUMS.txt`,
        ]);
        const sumsHandle = await directoryHandle.getFileHandle('SHA256SUMS.txt', { create: true });
        const writable = await sumsHandle.createWritable();
        await writable.write(new Blob([sumsText], { type: 'text/plain;charset=utf-8' }));
        await writable.close();
      } catch {
        // ignore manifest write failure if folder permission was revoked
      }
    }

    if (finalResult.isPaused) {
      persistDirectPause(
        finalResult,
        targetImages,
        effectiveSourceUrl,
        effectiveRelayUrl,
        effectiveModeLabel
      );
      showToast(
        `Direct save paused (${finalResult.saved} of ${finalResult.total} saved). Click Resume anytime.`
      );
    } else if (finalResult.isCancelled) {
      pausedDirectContextRef.current = null;
      clearPersistedDirectPause();
      showToast(`Direct save cancelled (${finalResult.saved} of ${finalResult.total} saved).`);
    } else if (finalResult.saved > 0 && finalResult.failed === 0) {
      pausedDirectContextRef.current = null;
      clearPersistedDirectPause();
      const verifiedTotal = finalResult.verifiedCount || finalResult.saved;
      const cacheNote =
        finalResult.cacheReusedCount > 0
          ? ` (${finalResult.cacheReusedCount} reused from webpage cache)`
          : '';
      showToast(
        directoryHandle
          ? `Verified all ${verifiedTotal} lossless images + SHA256SUMS.txt written to folder${cacheNote}!`
          : `Verified all ${verifiedTotal} lossless image(s) for direct save${cacheNote}!`
      );
    } else if (finalResult.saved > 0) {
      clearPersistedDirectPause();
      showToast(
        `Verified ${finalResult.verifiedCount || finalResult.saved} of ${finalResult.total} images (${finalResult.failed} missed — click Retry Failed to re-attempt).`,
        {
          variant: 'warning',
          title: 'Direct Save Incomplete',
        }
      );
    } else {
      clearPersistedDirectPause();
      setErrorMessage(
        'Direct download could not fetch image files. Try opening failed links or enabling a relay URL.'
      );
    }
  };

  const handlePauseDirectSave = () => {
    directSaveAbortRef.current?.abort('PAUSED');
  };

  const handleResumeDirectSave = () => {
    if (!progressiveState?.isPaused) return;
    const ctx = pausedDirectContextRef.current;
    const targetImages = ctx?.images?.length ? ctx.images : lastDirectSaveImagesRef.current;
    if (targetImages.length === 0) return;
    void handleDownloadIndividually(targetImages, {
      resumeFrom: progressiveState,
      overrideContext: ctx
        ? {
            sourceUrl: ctx.sourceUrl,
            relayUrl: ctx.relayUrl,
            directoryHandle: ctx.directoryHandle,
            modeLabel: ctx.directoryHandle ? ctx.modeLabel : 'Progressive Direct Save',
          }
        : undefined,
    });
  };

  const handleCancelDirectSave = () => {
    if (directSaveAbortRef.current) {
      directSaveAbortRef.current.abort('CANCELLED');
    } else {
      pausedDirectContextRef.current = null;
      clearPersistedDirectPause();
      setProgressiveState(null);
    }
  };

  const handleRetryFailedDirectSave = () => {
    if (!progressiveState || progressiveState.failedItems.length === 0) return;
    const failedIds = new Set(progressiveState.failedItems.map((f) => f.id));
    const retryTargets = lastDirectSaveImagesRef.current.filter((img, idx) =>
      failedIds.has(img.id || `img-${idx}`)
    );
    if (retryTargets.length > 0) {
      void handleDownloadIndividually(retryTargets);
    }
  };

  const handleRetryMissingArchive = () => {
    if (!archiveProgress?.failedItems?.length || progressiveState?.isRunning) return;
    const pool = lastArchiveImagesRef.current.length > 0 ? lastArchiveImagesRef.current : images;
    const failedIds = new Set(archiveProgress.failedItems.map((f) => f.id));
    const failedUrls = new Set(archiveProgress.failedItems.map((f) => f.url));
    const missingTargets = pool.filter(
      (img, idx) => failedIds.has(img.id || `img-${idx}`) || failedUrls.has(img.fullUrl)
    );
    const targetsToDownload: ScrapedImage[] =
      missingTargets.length > 0
        ? missingTargets
        : archiveProgress.failedItems.map((f, idx) => ({
            id: f.id || `missing-${idx}`,
            fullUrl: f.url,
            fallbackUrl: f.fallbackUrl,
            linkedPageUrl: f.linkedPageUrl,
            thumbnailUrl: f.url,
            filename: f.filename,
            altText: f.filename,
            format: 'jpg',
            resolutionTier: 'unknown',
            isUnshrunk: false,
            unshrinkMethod: 'Recovery retry',
          }));
    if (targetsToDownload.length > 0) {
      void handleDownloadIndividually(targetsToDownload);
    }
  };

  const handleDismissDirectSave = () => {
    if (!progressiveState?.isRunning) {
      pausedDirectContextRef.current = null;
      clearPersistedDirectPause();
      setProgressiveState(null);
    }
  };

  const handleDownloadArchiveChecksum = useCallback(() => {
    if (!archiveProgress) return;
    const entries = archiveProgress.checksumEntries || [];
    if (archiveProgress.archiveSha256) {
      const sidecarText = formatArchiveSidecarSha256Text({
        archiveFilename: archiveProgress.filename,
        archiveSha256: archiveProgress.archiveSha256,
        totalBytes: archiveProgress.bytesTotal ?? archiveProgress.bytesLoaded,
        expectedImageCount: archiveProgress.totalImages,
        entries,
      });
      const sidecarName = `${archiveProgress.filename}.sha256`;
      triggerTextDownload(sidecarText, sidecarName, 'text/plain');
      showToast(`Downloaded checksum file ${sidecarName}`);
      return;
    }
    if (entries.length > 0) {
      const manifestName = buildChecksumManifestFilename(pageTitle, sourceUrl, '_SHA256SUMS.sha256');
      triggerTextDownload(formatSha256SumsText(entries), manifestName, 'text/plain');
      showToast(`Downloaded checksum manifest ${manifestName}`);
    }
  }, [archiveProgress, pageTitle, showToast, sourceUrl]);

  const handleDownloadDirectChecksum = useCallback(() => {
    if (!progressiveState || progressiveState.checksumEntries.length === 0) return;
    const manifestName = buildChecksumManifestFilename(pageTitle, sourceUrl, '_SHA256SUMS.sha256');
    const text = formatSha256SumsText(progressiveState.checksumEntries, [
      `Ultimate Image Processor Direct Save Checksums`,
      `Title: ${pageTitle || sourceUrl || 'Gallery'}`,
      `Saved: ${progressiveState.saved} of ${progressiveState.total} images`,
      `Verify locally with: sha256sum -c ${manifestName}`,
    ]);
    triggerTextDownload(text, manifestName, 'text/plain');
    showToast(`Downloaded checksum manifest ${manifestName}`);
  }, [pageTitle, progressiveState, showToast, sourceUrl]);

  const handleOpenArchiveChecksumVerifier = useCallback(() => {
    if (!archiveProgress) return;
    const targetImages =
      lastArchiveImagesRef.current.length > 0 ? lastArchiveImagesRef.current : images;
    setChecksumModalState({
      isOpen: true,
      images: targetImages,
      initialEntries: archiveProgress.checksumEntries,
      archiveMeta: {
        filename: archiveProgress.filename,
        format: archiveProgress.format,
        archiveSha256: archiveProgress.archiveSha256,
        totalBytes: archiveProgress.bytesTotal ?? archiveProgress.bytesLoaded,
        validImages: archiveProgress.validImages,
        totalImages: archiveProgress.totalImages,
      },
      initialTab: 'verify',
    });
  }, [archiveProgress, images]);

  const handleOpenDirectChecksumVerifier = useCallback(() => {
    if (!progressiveState) return;
    const targetImages =
      lastDirectSaveImagesRef.current.length > 0 ? lastDirectSaveImagesRef.current : images;
    setChecksumModalState({
      isOpen: true,
      images: targetImages,
      initialEntries: progressiveState.checksumEntries,
      archiveMeta: null,
      initialTab: 'verify',
    });
  }, [images, progressiveState]);

  const handleOpenGalleryChecksumVerifier = useCallback(
    (
      targetImages: ScrapedImage[],
      initialEntries?: ChecksumEntry[],
      initialTab: 'manifest' | 'verify' = 'manifest'
    ) => {
      setChecksumModalState({
        isOpen: true,
        images: targetImages,
        initialEntries,
        archiveMeta: null,
        initialTab,
      });
    },
    []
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

  const artifactPreviewToScrapedImage = useCallback(
    (artifact: AssistantTaskArtifactPreview): ScrapedImage => {
      const shortSlug = artifact.prompt
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32);
      return {
        id: artifact.id,
        thumbnailUrl: artifact.dataUrl,
        fullUrl: artifact.dataUrl,
        altText: artifact.prompt,
        filename: `${shortSlug || 'ai-generated'}-${artifact.seed ?? Date.now()}.png`,
        format: 'png',
        isUnshrunk: true,
        unshrinkMethod: artifact.model ? `AI (${artifact.model})` : 'AI Image Gen',
        resolutionTier: classifyResolution(artifact.width, artifact.height),
        width: artifact.width,
        height: artifact.height,
      };
    },
    []
  );

  const handleRouteAssistantArtifact = useCallback(
    (artifact: AssistantTaskArtifactPreview, target: 'editor' | 'gif' | 'generate') => {
      const scraped = artifactPreviewToScrapedImage(artifact);
      if (target === 'editor') {
        handleSendToEditor([scraped]);
      } else if (target === 'gif') {
        handleSendToGif([scraped]);
      } else {
        handleSendToImageGen(scraped);
      }
    },
    [artifactPreviewToScrapedImage, handleSendToEditor, handleSendToGif, handleSendToImageGen]
  );

  const handleExecuteAssistantAction = useCallback(
    async (
      action: AssistantTaskAction,
      context?: AssistantActionExecutionContext
    ): Promise<AssistantActionExecutionOutcome> => {
      switch (action.type) {
        case 'navigate': {
          if (action.editorTool) {
            setEditorRequestedTool(action.editorTool);
          }
          if (action.gallerySource) {
            setGalleryRequestedSource(action.gallerySource);
          }
          if (action.scraperMode) {
            setRequestedMode(action.scraperMode === 'single' ? 'url' : action.scraperMode);
          }
          handleSelectTab(action.tab);
          return {
            ok: true,
            detail: action.editorTool
              ? `Opened ${action.tab} · ${action.editorTool}`
              : action.gallerySource
                ? `Opened Gallery · ${action.gallerySource === 'smb' ? 'Online SMB' : 'Local Folder'}`
                : action.scraperMode
                  ? `Opened Capture Studio · ${action.scraperMode}`
                  : `Switched to ${action.tab}`,
          };
        }

        case 'set_theme': {
          if (action.presetId) {
            const preset = STUDIO_THEME_PRESETS.find((p) => p.id === action.presetId);
            if (preset) {
              setThemeConfig((prev) => ({
                ...prev,
                themeId: preset.id,
              }));
              showToast(`Theme switched to ${preset.name}`);
              return { ok: true, detail: `Applied ${preset.name} (${preset.mode})` };
            }
          }
          if (action.cycle) {
            handleCycleTheme();
            return { ok: true, detail: 'Cycled to the next studio theme preset' };
          }
          if (action.mode === 'toggle') {
            handleToggleTheme();
            return { ok: true, detail: 'Toggled light / dark mode' };
          }
          if (action.mode === 'dark' || action.mode === 'light') {
            const targetPreset = STUDIO_THEME_PRESETS.find((p) => p.mode === action.mode);
            if (targetPreset) {
              setThemeConfig((prev) => ({
                ...prev,
                themeId: targetPreset.id,
              }));
            }
            return { ok: true, detail: `Switched to ${action.mode} mode` };
          }
          return { ok: false, error: 'Unsupported theme action.' };
        }

        case 'create_virtual_album': {
          const album = await createVirtualAlbum({
            name: action.name,
            description: action.description,
          });
          showToast(`Created SQLite virtual album "${album.name}"`);
          return {
            ok: true,
            detail: `Saved "${album.name}" in SQLite`,
            searchHits: {
              albums: [{ id: album.id, name: album.name, count: album.itemCount ?? 0 }],
              tags: [],
              files: [],
            },
          };
        }

        case 'sqlite_search': {
          const hits = await searchWorkspaceSqlite(action.query, context?.signal);
          const albums = hits
            .filter((r) => r.kind === 'album')
            .map((r) => ({ id: r.albumId || r.id, name: r.title, count: r.itemCount ?? 0 }));
          const tags = hits
            .filter((r) => r.kind === 'tag')
            .map((r) => r.tag || r.title);
          const files = hits
            .filter((r) => r.kind === 'file')
            .map((r) => ({ key: r.metaKey || r.id, filename: r.title, scope: r.scope }));
          return {
            ok: true,
            detail:
              hits.length === 0
                ? `No SQLite matches for "${action.query}"`
                : `Found ${hits.length} match${hits.length === 1 ? '' : 'es'} (${albums.length} albums, ${tags.length} tags, ${files.length} files)`,
            searchHits: { albums, tags, files },
          };
        }

        case 'run_sample_capture': {
          handleSelectTab('scraper');
          const sample = SAMPLE_PRESETS[0];
          if (sample) {
            void handleScrape(sample.url, sample.html, true, relayUrl);
          }
          return { ok: true, detail: 'Started Capture Studio sample gallery extraction' };
        }

        case 'scrape_url': {
          handleSelectTab('scraper');
          void handleScrape(action.url, undefined, true, relayUrl);
          return { ok: true, detail: `Started extraction on ${action.url}` };
        }

        case 'export_zip': {
          if (images.length === 0) {
            return {
              ok: false,
              error: 'No extracted images in Capture Studio yet to export as .ZIP.',
            };
          }
          void handleExportProjectZip();
          return { ok: true, detail: `Exporting ${images.length} images as .ZIP` };
        }

        case 'generate_workflow': {
          return await new Promise<AssistantActionExecutionOutcome>((resolve) => {
            const timeout = window.setTimeout(() => {
              resolve({
                ok: false,
                error: 'Timed out waiting for AI Image Gen Workflow to compile.',
              });
            }, 30000);
            setPendingImageGenDraft({
              id: `assistant-wf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              prompt: action.brief,
              sourceLabel: 'AI Assistant Task',
              workflowBrief: action.brief,
              workflowAutoStart: action.autoStart !== false,
              initImageDataUrl: context?.attachmentDataUrl,
              onWorkflowComplete: (res) => {
                window.clearTimeout(timeout);
                if (!res.ok) {
                  resolve({ ok: false, error: res.error || 'Workflow compilation failed.' });
                  return;
                }
                resolve({
                  ok: true,
                  detail: `Compiled ${res.totalImages ?? 0} images across ${res.stageCount ?? 0} stages${action.autoStart !== false ? ' & started generating in AI Image Gen' : ''}`,
                });
              },
            });
            handleSelectTab('generate');
          });
        }

        case 'generate_image': {
          return await new Promise<AssistantActionExecutionOutcome>((resolve) => {
            const timeout = window.setTimeout(() => {
              resolve({
                ok: false,
                error:
                  'AI Image Gen timed out. Check your configured backend in AI Image Gen or Settings.',
              });
            }, 120000);

            const useImg2Img =
              action.mode === 'img2img' && Boolean(context?.attachmentDataUrl || action.useAttachment);

            setPendingImageGenDraft({
              id: `assistant-gen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              prompt: action.prompt,
              negativePrompt: action.negativePrompt,
              styleIds: action.styleIds,
              intensity: action.intensity,
              aspectRatio: action.aspectRatio,
              mode: useImg2Img ? 'img2img' : 'txt2img',
              initImageDataUrl: useImg2Img ? context?.attachmentDataUrl : undefined,
              sourceLabel: 'AI Assistant Task',
              rationale: 'Automated execution requested from Chat & Guide.',
              autoRun: true,
              onAutomationComplete: (res) => {
                window.clearTimeout(timeout);
                if (!res.ok || !res.artifacts?.[0]) {
                  resolve({
                    ok: false,
                    error:
                      res.error ||
                      'Image generation failed. Verify Gemini API key or local ComfyUI/A1111 server in AI Image Gen.',
                  });
                  return;
                }
                const first = res.artifacts[0];
                const preview: AssistantTaskArtifactPreview = {
                  id: first.id,
                  dataUrl: first.dataUrl,
                  width: first.width,
                  height: first.height,
                  prompt: first.prompt,
                  model: first.model,
                  durationMs: first.durationMs,
                  seed: first.seed,
                };

                let followUpDetail = `Generated ${first.width}×${first.height} via ${first.model}`;
                const followUp = action.followUp || 'stay';
                if (followUp !== 'stay') {
                  const scraped = artifactPreviewToScrapedImage(preview);
                  if (followUp === 'gif') {
                    handleSendToGif([scraped]);
                    followUpDetail += ' → Opened in GIF89a Motion';
                  } else if (followUp === 'classifier') {
                    handleSendToClassifier([scraped]);
                    followUpDetail += ' → Opened in Face & ID Sort';
                  } else if (followUp === 'tray') {
                    handleStageInTray([scraped], 'Assistant staged generated image in Working Tray.');
                    followUpDetail += ' → Added to Working Tray';
                  } else {
                    const tool = followUp.startsWith('editor-')
                      ? (followUp.replace('editor-', '') as UnifiedEditorTool)
                      : undefined;
                    if (tool) setEditorRequestedTool(tool);
                    handleSendToEditor([scraped]);
                    followUpDetail += tool
                      ? ` → Opened in Photo Editor · ${tool}`
                      : ' → Opened in Photo Editor';
                  }
                }

                resolve({
                  ok: true,
                  detail: followUpDetail,
                  artifact: preview,
                });
              },
            });
            handleSelectTab('generate');
          });
        }
      }
    },
    [
      artifactPreviewToScrapedImage,
      handleCycleTheme,
      handleExportProjectZip,
      handleScrape,
      handleSelectTab,
      handleSendToClassifier,
      handleSendToEditor,
      handleSendToGif,
      handleStageInTray,
      handleToggleTheme,
      images.length,
      relayUrl,
      showToast,
    ]
  );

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

  useEffect(() => {
    setLinkQueueItems(loadPersistedLinkQueue());
    setLinkQueueHydrated(true);
    setLinkQueueSupportsFolderPicker(
      typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function'
    );
  }, []);

  useEffect(() => {
    linkQueueItemsRef.current = linkQueueItems;
    if (linkQueueHydrated) {
      savePersistedLinkQueue(linkQueueItems);
    }
  }, [linkQueueItems, linkQueueHydrated]);

  useEffect(() => {
    taskGalleriesRef.current = taskGalleriesById;
  }, [taskGalleriesById]);

  const handleAddLinksToQueue = useCallback((rawText: string) => {
    const current = linkQueueItemsRef.current;
    const parsed = parseLinkListInput(
      rawText,
      current.map((item) => item.url)
    );
    if (parsed.validLinks.length > 0) {
      const next = appendLinksToQueue(current, parsed.validLinks);
      linkQueueItemsRef.current = next;
      setLinkQueueItems(next);
    }
    return {
      added: parsed.validLinks.length,
      duplicateCount: parsed.duplicateCount,
      invalidCount: parsed.invalidLines.length,
    };
  }, []);

  const handleLoadSampleLinks = useCallback(() => {
    const res = handleAddLinksToQueue(SAMPLE_GALLERY_TASK_LINKS.join('\n'));
    if (res.added > 0) {
      showToast(`Added ${res.added} sample webpage galleries to the task queue.`, {
        variant: 'info',
      });
    } else {
      showToast('Sample gallery tasks are already in the queue.', { variant: 'info' });
    }
  }, [handleAddLinksToQueue, showToast]);

  const handlePickLinkQueueFolder = useCallback(async () => {
    try {
      const picker = (window as any).showDirectoryPicker;
      if (typeof picker !== 'function') return;
      const dirHandle = await picker({ mode: 'readwrite' });
      if (dirHandle) {
        setLinkQueueSaveDirHandle(dirHandle);
        showToast(`Each gallery task will save into a subfolder inside "${dirHandle.name}".`, {
          variant: 'success',
        });
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        showToast('Could not open destination folder.', { variant: 'error' });
      }
    }
  }, [showToast]);

  const handleClearLinkQueueFolder = useCallback(() => {
    setLinkQueueSaveDirHandle(null);
  }, []);

  const handleViewSingleTaskGallery = useCallback((taskId: string) => {
    const task = linkQueueItemsRef.current.find((item) => item.id === taskId);
    const taskImgs = taskGalleriesRef.current[taskId];
    if (!task || !taskImgs || taskImgs.length === 0) return;

    setImages(taskImgs);
    setPageTitle(task.title);
    setSourceUrl(task.url);
    setUnshrunkCount(taskImgs.filter((img) => img.isUnshrunk).length);
    setNestedSummaries([]);
    setActiveViewedTaskId(taskId);
    setTriageMap({});
    setRatingMap({});
  }, []);

  const handleViewCombinedTaskGalleries = useCallback(() => {
    const itemsSnapshot = linkQueueItemsRef.current;
    const runs: NestedGalleryRunInput[] = [];
    for (const item of itemsSnapshot) {
      const imgs = taskGalleriesRef.current[item.id];
      if (!imgs || imgs.length === 0) continue;
      runs.push({
        gallery: {
          id: item.id,
          url: item.url,
          title: item.title,
          coverThumbnailUrl: imgs[0]?.thumbnailUrl || imgs[0]?.fullUrl,
          score: 100,
        },
        result: {
          url: item.url,
          pageTitle: item.title,
          images: imgs,
          stats: {
            totalFound: imgs.length,
            unshrunkCount: imgs.filter((img) => img.isUnshrunk).length,
            formats: {},
          },
        },
      });
    }
    if (runs.length === 0) return;
    const merged = mergeNestedGalleryResults(
      itemsSnapshot[0]?.url || 'https://gallery-tasks.local',
      `Gallery Tasks (${runs.length} Galleries)`,
      runs
    );
    setImages(merged.images);
    setPageTitle(merged.pageTitle);
    setSourceUrl(merged.url);
    setUnshrunkCount(merged.stats.unshrunkCount);
    setNestedSummaries(merged.galleries);
    setActiveViewedTaskId(null);
    setTriageMap({});
    setRatingMap({});
  }, []);

  const handleDownloadSingleTaskZip = useCallback(
    (taskId: string) => {
      const task = linkQueueItemsRef.current.find((item) => item.id === taskId);
      const taskImgs = taskGalleriesRef.current[taskId];
      if (!task || !taskImgs || taskImgs.length === 0) return;
      void handleBatchDownloadZip(taskImgs, 'zip', {
        overrideContext: {
          pageTitle: task.title,
          sourceUrl: task.url,
          relayUrl,
          format: 'zip',
        },
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [relayUrl]
  );

  const executeSingleGalleryTask = useCallback(
    async (
      item: LinkQueueItem,
      ctx: {
        signal?: AbortSignal;
        reportProgress: (update: TaskProgressUpdate) => void;
      }
    ) => {
      const { signal, reportProgress } = ctx;
      reportProgress({
        status: 'extracting',
        progressDetail: 'Extracting full-res gallery...',
      });

      const matchedPreset = SAMPLE_PRESETS.find((p) => p.url === item.url);

      const resp = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: item.url,
          customHtml: matchedPreset?.html,
          followLinkedPages: linkQueueFollowLinkedPages,
          relayUrl: relayUrl.trim() || undefined,
          instagramSession: instagramSession.trim() || undefined,
          maxPosts: instagramMaxPosts,
        }),
        signal,
      });

      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data) {
        if (data?.geoBlocked) setIsGeoBlocked(true);
        if (data?.loginRequired) setIsInstagramLoginRequired(true);
        throw new Error(data?.error || `Gallery extraction failed (HTTP ${resp.status})`);
      }

      const extractedImages: ScrapedImage[] = Array.isArray(data.images) ? data.images : [];
      if (extractedImages.length === 0) {
        throw new Error(data?.notice || 'No full-resolution images found on this webpage.');
      }

      const resolvedTitle =
        data.pageTitle && typeof data.pageTitle === 'string' && data.pageTitle.trim()
          ? data.pageTitle.trim()
          : item.title;
      const unshrunk =
        typeof data.stats?.unshrunkCount === 'number'
          ? data.stats.unshrunkCount
          : extractedImages.filter((img) => img.isUnshrunk).length;

      // Store extracted gallery for this task and display it immediately in GalleryView
      setTaskGalleriesById((prev) => {
        const next = { ...prev, [item.id]: extractedImages };
        taskGalleriesRef.current = next;
        return next;
      });
      setImages(extractedImages);
      setPageTitle(resolvedTitle);
      setSourceUrl(data.url || item.url);
      setUnshrunkCount(unshrunk);
      setNestedSummaries([]);
      setActiveViewedTaskId(item.id);
      setTriageMap({});
      setRatingMap({});

      if (linkQueueActionMode === 'extract-only') {
        return {
          title: resolvedTitle,
          extractedCount: extractedImages.length,
          unshrunkCount: unshrunk,
          downloadedAs: null as null,
        };
      }

      if (linkQueueActionMode === 'extract-zip') {
        reportProgress({
          status: 'downloading',
          title: resolvedTitle,
          extractedCount: extractedImages.length,
          unshrunkCount: unshrunk,
          progressDetail: `Packing ${extractedImages.length} full-res into .ZIP...`,
        });

        const archiveRes = await downloadCompressedArchiveWithProgress({
          images: extractedImages,
          pageTitle: resolvedTitle,
          sourceUrl: data.url || item.url,
          relayUrl,
          format: 'zip',
          onlyFullRes: true,
          signal,
          onProgress: (snap) => {
            reportProgress({
              status: 'downloading',
              progressDetail: `Packing .ZIP (${snap.percent}%)...`,
            });
          },
        });

        if (archiveRes.cancelled || signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        if (!archiveRes.success) {
          throw new Error(archiveRes.error || 'Could not build gallery .ZIP archive');
        }

        return {
          title: resolvedTitle,
          extractedCount: extractedImages.length,
          unshrunkCount: unshrunk,
          downloadedCount: archiveRes.fileCount || extractedImages.length,
          downloadedAs: 'zip' as const,
          sizeBytes: archiveRes.totalBytes,
        };
      }

      // Mode: extract-images — download each full-res image in the extracted gallery
      reportProgress({
        status: 'downloading',
        title: resolvedTitle,
        extractedCount: extractedImages.length,
        unshrunkCount: unshrunk,
        progressDetail: `Saving 0 / ${extractedImages.length} full-res...`,
      });

      let taskSubDir: any = null;
      if (linkQueueSaveDirHandle) {
        try {
          taskSubDir = await linkQueueSaveDirHandle.getDirectoryHandle(item.filename, {
            create: true,
          });
        } catch {
          taskSubDir = linkQueueSaveDirHandle;
        }
      }

      const downloadInputs: DownloadItemInput[] = extractedImages.map((img, idx) => ({
        id: img.id || `${item.id}_img_${idx + 1}`,
        url: img.fullUrl,
        filename: img.filename || `image_${String(idx + 1).padStart(3, '0')}.jpg`,
        fallbackUrl: img.thumbnailUrl !== img.fullUrl ? img.thumbnailUrl : undefined,
        linkedPageUrl: img.linkedPageUrl,
        referer: data.url || item.url,
        relayUrl: relayUrl.trim() || undefined,
      }));

      const dlSnapshot = await runProgressiveDownloads(downloadInputs, {
        concurrency: 2,
        staggerMs: taskSubDir ? 30 : 200,
        signal,
        saveBlobFn: taskSubDir
          ? async (blob, filename) => {
              const fh = await taskSubDir.getFileHandle(filename, { create: true });
              const writable = await fh.createWritable();
              await writable.write(blob);
              await writable.close();
            }
          : (blob, filename) => triggerBlobDownload(blob, filename),
        onProgress: (snap) => {
          reportProgress({
            status: 'downloading',
            downloadedCount: snap.saved,
            progressDetail: `Saving ${snap.completed} / ${snap.total} full-res...`,
          });
        },
      });

      if (dlSnapshot.isCancelled || signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      if (dlSnapshot.saved === 0 && dlSnapshot.failed > 0) {
        throw new Error('Could not download any images from this gallery.');
      }

      return {
        title: resolvedTitle,
        extractedCount: extractedImages.length,
        unshrunkCount: unshrunk,
        downloadedCount: dlSnapshot.saved,
        downloadedAs: taskSubDir ? ('folder' as const) : ('images' as const),
        sizeBytes: dlSnapshot.bytesSaved,
      };
    },
    [
      instagramMaxPosts,
      instagramSession,
      linkQueueActionMode,
      linkQueueFollowLinkedPages,
      linkQueueSaveDirHandle,
      relayUrl,
    ]
  );

  const executeLinkQueueRun = useCallback(
    async (opts: { maxItems?: number; onlyItemId?: string; delayMsOverride?: number } = {}) => {
      if (isLinkQueueRunning) return;
      const snapshot = linkQueueItemsRef.current;
      if (snapshot.length === 0) return;

      const controller = new AbortController();
      linkQueueAbortRef.current = controller;
      linkQueuePauseRef.current = false;
      setIsLinkQueueRunning(true);
      setIsLinkQueuePaused(false);

      try {
        const runResult = await runSequentialLinkQueue({
          items: snapshot,
          delayMs: opts.delayMsOverride ?? linkQueueDelayMs,
          maxItems: opts.maxItems,
          onlyItemId: opts.onlyItemId,
          shouldPause: () => linkQueuePauseRef.current,
          signal: controller.signal,
          runTask: executeSingleGalleryTask,
          onItemStart: (item) => {
            setActiveLinkQueueItemId(item.id);
            setLinkQueueItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id
                  ? {
                      ...entry,
                      status: 'extracting',
                      progressDetail: 'Extracting full-res gallery...',
                      error: undefined,
                    }
                  : entry
              )
            );
          },
          onItemProgress: (item, update) => {
            setLinkQueueItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id
                  ? {
                      ...entry,
                      status: update.status ?? entry.status,
                      title: update.title ?? entry.title,
                      extractedCount: update.extractedCount ?? entry.extractedCount,
                      unshrunkCount: update.unshrunkCount ?? entry.unshrunkCount,
                      downloadedCount: update.downloadedCount ?? entry.downloadedCount,
                      progressDetail: update.progressDetail ?? entry.progressDetail,
                    }
                  : entry
              )
            );
          },
          onItemSuccess: (item, meta) => {
            setLinkQueueItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id
                  ? {
                      ...entry,
                      status: 'done',
                      title: meta.title || entry.title,
                      extractedCount: meta.extractedCount,
                      unshrunkCount: meta.unshrunkCount,
                      downloadedCount: meta.downloadedCount,
                      downloadedAs: meta.downloadedAs ?? null,
                      sizeBytes: meta.sizeBytes,
                      progressDetail: undefined,
                      error: undefined,
                      finishedAt: Date.now(),
                    }
                  : entry
              )
            );
          },
          onItemError: (item, errorMessage) => {
            setLinkQueueItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id
                  ? {
                      ...entry,
                      status: 'error',
                      progressDetail: undefined,
                      error: errorMessage,
                      finishedAt: Date.now(),
                    }
                  : entry
              )
            );
          },
        });

        setActiveLinkQueueItemId(null);
        setIsLinkQueueRunning(false);
        setIsLinkQueuePaused(runResult.paused);

        if (runResult.cancelled) {
          setLinkQueueItems((prev) =>
            prev.map((entry) =>
              entry.status === 'extracting' || entry.status === 'downloading'
                ? { ...entry, status: 'pending', progressDetail: undefined }
                : entry
            )
          );
          showToast('Gallery task queue stopped.', { variant: 'info' });
        } else if (runResult.paused) {
          showToast(
            `Paused gallery tasks after ${runResult.processed} ${
              runResult.processed === 1 ? 'task' : 'tasks'
            }.`,
            { variant: 'info' }
          );
        } else if (runResult.processed > 0) {
          if (runResult.failed > 0) {
            showToast(
              `Completed ${runResult.succeeded} of ${runResult.processed} gallery tasks (${runResult.failed} failed).`,
              { variant: 'warning' }
            );
          } else {
            showToast(
              `Completed ${runResult.succeeded} gallery ${
                runResult.succeeded === 1 ? 'task' : 'tasks'
              } (${runResult.totalExtractedImages} full-res photos extracted).`,
              { variant: 'success' }
            );
          }
        }
      } finally {
        setActiveLinkQueueItemId(null);
        setIsLinkQueueRunning(false);
        linkQueueAbortRef.current = null;
      }
    },
    [executeSingleGalleryTask, isLinkQueueRunning, linkQueueDelayMs, showToast]
  );

  const handleStartLinkQueueAll = useCallback(() => {
    void executeLinkQueueRun();
  }, [executeLinkQueueRun]);

  const handleDownloadNextQueuedLink = useCallback(() => {
    void executeLinkQueueRun({ maxItems: 1, delayMsOverride: 0 });
  }, [executeLinkQueueRun]);

  const handleDownloadSingleQueuedLink = useCallback(
    (id: string) => {
      void executeLinkQueueRun({ onlyItemId: id, delayMsOverride: 0 });
    },
    [executeLinkQueueRun]
  );

  const handlePauseLinkQueue = useCallback(() => {
    linkQueuePauseRef.current = true;
    setIsLinkQueuePaused(true);
  }, []);

  const handleResumeLinkQueue = useCallback(() => {
    linkQueuePauseRef.current = false;
    setIsLinkQueuePaused(false);
    void executeLinkQueueRun();
  }, [executeLinkQueueRun]);

  const handleStopLinkQueue = useCallback(() => {
    linkQueuePauseRef.current = false;
    setIsLinkQueuePaused(false);
    linkQueueAbortRef.current?.abort();
  }, []);

  const handleRetryFailedLinkQueue = useCallback(() => {
    const next = resetFailedLinks(linkQueueItemsRef.current);
    linkQueueItemsRef.current = next;
    setLinkQueueItems(next);
    setIsLinkQueuePaused(false);
    void executeLinkQueueRun();
  }, [executeLinkQueueRun]);

  const handleResetAllLinkQueue = useCallback(() => {
    const next = resetAllLinks(linkQueueItemsRef.current);
    linkQueueItemsRef.current = next;
    setLinkQueueItems(next);
    setIsLinkQueuePaused(false);
  }, []);

  const handleClearDoneLinkQueue = useCallback(() => {
    setLinkQueueItems((prev) => clearCompletedLinks(prev));
  }, []);

  const handleClearAllLinkQueue = useCallback(() => {
    setLinkQueueItems([]);
    setTaskGalleriesById({});
    taskGalleriesRef.current = {};
    setActiveViewedTaskId(null);
    setIsLinkQueuePaused(false);
  }, []);

  const handleExportLinkQueue = useCallback(() => {
    const text = formatLinkQueueAsText(linkQueueItemsRef.current);
    if (!text) return;
    triggerTextDownload(text, 'framevault-gallery-tasks.txt');
    showToast('Exported gallery task links as framevault-gallery-tasks.txt.', { variant: 'info' });
  }, [showToast]);

  const handleRemoveLinkQueueItem = useCallback((id: string) => {
    setLinkQueueItems((prev) => removeLinkFromQueue(prev, id));
    setTaskGalleriesById((prev) => {
      if (!(id in prev)) return prev;
      const copy = { ...prev };
      delete copy[id];
      taskGalleriesRef.current = copy;
      return copy;
    });
  }, []);

  const handleMoveLinkQueueItem = useCallback((id: string, direction: 'up' | 'down') => {
    setLinkQueueItems((prev) => moveLinkInQueue(prev, id, direction));
  }, []);

  const handleRenameLinkQueueItem = useCallback((id: string, nextTitle: string) => {
    setLinkQueueItems((prev) => updateLinkFilename(prev, id, nextTitle));
  }, []);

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

  const handleDownloadMissingFromChecksum = useCallback(
    (missingTargets: ScrapedImage[]) => {
      if (missingTargets.length > 0) {
        void handleDownloadIndividually(missingTargets);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [relayUrl, sourceUrl]
  );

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
        />

        {/* Right Fluid Workspace Column */}
        <div className="flex-1 min-w-0 flex flex-col min-h-screen">
          <Header
            theme={theme}
            onToggleTheme={handleToggleTheme}
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            onPrefetchTab={prefetchStudioChunk}
            onOpenCommandPalette={handleOpenCommandPalette}
            onExportProjectZip={handleExportProjectZip}
            isExportingZip={isExportingZip}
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
              onExportProjectZip={handleExportProjectZip}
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
