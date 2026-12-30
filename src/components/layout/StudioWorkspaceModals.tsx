'use client';

import type { ComponentProps } from 'react';
import dynamic from 'next/dynamic';
import { NotificationDock } from '@/components/layout/NotificationDock';
import type { WorkspaceTabId } from '@/components/layout/Header';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { NotificationInput } from '@/utils/core/notificationLogic';
import type { StudioThemeConfig } from '@/utils/settings/studioThemes';
import type { SetupWizardConfig } from '@/utils/settings/setupWizardLogic';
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
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { useCaptureStore } from '@/stores/useCaptureStore';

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

function CaptureLightboxSlot({
  onDeepResolve,
  onSendToPixelBlast,
}: {
  onDeepResolve: (image: ScrapedImage) => Promise<void>;
  onSendToPixelBlast: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
}) {
  const selectedImage = useCaptureStore((s) => s.selectedImage);
  const images = useCaptureStore((s) => s.images);
  const sourceUrl = useCaptureStore((s) => s.sourceUrl);
  const triageFlag = useCaptureStore((s) =>
    s.selectedImage ? s.triageMap[s.selectedImage.id] || null : null
  );
  const starRating = useCaptureStore((s) =>
    s.selectedImage ? s.ratingMap[s.selectedImage.id] || 0 : 0
  );
  const setTriage = useCaptureStore((s) => s.setTriage);
  const setRating = useCaptureStore((s) => s.setRating);
  const closeLightbox = useCaptureStore((s) => s.closeLightbox);
  const navigateLightbox = useCaptureStore((s) => s.navigateLightbox);

  if (!selectedImage) return null;

  return (
    <LightboxModal
      image={selectedImage}
      images={images}
      sourcePageUrl={sourceUrl}
      triageFlag={triageFlag}
      starRating={starRating}
      onSetTriage={(id, flag) => setTriage([id], flag)}
      onSetRating={(id, stars) => setRating([id], stars)}
      onClose={closeLightbox}
      onNavigate={navigateLightbox}
      onDeepResolve={onDeepResolve}
      onSendToPixelBlast={(img) => onSendToPixelBlast(img, 'Capture Studio')}
    />
  );
}

function ChecksumVerifierSlot({
  onDownloadMissingFromChecksum,
  showToast,
}: {
  onDownloadMissingFromChecksum: (missing: ScrapedImage[]) => void | Promise<void>;
  showToast: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
}) {
  const checksumModalState = useCaptureStore((s) => s.checksumModalState);
  const pageTitle = useCaptureStore((s) => s.pageTitle);
  const sourceUrl = useCaptureStore((s) => s.sourceUrl);
  const closeChecksumModal = useCaptureStore((s) => s.closeChecksumModal);
  const relayUrl = useWorkspaceStore((s) => s.relayUrl);

  if (!checksumModalState?.isOpen) return null;

  return (
    <ChecksumVerifierModal
      isOpen={checksumModalState.isOpen}
      onClose={closeChecksumModal}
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
  );
}

function CommandPaletteSlot({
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
}: {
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
}) {
  const hasOpenedCommandPalette = useWorkspaceStore((s) => s.hasOpenedCommandPalette);
  const isCommandPaletteOpen = useWorkspaceStore((s) => s.isCommandPaletteOpen);
  const closeCommandPalette = useWorkspaceStore((s) => s.closeCommandPalette);

  if (!hasOpenedCommandPalette && !isCommandPaletteOpen) return null;

  return (
    <CommandPalette
      isOpen={isCommandPaletteOpen}
      onClose={closeCommandPalette}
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
  );
}

function SetupWizardSlot({
  themeConfig,
  isSidebarCollapsed,
  onChangeThemeConfig,
  onApplySetupWizard,
  onDismissSetupWizard,
}: {
  themeConfig: StudioThemeConfig;
  isSidebarCollapsed: boolean;
  onChangeThemeConfig: (next: StudioThemeConfig) => void;
  onApplySetupWizard: (config: SetupWizardConfig) => void;
  onDismissSetupWizard: (dontShowAgain: boolean) => void;
}) {
  const isSetupWizardOpen = useWorkspaceStore((s) => s.isSetupWizardOpen);
  const setupWizardState = useWorkspaceStore((s) => s.setupWizardState);
  const showCapturePreviews = useWorkspaceStore((s) => s.showCapturePreviews);

  if (!isSetupWizardOpen) return null;

  return (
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
  );
}

