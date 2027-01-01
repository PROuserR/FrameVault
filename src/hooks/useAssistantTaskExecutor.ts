'use client';

import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type {
  AssistantTaskAction,
  AssistantTaskArtifactPreview,
} from '@/utils/assistant/assistantTaskRunner';
import type {
  AssistantActionExecutionContext,
  AssistantActionExecutionOutcome,
} from '@/components/assistant/FloatingAssistant';
import type { WorkspaceTabId } from '@/components/layout/Header';
import type { ExtractorMode } from '@/components/scraper/ScraperControls';
import {
  classifyResolution,
  type ScrapedImage,
} from '@/utils/scraper/scraperLogic';
import {
  STUDIO_THEME_PRESETS,
  type StudioThemeConfig,
} from '@/utils/settings/studioThemes';
import {
  createVirtualAlbum,
  searchWorkspaceSqlite,
} from '@/utils/core/workspaceSqliteClient';
import type { ImageGenPromptDraft } from '@/utils/image-gen/promptArchitectLogic';
import type { UnifiedEditorTool } from '@/utils/editor/unifiedEditorLogic';
import type { NotificationInput } from '@/utils/core/notificationLogic';

interface UseAssistantTaskExecutorOptions {
  relayUrl: string;
  imagesCount: number;
  setThemeConfig: Dispatch<SetStateAction<StudioThemeConfig>>;
  setEditorRequestedTool: Dispatch<SetStateAction<UnifiedEditorTool | null>>;
  setGalleryRequestedSource: Dispatch<SetStateAction<'local' | 'smb' | null>>;
  setRequestedMode: Dispatch<SetStateAction<ExtractorMode | null>>;
  setPendingImageGenDraft: Dispatch<SetStateAction<ImageGenPromptDraft | null>>;
  handleSelectTab: (tab: WorkspaceTabId) => void;
  handleToggleTheme: () => void;
  handleCycleTheme: () => void;
  handleScrape: (
    url: string,
    customHtml?: string,
    followLinkedPages?: boolean,
    relayOverride?: string
  ) => Promise<void> | void;
  handleExportProjectZip: () => Promise<void>;
  handleSendToEditor: (targets: ScrapedImage[]) => void;
  handleSendToGif: (targets: ScrapedImage[]) => void;
  handleSendToClassifier: (targets: ScrapedImage[]) => void;
  handleSendToImageGen: (target: ScrapedImage) => void;
  handleStageInTray: (targets: ScrapedImage[], message?: string) => void;
  showToast: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
}

export function useAssistantTaskExecutor({
  relayUrl,
  imagesCount,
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
}: UseAssistantTaskExecutorOptions) {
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
          const { SAMPLE_PRESETS } = await import('@/utils/scraper/samplePages');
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
          if (imagesCount === 0) {
            return {
              ok: false,
              error: 'No extracted images in Capture Studio yet to export as .ZIP.',
            };
          }
          void handleExportProjectZip();
          return { ok: true, detail: `Exporting ${imagesCount} images as .ZIP` };
        }

        case 'generate_workflow': {
          return await new Promise<AssistantActionExecutionOutcome>((resolve) => {
            const timeout = window.setTimeout(() => {
              resolve({
                ok: false,
                error: 'Timed out waiting for AI Image Gen Workflow to compile.',
              });
            }, 30000);
            const autoStart = action.autoStart !== false;
            setPendingImageGenDraft({
              id: `assistant-wf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              prompt: action.brief,
              sourceLabel: 'Chatbot Brief Planner',
              workflowBrief: action.brief,
              workflowPlan: action.workflowPlan,
              workflowAutoStart: autoStart,
              initImageDataUrl: context?.attachmentDataUrl,
              onWorkflowComplete: (res) => {
                window.clearTimeout(timeout);
                if (!res.ok) {
                  resolve({ ok: false, error: res.error || 'Workflow compilation failed.' });
                  return;
                }
                const summary = `Compiled ${res.totalImages ?? 0} images across ${res.stageCount ?? 0} stages`;
                const suffix = res.autoStartSkippedOffline
                  ? ' (staged — connect local backend or switch to Online Gemini to render)'
                  : autoStart
                    ? ' & started generating in AI Image Gen'
                    : ' — staged in AI Workflow';
                resolve({
                  ok: true,
                  detail: `${summary}${suffix}`,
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
              action.mode === 'img2img' &&
              Boolean(context?.attachmentDataUrl || action.useAttachment);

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
                    handleStageInTray(
                      [scraped],
                      'Assistant staged generated image in Working Tray.'
                    );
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
      imagesCount,
      relayUrl,
      setEditorRequestedTool,
      setGalleryRequestedSource,
      setPendingImageGenDraft,
      setRequestedMode,
      setThemeConfig,
      showToast,
    ]
  );

  return {
    artifactPreviewToScrapedImage,
    handleRouteAssistantArtifact,
    handleExecuteAssistantAction,
  };
}
