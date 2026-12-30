'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback } from 'react';
import type { WorkspaceTabId } from '@/components/layout/Header';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { UnifiedEditorTool } from '@/utils/editor/unifiedEditorLogic';
import type { ImageGenPromptDraft } from '@/utils/image-gen/promptArchitectLogic';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { useCaptureStore } from '@/stores/useCaptureStore';

export function useWorkspaceHandoffs(handleSelectTab: (tab: WorkspaceTabId) => void) {
  const handleStageInTray = useWorkspaceStore((s) => s.stageInTray);

  const handleStageEditedInTray = useCallback(
    (targets: ScrapedImage[]) => {
      useWorkspaceStore
        .getState()
        .stageInTray(targets, `Staged ${targets.length} edited image(s) in Working Tray.`);
    },
    []
  );

  const handleSendToEditor = useCallback(
    (targets: ScrapedImage[]) => {
      useWorkspaceStore.getState().setEditorSeedImages(targets);
      handleSelectTab('editor');
    },
    [handleSelectTab]
  );

  const handleSendToGif = useCallback(
    (targets: ScrapedImage[]) => {
      useWorkspaceStore.getState().setGifSeedImages(targets);
      handleSelectTab('gif');
    },
    [handleSelectTab]
  );

  const handleSendToClassifier = useCallback(
    (targets: ScrapedImage[]) => {
      useWorkspaceStore.getState().setClassifierSeedImages(targets);
      handleSelectTab('classifier');
    },
    [handleSelectTab]
  );

  const handleSendToVision = useCallback((targets: ScrapedImage[]) => {
    const ws = useWorkspaceStore.getState();
    ws.setGemmaSeedImages(targets);
    ws.setIsAssistantOpen(true);
  }, []);

  const handleSendToImageGen = useCallback(
    (target: ScrapedImage | ScrapedImage[]) => {
      const ws = useWorkspaceStore.getState();
      if (Array.isArray(target)) {
        if (target.length > 1) {
          ws.setImageGenBatchSeeds(target);
        } else if (target[0]) {
          ws.setImageGenSeedImage(target[0]);
        } else {
          return;
        }
      } else {
        ws.setImageGenSeedImage(target);
      }
      handleSelectTab('generate');
    },
    [handleSelectTab]
  );

  const handleSendToPixelBlast = useCallback(
    (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => {
      const chosen = Array.isArray(target) ? target[0] : target;
      if (!chosen) return;
      useWorkspaceStore.getState().setPixelBlastIncoming({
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

  const handleOpenChatForPrompt = useCallback((seedPrompt: string, initImageDataUrl?: string) => {
    const ws = useWorkspaceStore.getState();
    ws.setSeededChatPrompt({
      id: `seed-${Date.now()}`,
      text: seedPrompt,
      imageDataUrl: initImageDataUrl,
    });
    ws.setIsAssistantOpen(true);
  }, []);

  const handleSendPromptDraftToGen = useCallback(
    (draft: ImageGenPromptDraft) => {
      useWorkspaceStore.getState().setPendingImageGenDraft(draft);
      handleSelectTab('generate');
    },
    [handleSelectTab]
  );

  const handleNavigateFromAssistant = useCallback(
    (tab: WorkspaceTabId, editorTool?: UnifiedEditorTool) => {
      if (editorTool) {
        useWorkspaceStore.getState().setEditorRequestedTool(editorTool);
      }
      handleSelectTab(tab);
    },
    [handleSelectTab]
  );

  const handleOpenGallerySource = useCallback(
    (source: 'local' | 'smb') => {
      useWorkspaceStore.getState().setGalleryRequestedSource(source);
      handleSelectTab('gallery');
    },
    [handleSelectTab]
  );

  const handleOpenSmbGallery = useCallback(() => {
    useWorkspaceStore.getState().setGalleryRequestedSource('smb');
    handleSelectTab('gallery');
  }, [handleSelectTab]);

  const handleOpenFormatConverter = useCallback(() => {
    useWorkspaceStore.getState().setEditorRequestedTool('convert');
    handleSelectTab('editor');
  }, [handleSelectTab]);

  const handleOpenSetupDocs = useCallback(() => handleSelectTab('docs'), [handleSelectTab]);

  const handleOpenAssistant = useCallback(() => {
    useWorkspaceStore.getState().setIsAssistantOpen(true);
  }, []);

  const handleOpenLinkQueueMode = useCallback(() => {
    useCaptureStore.getState().setRequestedMode('links');
  }, []);

  const handleOpenNestedMode = useCallback(() => {
    useCaptureStore.getState().setRequestedMode('nested');
  }, []);

  const handleOpenInstagramMode = useCallback(() => {
    useCaptureStore.getState().setRequestedMode('instagram');
  }, []);

  return {
    handleStageInTray,
    handleStageEditedInTray,
    handleSendToEditor,
    handleSendToGif,
    handleSendToClassifier,
    handleSendToVision,
    handleSendToImageGen,
    handleSendToPixelBlast,
    handleOpenChatForPrompt,
    handleSendPromptDraftToGen,
    handleNavigateFromAssistant,
    handleOpenGallerySource,
    handleOpenSmbGallery,
    handleOpenFormatConverter,
    handleOpenSetupDocs,
    handleOpenAssistant,
    handleOpenLinkQueueMode,
    handleOpenNestedMode,
    handleOpenInstagramMode,
  };
}
