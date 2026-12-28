'use client';

import {
  useEffect,
  useRef,
  useCallback,
  useMemo,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useShallow } from 'zustand/react/shallow';
import { queryKeys } from '@/utils/core/queryClient';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import {
  DEFAULT_STUDIO_THEME_CONFIG,
  STUDIO_THEME_PRESETS,
  type StudioThemeConfig,
  resolveEffectiveStudioTheme,
  sanitizeStudioThemeConfig,
  toggleLightDarkThemeConfig,
} from '@/utils/settings/studioThemes';
import {
  fetchWorkspaceStateFromSqlite,
  saveWorkspaceSettingToSqlite,
  subscribeSqliteWriteMetrics,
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
import type { WorkspaceTabId } from '@/components/layout/Header';
import type { ExtractorMode } from '@/components/scraper/ScraperControls';
import type { FaceScanResult, ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { NotificationInput } from '@/utils/core/notificationLogic';
import {
  ACTIVE_EXPORT_PRESET_STORAGE_KEY,
  BATCH_EXPORT_PRESETS_EVENT,
  BATCH_EXPORT_PRESETS_STORAGE_KEY,
  type BatchExportPreset,
  type BatchExportPresetsEventDetail,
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
  type CustomLlmSettings,
} from '@/utils/assistant/customLlmConfig';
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
import type { RatingMap, TriageMap } from '@/utils/gallery/galleryTriageLogic';

export interface UseWorkspacePersistenceOptions {
  images: ScrapedImage[];
  setImages: Dispatch<SetStateAction<ScrapedImage[]>>;
  selectedImageId: string | null;
  setSelectedImage: Dispatch<SetStateAction<ScrapedImage | null>>;
  faceScanMap: Record<string, FaceScanResult>;
  setFaceScanMap: Dispatch<SetStateAction<Record<string, FaceScanResult>>>;
  pageTitle: string;
  setPageTitle: Dispatch<SetStateAction<string>>;
  sourceUrl: string;
  setSourceUrl: Dispatch<SetStateAction<string>>;
  unshrunkCount: number;
  setUnshrunkCount: Dispatch<SetStateAction<number>>;
  activeCaptureMode: ExtractorMode;
  setActiveCaptureMode: Dispatch<SetStateAction<ExtractorMode>>;
  triageMap: TriageMap;
  setTriageMap: Dispatch<SetStateAction<TriageMap>>;
  ratingMap: RatingMap;
  setRatingMap: Dispatch<SetStateAction<RatingMap>>;
  restorePausedDownloads: () => void;
}

export function useWorkspacePersistence({
  images,
  setImages,
  selectedImageId,
  setSelectedImage,
  faceScanMap,
  setFaceScanMap,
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
  restorePausedDownloads,
}: UseWorkspacePersistenceOptions) {
  const queryClient = useQueryClient();

  const {
    themeConfig,
    themeHydrated,
    activeTab,
    visitedTabs,
    editorRequestedTool,
    galleryRequestedSource,
    requestedSettingsSection,
    activeExportPreset,
    relayUrl,
    instagramMaxPosts,
    showCapturePreviews,
    isSidebarCollapsed,
    isSetupWizardOpen,
    setupWizardState,
  } = useWorkspaceStore(
    useShallow((s) => ({
      themeConfig: s.themeConfig,
      themeHydrated: s.themeHydrated,
      activeTab: s.activeTab,
      visitedTabs: s.visitedTabs,
      editorRequestedTool: s.editorRequestedTool,
      galleryRequestedSource: s.galleryRequestedSource,
      requestedSettingsSection: s.requestedSettingsSection,
      activeExportPreset: s.activeExportPreset,
      relayUrl: s.relayUrl,
      instagramMaxPosts: s.instagramMaxPosts,
      showCapturePreviews: s.showCapturePreviews,
      isSidebarCollapsed: s.isSidebarCollapsed,
      isSetupWizardOpen: s.isSetupWizardOpen,
      setupWizardState: s.setupWizardState,
    }))
  );

  const setThemeConfig = useWorkspaceStore((s) => s.setThemeConfig);
  const setThemeHydrated = useWorkspaceStore((s) => s.setThemeHydrated);
  const setStoreActiveTab = useWorkspaceStore((s) => s.setActiveTab);
  const markTabVisited = useWorkspaceStore((s) => s.markTabVisited);
  const setEditorRequestedTool = useWorkspaceStore((s) => s.setEditorRequestedTool);
  const setGalleryRequestedSource = useWorkspaceStore((s) => s.setGalleryRequestedSource);
  const setRequestedSettingsSection = useWorkspaceStore((s) => s.setRequestedSettingsSection);
  const setActiveExportPreset = useWorkspaceStore((s) => s.setActiveExportPreset);
  const setRelayUrl = useWorkspaceStore((s) => s.setRelayUrl);
  const setInstagramMaxPosts = useWorkspaceStore((s) => s.setInstagramMaxPosts);
  const setShowCapturePreviews = useWorkspaceStore((s) => s.setShowCapturePreviews);
  const setIsSidebarCollapsed = useWorkspaceStore((s) => s.setIsSidebarCollapsed);
  const setIsSetupWizardOpen = useWorkspaceStore((s) => s.setIsSetupWizardOpen);
  const setSetupWizardState = useWorkspaceStore((s) => s.setSetupWizardState);
  const setTrayImages = useWorkspaceStore((s) => s.setTrayImages);
  const setIsAssistantOpen = useWorkspaceStore((s) => s.setIsAssistantOpen);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const effectiveTheme = useMemo(
    () => resolveEffectiveStudioTheme(themeConfig),
    [themeConfig]
  );
  const theme = effectiveTheme.mode;

  const sqliteWorkspaceHydratedRef = useRef<boolean>(false);
  const skipNextTraySaveRef = useRef<boolean>(false);
  const skipNextCaptureSaveRef = useRef<boolean>(false);
  const skipNextIgMaxSaveRef = useRef<boolean>(false);
  const skipNextAssistantOpenSaveRef = useRef<boolean>(false);
  const skipFirstAutoSyncRef = useRef<boolean>(true);

  const handleSelectTab = useCallback(
    (nextTab: WorkspaceTabId) => {
      setStoreActiveTab(nextTab);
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
    [setStoreActiveTab]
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
    [handleSelectTab, setRequestedSettingsSection]
  );

  // Resolve persisted/system theme and initial URL ?tab= on client mount
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const resolved = resolveWorkspaceTabFromUrlParam(params.get('tab'));
      if (resolved.tab !== 'scraper') {
        setStoreActiveTab(resolved.tab);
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
        setStoreActiveTab(resolved.tab);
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
        setStoreActiveTab('scraper');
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
    const hasExplicitAssistantParam = (() => {
      try {
        const params = new URLSearchParams(window.location.search);
        return resolveWorkspaceTabFromUrlParam(params.get('tab')).openAssistant;
      } catch {
        return false;
      }
    })();

    let cancelled = false;
    const localWizard = readSetupWizardState();
    setSetupWizardState(localWizard);

    void fetchWorkspaceStateFromSqlite()
      .then((state) => {
        if (cancelled) return;
        let resolvedWizard = localWizard;
        let restoredTab: WorkspaceTabId | null = null;
        if (state) {
          queryClient.setQueryData(queryKeys.workspaceState, state);
          if (Array.isArray(state.albums)) {
            queryClient.setQueryData(queryKeys.virtualAlbums, state.albums);
          }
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

          const restoredTray = sanitizeImagesForSqliteSnapshot(s.workingTray, 24);
          if (restoredTray.length > 0) {
            skipNextTraySaveRef.current = true;
            setTrayImages(restoredTray);
          }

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
            setFaceScanMap(restoredCapture.faceScanMap);
            if (restoredCapture.selectedImageId) {
              const foundSelected =
                restoredCapture.images.find((img) => img.id === restoredCapture.selectedImageId) ||
                null;
              setSelectedImage(foundSelected);
            }
          }
          if (!hasExplicitAssistantParam && typeof s.assistantOpen === 'boolean') {
            skipNextAssistantOpenSaveRef.current = true;
            setIsAssistantOpen(s.assistantOpen);
          }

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
            setStoreActiveTab(targetTab);
          }
        }
        sqliteWorkspaceHydratedRef.current = true;
        setThemeHydrated(true);
      })
      .catch(() => {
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
    restorePausedDownloads();

    return () => {
      cancelled = true;
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener(BATCH_EXPORT_PRESETS_EVENT, onExportPresetsChanged);
      window.removeEventListener(IMAGE_GEN_UI_MODE_EVENT, onImageGenUiModeChanged);
      window.removeEventListener(GALLERY_META_CHANGED_EVENT, onGalleryMetaChanged);
      window.removeEventListener(LOCAL_PROFILE_APPLIED_EVENT, onLocalProfileApplied);
    };
  }, [
    queryClient,
    restorePausedDownloads,
    setActiveCaptureMode,
    setActiveExportPreset,
    setEditorRequestedTool,
    setFaceScanMap,
    setGalleryRequestedSource,
    setImages,
    setInstagramMaxPosts,
    setIsAssistantOpen,
    setIsSidebarCollapsed,
    setPageTitle,
    setRatingMap,
    setRelayUrl,
    setSelectedImage,
    setSetupWizardState,
    setShowCapturePreviews,
    setSourceUrl,
    setStoreActiveTab,
    setThemeConfig,
    setThemeHydrated,
    setTrayImages,
    setTriageMap,
    setUnshrunkCount,
  ]);

  // Persist Working Tray changes & mirror SQLite coalescer metrics via imperative subscriptions
  // so background updates never force React re-renders of useWorkspacePersistence.
  useEffect(() => {
    const unsubTray = useWorkspaceStore.subscribe(
      (s) => s.trayImages,
      (nextTray) => {
        if (!sqliteWorkspaceHydratedRef.current) return;
        if (skipNextTraySaveRef.current) {
          skipNextTraySaveRef.current = false;
          return;
        }
        saveWorkspaceSettingToSqlite(
          SQLITE_KV_KEYS.workingTray,
          sanitizeImagesForSqliteSnapshot(nextTray, 24),
          220
        );
      }
    );
    const unsubAssistantOpen = useWorkspaceStore.subscribe(
      (s) => s.isAssistantOpen,
      (isOpen) => {
        if (!sqliteWorkspaceHydratedRef.current) return;
        if (skipNextAssistantOpenSaveRef.current) {
          skipNextAssistantOpenSaveRef.current = false;
          return;
        }
        saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.assistantOpen, isOpen, 120);
      }
    );
    const unsubMetrics = subscribeSqliteWriteMetrics((metrics) => {
      useWorkspaceStore.getState().setSqliteSyncMetrics(metrics);
    });
    return () => {
      unsubTray();
      unsubAssistantOpen();
      unsubMetrics();
    };
  }, []);

  // Persist Capture Studio results, triage flags, star ratings, face scan results, and active lightbox item into SQLite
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
      selectedImageId,
      faceScanMap,
      updatedAt: Date.now(),
    });
    if (snapshot) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.captureSession, snapshot, 250, 850);
    }
  }, [
    images,
    pageTitle,
    sourceUrl,
    unshrunkCount,
    activeCaptureMode,
    triageMap,
    ratingMap,
    selectedImageId,
    faceScanMap,
  ]);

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

  const handleChangeThemeConfig = useCallback((next: StudioThemeConfig) => {
    setThemeConfig(next);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setThemeConfig((prev) => toggleLightDarkThemeConfig(prev));
  }, []);

  const handleCycleTheme = useCallback(() => {
    setThemeConfig((prev) => {
      const idx = STUDIO_THEME_PRESETS.findIndex((p) => p.id === prev.themeId);
      const nextPreset = STUDIO_THEME_PRESETS[(idx + 1) % STUDIO_THEME_PRESETS.length];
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
      setStoreActiveTab(config.startingTab);
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.lastActiveTab, config.startingTab, 80);
      const profile = getSetupWizardProfile(config.profileId);
      showToast(`Applied "${profile.name}" setup preferences.`);
    },
    [setIsSetupWizardOpen, setIsSidebarCollapsed, setSetupWizardState, setShowCapturePreviews, setStoreActiveTab, setThemeConfig, showToast]
  );

  const handleClearEditorRequestedTool = useCallback(
    () => setEditorRequestedTool(null),
    [setEditorRequestedTool]
  );
  const handleClearGalleryRequestedSource = useCallback(
    () => setGalleryRequestedSource(null),
    [setGalleryRequestedSource]
  );

  return {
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
    markTabVisited,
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
  };
}
