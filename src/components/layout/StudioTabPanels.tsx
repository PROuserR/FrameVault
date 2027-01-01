'use client';

import { useEffect, type ComponentProps } from 'react';
import dynamic from 'next/dynamic';
import type { WorkspaceTabId } from '@/components/layout/Header';
import { ScraperControls } from '@/components/scraper/ScraperControls';
import type { NestedGalleryQueue as NestedGalleryQueueComponent } from '@/components/scraper/NestedGalleryQueue';
import type { LinkQueuePanel as LinkQueuePanelComponent } from '@/components/scraper/LinkQueuePanel';
import type { GalleryView as GalleryViewComponent } from '@/components/scraper/GalleryView';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { StudioThemeConfig } from '@/utils/settings/studioThemes';
import type { NotificationInput } from '@/utils/core/notificationLogic';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { useCaptureStore } from '@/stores/useCaptureStore';
import { pauseAllActiveMediaElements } from '@/utils/media/mediaMemoryManager';
import { StudioErrorBoundary } from '@/components/diagnostics/StudioErrorBoundary';
import { addBreadcrumb } from '@/utils/diagnostics/clientReporter';

const StudioChunkLoadingFallback = () => (
  <div
    aria-label="Loading studio workspace"
    className="fv-surface rounded-2xl p-5 sm:p-6 min-h-[340px] space-y-5"
  >
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-2 w-56 max-w-full">
        <div className="h-4 w-40 rounded-md fv-shimmer" />
        <div className="h-3 w-56 rounded-md fv-shimmer" />
      </div>
      <div className="h-9 w-28 rounded-xl fv-shimmer" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      <div className="h-44 rounded-xl fv-shimmer" />
      <div className="h-44 rounded-xl fv-shimmer hidden sm:block" />
      <div className="h-44 rounded-xl fv-shimmer hidden lg:block" />
    </div>
  </div>
);

