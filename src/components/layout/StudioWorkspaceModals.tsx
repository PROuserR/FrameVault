'use client';

import type { ComponentProps } from 'react';
import dynamic from 'next/dynamic';
import { NotificationDock } from '@/components/layout/NotificationDock';
import type { WorkspaceTabId } from '@/components/layout/Header';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { NotificationInput } from '@/utils/core/notificationLogic';
import type { ChecksumModalState } from '@/hooks/useDownloadPipelines';
import type { RatingMap, TriageFlag, TriageMap } from '@/utils/gallery/galleryTriageLogic';
import type { StudioThemeConfig } from '@/utils/settings/studioThemes';
import type { SetupWizardConfig, SetupWizardState } from '@/utils/settings/setupWizardLogic';
import type { ImageGenPromptDraft } from '@/utils/image-gen/promptArchitectLogic';
import type { UnifiedEditorTool } from '@/utils/editor/unifiedEditorLogic';
import type {
  AssistantTaskAction,
  AssistantTaskArtifactPreview,
} from '@/utils/assistant/assistantTaskRunner';
import type {
  AssistantActionExecutionContext,
  AssistantActionExecutionOutcome,
} from '@/components/assistant/FloatingAssistant';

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

export interface StudioWorkspaceModalsProps {
  selectedImage: ScrapedImage | null;
  images: ScrapedImage[];
  trayImages: ScrapedImage[];
  pageTitle: string;
  sourceUrl: string;
  relayUrl: string;
  triageMap: TriageMap;
  ratingMap: RatingMap;
  onSetTriage: (ids: string[], flag: TriageFlag) => void;
  onSetRating: (ids: string[], stars: number) => void;
  onCloseLightbox: () => void;
  onNavigateLightbox: (direction: number) => void;
  onDeepResolve: (image: ScrapedImage) => Promise<void>;
  onSendToPixelBlast: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
  checksumModalState: ChecksumModalState | null;
  onCloseChecksumModal: () => void;
  onDownloadMissingFromChecksum: (missing: ScrapedImage[]) => void | Promise<void>;
  hasOpenedCommandPalette: boolean;
  isCommandPaletteOpen: boolean;
  onCloseCommandPalette: () => void;
  theme: 'light' | 'dark';
  themeName: string;
  onToggleTheme: () => void;
  onCycleTheme: () => void;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onOpenGallerySource: (source: 'local' | 'smb') => void;
  onOpenFormatConverter: () => void;
  onOpenAssistant: () => void;
  onRunNatureSample: () => void;
  onOpenLinkQueueMode: () => void;
  onOpenNestedMode: () => void;
  onOpenInstagramMode: () => void;
  onOpenSetupWizard: () => void;
  onExportProjectZip: () => void;
  isSetupWizardOpen: boolean;
  setupWizardState: SetupWizardState;
  themeConfig: StudioThemeConfig;
  isSidebarCollapsed: boolean;
  showCapturePreviews: boolean;
  onChangeThemeConfig: (next: StudioThemeConfig) => void;
  onApplySetupWizard: (config: SetupWizardConfig) => void;
  onDismissSetupWizard: (dontShowAgain: boolean) => void;
  notificationDockProps: ComponentProps<typeof NotificationDock>;
  isAssistantOpen: boolean;
  onAssistantOpenChange: (open: boolean) => void;
  activeTab: WorkspaceTabId;
  gemmaSeedImages: ScrapedImage[];
  onClearGemmaSeed: () => void;
  seededChatPrompt: {
    id: string;
    text: string;
    imageDataUrl?: string;
  } | null;
  onClearSeededChatPrompt: () => void;
  onSendPromptDraftToGen: (draft: ImageGenPromptDraft) => void;
  onNavigateFromAssistant: (tab: WorkspaceTabId, editorTool?: UnifiedEditorTool) => void;
  onExecuteAssistantAction: (
    action: AssistantTaskAction,
    context?: AssistantActionExecutionContext
  ) => Promise<AssistantActionExecutionOutcome>;
  onRouteAssistantArtifact: (
    artifact: AssistantTaskArtifactPreview,
    target: 'editor' | 'gif' | 'generate'
  ) => void;
  showToast: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
}

