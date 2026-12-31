'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';
import type { UnifiedEditorTool } from '@/utils/editor/unifiedEditorLogic';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { ImageGenPromptDraft } from '@/utils/image-gen/promptArchitectLogic';
import {
  clearNotificationsByVariant,
  dismissNotification as removeNotificationFromList,
  enqueueNotification,
  type NotificationInput,
  type NotificationItem,
} from '@/utils/core/notificationLogic';
import { mergeWorkingTrayItems } from '@/utils/core/workspaceTransferHelpers';
import {
  DEFAULT_STUDIO_THEME_CONFIG,
  sanitizeStudioThemeConfig,
  type StudioThemeConfig,
} from '@/utils/settings/studioThemes';
import {
  DEFAULT_SETUP_WIZARD_STATE,
  type SetupWizardState,
} from '@/utils/settings/setupWizardLogic';
import type { BatchExportPreset } from '@/utils/editor/batchExportPresets';
import type { SqliteWriteMetricsSnapshot } from '@/utils/core/sqliteWriteBatcher';
import {
  areHeaderFolderNavsEqual,
  type GalleryHeaderSource,
  type HeaderFolderNavState,
} from '@/utils/core/headerBreadcrumbLogic';

export type SetStateUpdater<T> = T | ((prev: T) => T);

function resolveUpdater<T>(updater: SetStateUpdater<T>, prev: T): T {
  return typeof updater === 'function' ? (updater as (p: T) => T)(prev) : updater;
}

export interface PixelBlastIncomingPayload {
  item: ScrapedImage;
  nonce: number;
  sourceLabel?: string;
}

export interface SeededChatPromptPayload {
  id: string;
  text: string;
  imageDataUrl?: string;
}

export interface RequestedSettingsSectionPayload {
  id: 'settings-section-account' | 'settings-section-backup' | 'settings-section-diagnostics';
  nonce: number;
}

export interface WorkspaceStoreState {
  // --- Navigation & Shell Chrome ---
  activeTab: WorkspaceTabId;
  visitedTabs: Set<WorkspaceTabId>;
  isSidebarCollapsed: boolean;
  isMobileNavOpen: boolean;
  hasOpenedCommandPalette: boolean;
  isCommandPaletteOpen: boolean;
  isAssistantOpen: boolean;

  // --- Theme & Preferences ---
  themeConfig: StudioThemeConfig;
  themeHydrated: boolean;
  showCapturePreviews: boolean;
  relayUrl: string;
  instagramMaxPosts: number;
  activeExportPreset: BatchExportPreset | null;
  isSetupWizardOpen: boolean;
  setupWizardState: SetupWizardState;

  // --- Cross-Studio Working Tray ---
  trayImages: ScrapedImage[];

  // --- Studio Handoffs & Deep Links ---
  editorRequestedTool: UnifiedEditorTool | null;
  galleryRequestedSource: 'local' | 'smb' | null;
  galleryActiveSource: GalleryHeaderSource;
  headerFolderNavBySource: Record<GalleryHeaderSource, HeaderFolderNavState | null>;
  requestedSettingsSection: RequestedSettingsSectionPayload | null;
  editorSeedImages: ScrapedImage[];
  gifSeedImages: ScrapedImage[];
  classifierSeedImages: ScrapedImage[];
  gemmaSeedImages: ScrapedImage[];
  imageGenSeedImage: ScrapedImage | null;
  imageGenBatchSeeds: ScrapedImage[];
  pixelBlastIncoming: PixelBlastIncomingPayload | null;
  pendingImageGenDraft: ImageGenPromptDraft | null;
  seededChatPrompt: SeededChatPromptPayload | null;

  // --- Notifications (isolated slice so toasts never re-render unrelated studios) ---
  notifications: NotificationItem[];

  // --- SQLite Coalescer Sync Telemetry ---
  sqliteSync: SqliteWriteMetricsSnapshot;

  // --- Actions ---
  setActiveTab: (tab: WorkspaceTabId) => void;
  markTabVisited: (tab: WorkspaceTabId) => void;
  setIsSidebarCollapsed: (updater: SetStateUpdater<boolean>) => void;
  setIsMobileNavOpen: (updater: SetStateUpdater<boolean>) => void;
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  toggleCommandPalette: () => void;
  setIsAssistantOpen: (updater: SetStateUpdater<boolean>) => void;

  setThemeConfig: (updater: SetStateUpdater<StudioThemeConfig>) => void;
  setThemeHydrated: (hydrated: boolean) => void;
  setShowCapturePreviews: (updater: SetStateUpdater<boolean>) => void;
  setRelayUrl: (relayUrl: string) => void;
  setInstagramMaxPosts: (updater: SetStateUpdater<number>) => void;
  setActiveExportPreset: (preset: BatchExportPreset | null) => void;
  setIsSetupWizardOpen: (updater: SetStateUpdater<boolean>) => void;
  setSetupWizardState: (updater: SetStateUpdater<SetupWizardState>) => void;

