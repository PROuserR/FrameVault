'use client';

import React, { type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from 'react';
import {
  AlertCircle,
  Brush,
  CheckCircle2,
  ClipboardPaste,
  Expand,
  FileArchive,
  FolderOpen,
  ImagePlus,
  Loader2,
  Square,
  Upload,
  X,
} from 'lucide-react';
import {
  buildDefaultExtraReferenceRole,
  EXTRA_REFERENCE_ROLE_OPTIONS,
  type ImageGenEndpointSettings,
  MAX_EXTRA_REFERENCE_IMAGES,
  type ReferenceImageSlot,
} from '@/utils/image-gen/localImageGenConfig';
import {
  type ComfyPipelinePreset,
  QUICK_EDIT_CATEGORIES,
  type QuickEditCategory,
  type QuickEditPreset,
} from '@/utils/image-gen/comfyWorkflowUtils';
import {
  type BatchQueueItem,
  type BatchResolutionMode,
  MAX_BATCH_QUEUE_ITEMS,
  removeBatchQueueItem,
} from '@/utils/image-gen/batchImageGenLogic';
import type { ImageGenUiMode } from '@/utils/image-gen/imageGenUxLogic';
import {
  clampMaskBlur,
  clampOutpaintPad,
  computeOutpaintPresetPadding,
  INPAINT_FILL_MODE_OPTIONS,
  OUTPAINT_PRESET_BUTTONS,
  type Img2ImgEditSubMode,
  type InpaintFillMode,
  type InpaintSettings,
  type InpaintTool,
  type MaskCoverageStats,
  type OutpaintEdgeFill,
  type OutpaintGeometry,
  type OutpaintSettings,
} from '@/utils/image-gen/inpaintOutpaintLogic';

export interface Img2ImgControlsSectionProps {
  uiMode: ImageGenUiMode;
  settings: ImageGenEndpointSettings;
  isOnlineBackend: boolean;
  resolvedComfyPipeline: ComfyPipelinePreset;
  img2imgInputMode: 'single' | 'batch';
  setImg2imgInputMode: Dispatch<SetStateAction<'single' | 'batch'>>;
  img2imgSubMode: Img2ImgEditSubMode;
  setImg2imgSubMode: Dispatch<SetStateAction<Img2ImgEditSubMode>>;
  initImageDataUrl: string;
  setInitImageDataUrl: Dispatch<SetStateAction<string>>;
  matchedInputLabel: string;
  setMatchedInputLabel: Dispatch<SetStateAction<string>>;
  sourceNaturalSize: { width: number; height: number };
  denoisingStrength: number;
  setDenoisingStrength: Dispatch<SetStateAction<number>>;
  setIsAutoTuned: Dispatch<SetStateAction<boolean>>;
  setGenError: Dispatch<SetStateAction<string | null>>;
  setStageViewMode: Dispatch<SetStateAction<'editor' | 'output'>>;
  inpaintTool: InpaintTool;
  setInpaintTool: Dispatch<SetStateAction<InpaintTool>>;
  inpaintBrushSize: number;
  setInpaintBrushSize: Dispatch<SetStateAction<number>>;
  inpaintSettings: InpaintSettings;
  setInpaintSettings: Dispatch<SetStateAction<InpaintSettings>>;
  inpaintMaskStats: MaskCoverageStats | null;
  outpaintSettings: OutpaintSettings;
  setOutpaintSettings: Dispatch<SetStateAction<OutpaintSettings>>;
  outpaintGeo: OutpaintGeometry | null;
  isDragOverImg2Img: boolean;
  setIsDragOverImg2Img: Dispatch<SetStateAction<boolean>>;
  isDragOverExtraRefs: boolean;
  setIsDragOverExtraRefs: Dispatch<SetStateAction<boolean>>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  batchFilesInputRef: RefObject<HTMLInputElement | null>;
  batchFolderInputRef: MutableRefObject<HTMLInputElement | null>;
  extraRefsFileInputRef: RefObject<HTMLInputElement | null>;
  batchQueue: BatchQueueItem[];
  setBatchQueue: Dispatch<SetStateAction<BatchQueueItem[]>>;
  batchSummary: {
    total: number;
    pending: number;
    processing: number;
    done: number;
    error: number;
  };
  batchResolutionMode: BatchResolutionMode;
  setBatchResolutionMode: Dispatch<SetStateAction<BatchResolutionMode>>;
  isRunningBatch: boolean;
  isExportingBatchZip: boolean;
  extraReferences: ReferenceImageSlot[];
  setExtraReferences: Dispatch<SetStateAction<ReferenceImageSlot[]>>;
  quickEditCategory: QuickEditCategory;
  setQuickEditCategory: Dispatch<SetStateAction<QuickEditCategory>>;
  visibleQuickEditPresets: QuickEditPreset[];
  activeQuickEditId: string | null;
  activeQuickEditPreset: QuickEditPreset | null;
  setSelectedArtifactId: Dispatch<SetStateAction<string | null>>;
  setCompareMode: Dispatch<SetStateAction<boolean>>;
  handlePasteFromClipboardButton: () => Promise<void>;
  readInitImageFile: (file: File) => void;
  readBatchImageFiles: (files: FileList | File[]) => Promise<void>;
  readExtraReferenceFiles: (files: FileList | File[]) => Promise<void>;
  handleRetryFailedBatch: () => void;
  handleClearCompletedBatch: () => void;
  handleExportBatchZip: () => Promise<void>;
  handleApplyQuickEditPreset: (preset: QuickEditPreset) => void;
}

export const Img2ImgControlsSection: React.FC<Img2ImgControlsSectionProps> = ({
  uiMode,
  settings,
  isOnlineBackend,
  resolvedComfyPipeline,
  img2imgInputMode,
  setImg2imgInputMode,
  img2imgSubMode,
  setImg2imgSubMode,
  initImageDataUrl,
  setInitImageDataUrl,
  matchedInputLabel,
  setMatchedInputLabel,
  sourceNaturalSize,
  denoisingStrength,
  setDenoisingStrength,
  setIsAutoTuned,
  setGenError,
  setStageViewMode,
  inpaintTool,
  setInpaintTool,
  inpaintBrushSize,
  setInpaintBrushSize,
  inpaintSettings,
  setInpaintSettings,
  inpaintMaskStats,
  outpaintSettings,
  setOutpaintSettings,
  outpaintGeo,
  isDragOverImg2Img,
  setIsDragOverImg2Img,
  isDragOverExtraRefs,
  setIsDragOverExtraRefs,
  fileInputRef,
  batchFilesInputRef,
  batchFolderInputRef,
  extraRefsFileInputRef,
  batchQueue,
  setBatchQueue,
  batchSummary,
  batchResolutionMode,
  setBatchResolutionMode,
  isRunningBatch,
  isExportingBatchZip,
  extraReferences,
  setExtraReferences,
  quickEditCategory,
  setQuickEditCategory,
  visibleQuickEditPresets,
  activeQuickEditId,
  activeQuickEditPreset,
  setSelectedArtifactId,
  setCompareMode,
  handlePasteFromClipboardButton,
  readInitImageFile,
  readBatchImageFiles,
  readExtraReferenceFiles,
  handleRetryFailedBatch,
  handleClearCompletedBatch,
  handleExportBatchZip,
  handleApplyQuickEditPreset,
}) => {
  return (
    <div className="p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3">
      {uiMode === 'simple' ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
            Reference Image
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handlePasteFromClipboardButton()}
              className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-medium whitespace-nowrap cursor-pointer"
              title="Paste image from clipboard (or press Ctrl+V anywhere)"
            >
              <ClipboardPaste className="w-3 h-3" />
              <span>Paste</span>
            </button>
            {initImageDataUrl && (
              <button
                type="button"
                onClick={() => {
                  setInitImageDataUrl('');
                  setMatchedInputLabel('');
                }}
                className="text-[11px] text-slate-500 hover:text-red-500 font-medium whitespace-nowrap cursor-pointer"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Reference Input Mode"
            className="inline-flex p-0.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={img2imgInputMode === 'single'}
              onClick={() => setImg2imgInputMode('single')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                img2imgInputMode === 'single'
                  ? 'bg-[#111113] text-white dark:bg-blue-600'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              Single Image
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={img2imgInputMode === 'batch'}
              onClick={() => setImg2imgInputMode('batch')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                img2imgInputMode === 'batch'
                  ? 'bg-[#111113] text-white dark:bg-blue-600'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              Batch Queue{batchQueue.length > 0 ? ` (${batchQueue.length})` : ''}
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handlePasteFromClipboardButton()}
              className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-medium whitespace-nowrap cursor-pointer"
              title="Paste image from clipboard (or press Ctrl+V anywhere)"
            >
              <ClipboardPaste className="w-3 h-3" />
              <span>Paste</span>
            </button>
            {img2imgInputMode === 'single' && initImageDataUrl && (
              <button
                type="button"
                onClick={() => {
                  setInitImageDataUrl('');
                  setMatchedInputLabel('');
                }}
                className="text-[11px] text-slate-500 hover:text-red-500 font-medium whitespace-nowrap cursor-pointer"
              >
                Remove
              </button>
            )}
            {img2imgInputMode === 'batch' && batchQueue.length > 0 && !isRunningBatch && (
              <button
                type="button"
                onClick={() => setBatchQueue([])}
                className="text-[11px] text-slate-500 hover:text-red-500 font-medium whitespace-nowrap cursor-pointer"
              >
                Clear Queue
              </button>
            )}
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          if (files && files.length > 1) {
            void readBatchImageFiles(files);
          } else if (files?.[0]) {
            readInitImageFile(files[0]);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={batchFilesInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void readBatchImageFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={(el) => {
          batchFolderInputRef.current = el;
          if (el) {
            el.setAttribute('webkitdirectory', '');
            el.setAttribute('directory', '');
          }
        }}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void readBatchImageFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {uiMode === 'simple' || img2imgInputMode === 'single' ? (
        <div className="space-y-3">
          {/* Single Img2Img Edit Operation Switch: Standard vs Inpaint vs Outpaint (Advanced only) */}
          {uiMode === 'pro' && (
            <div
              role="tablist"
              aria-label="AI Edit Operation"
              className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]"
            >
              {(
                [
                  { id: 'standard', label: 'Standard' },
                  { id: 'inpaint', label: 'Inpaint Mask', icon: Brush },
                  { id: 'outpaint', label: 'Outpaint', icon: Expand },
                ] as Array<{
                  id: Img2ImgEditSubMode;
                  label: string;
                  icon?: React.ComponentType<{ className?: string }>;
                }>
              ).map((tab) => {
                const active = img2imgSubMode === tab.id;
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    data-testid={`img2img-submode-${tab.id}`}
                    aria-selected={active}
                    onClick={() => {
                      setImg2imgSubMode(tab.id);
                      setGenError(null);
                      if (tab.id !== 'standard') {
                        setStageViewMode('editor');
                      }
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#111113] text-white dark:bg-blue-600'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                    }`}
                  >
                    {Icon && <Icon className="w-3 h-3 shrink-0" />}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {initImageDataUrl ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={initImageDataUrl}
                  alt="AI Edit reference"
                  className="w-16 h-16 rounded-lg object-cover border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#09090B] shrink-0"
                />
                {uiMode === 'simple' ||
                isOnlineBackend ||
                (settings.backend === 'comfyui' && resolvedComfyPipeline === 'qwen-image') ? (
                  <div className="flex-1 min-w-0 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {matchedInputLabel && (
                      <div className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400 truncate mb-0.5">
                        Matched {matchedInputLabel}
                      </div>
                    )}
                    {uiMode === 'simple' ? (
                      <span>
                        Ready ({sourceNaturalSize.width}×{sourceNaturalSize.height} px). Describe the change in your prompt below.
                      </span>
                    ) : img2imgSubMode === 'inpaint' ? (
                      'Use the Inpaint Mask canvas on the right with Brush or Box / Rect, then describe the edit below.'
                    ) : img2imgSubMode === 'outpaint' ? (
                      'Set Top/Bottom/Left/Right padding below or drag the edge handles on the Outpaint stage.'
                    ) : settings.backend === 'comfyui' ? (
                      'Reference attached. Qwen Edit auto-encodes the input image with your prompt below.'
                    ) : (
                      'Reference image attached. Describe the edits, lighting, or style changes in your prompt below.'
                    )}
                  </div>
                ) : (
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-600 dark:text-zinc-300 font-medium">
                        Denoising Strength
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        {denoisingStrength.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={denoisingStrength}
                      onChange={(e) => {
                        setDenoisingStrength(Number(e.target.value));
                        setIsAutoTuned(false);
                      }}
                      aria-label="Denoising Strength"
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                )}
              </div>

              {/* Inpaint Tool & Diffusion Controls */}
              {uiMode === 'pro' && img2imgSubMode === 'inpaint' && (
                <div
                  data-testid="inpaint-left-controls"
                  className="p-2.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
                      Masking Tools
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-blue-600 dark:text-blue-400">
                      {inpaintMaskStats && inpaintMaskStats.maskedPixelCount > 0
                        ? `${inpaintMaskStats.coveragePercent.toFixed(1)}% masked`
                        : 'No mask yet'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setInpaintTool('brush');
                        setStageViewMode('editor');
                      }}
                      className={`h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        inpaintTool === 'brush'
                          ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                          : 'border-[#E2E2DF] dark:border-white/[0.1] text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      <Brush className="w-3 h-3" />
                      <span>Brush</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInpaintTool('rect');
                        setStageViewMode('editor');
                      }}
                      className={`h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        inpaintTool === 'rect'
                          ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                          : 'border-[#E2E2DF] dark:border-white/[0.1] text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      <Square className="w-3 h-3" />
                      <span>Box / Rect</span>
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-500 dark:text-zinc-400">Brush Size</span>
                      <span className="font-mono tabular-nums font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        {inpaintBrushSize}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={200}
                      step={2}
                      value={inpaintBrushSize}
                      onChange={(e) => setInpaintBrushSize(Number(e.target.value))}
                      aria-label="Inpaint brush diameter"
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>

                  {!isOnlineBackend && (
                    <div className="space-y-2 pt-1.5 border-t border-[#E2E2DF] dark:border-white/[0.06]">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-500 dark:text-zinc-400">
                            Mask Blur (px)
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-[#111113] dark:text-[#F4F4F6]">
                            {inpaintSettings.maskBlur}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={64}
                          step={1}
                          value={inpaintSettings.maskBlur}
                          onChange={(e) =>
                            setInpaintSettings((prev) => ({
                              ...prev,
                              maskBlur: clampMaskBlur(Number(e.target.value)),
                            }))
                          }
                          aria-label="Inpaint mask blur"
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                      </div>

                      {settings.backend === 'a1111' && (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label
                              htmlFor="inpaint-fill-mode"
                              className="block text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5"
                            >
                              Masked Content
                            </label>
                            <select
                              id="inpaint-fill-mode"
                              value={inpaintSettings.inpaintingFill}
                              onChange={(e) =>
                                setInpaintSettings((prev) => ({
                                  ...prev,
                                  inpaintingFill: Number(e.target.value) as InpaintFillMode,
                                }))
                              }
                              className="w-full h-7 px-1.5 rounded bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-[#F4F4F6]"
                            >
                              {INPAINT_FILL_MODE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <span className="block text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5">
                              Inpaint Area
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setInpaintSettings((prev) => ({
                                  ...prev,
                                  inpaintFullRes: !prev.inpaintFullRes,
                                }))
                              }
                              className={`w-full h-7 px-2 rounded border text-[11px] font-medium cursor-pointer ${
                                inpaintSettings.inpaintFullRes
                                  ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                                  : 'border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              {inpaintSettings.inpaintFullRes ? 'Only Masked' : 'Whole Picture'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Outpaint Expansion Controls */}
              {uiMode === 'pro' && img2imgSubMode === 'outpaint' && (
                <div
                  data-testid="outpaint-left-controls"
                  className="p-2.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
                      Expand Canvas Margins
                    </span>
                    {outpaintGeo && (
                      <span className="font-mono text-[10px] tabular-nums text-blue-600 dark:text-blue-400">
                        {outpaintGeo.targetWidth}×{outpaintGeo.targetHeight}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {OUTPAINT_PRESET_BUTTONS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`outpaint-preset-${preset.id}`}
                        onClick={() => {
                          const pad = computeOutpaintPresetPadding(
                            sourceNaturalSize.width,
                            sourceNaturalSize.height,
                            preset.id
                          );
                          setOutpaintSettings((prev) => ({ ...prev, padding: pad }));
                          setStageViewMode('editor');
                        }}
                        className="px-1.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-[10px] font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { key: 'top', label: 'Top (px)' },
                        { key: 'bottom', label: 'Bottom (px)' },
                        { key: 'left', label: 'Left (px)' },
                        { key: 'right', label: 'Right (px)' },
                      ] as Array<{ key: keyof OutpaintSettings['padding']; label: string }>
                    ).map((edge) => (
                      <div key={edge.key}>
                        <label
                          htmlFor={`outpaint-pad-${edge.key}`}
                          className="block text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5"
                        >
                          {edge.label}
                        </label>
                        <input
                          id={`outpaint-pad-${edge.key}`}
                          type="number"
                          min={0}
                          max={1536}
                          step={16}
                          value={outpaintSettings.padding[edge.key]}
                          onChange={(e) => {
                            const val = clampOutpaintPad(Number(e.target.value));
                            setOutpaintSettings((prev) => ({
                              ...prev,
                              padding: {
                                ...prev.padding,
                                [edge.key]: val,
                              },
                            }));
                          }}
                          className="w-full h-7 px-2 rounded bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6]"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#E2E2DF] dark:border-white/[0.06]">
                    <div>
                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                        <span className="font-semibold text-zinc-500 dark:text-zinc-400">
                          Seam Feather
                        </span>
                        <span className="font-mono tabular-nums text-[#111113] dark:text-zinc-200">
                          {outpaintSettings.feather}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={48}
                        step={2}
                        value={outpaintSettings.feather}
                        onChange={(e) =>
                          setOutpaintSettings((prev) => ({
                            ...prev,
                            feather: Number(e.target.value),
                          }))
                        }
                        aria-label="Outpaint seam feather"
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="outpaint-edge-fill"
                        className="block text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5"
                      >
                        Border Context
                      </label>
                      <select
                        id="outpaint-edge-fill"
                        value={outpaintSettings.edgeFill}
                        onChange={(e) =>
                          setOutpaintSettings((prev) => ({
                            ...prev,
                            edgeFill: e.target.value as OutpaintEdgeFill,
                          }))
                        }
                        className="w-full h-7 px-1.5 rounded bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-[#F4F4F6]"
                      >
                        <option value="edge-blur">Edge Blur</option>
                        <option value="neutral-dark">Dark Canvas</option>
                        <option value="neutral-light">Light Canvas</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragOverImg2Img(true);
              }}
              onDragLeave={(e) => {
                e.stopPropagation();
                setIsDragOverImg2Img(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragOverImg2Img(false);
                const dropped = e.dataTransfer.files;
                if (dropped && dropped.length > 1) {
                  void readBatchImageFiles(dropped);
                } else if (dropped?.[0]) {
                  readInitImageFile(dropped[0]);
                }
              }}
              className={`w-full py-4 px-3 rounded-lg border border-dashed flex flex-col items-center justify-center gap-1 text-center transition-colors cursor-pointer ${
                isDragOverImg2Img
                  ? 'border-blue-600 bg-blue-600/8 text-blue-600 dark:text-blue-400'
                  : 'border-slate-300 dark:border-white/[0.14] text-zinc-500 dark:text-zinc-400 hover:border-slate-400 dark:hover:border-white/25'
              }`}
            >
              <Upload className="w-4 h-4" />
              <span className="text-xs font-medium">
                Drop, upload, or press Ctrl+V to paste image
              </span>
            </button>
          )}
        </div>
      ) : (
        /* Batch Queue Multi-Image Input Panel */
        <div
          data-testid="batch-queue-panel"
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOverImg2Img(true);
          }}
          onDragLeave={(e) => {
            e.stopPropagation();
            setIsDragOverImg2Img(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOverImg2Img(false);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              void readBatchImageFiles(e.dataTransfer.files);
            }
          }}
          className="space-y-2.5"
        >
          <div
            className={`p-3 rounded-lg border border-dashed text-center space-y-2 transition-colors ${
              isDragOverImg2Img
                ? 'border-blue-600 bg-blue-600/8'
                : 'border-slate-300 dark:border-white/[0.14] bg-white/60 dark:bg-[#18181D]/60'
            }`}
          >
            <p className="text-[11px] text-zinc-600 dark:text-zinc-300">
              Queue up to {MAX_BATCH_QUEUE_ITEMS} images to apply the same edit prompt (e.g. Remove Watermark) sequentially.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => batchFilesInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span>Add Images</span>
              </button>
              <button
                type="button"
                onClick={() => batchFolderInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap cursor-pointer"
              >
                <FolderOpen className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span>Add Folder</span>
              </button>
            </div>
          </div>

          {/* Batch Output Resolution Policy */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-zinc-600 dark:text-zinc-300 font-semibold">
                Batch Resolution
              </span>
              {batchQueue.length > 0 && (
                <span className="font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                  {batchSummary.done}/{batchSummary.total} done
                  {batchSummary.error > 0 ? ` · ${batchSummary.error} failed` : ''}
                </span>
              )}
            </div>
            <div
              role="radiogroup"
              aria-label="Batch Resolution Mode"
              className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]"
            >
              {(
                [
                  { id: 'original', label: 'Original', hint: 'Keep each file exact pixels' },
                  { id: 'match-aspect', label: 'Match ~1K', hint: 'Match aspect around 1K px' },
                  { id: 'custom', label: 'Custom W×H', hint: 'Use Output Resolution below' },
                ] as Array<{ id: BatchResolutionMode; label: string; hint: string }>
              ).map((opt) => {
                const isSelected = batchResolutionMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    data-testid={`batch-res-${opt.id}`}
                    title={opt.hint}
                    onClick={() => setBatchResolutionMode(opt.id)}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'bg-[#111113] text-white dark:bg-blue-600'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {!isOnlineBackend &&
            !(settings.backend === 'comfyui' && resolvedComfyPipeline === 'qwen-image') && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-600 dark:text-zinc-300 font-medium">
                    Denoising Strength
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    {denoisingStrength.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={denoisingStrength}
                  onChange={(e) => setDenoisingStrength(Number(e.target.value))}
                  aria-label="Batch Denoising Strength"
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>
            )}

          {/* Queued Items List */}
          {batchQueue.length > 0 && (
            <div className="space-y-1.5">
              <div className="max-h-[210px] overflow-y-auto space-y-1 pr-0.5">
                {batchQueue.map((item, idx) => (
                  <div
                    key={item.id}
                    className={`flex items-center gap-2 p-1.5 rounded-lg border bg-white dark:bg-[#18181D] ${
                      item.status === 'processing'
                        ? 'border-blue-600'
                        : item.status === 'error'
                          ? 'border-red-500/40'
                          : item.status === 'done'
                            ? 'border-emerald-500/35'
                            : 'border-[#E2E2DF] dark:border-white/[0.08]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (item.outputArtifact) {
                          setSelectedArtifactId(item.outputArtifact.id);
                          setCompareMode(true);
                        }
                      }}
                      title={
                        item.outputArtifact
                          ? 'Click to compare Before vs After in Studio Stage'
                          : item.filename
                      }
                      className="w-9 h-9 rounded-md overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B] shrink-0 border border-[#E2E2DF] dark:border-white/[0.08] cursor-pointer"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.outputArtifact?.dataUrl || item.sourceDataUrl}
                        alt={item.filename}
                        className="w-full h-full object-cover"
                      />
                    </button>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200 truncate">
                          {idx + 1}. {item.filename}
                        </span>
                        {item.sourceWidth && item.sourceHeight && (
                          <span className="font-mono text-[10px] tabular-nums text-slate-400 shrink-0">
                            {item.sourceWidth}×{item.sourceHeight}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] font-medium">
                        {item.status === 'pending' && (
                          <span className="text-zinc-500 dark:text-zinc-400">
                            Queued
                          </span>
                        )}
                        {item.status === 'processing' && (
                          <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                            <span>Processing...</span>
                          </span>
                        )}
                        {item.status === 'done' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            <span>
                              Done
                              {item.outputArtifact
                                ? ` · ${(item.outputArtifact.durationMs / 1000).toFixed(1)}s`
                                : ''}
                            </span>
                          </span>
                        )}
                        {item.status === 'error' && (
                          <span
                            className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 truncate"
                            title={item.error}
                          >
                            <AlertCircle className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{item.error || 'Failed'}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {!isRunningBatch && (
                      <button
                        type="button"
                        onClick={() =>
                          setBatchQueue((prev) => removeBatchQueueItem(prev, item.id))
                        }
                        aria-label={`Remove ${item.filename}`}
                        className="p-1 text-slate-400 hover:text-red-500 shrink-0 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {(batchSummary.error > 0 || batchSummary.done > 0) && !isRunningBatch && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    {batchSummary.error > 0 && (
                      <button
                        type="button"
                        onClick={handleRetryFailedBatch}
                        className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Retry Failed ({batchSummary.error})
                      </button>
                    )}
                    {batchSummary.done > 0 && (
                      <button
                        type="button"
                        onClick={handleClearCompletedBatch}
                        className="text-[11px] font-medium text-zinc-500 hover:text-[#111113] dark:text-zinc-400 dark:hover:text-white whitespace-nowrap cursor-pointer"
                      >
                        Clear Done
                      </button>
                    )}
                  </div>
                  {batchSummary.done > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleExportBatchZip()}
                      disabled={isExportingBatchZip}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {isExportingBatchZip ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <FileArchive className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      )}
                      <span>Batch ZIP ({batchSummary.done})</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Additional Swap / Style References & Quick Edit Presets (Advanced mode only) */}
      {uiMode === 'pro' && (
        <>
          {/* Additional Swap / Style References (Image 2, Image 3, ... for Single & Batch Queue) */}
          <div
            data-testid="extra-refs-panel"
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragOverExtraRefs(true);
            }}
            onDragLeave={(e) => {
              e.stopPropagation();
              setIsDragOverExtraRefs(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragOverExtraRefs(false);
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                void readExtraReferenceFiles(e.dataTransfer.files);
              }
            }}
            className={`p-2.5 rounded-xl border space-y-2 transition-colors ${
              isDragOverExtraRefs
                ? 'border-blue-600 bg-blue-600/8'
                : 'border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                  Swap / Style References
                </span>
                <span className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500 whitespace-nowrap">
                  {extraReferences.length}/{MAX_EXTRA_REFERENCE_IMAGES}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {extraReferences.length < MAX_EXTRA_REFERENCE_IMAGES && (
                  <button
                    type="button"
                    data-testid="add-extra-ref-btn"
                    onClick={() => extraRefsFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap cursor-pointer"
                  >
                    <ImagePlus className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                    <span>Add Ref</span>
                  </button>
                )}
                {extraReferences.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExtraReferences([])}
                    className="text-[11px] text-slate-400 hover:text-red-500 font-medium whitespace-nowrap cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <input
              ref={extraRefsFileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void readExtraReferenceFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />

            {extraReferences.length === 0 ? (
              <button
                type="button"
                onClick={() => extraRefsFileInputRef.current?.click()}
                className="w-full py-2.5 px-3 rounded-lg border border-dashed border-slate-300 dark:border-white/[0.12] hover:border-blue-500/40 text-[11px] text-zinc-500 dark:text-zinc-400 text-center transition-colors cursor-pointer"
              >
                Attach Outfit, Shoes, or Style images (Image 2–5) to swap onto{' '}
                {img2imgInputMode === 'batch' ? 'every batch photo' : 'Image 1'}
              </button>
            ) : (
              <div className="space-y-1.5">
                {extraReferences.map((ref, idx) => {
                  const isPresetRole = (EXTRA_REFERENCE_ROLE_OPTIONS as readonly string[]).includes(
                    ref.label
                  );
                  return (
                    <div
                      key={ref.id}
                      data-testid={`extra-ref-row-${idx}`}
                      className="flex items-center gap-2 p-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={ref.dataUrl}
                        alt={`Reference Image ${idx + 2}: ${ref.label}`}
                        className="w-9 h-9 rounded-md object-cover bg-[#EEEEEC] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                          <span className="font-mono text-[10px] font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0">
                            Image {idx + 2}
                          </span>
                          {ref.filename && (
                            <span className="text-[10px] text-slate-400 truncate">
                              {ref.filename}
                            </span>
                          )}
                        </div>

                        {isPresetRole ? (
                          <select
                            aria-label={`Role for Image ${idx + 2}`}
                            value={ref.label}
                            onChange={(e) => {
                              const val = e.target.value;
                              setExtraReferences((prev) =>
                                prev.map((item) =>
                                  item.id === ref.id
                                    ? {
                                        ...item,
                                        label: val === '__custom__' ? 'Custom Item' : val,
                                      }
                                    : item
                                )
                              );
                            }}
                            className="w-full h-6 px-1.5 rounded bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
                          >
                            {EXTRA_REFERENCE_ROLE_OPTIONS.map((roleOpt) => (
                              <option key={roleOpt} value={roleOpt}>
                                {roleOpt}
                              </option>
                            ))}
                            <option value="__custom__">Custom label...</option>
                          </select>
                        ) : (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              aria-label={`Custom role for Image ${idx + 2}`}
                              value={ref.label}
                              maxLength={32}
                              onChange={(e) => {
                                const val = e.target.value;
                                setExtraReferences((prev) =>
                                  prev.map((item) =>
                                    item.id === ref.id ? { ...item, label: val } : item
                                  )
                                );
                              }}
                              placeholder="Label (e.g. Jacket)"
                              className="flex-1 min-w-0 h-6 px-1.5 rounded bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
                            />
                            <button
                              type="button"
                              title="Switch back to preset role list"
                              onClick={() =>
                                setExtraReferences((prev) =>
                                  prev.map((item) =>
                                    item.id === ref.id
                                      ? { ...item, label: buildDefaultExtraReferenceRole(idx) }
                                      : item
                                  )
                                )
                              }
                              className="text-[10px] text-slate-400 hover:text-blue-500 px-1 cursor-pointer whitespace-nowrap"
                            >
                              Presets
                            </button>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        aria-label={`Remove Reference Image ${idx + 2}`}
                        onClick={() =>
                          setExtraReferences((prev) =>
                            prev.filter((item) => item.id !== ref.id)
                          )
                        }
                        className="p-1 text-slate-400 hover:text-red-500 shrink-0 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}

                <p className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400 pt-0.5">
                  {isOnlineBackend
                    ? `Online Gemini sends Image 1 (${
                        img2imgInputMode === 'batch' ? 'each queued photo' : 'main subject'
                      }) + ${extraReferences.length} swap reference${
                        extraReferences.length === 1 ? '' : 's'
                      }.`
                    : settings.backend === 'comfyui'
                      ? `ComfyUI Qwen 2.1 maps Image 1 + Image 2${
                          extraReferences.length >= 2 ? ' + Image 3' : ''
                        } natively${
                          extraReferences.length > 2
                            ? ' (first 2 extra refs used in Qwen).'
                            : '.'
                        }`
                      : 'Multi-reference swapping works with Online Gemini AI and ComfyUI Qwen 2.1.'}
                </p>
              </div>
            )}
          </div>

          {/* 1-Click Qwen 2.1 Quick Edit Presets */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                Qwen 2.1 Quick Edit Presets
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Quick Edit Categories"
              className="flex flex-wrap items-center gap-1"
            >
              {QUICK_EDIT_CATEGORIES.map((category) => {
                const isSelected = quickEditCategory === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setQuickEditCategory(category.id)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] border border-[#E2E2DF] dark:border-white/[0.12] shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                    }`}
                  >
                    {category.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-1 max-h-[120px] overflow-y-auto pr-0.5">
              {visibleQuickEditPresets.map((preset) => {
                const isActive = activeQuickEditId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isActive}
                    title={preset.hint}
                    onClick={() => handleApplyQuickEditPreset(preset)}
                    className={`px-2 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      isActive
                        ? 'border-blue-600 bg-blue-600/10 text-[#111113] dark:text-[#F4F4F6] font-semibold'
                        : 'border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] hover:border-blue-500/40 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {activeQuickEditPreset && (
              <p className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
                {activeQuickEditPreset.hint}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
};