export function StudioWorkspaceModals({
  selectedImage,
  images,
  trayImages,
  pageTitle,
  sourceUrl,
  relayUrl,
  triageMap,
  ratingMap,
  onSetTriage,
  onSetRating,
  onCloseLightbox,
  onNavigateLightbox,
  onDeepResolve,
  onSendToPixelBlast,
  checksumModalState,
  onCloseChecksumModal,
  onDownloadMissingFromChecksum,
  hasOpenedCommandPalette,
  isCommandPaletteOpen,
  onCloseCommandPalette,
  theme,
  themeName,
  onToggleTheme,
  onCycleTheme,
  onSelectTab,
  onOpenGallerySource,
  onOpenFormatConverter,
  onOpenAssistant,
  onRunNatureSample,
  onOpenLinkQueueMode,
  onOpenNestedMode,
  onOpenInstagramMode,
  onOpenSetupWizard,
  onExportProjectZip,
  isSetupWizardOpen,
  setupWizardState,
  themeConfig,
  isSidebarCollapsed,
  showCapturePreviews,
  onChangeThemeConfig,
  onApplySetupWizard,
  onDismissSetupWizard,
  notificationDockProps,
  isAssistantOpen,
  onAssistantOpenChange,
  activeTab,
  gemmaSeedImages,
  onClearGemmaSeed,
  seededChatPrompt,
  onClearSeededChatPrompt,
  onSendPromptDraftToGen,
  onNavigateFromAssistant,
  onExecuteAssistantAction,
  onRouteAssistantArtifact,
  showToast,
}: StudioWorkspaceModalsProps) {
  return (
    <>
      {selectedImage && (
        <LightboxModal
          image={selectedImage}
          images={images}
          sourcePageUrl={sourceUrl}
          triageFlag={triageMap[selectedImage.id] || null}
          starRating={ratingMap[selectedImage.id] || 0}
          onSetTriage={(id, flag) => onSetTriage([id], flag)}
          onSetRating={(id, stars) => onSetRating([id], stars)}
          onClose={onCloseLightbox}
          onNavigate={onNavigateLightbox}
          onDeepResolve={onDeepResolve}
          onSendToPixelBlast={(img) => onSendToPixelBlast(img, 'Capture Studio')}
        />
      )}

      {checksumModalState?.isOpen && (
        <ChecksumVerifierModal
          isOpen={checksumModalState.isOpen}
          onClose={onCloseChecksumModal}
          images={checksumModalState.images}
          pageTitle={pageTitle}
          sourceUrl={sourceUrl}
          relayUrl={relayUrl}
          initialEntries={checksumModalState.initialEntries}
          archiveMeta={checksumModalState.archiveMeta}
          initialTab={checksumModalState.initialTab}
          onDownloadMissing={onDownloadMissingFromChecksum}
          onNotify={showToast}
        />
      )}

      {(hasOpenedCommandPalette || isCommandPaletteOpen) && (
        <CommandPalette
          isOpen={isCommandPaletteOpen}
          onClose={onCloseCommandPalette}
          theme={theme}
          themeName={themeName}
          onToggleTheme={onToggleTheme}
          onCycleTheme={onCycleTheme}
          onSelectTab={onSelectTab}
          onOpenGallerySource={onOpenGallerySource}
          onOpenFormatConverter={onOpenFormatConverter}
          onOpenAssistant={onOpenAssistant}
          onRunNatureSample={onRunNatureSample}
          onOpenLinkQueueMode={onOpenLinkQueueMode}
          onOpenNestedMode={onOpenNestedMode}
          onOpenInstagramMode={onOpenInstagramMode}
          onOpenSetupWizard={onOpenSetupWizard}
          onExportProjectZip={onExportProjectZip}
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
          onPreviewThemeConfig={onChangeThemeConfig}
          onApply={onApplySetupWizard}
          onDismiss={onDismissSetupWizard}
        />
      )}

      <NotificationDock {...notificationDockProps} />

      <FloatingAssistant
        isOpen={isAssistantOpen}
        onOpenChange={onAssistantOpenChange}
        activeTab={activeTab}
        extractedCount={images.length}
        trayCount={trayImages.length}
        seededImages={gemmaSeedImages}
        onClearSeeded={onClearGemmaSeed}
        seededChatPrompt={seededChatPrompt}
        onClearSeededChatPrompt={onClearSeededChatPrompt}
        onSendPromptToImageGen={onSendPromptDraftToGen}
        onNavigateToStudio={onNavigateFromAssistant}
        onExecuteAppAction={onExecuteAssistantAction}
        onRouteArtifact={onRouteAssistantArtifact}
        onNotify={showToast}
      />
    </>
  );
}