  setTrayImages: (updater: SetStateUpdater<ScrapedImage[]>) => void;
  stageInTray: (targets: ScrapedImage[], customNotice?: string) => void;
  removeTrayItem: (id: string) => void;
  clearTray: () => void;

  setEditorRequestedTool: (tool: UnifiedEditorTool | null) => void;
  setGalleryRequestedSource: (source: 'local' | 'smb' | null) => void;
  setGalleryActiveSource: (source: GalleryHeaderSource) => void;
  setHeaderFolderNav: (source: GalleryHeaderSource, nav: HeaderFolderNavState | null) => void;
  setRequestedSettingsSection: (section: RequestedSettingsSectionPayload | null) => void;
  setEditorSeedImages: (images: ScrapedImage[]) => void;
  setGifSeedImages: (images: ScrapedImage[]) => void;
  setClassifierSeedImages: (images: ScrapedImage[]) => void;
  setGemmaSeedImages: (images: ScrapedImage[]) => void;
  setImageGenSeedImage: (image: ScrapedImage | null) => void;
  setImageGenBatchSeeds: (images: ScrapedImage[]) => void;
  setPixelBlastIncoming: (payload: PixelBlastIncomingPayload | null) => void;
  setPendingImageGenDraft: (draft: ImageGenPromptDraft | null) => void;
  setSeededChatPrompt: (payload: SeededChatPromptPayload | null) => void;

  showToast: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
  setErrorMessage: (message: string | null) => void;
  setGeoNotice: (message: string | null) => void;
  dismissNotification: (id: string) => void;
  clearAllNotifications: () => void;

  setSqliteSyncMetrics: (metrics: SqliteWriteMetricsSnapshot) => void;
}

