'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import type {
  ImageGenResolutionMode,
  ReferenceImageSlot,
} from '@/utils/image-gen/localImageGenConfig';
import type {
  BatchQueueItem,
  BatchResolutionMode,
} from '@/utils/image-gen/batchImageGenLogic';
import {
  DEFAULT_INPAINT_SETTINGS,
  DEFAULT_OUTPAINT_SETTINGS,
  type Img2ImgEditSubMode,
  type InpaintSettings,
  type InpaintTool,
  type MaskCoverageStats,
  type OutpaintGeometry,
  type OutpaintSettings,
} from '@/utils/image-gen/inpaintOutpaintLogic';

export function useImageGenCanvasState() {
  const [initImageDataUrl, setInitImageDataUrl] = useState<string>('');
  const [extraReferences, setExtraReferences] = useState<ReferenceImageSlot[]>([]);
  const [img2imgInputMode, setImg2imgInputMode] = useState<'single' | 'batch'>('single');
  const [img2imgSubMode, setImg2imgSubMode] = useState<Img2ImgEditSubMode>('standard');
  const [img2imgResolutionMode, setImg2imgResolutionMode] =
    useState<ImageGenResolutionMode>('original');
  const [inpaintTool, setInpaintTool] = useState<InpaintTool>('brush');
  const [inpaintBrushSize, setInpaintBrushSize] = useState<number>(42);
  const [inpaintSettings, setInpaintSettings] = useState<InpaintSettings>(() => ({
    ...DEFAULT_INPAINT_SETTINGS,
  }));
  const [inpaintMaskDataUrl, setInpaintMaskDataUrl] = useState<string>('');
  const [inpaintMaskStats, setInpaintMaskStats] = useState<MaskCoverageStats | null>(null);
  const [sourceNaturalSize, setSourceNaturalSize] = useState<{ width: number; height: number }>({
    width: 1024,
    height: 1024,
  });
  const [outpaintSettings, setOutpaintSettings] = useState<OutpaintSettings>(() => ({
    padding: { ...DEFAULT_OUTPAINT_SETTINGS.padding },
    feather: DEFAULT_OUTPAINT_SETTINGS.feather,
    edgeFill: DEFAULT_OUTPAINT_SETTINGS.edgeFill,
  }));
  const [outpaintCompositeDataUrl, setOutpaintCompositeDataUrl] = useState<string>('');
  const [outpaintMaskDataUrl, setOutpaintMaskDataUrl] = useState<string>('');
  const [outpaintGeo, setOutpaintGeo] = useState<OutpaintGeometry | null>(null);
  const [stageViewMode, setStageViewMode] = useState<'editor' | 'output'>('editor');

  const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);
  const [batchResolutionMode, setBatchResolutionMode] =
    useState<BatchResolutionMode>('original');
  const [isRunningBatch, setIsRunningBatch] = useState<boolean>(false);
  const [batchProgressText, setBatchProgressText] = useState<string>('');
  const [isExportingBatchZip, setIsExportingBatchZip] = useState<boolean>(false);

  const [isDragOverImg2Img, setIsDragOverImg2Img] = useState<boolean>(false);
  const [isDragOverExtraRefs, setIsDragOverExtraRefs] = useState<boolean>(false);

  return {
    initImageDataUrl,
    setInitImageDataUrl,
    extraReferences,
    setExtraReferences,
    img2imgInputMode,
    setImg2imgInputMode,
    img2imgSubMode,
    setImg2imgSubMode,
    img2imgResolutionMode,
    setImg2imgResolutionMode,
    inpaintTool,
    setInpaintTool,
    inpaintBrushSize,
    setInpaintBrushSize,
    inpaintSettings,
    setInpaintSettings,
    inpaintMaskDataUrl,
    setInpaintMaskDataUrl,
    inpaintMaskStats,
    setInpaintMaskStats,
    sourceNaturalSize,
    setSourceNaturalSize,
    outpaintSettings,
    setOutpaintSettings,
    outpaintCompositeDataUrl,
    setOutpaintCompositeDataUrl,
    outpaintMaskDataUrl,
    setOutpaintMaskDataUrl,
    outpaintGeo,
    setOutpaintGeo,
    stageViewMode,
    setStageViewMode,
    batchQueue,
    setBatchQueue,
    batchResolutionMode,
    setBatchResolutionMode,
    isRunningBatch,
    setIsRunningBatch,
    batchProgressText,
    setBatchProgressText,
    isExportingBatchZip,
    setIsExportingBatchZip,
    isDragOverImg2Img,
    setIsDragOverImg2Img,
    isDragOverExtraRefs,
    setIsDragOverExtraRefs,
  };
}