const NestedGalleryQueue = dynamic(
  () => import('@/components/scraper/NestedGalleryQueue').then((m) => m.NestedGalleryQueue),
  { ssr: false }
);
const LinkQueuePanel = dynamic(
  () => import('@/components/scraper/LinkQueuePanel').then((m) => m.LinkQueuePanel),
  { ssr: false }
);
const GalleryView = dynamic(
  () => import('@/components/scraper/GalleryView').then((m) => m.GalleryView),
  { ssr: false }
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

type CaptureScraperControlsActions = Omit<
  ComponentProps<typeof ScraperControls>,
  | 'currentUrl'
  | 'relayUrl'
  | 'geoBlocked'
  | 'instagramSession'
  | 'onInstagramSessionChange'
  | 'instagramMaxPosts'
  | 'onInstagramMaxPostsChange'
  | 'instagramLoginRequired'
  | 'requestedMode'
  | 'onModeHandled'
  | 'onModeChange'
  | 'compactHeader'
  | 'showPreviews'
  | 'onToggleShowPreviews'
>;

type CaptureGalleryViewActions = Omit<
  ComponentProps<typeof GalleryViewComponent>,
  | 'images'
  | 'pageTitle'
  | 'sourceUrl'
  | 'unshrunkCount'
  | 'onSelectImage'
  | 'faceScanMap'
  | 'faceScanStatus'
  | 'hasMorePosts'
  | 'totalProfilePosts'
  | 'showPreviews'
  | 'onToggleShowPreviews'
  | 'triageMap'
  | 'ratingMap'
  | 'onSetTriage'
  | 'onSetRating'
>;

export interface StudioTabPanelsProps {
  activeTab: WorkspaceTabId;
  hasLinkQueueItems: boolean;
  isLoadingCapture: boolean;
  scraperControlsProps: CaptureScraperControlsActions;
  linkQueuePanelProps: ComponentProps<typeof LinkQueuePanelComponent>;
  nestedGalleryQueueProps:
    | (ComponentProps<typeof NestedGalleryQueueComponent> & { hasResults: boolean })
    | null;
  galleryViewProps: CaptureGalleryViewActions;
  onOpenChatForPrompt: (seedPrompt: string, initImageDataUrl?: string) => void;
  onOpenSetupDocs: () => void;
  themeConfig: StudioThemeConfig;
  onChangeThemeConfig: (next: StudioThemeConfig) => void;
  onToggleLightDark: () => void;
  isSidebarCollapsed: boolean;
  onToggleSidebarCollapsed: () => void;
  onToggleCapturePreviews: (nextValue?: boolean) => void;
  onRelayUrlChange: (nextRelay: string) => void;
  onInstagramMaxPostsChange: (next: number) => void;
  onExportProjectZip: () => void;
  isExportingZip: boolean;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onOpenSetupWizard: () => void;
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

function CaptureTabPanel({
  hasLinkQueueItems,
  isLoadingCapture,
  scraperControlsProps,
  linkQueuePanelProps,
  nestedGalleryQueueProps,
  galleryViewProps,
  onToggleCapturePreviews,
  onInstagramMaxPostsChange,
}: Pick<
  StudioTabPanelsProps,
  | 'hasLinkQueueItems'
  | 'isLoadingCapture'
  | 'scraperControlsProps'
  | 'linkQueuePanelProps'
  | 'nestedGalleryQueueProps'
  | 'galleryViewProps'
  | 'onToggleCapturePreviews'
  | 'onInstagramMaxPostsChange'
>) {
  const images = useCaptureStore((s) => s.images);
  const pageTitle = useCaptureStore((s) => s.pageTitle);
  const sourceUrl = useCaptureStore((s) => s.sourceUrl);
  const unshrunkCount = useCaptureStore((s) => s.unshrunkCount);
  const activeCaptureMode = useCaptureStore((s) => s.activeCaptureMode);
  const isGeoBlocked = useCaptureStore((s) => s.isGeoBlocked);
  const instagramSession = useCaptureStore((s) => s.instagramSession);
  const isInstagramLoginRequired = useCaptureStore((s) => s.isInstagramLoginRequired);
  const requestedMode = useCaptureStore((s) => s.requestedMode);
  const instagramContinuation = useCaptureStore((s) => s.instagramContinuation);
  const faceScanMap = useCaptureStore((s) => s.faceScanMap);
  const faceScanStatus = useCaptureStore((s) => s.faceScanStatus);
  const triageMap = useCaptureStore((s) => s.triageMap);
  const ratingMap = useCaptureStore((s) => s.ratingMap);

  const setSelectedImage = useCaptureStore((s) => s.setSelectedImage);
  const setInstagramSession = useCaptureStore((s) => s.setInstagramSession);
  const clearRequestedMode = useCaptureStore((s) => s.clearRequestedMode);
  const setActiveCaptureMode = useCaptureStore((s) => s.setActiveCaptureMode);
  const setTriage = useCaptureStore((s) => s.setTriage);
  const setRating = useCaptureStore((s) => s.setRating);

  const relayUrl = useWorkspaceStore((s) => s.relayUrl);
  const instagramMaxPosts = useWorkspaceStore((s) => s.instagramMaxPosts);
  const showCapturePreviews = useWorkspaceStore((s) => s.showCapturePreviews);

  const showLinkQueuePanel = activeCaptureMode === 'links' || hasLinkQueueItems;

  return (
    <div id="tabpanel-scraper" role="tabpanel" className="space-y-6 animate-panel-enter">
      <ScraperControls
        {...scraperControlsProps}
        currentUrl={sourceUrl}
        relayUrl={relayUrl}
        geoBlocked={isGeoBlocked}
        instagramSession={instagramSession}
        onInstagramSessionChange={setInstagramSession}
        instagramMaxPosts={instagramMaxPosts}
        onInstagramMaxPostsChange={onInstagramMaxPostsChange}
        instagramLoginRequired={isInstagramLoginRequired}
        requestedMode={requestedMode}
        onModeHandled={clearRequestedMode}
        onModeChange={setActiveCaptureMode}
        compactHeader={images.length > 0 || Boolean(nestedGalleryQueueProps)}
        showPreviews={showCapturePreviews}
        onToggleShowPreviews={onToggleCapturePreviews}
      />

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
            <div key={idx} className="fv-surface rounded-xl overflow-hidden animate-pulse">
              <div className="aspect-[4/3] bg-[#EEEEEC] dark:bg-[#18181D]" />
              <div className="p-3.5 space-y-2.5">
                <div className="h-3.5 w-3/4 bg-[#EEEEEC] dark:bg-[#18181D] rounded" />
                <div className="h-3 w-1/2 bg-[#F6F6F4] dark:bg-[#141418] rounded" />
              </div>
            </div>
          ))}
        </div>
      )}

      {images.length > 0 && (
        <GalleryView
          {...galleryViewProps}
          images={images}
          pageTitle={pageTitle}
          sourceUrl={sourceUrl}
          unshrunkCount={unshrunkCount}
          onSelectImage={setSelectedImage}
          faceScanMap={faceScanMap}
          faceScanStatus={faceScanStatus}
          hasMorePosts={Boolean(instagramContinuation?.hasMore)}
          totalProfilePosts={instagramContinuation?.totalProfilePosts}
          showPreviews={showCapturePreviews}
          onToggleShowPreviews={onToggleCapturePreviews}
          triageMap={triageMap}
          ratingMap={ratingMap}
          onSetTriage={setTriage}
          onSetRating={setRating}
        />
      )}
    </div>
  );
}

