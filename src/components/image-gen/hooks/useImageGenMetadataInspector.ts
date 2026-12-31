'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useRef, useState } from 'react';
import {
  clampDimension,
  type ImageGenEndpointSettings,
  type ImageGenGenerationMode,
} from '@/utils/image-gen/localImageGenConfig';
import {
  parseAiImageMetadata,
  type ParsedAiImageMetadata,
} from '@/utils/image-gen/aiMetadataParser';

interface UseImageGenMetadataInspectorOptions {
  settings: ImageGenEndpointSettings;
  updateSettings: (next: ImageGenEndpointSettings) => void;
  autoMatchImageDimensions: (dataUrl: string) => void;
  setStudioWorkMode: (mode: 'single' | 'workflow' | 'album') => void;
  setMode: (mode: ImageGenGenerationMode) => void;
  setImg2imgInputMode: (mode: 'single' | 'batch') => void;
  setInitImageDataUrl: (url: string) => void;
  setPrompt: (value: string) => void;
  setNegativePrompt: (value: string) => void;
  setSelectedStyleIds: (ids: string[]) => void;
  setActiveQuickEditId: (id: string | null) => void;
  setWidth: (value: number) => void;
  setHeight: (value: number) => void;
  setActiveFamousPresetId: (id: string | null) => void;
  setSteps: (value: number) => void;
  setCfgScale: (value: number) => void;
  setSeed: (value: number) => void;
  setDenoisingStrength: (value: number) => void;
  setAvailableSamplers: React.Dispatch<React.SetStateAction<string[]>>;
  setSampler: (value: string) => void;
  setAvailableSchedulers: React.Dispatch<React.SetStateAction<string[]>>;
  setScheduler: (value: string) => void;
  setIsAutoTuned: (value: boolean) => void;
  setGenError: (msg: string | null) => void;
  setShowComfyWorkflowEditor: (open: boolean) => void;
  onNotify?: (message: string) => void;
}