export const useWorkspaceStore = create<WorkspaceStoreState>()(
  subscribeWithSelector((set) => ({
    activeTab: 'scraper',
    visitedTabs: new Set<WorkspaceTabId>(['scraper']),
    isSidebarCollapsed: false,
    isMobileNavOpen: false,
    hasOpenedCommandPalette: false,
    isCommandPaletteOpen: false,
    isAssistantOpen: false,

    themeConfig: { ...DEFAULT_STUDIO_THEME_CONFIG },
    themeHydrated: false,
    showCapturePreviews: true,
    relayUrl: '',
    instagramMaxPosts: 200,
    activeExportPreset: null,
    isSetupWizardOpen: false,
    setupWizardState: { ...DEFAULT_SETUP_WIZARD_STATE },

    trayImages: [],

    editorRequestedTool: null,
    galleryRequestedSource: null,
    galleryActiveSource: 'local',
    headerFolderNavBySource: { local: null, smb: null },
    requestedSettingsSection: null,
    editorSeedImages: [],
    gifSeedImages: [],
    classifierSeedImages: [],
    gemmaSeedImages: [],
    imageGenSeedImage: null,
    imageGenBatchSeeds: [],
    pixelBlastIncoming: null,
    pendingImageGenDraft: null,
    seededChatPrompt: null,

    notifications: [],

    sqliteSync: {
      pendingCount: 0,
      batchesFlushed: 0,
      coalescedWritesSaved: 0,
      dedupedWritesSkipped: 0,
      lastSyncedAt: null,
    },

    setActiveTab: (tab) =>
      set((state) => {
        if (state.activeTab === tab && state.visitedTabs.has(tab)) return state;
        const visitedTabs = state.visitedTabs.has(tab)
          ? state.visitedTabs
          : new Set(state.visitedTabs).add(tab);
        return { activeTab: tab, visitedTabs };
      }),

    markTabVisited: (tab) =>
      set((state) => {
        if (state.visitedTabs.has(tab)) return state;
        const visitedTabs = new Set(state.visitedTabs);
        visitedTabs.add(tab);
        return { visitedTabs };
      }),

    setIsSidebarCollapsed: (updater) =>
      set((state) => ({ isSidebarCollapsed: resolveUpdater(updater, state.isSidebarCollapsed) })),

    setIsMobileNavOpen: (updater) =>
      set((state) => ({ isMobileNavOpen: resolveUpdater(updater, state.isMobileNavOpen) })),

    openCommandPalette: () =>
      set({ hasOpenedCommandPalette: true, isCommandPaletteOpen: true }),

    closeCommandPalette: () => set({ isCommandPaletteOpen: false }),

    toggleCommandPalette: () =>
      set((state) => ({
        hasOpenedCommandPalette: true,
        isCommandPaletteOpen: !state.isCommandPaletteOpen,
      })),

    setIsAssistantOpen: (updater) =>
      set((state) => ({ isAssistantOpen: resolveUpdater(updater, state.isAssistantOpen) })),

    setThemeConfig: (updater) =>
      set((state) => ({
        themeConfig: sanitizeStudioThemeConfig(resolveUpdater(updater, state.themeConfig)),
      })),

    setThemeHydrated: (themeHydrated) => set({ themeHydrated }),

    setShowCapturePreviews: (updater) =>
      set((state) => ({ showCapturePreviews: resolveUpdater(updater, state.showCapturePreviews) })),

    setRelayUrl: (relayUrl) => set({ relayUrl }),

    setInstagramMaxPosts: (updater) =>
      set((state) => ({ instagramMaxPosts: resolveUpdater(updater, state.instagramMaxPosts) })),

    setActiveExportPreset: (activeExportPreset) => set({ activeExportPreset }),

    setIsSetupWizardOpen: (updater) =>
      set((state) => ({ isSetupWizardOpen: resolveUpdater(updater, state.isSetupWizardOpen) })),

    setSetupWizardState: (updater) =>
      set((state) => ({ setupWizardState: resolveUpdater(updater, state.setupWizardState) })),

    setTrayImages: (updater) =>
      set((state) => ({ trayImages: resolveUpdater(updater, state.trayImages) })),

    stageInTray: (targets, customNotice) =>
      set((state) => {
        if (!targets.length) return state;
        const nextTray = mergeWorkingTrayItems(state.trayImages, targets).next;
        const msg = customNotice || `Staged ${targets.length} image(s) in Working Tray.`;
        return {
          trayImages: nextTray,
          notifications: enqueueNotification(state.notifications, { message: msg }),
        };
      }),

    removeTrayItem: (id) =>
      set((state) => ({
        trayImages: state.trayImages.filter((item) => item.id !== id),
      })),

    clearTray: () =>
      set((state) => ({
        trayImages: [],
        notifications: enqueueNotification(state.notifications, {
          message: 'Cleared Working Tray.',
        }),
      })),

    setEditorRequestedTool: (editorRequestedTool) => set({ editorRequestedTool }),
    setGalleryRequestedSource: (galleryRequestedSource) => set({ galleryRequestedSource }),
    setGalleryActiveSource: (galleryActiveSource) =>
      set((state) =>
        state.galleryActiveSource === galleryActiveSource ? state : { galleryActiveSource }
      ),
    setHeaderFolderNav: (source, nav) =>
      set((state) => {
        if (areHeaderFolderNavsEqual(state.headerFolderNavBySource[source], nav)) {
          return state;
        }
        return {
          headerFolderNavBySource: {
            ...state.headerFolderNavBySource,
            [source]: nav,
          },
        };
      }),
    setRequestedSettingsSection: (requestedSettingsSection) => set({ requestedSettingsSection }),
    setEditorSeedImages: (editorSeedImages) => set({ editorSeedImages }),
    setGifSeedImages: (gifSeedImages) => set({ gifSeedImages }),
    setClassifierSeedImages: (classifierSeedImages) => set({ classifierSeedImages }),
    setGemmaSeedImages: (gemmaSeedImages) => set({ gemmaSeedImages }),
    setImageGenSeedImage: (imageGenSeedImage) => set({ imageGenSeedImage }),
    setImageGenBatchSeeds: (imageGenBatchSeeds) => set({ imageGenBatchSeeds }),
    setPixelBlastIncoming: (pixelBlastIncoming) => set({ pixelBlastIncoming }),
    setPendingImageGenDraft: (pendingImageGenDraft) => set({ pendingImageGenDraft }),
    setSeededChatPrompt: (seededChatPrompt) => set({ seededChatPrompt }),

    showToast: (message, options) =>
      set((state) => ({
        notifications: enqueueNotification(state.notifications, { message, ...options }),
      })),

    setErrorMessage: (message) =>
      set((state) => {
        const withoutErrors = clearNotificationsByVariant(state.notifications, 'error');
        return {
          notifications: message
            ? enqueueNotification(withoutErrors, { variant: 'error', message })
            : withoutErrors,
        };
      }),

    setGeoNotice: (message) =>
      set((state) => {
        const withoutWarnings = clearNotificationsByVariant(state.notifications, 'warning');
        return {
          notifications: message
            ? enqueueNotification(withoutWarnings, {
                variant: 'warning',
                title: 'Notice',
                message,
              })
            : withoutWarnings,
        };
      }),

    dismissNotification: (id) =>
      set((state) => ({
        notifications: removeNotificationFromList(state.notifications, id),
      })),

    clearAllNotifications: () => set({ notifications: [] }),

    setSqliteSyncMetrics: (sqliteSync) => set({ sqliteSync }),
  }))
);