function GalleryTabPanel({
  showToast,
  onSendToEditor,
  onSendToGif,
  onSendToClassifier,
  onSendToVision,
  onSendToImageGen,
  onSendToPixelBlast,
  onStageInTray,
}: Pick<
  StudioTabPanelsProps,
  | 'showToast'
  | 'onSendToEditor'
  | 'onSendToGif'
  | 'onSendToClassifier'
  | 'onSendToVision'
  | 'onSendToImageGen'
  | 'onSendToPixelBlast'
  | 'onStageInTray'
>) {
  const galleryRequestedSource = useWorkspaceStore((s) => s.galleryRequestedSource);
  const setGalleryRequestedSource = useWorkspaceStore((s) => s.setGalleryRequestedSource);

  return (
    <div id="tabpanel-gallery" role="tabpanel" className="block animate-panel-enter">
      <UnifiedGalleryStudio
        requestedSource={galleryRequestedSource}
        onClearRequestedSource={() => setGalleryRequestedSource(null)}
        onNotify={showToast}
        onSendToImageEditor={onSendToEditor}
        onSendToGifMaker={onSendToGif}
        onSendToHumanClassifier={onSendToClassifier}
        onSendToGemmaCaptioner={onSendToVision}
        onSendToImageGen={onSendToImageGen}
        onSendToPixelBlast={onSendToPixelBlast}
        onStageInTray={onStageInTray}
      />
    </div>
  );
}

function EditorTabPanel({
  showToast,
  onStageEditedInTray,
}: Pick<StudioTabPanelsProps, 'showToast' | 'onStageEditedInTray'>) {
  const editorSeedImages = useWorkspaceStore((s) => s.editorSeedImages);
  const setEditorSeedImages = useWorkspaceStore((s) => s.setEditorSeedImages);
  const editorRequestedTool = useWorkspaceStore((s) => s.editorRequestedTool);
  const setEditorRequestedTool = useWorkspaceStore((s) => s.setEditorRequestedTool);
  const sourceUrl = useCaptureStore((s) => s.sourceUrl);

  return (
    <div id="tabpanel-editor" role="tabpanel" className="block animate-panel-enter">
      <UnifiedPhotoEditor
        seededScrapedImages={editorSeedImages}
        seededSourceUrl={sourceUrl}
        requestedTool={editorRequestedTool}
        onClearRequestedTool={() => setEditorRequestedTool(null)}
        onClearSeeded={() => setEditorSeedImages([])}
        onNotify={showToast}
        onStageInTray={onStageEditedInTray}
      />
    </div>
  );
}

function GifTabPanel({ showToast }: Pick<StudioTabPanelsProps, 'showToast'>) {
  const gifSeedImages = useWorkspaceStore((s) => s.gifSeedImages);
  const setGifSeedImages = useWorkspaceStore((s) => s.setGifSeedImages);
  const sourceUrl = useCaptureStore((s) => s.sourceUrl);

  return (
    <div id="tabpanel-gif" role="tabpanel" className="block animate-panel-enter">
      <GifMakerStudio
        seededScrapedImages={gifSeedImages}
        seededSourceUrl={sourceUrl}
        onClearSeeded={() => setGifSeedImages([])}
        onNotify={showToast}
      />
    </div>
  );
}

function ClassifierTabPanel({ showToast }: Pick<StudioTabPanelsProps, 'showToast'>) {
  const classifierSeedImages = useWorkspaceStore((s) => s.classifierSeedImages);
  const setClassifierSeedImages = useWorkspaceStore((s) => s.setClassifierSeedImages);
  const sourceUrl = useCaptureStore((s) => s.sourceUrl);

  return (
    <div id="tabpanel-classifier" role="tabpanel" className="block animate-panel-enter">
      <HumanClassifierStudio
        seededScrapedImages={classifierSeedImages}
        seededSourceUrl={sourceUrl}
        onClearSeeded={() => setClassifierSeedImages([])}
        onNotify={showToast}
      />
    </div>
  );
}

