'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LOCAL_IMAGE_GEN_SETTINGS_EVENT,
  loadImageGenSettings,
  type ImageGenEndpointSettings,
} from '@/utils/image-gen/localImageGenConfig';
import { generateImagesWithLocalBackend } from '@/utils/image-gen/localImageGenClient';
import { ensureImageDataUrlInBrowser } from '@/utils/assistant/customLlmClient';
import {
  buildChatImageRequestParams,
  loadChatImageAspectRatio,
  resolveComfyChatSettings,
  saveChatImageAspectRatio,
  type ChatGeneratedImageItem,
  type ChatImageCommand,
} from '@/utils/assistant/chatImageGenLogic';
import type { PromptAspectRatio } from '@/utils/image-gen/promptArchitectLogic';

export function useComfyChatImageGenerator() {
  const [rawImageSettings, setRawImageSettings] = useState<ImageGenEndpointSettings>(() =>
    loadImageGenSettings()
  );
  const [aspectRatio, setAspectRatioState] = useState<PromptAspectRatio>(() =>
    loadChatImageAspectRatio()
  );
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());

  useEffect(() => {
    const syncSettings = (ev: Event) => {
      const detail = (ev as CustomEvent<ImageGenEndpointSettings>).detail;
      setRawImageSettings(detail ?? loadImageGenSettings());
    };
    window.addEventListener(LOCAL_IMAGE_GEN_SETTINGS_EVENT, syncSettings);
    return () => window.removeEventListener(LOCAL_IMAGE_GEN_SETTINGS_EVENT, syncSettings);
  }, []);

  useEffect(() => {
    const controllers = abortControllersRef.current;
    return () => {
      controllers.forEach((ctrl) => ctrl.abort());
      controllers.clear();
    };
  }, []);

  const comfySettings = useMemo(
    () => resolveComfyChatSettings(rawImageSettings),
    [rawImageSettings]
  );

  const setAspectRatio = useCallback((next: PromptAspectRatio) => {
    setAspectRatioState(next);
    saveChatImageAspectRatio(next);
  }, []);

  const cancelItem = useCallback((itemId: string) => {
    const ctrl = abortControllersRef.current.get(itemId);
    if (ctrl) {
      ctrl.abort();
      abortControllersRef.current.delete(itemId);
    }
  }, []);

  const startGeneration = useCallback(
    async (options: {
      itemId: string;
      command: ChatImageCommand;
      referenceDataUrl?: string;
      onUpdate: (patch: Partial<ChatGeneratedImageItem>) => void;
    }): Promise<ChatGeneratedImageItem | null> => {
      const { itemId, command, referenceDataUrl, onUpdate } = options;

      let resolvedRef: string | undefined;
      if (command.mode === 'img2img' && referenceDataUrl) {
        try {
          resolvedRef = referenceDataUrl.startsWith('data:')
            ? referenceDataUrl
            : await ensureImageDataUrlInBrowser(referenceDataUrl, 2048);
        } catch {
          resolvedRef = undefined;
        }
      }

      const built = buildChatImageRequestParams(command, comfySettings, resolvedRef);

      const initialItem: ChatGeneratedImageItem = {
        id: itemId,
        prompt: built.composedPrompt,
        rawPrompt: command.prompt,
        negativePrompt: built.composedNegative,
        aspectRatio: command.aspectRatio,
        width: built.width,
        height: built.height,
        mode: built.reqParams.mode,
        status: 'generating',
        progress: 0.08,
        statusText: `Connecting to ComfyUI (${comfySettings.baseUrl})...`,
        referenceDataUrl: resolvedRef,
        styleIds: command.styleIds,
        followUp: command.followUp,
      };

      onUpdate(initialItem);

      const controller = new AbortController();
      abortControllersRef.current.set(itemId, controller);

      try {
        const artifacts = await generateImagesWithLocalBackend(comfySettings, built.reqParams, {
          signal: controller.signal,
          onStatus: (statusText) => {
            onUpdate({ statusText });
          },
          onProgress: (progress) => {
            onUpdate({ progress });
          },
        });

        const first = artifacts[0];
        if (!first?.dataUrl) {
          throw new Error('ComfyUI completed without returning an image.');
        }

        const donePatch: Partial<ChatGeneratedImageItem> = {
          status: 'done',
          progress: 1,
          statusText: '',
          dataUrl: first.dataUrl,
          width: first.width || built.width,
          height: first.height || built.height,
          seed: first.seed,
          model: first.model || comfySettings.model || 'ComfyUI',
          durationMs: first.durationMs,
          error: undefined,
        };
        onUpdate(donePatch);
        return { ...initialItem, ...donePatch };
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted) {
          const cancelledPatch: Partial<ChatGeneratedImageItem> = {
            status: 'error',
            progress: 0,
            statusText: '',
            error: 'Cancelled.',
          };
          onUpdate(cancelledPatch);
          return null;
        }
        const errMsg = err?.message || 'Could not reach ComfyUI API.';
        onUpdate({
          status: 'error',
          progress: 0,
          statusText: '',
          error: errMsg,
        });
        return null;
      } finally {
        abortControllersRef.current.delete(itemId);
      }
    },
    [comfySettings]
  );

  return {
    comfySettings,
    setComfySettings: setRawImageSettings,
    aspectRatio,
    setAspectRatio,
    cancelItem,
    startGeneration,
  };
}