export function useImageGenMetadataInspector({
  settings,
  updateSettings,
  autoMatchImageDimensions,
  setStudioWorkMode,
  setMode,
  setImg2imgInputMode,
  setInitImageDataUrl,
  setPrompt,
  setNegativePrompt,
  setSelectedStyleIds,
  setActiveQuickEditId,
  setWidth,
  setHeight,
  setActiveFamousPresetId,
  setSteps,
  setCfgScale,
  setSeed,
  setDenoisingStrength,
  setAvailableSamplers,
  setSampler,
  setAvailableSchedulers,
  setScheduler,
  setIsAutoTuned,
  setGenError,
  setShowComfyWorkflowEditor,
  onNotify,
}: UseImageGenMetadataInspectorOptions) {
  const [isDragOverMetadataStudio, setIsDragOverMetadataStudio] = useState<boolean>(false);
  const metadataDragDepthRef = useRef<number>(0);
  const [inspectedMetadata, setInspectedMetadata] =
    useState<ParsedAiImageMetadata | null>(null);
  const [inspectedImageDataUrl, setInspectedImageDataUrl] = useState<string>('');
  const [isReadingMetadata, setIsReadingMetadata] = useState<boolean>(false);

  const inspectAiMetadataFile = useCallback(
    async (file: File) => {
      if (
        !file.type.startsWith('image/') &&
        !/\.(png|jpe?g|webp)$/i.test(file.name)
      ) {
        onNotify?.('Drop a PNG, JPEG, or WebP image to read AI metadata.');
        return;
      }

      setIsReadingMetadata(true);
      setGenError(null);
      try {
        const buffer = await file.arrayBuffer();
        const parsed = await parseAiImageMetadata(new Uint8Array(buffer), file.name);

        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () =>
            resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        });

        setInspectedMetadata(parsed);
        setInspectedImageDataUrl(dataUrl);

        if (parsed.hasAiMetadata) {
          onNotify?.(`Extracted ${parsed.sourceLabel} metadata from "${file.name}".`);
        } else {
          onNotify?.(`No AI generation metadata found in "${file.name}".`);
        }
      } catch {
        setGenError('Could not read metadata from the dropped image file.');
      } finally {
        setIsReadingMetadata(false);
      }
    },
    [onNotify, setGenError]
  );

  const applyMetadataToStudio = useCallback(
    (
      meta: ParsedAiImageMetadata,
      options: { applyPrompt: boolean; applyParams: boolean }
    ) => {
      setGenError(null);
      setStudioWorkMode('single');

      if (options.applyPrompt) {
        if (meta.prompt) {
          setPrompt(meta.prompt);
        }
        if (meta.negativePrompt !== undefined) {
          setNegativePrompt(meta.negativePrompt);
        }
        setSelectedStyleIds([]);
        setActiveQuickEditId(null);
      }

      if (options.applyParams) {
        if (meta.width && meta.height) {
          setWidth(clampDimension(meta.width));
          setHeight(clampDimension(meta.height));
          setActiveFamousPresetId(null);
        }
        if (meta.steps !== undefined && Number.isFinite(meta.steps)) {
          setSteps(Math.max(1, Math.min(150, Math.round(meta.steps))));
        }
        if (meta.cfgScale !== undefined && Number.isFinite(meta.cfgScale)) {
          setCfgScale(Math.max(0, Math.min(30, Number(meta.cfgScale))));
        }
        if (meta.seed !== undefined && Number.isFinite(meta.seed)) {
          setSeed(Math.trunc(meta.seed));
        }
        if (
          meta.denoisingStrength !== undefined &&
          Number.isFinite(meta.denoisingStrength)
        ) {
          setDenoisingStrength(
            Math.max(0.05, Math.min(1, Number(meta.denoisingStrength)))
          );
        }
        if (meta.sampler) {
          const nextSampler = meta.sampler.trim();
          if (nextSampler) {
            setAvailableSamplers((prev) =>
              prev.includes(nextSampler) ? prev : [nextSampler, ...prev]
            );
            setSampler(nextSampler);
          }
        }
        if (meta.scheduler) {
          const nextScheduler = meta.scheduler.trim();
          if (nextScheduler) {
            setAvailableSchedulers((prev) =>
              prev.includes(nextScheduler) ? prev : [nextScheduler, ...prev]
            );
            setScheduler(nextScheduler);
          }
        }
        setIsAutoTuned(false);
      }

      if (options.applyPrompt && options.applyParams) {
        onNotify?.(
          `Applied prompt and generation settings from "${meta.filename}".`
        );
      } else if (options.applyPrompt) {
        onNotify?.(`Applied prompt from "${meta.filename}".`);
      } else if (options.applyParams) {
        onNotify?.(`Copied generation settings from "${meta.filename}".`);
      }
    },
    [
      onNotify,
      setGenError,
      setStudioWorkMode,
      setPrompt,
      setNegativePrompt,
      setSelectedStyleIds,
      setActiveQuickEditId,
      setWidth,
      setHeight,
      setActiveFamousPresetId,
      setSteps,
      setCfgScale,
      setSeed,
      setDenoisingStrength,
      setAvailableSamplers,
      setSampler,
      setAvailableSchedulers,
      setScheduler,
      setIsAutoTuned,
    ]
  );

  const handleUseInspectedInAiEdit = useCallback(() => {
    if (!inspectedImageDataUrl || !inspectedMetadata) return;
    setStudioWorkMode('single');
    setMode('img2img');
    setImg2imgInputMode('single');
    setInitImageDataUrl(inspectedImageDataUrl);
    autoMatchImageDimensions(inspectedImageDataUrl);
    onNotify?.(`Loaded "${inspectedMetadata.filename}" into AI Edit.`);
  }, [
    inspectedImageDataUrl,
    inspectedMetadata,
    autoMatchImageDimensions,
    onNotify,
    setStudioWorkMode,
    setMode,
    setImg2imgInputMode,
    setInitImageDataUrl,
  ]);

  const handleLoadComfyWorkflowFromMetadata = useCallback(() => {
    if (!inspectedMetadata) return;
    const graphJson =
      inspectedMetadata.comfyPromptJson || inspectedMetadata.comfyWorkflowJson;
    if (!graphJson) return;

    updateSettings({
      ...settings,
      backend: 'comfyui',
      comfyPipeline: 'custom-json',
      comfyWorkflowTemplate: graphJson,
    });
    setShowComfyWorkflowEditor(true);
    applyMetadataToStudio(inspectedMetadata, {
      applyPrompt: true,
      applyParams: true,
    });
    onNotify?.(
      `Loaded ComfyUI API graph & settings from "${inspectedMetadata.filename}".`
    );
  }, [
    inspectedMetadata,
    settings,
    updateSettings,
    applyMetadataToStudio,
    setShowComfyWorkflowEditor,
    onNotify,
  ]);

  const handleStudioMetadataDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    metadataDragDepthRef.current += 1;
    setIsDragOverMetadataStudio(true);
  };

  const handleStudioMetadataDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOverMetadataStudio) {
      setIsDragOverMetadataStudio(true);
    }
  };

  const handleStudioMetadataDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    metadataDragDepthRef.current = Math.max(0, metadataDragDepthRef.current - 1);
    if (metadataDragDepthRef.current === 0) {
      setIsDragOverMetadataStudio(false);
    }
  };

  const handleStudioMetadataDrop = (e: React.DragEvent<HTMLElement>) => {
    metadataDragDepthRef.current = 0;
    setIsDragOverMetadataStudio(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    e.preventDefault();
    void inspectAiMetadataFile(file);
  };

  const clearInspectedMetadata = useCallback(() => {
    setInspectedMetadata(null);
    setInspectedImageDataUrl('');
  }, []);

  return {
    isDragOverMetadataStudio,
    inspectedMetadata,
    inspectedImageDataUrl,
    isReadingMetadata,
    inspectAiMetadataFile,
    applyMetadataToStudio,
    handleUseInspectedInAiEdit,
    handleLoadComfyWorkflowFromMetadata,
    handleStudioMetadataDragEnter,
    handleStudioMetadataDragOver,
    handleStudioMetadataDragLeave,
    handleStudioMetadataDrop,
    clearInspectedMetadata,
  };
}