function ImageGenTabPanel({
  onOpenChatForPrompt,
  onOpenSetupDocs,
  onSendToEditor,
  onSendToGif,
  onSendToVision,
  onStageInTray,
  showToast,
}: Pick<
  StudioTabPanelsProps,
  | 'onOpenChatForPrompt'
  | 'onOpenSetupDocs'
  | 'onSendToEditor'
  | 'onSendToGif'
  | 'onSendToVision'
  | 'onStageInTray'
  | 'showToast'
>) {
  const imageGenSeedImage = useWorkspaceStore((s) => s.imageGenSeedImage);
  const setImageGenSeedImage = useWorkspaceStore((s) => s.setImageGenSeedImage);
  const imageGenBatchSeeds = useWorkspaceStore((s) => s.imageGenBatchSeeds);
  const setImageGenBatchSeeds = useWorkspaceStore((s) => s.setImageGenBatchSeeds);
  const pendingImageGenDraft = useWorkspaceStore((s) => s.pendingImageGenDraft);
  const setPendingImageGenDraft = useWorkspaceStore((s) => s.setPendingImageGenDraft);

  return (
    <div id="tabpanel-generate" role="tabpanel" className="block animate-panel-enter">
      <ImageGenStudio
        seededInitImage={imageGenSeedImage}
        onClearSeededInit={() => setImageGenSeedImage(null)}
        seededBatchImages={imageGenBatchSeeds}
        onClearSeededBatch={() => setImageGenBatchSeeds([])}
        pendingPromptDraft={pendingImageGenDraft}
        onClearPendingPromptDraft={() => setPendingImageGenDraft(null)}
        onOpenChatForPrompt={onOpenChatForPrompt}
        onNotify={showToast}
        onSendToImageEditor={onSendToEditor}
        onSendToGifMaker={onSendToGif}
        onSendToGemmaCaptioner={onSendToVision}
        onStageInTray={onStageInTray}
        onOpenSetupDocs={onOpenSetupDocs}
      />
    </div>
  );
}

function PixelBlastTabPanel({
  onSendToEditor,
  onSendToGif,
  onSendToImageGen,
  onStageInTray,
  showToast,
}: Pick<
  StudioTabPanelsProps,
  'onSendToEditor' | 'onSendToGif' | 'onSendToImageGen' | 'onStageInTray' | 'showToast'
>) {
  const images = useCaptureStore((s) => s.images);
  const trayImages = useWorkspaceStore((s) => s.trayImages);
  const pixelBlastIncoming = useWorkspaceStore((s) => s.pixelBlastIncoming);

  return (
    <div id="tabpanel-pixelblast" role="tabpanel" className="block animate-panel-enter">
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
    </div>
  );
}

function SettingsTabPanel({
  themeConfig,
  onChangeThemeConfig,
  onToggleLightDark,
  isSidebarCollapsed,
  onToggleSidebarCollapsed,
  onToggleCapturePreviews,
  onRelayUrlChange,
  onInstagramMaxPostsChange,
  onExportProjectZip,
  isExportingZip,
  onSelectTab,
  onOpenSetupWizard,
  onOpenSetupDocs,
  showToast,
}: Pick<
  StudioTabPanelsProps,
  | 'themeConfig'
  | 'onChangeThemeConfig'
  | 'onToggleLightDark'
  | 'isSidebarCollapsed'
  | 'onToggleSidebarCollapsed'
  | 'onToggleCapturePreviews'
  | 'onRelayUrlChange'
  | 'onInstagramMaxPostsChange'
  | 'onExportProjectZip'
  | 'isExportingZip'
  | 'onSelectTab'
  | 'onOpenSetupWizard'
  | 'onOpenSetupDocs'
  | 'showToast'
>) {
  const showCapturePreviews = useWorkspaceStore((s) => s.showCapturePreviews);
  const relayUrl = useWorkspaceStore((s) => s.relayUrl);
  const instagramMaxPosts = useWorkspaceStore((s) => s.instagramMaxPosts);
  const requestedSettingsSection = useWorkspaceStore((s) => s.requestedSettingsSection);
  const instagramSession = useCaptureStore((s) => s.instagramSession);
  const setInstagramSession = useCaptureStore((s) => s.setInstagramSession);

  return (
    <div id="tabpanel-settings" role="tabpanel" className="block animate-panel-enter">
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
        onInstagramSessionChange={setInstagramSession}
        instagramMaxPosts={instagramMaxPosts}
        onInstagramMaxPostsChange={onInstagramMaxPostsChange}
        onExportProjectZip={onExportProjectZip}
        isExportingZip={isExportingZip}
        onSelectTab={onSelectTab}
        onOpenSetupWizard={onOpenSetupWizard}
        onOpenSetupDocs={onOpenSetupDocs}
        requestedSectionTarget={requestedSettingsSection}
        onNotify={showToast}
      />
    </div>
  );
}

