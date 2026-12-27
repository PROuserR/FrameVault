'use client';

import type { ComponentProps } from 'react';
import dynamic from 'next/dynamic';
import type { WorkspaceTabId } from '@/components/layout/Header';
import { ScraperControls } from '@/components/scraper/ScraperControls';
import { NestedGalleryQueue } from '@/components/scraper/NestedGalleryQueue';
import { LinkQueuePanel } from '@/components/scraper/LinkQueuePanel';
import { GalleryView } from '@/components/scraper/GalleryView';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { StudioThemeConfig } from '@/utils/settings/studioThemes';
import type { UnifiedEditorTool } from '@/utils/editor/unifiedEditorLogic';
import type { ImageGenPromptDraft } from '@/utils/image-gen/promptArchitectLogic';
import type { NotificationInput } from '@/utils/core/notificationLogic';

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

export function prefetchStudioChunk(tab: WorkspaceTabId): void {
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

export interface StudioTabPanelsProps {
  activeTab: WorkspaceTabId;
  visitedTabs: Set<WorkspaceTabId>;
  showLinkQueuePanel: boolean;
  isLoadingCapture: boolean;
  scraperControlsProps: ComponentProps<typeof ScraperControls>;
  linkQueuePanelProps: ComponentProps<typeof LinkQueuePanel>;
  nestedGalleryQueueProps: (ComponentProps<typeof NestedGalleryQueue> & { hasResults: boolean }) | null;
  galleryViewProps: ComponentProps<typeof GalleryView>;
  images: ScrapedImage[];
  trayImages: ScrapedImage[];
  sourceUrl: string;
  galleryRequestedSource: 'local' | 'smb' | null;
  onClearGalleryRequestedSource: () => void;
  editorSeedImages: ScrapedImage[];
  editorRequestedTool: UnifiedEditorTool | null;
  onClearEditorRequestedTool: () => void;
  onClearEditorSeed: () => void;
  gifSeedImages: ScrapedImage[];
  onClearGifSeed: () => void;
  classifierSeedImages: ScrapedImage[];
  onClearClassifierSeed: () => void;
  imageGenSeedImage: ScrapedImage | null;
  onClearImageGenSeed: () => void;
  imageGenBatchSeeds: ScrapedImage[];
  onClearImageGenBatchSeeds: () => void;
  pendingImageGenDraft: ImageGenPromptDraft | null;
  onClearPendingImageGenDraft: () => void;
  onOpenChatForPrompt: (seedPrompt: string, initImageDataUrl?: string) => void;
  onOpenSetupDocs: () => void;
  pixelBlastIncoming: {
    item: ScrapedImage;
    nonce: number;
    sourceLabel?: string;
  } | null;
  themeConfig: StudioThemeConfig;
  onChangeThemeConfig: (next: StudioThemeConfig) => void;
  onToggleLightDark: () => void;
  isSidebarCollapsed: boolean;
  onToggleSidebarCollapsed: () => void;
  showCapturePreviews: boolean;
  onToggleCapturePreviews: (nextValue?: boolean) => void;
  relayUrl: string;
  onRelayUrlChange: (nextRelay: string) => void;
  instagramSession: string;
  onInstagramSessionChange: (next: string) => void;
  instagramMaxPosts: number;
  onInstagramMaxPostsChange: (next: number) => void;
  onExportProjectZip: () => void;
  isExportingZip: boolean;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onOpenSetupWizard: () => void;
  requestedSettingsSection: {
    id: 'settings-section-account' | 'settings-section-backup';
    nonce: number;
  } | null;
  onSendToEditor: (targets: ScrapedImage[]) => void;
  onSendToGif: (targets: ScrapedImage[]) => void;
  onSendToClassifier: (targets: ScrapedImage[]) => void;
  onSendToVision: (targets: ScrapedImage[]) => void;
  onSendToImageGen: (target: ScrapedImage | ScrapedImage[]) => void;
  onSendToPixelBlast: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
  onStageInTray: (targets: ScrapedImage[], customNotice?: string) => void;
  onStageEditedInTray: (targets: ScrapedImage[]) => void;
  showToast: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
}

export function StudioTabPanels({
  activeTab,
  visitedTabs,
  showLinkQueuePanel,
  isLoadingCapture,
  scraperControlsProps,
  linkQueuePanelProps,
  nestedGalleryQueueProps,
  galleryViewProps,
  images,
  trayImages,
  sourceUrl,
  galleryRequestedSource,
  onClearGalleryRequestedSource,
  editorSeedImages,
  editorRequestedTool,
  onClearEditorRequestedTool,
  onClearEditorSeed,
  gifSeedImages,
  onClearGifSeed,
  classifierSeedImages,
  onClearClassifierSeed,
  imageGenSeedImage,
  onClearImageGenSeed,
  imageGenBatchSeeds,
  onClearImageGenBatchSeeds,
  pendingImageGenDraft,
  onClearPendingImageGenDraft,
  onOpenChatForPrompt,
  onOpenSetupDocs,
  pixelBlastIncoming,
  themeConfig,
  onChangeThemeConfig,
  onToggleLightDark,
  isSidebarCollapsed,
  onToggleSidebarCollapsed,
  showCapturePreviews,
  onToggleCapturePreviews,
  relayUrl,
  onRelayUrlChange,
  instagramSession,
  onInstagramSessionChange,
  instagramMaxPosts,
  onInstagramMaxPostsChange,
  onExportProjectZip,
  isExportingZip,
  onSelectTab,
  onOpenSetupWizard,
  requestedSettingsSection,
  onSendToEditor,
  onSendToGif,
  onSendToClassifier,
  onSendToVision,
  onSendToImageGen,
  onSendToPixelBlast,
  onStageInTray,
  onStageEditedInTray,
  showToast,
}: StudioTabPanelsProps) {
  return (
    <div className="space-y-6">
      {/* Tab 1: Capture Studio */}
      <div
        id="tabpanel-scraper"
        role="tabpanel"
        hidden={activeTab !== 'scraper'}
        className={activeTab === 'scraper' ? 'space-y-6 animate-panel-enter' : 'hidden'}
      >
        <ScraperControls {...scraperControlsProps} />

        {showLinkQueuePanel && <LinkQueuePanel {...linkQueuePanelProps} />}

        {nestedGalleryQueueProps && nestedGalleryQueueProps.hasResults && (
          <NestedGalleryQueue
            parentUrl={nestedGalleryQueueProps.parentUrl}
            parentTitle={nestedGalleryQueueProps.parentTitle}
            galleries={nestedGalleryQueueProps.galleries}
            selectedIds={nestedGalleryQueueProps.selectedIds}
            onToggleSelect={nestedGalleryQueueProps.onToggleSelect}
            onSelectAll={nestedGalleryQueueProps.onSelectAll}
            onScrapeSelected={nestedGalleryQueueProps.onScrapeSelected}
            onCancelCrawl={nestedGalleryQueueProps.onCancelCrawl}
            onClear={nestedGalleryQueueProps.onClear}
            crawlProgress={nestedGalleryQueueProps.crawlProgress}
          />
        )}

        {/* Loading Skeleton Grid matching contact-sheet cards */}
        {isLoadingCapture && images.length === 0 && (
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

        {images.length > 0 && <GalleryView {...galleryViewProps} />}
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
            onClearRequestedSource={onClearGalleryRequestedSource}
            onNotify={showToast}
            onSendToImageEditor={onSendToEditor}
            onSendToGifMaker={onSendToGif}
            onSendToHumanClassifier={onSendToClassifier}
            onSendToGemmaCaptioner={onSendToVision}
            onSendToImageGen={onSendToImageGen}
            onSendToPixelBlast={onSendToPixelBlast}
            onStageInTray={onStageInTray}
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
            onClearRequestedTool={onClearEditorRequestedTool}
            onClearSeeded={onClearEditorSeed}
            onNotify={showToast}
            onStageInTray={onStageEditedInTray}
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
            onClearSeeded={onClearGifSeed}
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
            onClearSeeded={onClearClassifierSeed}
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
            onClearSeededInit={onClearImageGenSeed}
            seededBatchImages={imageGenBatchSeeds}
            onClearSeededBatch={onClearImageGenBatchSeeds}
            pendingPromptDraft={pendingImageGenDraft}
            onClearPendingPromptDraft={onClearPendingImageGenDraft}
            onOpenChatForPrompt={onOpenChatForPrompt}
            onNotify={showToast}
            onSendToImageEditor={onSendToEditor}
            onSendToGifMaker={onSendToGif}
            onSendToGemmaCaptioner={onSendToVision}
            onStageInTray={onStageInTray}
            onOpenSetupDocs={onOpenSetupDocs}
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
            onSendToImageEditor={onSendToEditor}
            onSendToGifMaker={onSendToGif}
            onSendToImageGen={onSendToImageGen}
            onStageInTray={onStageInTray}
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
            onChangeThemeConfig={onChangeThemeConfig}
            onToggleLightDark={onToggleLightDark}
            isSidebarCollapsed={isSidebarCollapsed}
            onToggleSidebarCollapsed={onToggleSidebarCollapsed}
            showCapturePreviews={showCapturePreviews}
            onToggleCapturePreviews={onToggleCapturePreviews}
            relayUrl={relayUrl}
            onRelayUrlChange={onRelayUrlChange}
            instagramSession={instagramSession}
            onInstagramSessionChange={onInstagramSessionChange}
            instagramMaxPosts={instagramMaxPosts}
            onInstagramMaxPostsChange={onInstagramMaxPostsChange}
            onExportProjectZip={onExportProjectZip}
            isExportingZip={isExportingZip}
            onSelectTab={onSelectTab}
            onOpenSetupWizard={onOpenSetupWizard}
            requestedSectionTarget={requestedSettingsSection}
            onNotify={showToast}
          />
        )}
      </div>
    </div>
  );
}