function FloatingAssistantSlot({
  activeTab,
  onSendPromptDraftToGen,
  onNavigateFromAssistant,
  onExecuteAssistantAction,
  onRouteAssistantArtifact,
  showToast,
}: {
  activeTab: WorkspaceTabId;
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
}) {
  const isAssistantOpen = useWorkspaceStore((s) => s.isAssistantOpen);
  const setIsAssistantOpen = useWorkspaceStore((s) => s.setIsAssistantOpen);
  const trayCount = useWorkspaceStore((s) => s.trayImages.length);
  const gemmaSeedImages = useWorkspaceStore((s) => s.gemmaSeedImages);
  const setGemmaSeedImages = useWorkspaceStore((s) => s.setGemmaSeedImages);
  const seededChatPrompt = useWorkspaceStore((s) => s.seededChatPrompt);
  const setSeededChatPrompt = useWorkspaceStore((s) => s.setSeededChatPrompt);
  const extractedCount = useCaptureStore((s) => s.images.length);

  return (
    <FloatingAssistant
      isOpen={isAssistantOpen}
      onOpenChange={setIsAssistantOpen}
      activeTab={activeTab}
      extractedCount={extractedCount}
      trayCount={trayCount}
      seededImages={gemmaSeedImages}
      onClearSeeded={() => setGemmaSeedImages([])}
      seededChatPrompt={seededChatPrompt}
      onClearSeededChatPrompt={() => setSeededChatPrompt(null)}
      onSendPromptToImageGen={onSendPromptDraftToGen}
      onNavigateToStudio={onNavigateFromAssistant}
      onExecuteAppAction={onExecuteAssistantAction}
      onRouteArtifact={onRouteAssistantArtifact}
      onNotify={showToast}
    />
  );
}

export interface StudioWorkspaceModalsProps {
  onDeepResolve: (image: ScrapedImage) => Promise<void>;
  onSendToPixelBlast: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
  onDownloadMissingFromChecksum: (missing: ScrapedImage[]) => void | Promise<void>;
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
  themeConfig: StudioThemeConfig;
  isSidebarCollapsed: boolean;
  onChangeThemeConfig: (next: StudioThemeConfig) => void;
  onApplySetupWizard: (config: SetupWizardConfig) => void;
  onDismissSetupWizard: (dontShowAgain: boolean) => void;
  notificationDockProps: ComponentProps<typeof NotificationDock>;
  activeTab: WorkspaceTabId;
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
  onDeepResolve,
  onSendToPixelBlast,
  onDownloadMissingFromChecksum,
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
  themeConfig,
  isSidebarCollapsed,
  onChangeThemeConfig,
  onApplySetupWizard,
  onDismissSetupWizard,
  notificationDockProps,
  activeTab,
  onSendPromptDraftToGen,
  onNavigateFromAssistant,
  onExecuteAssistantAction,
  onRouteAssistantArtifact,
  showToast,
}: StudioWorkspaceModalsProps) {
  return (
    <>
      <CaptureLightboxSlot
        onDeepResolve={onDeepResolve}
        onSendToPixelBlast={onSendToPixelBlast}
      />

      <ChecksumVerifierSlot
        onDownloadMissingFromChecksum={onDownloadMissingFromChecksum}
        showToast={showToast}
      />

      <CommandPaletteSlot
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

      <SetupWizardSlot
        themeConfig={themeConfig}
        isSidebarCollapsed={isSidebarCollapsed}
        onChangeThemeConfig={onChangeThemeConfig}
        onApplySetupWizard={onApplySetupWizard}
        onDismissSetupWizard={onDismissSetupWizard}
      />

      <NotificationDock {...notificationDockProps} />

      <FloatingAssistantSlot
        activeTab={activeTab}
        onSendPromptDraftToGen={onSendPromptDraftToGen}
        onNavigateFromAssistant={onNavigateFromAssistant}
        onExecuteAssistantAction={onExecuteAssistantAction}
        onRouteAssistantArtifact={onRouteAssistantArtifact}
        showToast={showToast}
      />
    </>
  );
}