export function StudioTabPanels(props: StudioTabPanelsProps) {
  const { activeTab } = props;

  useEffect(() => {
    pauseAllActiveMediaElements();
    addBreadcrumb('navigation', `Switched to studio: ${activeTab}`, { studio: activeTab });
  }, [activeTab]);

  return (
    <StudioErrorBoundary key={activeTab} scopeLabel={`Studio (${activeTab})`}>
      <div className="space-y-6">
      {activeTab === 'scraper' && (
        <CaptureTabPanel
          hasLinkQueueItems={props.hasLinkQueueItems}
          isLoadingCapture={props.isLoadingCapture}
          scraperControlsProps={props.scraperControlsProps}
          linkQueuePanelProps={props.linkQueuePanelProps}
          nestedGalleryQueueProps={props.nestedGalleryQueueProps}
          galleryViewProps={props.galleryViewProps}
          onToggleCapturePreviews={props.onToggleCapturePreviews}
          onInstagramMaxPostsChange={props.onInstagramMaxPostsChange}
        />
      )}

      {activeTab === 'gallery' && (
        <GalleryTabPanel
          showToast={props.showToast}
          onSendToEditor={props.onSendToEditor}
          onSendToGif={props.onSendToGif}
          onSendToClassifier={props.onSendToClassifier}
          onSendToVision={props.onSendToVision}
          onSendToImageGen={props.onSendToImageGen}
          onSendToPixelBlast={props.onSendToPixelBlast}
          onStageInTray={props.onStageInTray}
        />
      )}

      {activeTab === 'editor' && (
        <EditorTabPanel
          showToast={props.showToast}
          onStageEditedInTray={props.onStageEditedInTray}
        />
      )}

      {activeTab === 'gif' && <GifTabPanel showToast={props.showToast} />}

      {activeTab === 'classifier' && <ClassifierTabPanel showToast={props.showToast} />}

      {activeTab === 'generate' && (
        <ImageGenTabPanel
          onOpenChatForPrompt={props.onOpenChatForPrompt}
          onOpenSetupDocs={props.onOpenSetupDocs}
          onSendToEditor={props.onSendToEditor}
          onSendToGif={props.onSendToGif}
          onSendToVision={props.onSendToVision}
          onStageInTray={props.onStageInTray}
          showToast={props.showToast}
        />
      )}

      {activeTab === 'pixelblast' && (
        <PixelBlastTabPanel
          onSendToEditor={props.onSendToEditor}
          onSendToGif={props.onSendToGif}
          onSendToImageGen={props.onSendToImageGen}
          onStageInTray={props.onStageInTray}
          showToast={props.showToast}
        />
      )}

      {activeTab === 'docs' && (
        <div id="tabpanel-docs" role="tabpanel" className="block animate-panel-enter">
          <DeploymentDocs />
        </div>
      )}

      {activeTab === 'settings' && (
        <SettingsTabPanel
          themeConfig={props.themeConfig}
          onChangeThemeConfig={props.onChangeThemeConfig}
          onToggleLightDark={props.onToggleLightDark}
          isSidebarCollapsed={props.isSidebarCollapsed}
          onToggleSidebarCollapsed={props.onToggleSidebarCollapsed}
          onToggleCapturePreviews={props.onToggleCapturePreviews}
          onRelayUrlChange={props.onRelayUrlChange}
          onInstagramMaxPostsChange={props.onInstagramMaxPostsChange}
          onExportProjectZip={props.onExportProjectZip}
          isExportingZip={props.isExportingZip}
          onSelectTab={props.onSelectTab}
          onOpenSetupWizard={props.onOpenSetupWizard}
          onOpenSetupDocs={props.onOpenSetupDocs}
          showToast={props.showToast}
        />
      )}
      </div>
    </StudioErrorBoundary>
  );
}
