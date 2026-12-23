'use client';

import React, { type Dispatch, type SetStateAction } from 'react';
import { ArrowRightLeft, ChevronDown, Dices, Lock } from 'lucide-react';
import {
  type GeneratedImageArtifact,
  IMAGE_GEN_ASPECT_PRESETS,
  type ImageGenEndpointSettings,
  type ImageGenGenerationMode,
  type ImageGenResolutionMode,
  mapDimensionsToGeminiAspectRatio,
} from '@/utils/image-gen/localImageGenConfig';
import type { BatchResolutionMode } from '@/utils/image-gen/batchImageGenLogic';
import { FamousAspectPresetPicker } from '@/components/image-gen/FamousAspectPresetPicker';
import type { FamousAspectPreset } from '@/utils/image-gen/famousAspectPresets';
import type { ImageGenUiMode } from '@/utils/image-gen/imageGenUxLogic';
import { formatAutoTunedSummary, resolveRecommendedModelSettings } from '@/utils/image-gen/imageGenModelPresets';

export interface SamplingParametersSectionProps {
  uiMode: ImageGenUiMode;
  handleToggleUiMode: (nextMode: ImageGenUiMode) => void;
  settings: ImageGenEndpointSettings;
  isOnlineBackend: boolean;
  isAutoTuned: boolean;
  setIsAutoTuned: Dispatch<SetStateAction<boolean>>;
  activeModelProfile: ReturnType<typeof resolveRecommendedModelSettings>;
  applyRecommendedSettings: (nextSettings: ImageGenEndpointSettings) => void;
  negativePrompt: string;
  setNegativePrompt: Dispatch<SetStateAction<string>>;
  mode: ImageGenGenerationMode;
  img2imgInputMode: 'single' | 'batch';
  img2imgSubMode: 'standard' | 'inpaint' | 'outpaint';
  img2imgResolutionMode: ImageGenResolutionMode;
  setImg2imgResolutionMode: Dispatch<SetStateAction<ImageGenResolutionMode>>;
  batchResolutionMode: BatchResolutionMode;
  outpaintGeo: { targetWidth: number; targetHeight: number } | null;
  sourceNaturalSize: { width: number; height: number };
  initImageDataUrl: string;
  width: number;
  height: number;
  setWidth: Dispatch<SetStateAction<number>>;
  setHeight: Dispatch<SetStateAction<number>>;
  activeFamousPresetId: string | null;
  setActiveFamousPresetId: Dispatch<SetStateAction<string | null>>;
  handleSelectAspectPreset: (presetWidth: number, presetHeight: number) => void;
  handleSelectFamousAspectPreset: (preset: FamousAspectPreset) => void;
  handleSwapDimensions: () => void;
  enforceCustomExactPixels: boolean;
  setEnforceCustomExactPixels: Dispatch<SetStateAction<boolean>>;
  steps: number;
  setSteps: Dispatch<SetStateAction<number>>;
  cfgScale: number;
  setCfgScale: Dispatch<SetStateAction<number>>;
  seed: number;
  setSeed: Dispatch<SetStateAction<number>>;
  activeArtifact: GeneratedImageArtifact | null;
  batchCount: number;
  setBatchCount: Dispatch<SetStateAction<number>>;
  supportsSampler: boolean;
  sampler: string;
  setSampler: Dispatch<SetStateAction<string>>;
  scheduler: string;
  setScheduler: Dispatch<SetStateAction<string>>;
  availableSamplers: string[];
  availableSchedulers: string[];
}

export const SamplingParametersSection: React.FC<SamplingParametersSectionProps> = ({
  uiMode,
  handleToggleUiMode,
  settings,
  isOnlineBackend,
  isAutoTuned,
  setIsAutoTuned,
  activeModelProfile,
  applyRecommendedSettings,
  negativePrompt,
  setNegativePrompt,
  mode,
  img2imgInputMode,
  img2imgSubMode,
  img2imgResolutionMode,
  setImg2imgResolutionMode,
  batchResolutionMode,
  outpaintGeo,
  sourceNaturalSize,
  initImageDataUrl,
  width,
  height,
  setWidth,
  setHeight,
  activeFamousPresetId,
  setActiveFamousPresetId,
  handleSelectAspectPreset,
  handleSelectFamousAspectPreset,
  handleSwapDimensions,
  enforceCustomExactPixels,
  setEnforceCustomExactPixels,
  steps,
  setSteps,
  cfgScale,
  setCfgScale,
  seed,
  setSeed,
  activeArtifact,
  batchCount,
  setBatchCount,
  supportsSampler,
  sampler,
  setSampler,
  scheduler,
  setScheduler,
  availableSamplers,
  availableSchedulers,
}) => {
  if (uiMode === 'simple') {
    return (
      <div className="space-y-1.5">
        <button
          type="button"
          data-testid="img-gen-advanced-toggle"
          aria-expanded={false}
          onClick={() => handleToggleUiMode('pro')}
          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] flex items-center justify-between gap-2 text-left hover:border-blue-500/45 transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
              Advanced Features &amp; Options
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              Resolution, Styles, AI Director, Inpaint/Outpaint, Steps, CFG, Sampler, Scheduler, Seed
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0 whitespace-nowrap">
            <span>Open</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </span>
        </button>
        <p
          data-testid="img-gen-auto-tune-summary"
          className="px-1 text-[11px] text-zinc-500 dark:text-zinc-400 truncate"
        >
          {formatAutoTunedSummary(activeModelProfile, settings.backend)}
        </p>
      </div>
    );
  }

  const isSingleImg2Img = mode === 'img2img' && img2imgInputMode === 'single';
  const isOutpaintStage = isSingleImg2Img && img2imgSubMode === 'outpaint';
  const showOriginalVsCustomToggle = isSingleImg2Img && !isOutpaintStage;
  const usingOriginalResolution =
    (showOriginalVsCustomToggle && img2imgResolutionMode === 'original') ||
    (mode === 'img2img' && img2imgInputMode === 'batch' && batchResolutionMode === 'original');
  const previewW =
    isOutpaintStage && outpaintGeo
      ? outpaintGeo.targetWidth
      : usingOriginalResolution
        ? sourceNaturalSize.width
        : width;
  const previewH =
    isOutpaintStage && outpaintGeo
      ? outpaintGeo.targetHeight
      : usingOriginalResolution
        ? sourceNaturalSize.height
        : height;
  const showCustomDimensions =
    !isOutpaintStage && (!showOriginalVsCustomToggle || img2imgResolutionMode === 'custom');

  return (
    <>
      <div
        data-testid="img-gen-auto-tune-bar"
        className="px-3 py-2 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-between gap-2"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
            {isAutoTuned
              ? `Auto-tuned for ${activeModelProfile.label}`
              : `Custom overrides (${activeModelProfile.label})`}
          </div>
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
            {activeModelProfile.rationale}
          </p>
        </div>
        {!isAutoTuned && (
          <button
            type="button"
            data-testid="img-gen-reset-best-btn"
            onClick={() => applyRecommendedSettings(settings)}
            className="px-2 py-1 rounded-md border border-blue-600/30 bg-blue-600/10 hover:bg-blue-600/15 text-[10px] font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Reset to Best
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="img-gen-negative-prompt"
          className="block text-xs font-semibold text-[#111113] dark:text-zinc-200"
        >
          {isOnlineBackend ? 'Avoid Elements (Optional)' : 'Negative Prompt'}
        </label>
        <textarea
          id="img-gen-negative-prompt"
          rows={2}
          value={negativePrompt}
          onChange={(e) => setNegativePrompt(e.target.value)}
          placeholder="Things to avoid (blurry, watermark, artifacts...)"
          className="w-full p-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs leading-relaxed text-[#111113] dark:text-zinc-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
        />
      </div>

      <div className="space-y-2" data-testid="img-gen-resolution-section">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#111113] dark:text-zinc-200">
            {isOutpaintStage ? 'Outpaint Resolution' : 'Output Resolution'}
          </span>
          <span
            data-testid="img-gen-resolution-readout"
            className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400"
          >
            {previewW} × {previewH} px
            {isOnlineBackend ? ` · ${mapDimensionsToGeminiAspectRatio(previewW, previewH)}` : ''}
          </span>
        </div>

        {showOriginalVsCustomToggle && (
          <div
            role="radiogroup"
            aria-label="Output Resolution Mode"
            className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]"
          >
            <button
              type="button"
              role="radio"
              aria-checked={img2imgResolutionMode === 'original'}
              data-testid="img-gen-res-original"
              onClick={() => setImg2imgResolutionMode('original')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                img2imgResolutionMode === 'original'
                  ? 'bg-[#111113] text-white dark:bg-blue-600'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              Original
              {initImageDataUrl
                ? ` (${sourceNaturalSize.width}×${sourceNaturalSize.height})`
                : ''}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={img2imgResolutionMode === 'custom'}
              data-testid="img-gen-res-custom"
              onClick={() => {
                setImg2imgResolutionMode('custom');
                if (initImageDataUrl && width === 1024 && height === 1024) {
                  setWidth(sourceNaturalSize.width);
                  setHeight(sourceNaturalSize.height);
                }
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                img2imgResolutionMode === 'custom'
                  ? 'bg-[#111113] text-white dark:bg-blue-600'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              Custom W × H
            </button>
          </div>
        )}

        {isOutpaintStage ? (
          <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
            Canvas output follows your expanded Outpaint edges ({previewW} × {previewH} px).
          </p>
        ) : showOriginalVsCustomToggle && img2imgResolutionMode === 'original' ? (
          <div
            data-testid="img-gen-original-res-note"
            className="px-2.5 py-2 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-[11px] text-zinc-600 dark:text-zinc-300 leading-snug"
          >
            {initImageDataUrl
              ? `Keeping exact source image pixels (${sourceNaturalSize.width} × ${sourceNaturalSize.height} px).`
              : 'Keeps the uploaded image’s exact pixel resolution once loaded.'}
          </div>
        ) : null}

        {showCustomDimensions && (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-1.5">
              {IMAGE_GEN_ASPECT_PRESETS.filter(
                (preset) => !isOnlineBackend || preset.id !== '512'
              ).map((preset) => {
                const isSelected = width === preset.width && height === preset.height;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectAspectPreset(preset.width, preset.height)}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <FamousAspectPresetPicker
              mode="gen"
              activeWidth={width}
              activeHeight={height}
              activePresetId={activeFamousPresetId}
              onSelectPreset={handleSelectFamousAspectPreset}
              testIdPrefix="img-gen-famous"
            />

            <div className="grid grid-cols-11 gap-2 items-center">
              <div className="col-span-5">
                <label htmlFor="img-gen-width" className="sr-only">
                  Width
                </label>
                <input
                  id="img-gen-width"
                  data-testid="img-gen-width-input"
                  type="number"
                  min={64}
                  max={4096}
                  step={8}
                  value={width}
                  onChange={(e) => {
                    setActiveFamousPresetId(null);
                    setWidth(Math.min(4096, Math.max(64, Number(e.target.value) || 1024)));
                  }}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="col-span-1 flex justify-center">
                <button
                  type="button"
                  onClick={handleSwapDimensions}
                  aria-label="Swap width and height"
                  className="p-1 text-slate-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="col-span-5">
                <label htmlFor="img-gen-height" className="sr-only">
                  Height
                </label>
                <input
                  id="img-gen-height"
                  data-testid="img-gen-height-input"
                  type="number"
                  min={64}
                  max={4096}
                  step={8}
                  value={height}
                  onChange={(e) => {
                    setActiveFamousPresetId(null);
                    setHeight(Math.min(4096, Math.max(64, Number(e.target.value) || 1024)));
                  }}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <label className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={enforceCustomExactPixels}
                  onChange={(e) => setEnforceCustomExactPixels(e.target.checked)}
                  className="rounded accent-blue-600 cursor-pointer"
                />
                <span>Deliver exact pixel size</span>
              </label>
              {mode === 'img2img' && initImageDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setWidth(sourceNaturalSize.width);
                    setHeight(sourceNaturalSize.height);
                  }}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Use source ({sourceNaturalSize.width}×{sourceNaturalSize.height})
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 pt-1">
        {!isOnlineBackend && (
          <>
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <label
                  htmlFor="img-gen-steps"
                  className="font-semibold text-zinc-600 dark:text-zinc-400"
                >
                  Steps
                </label>
                <span
                  data-testid="img-gen-steps-value"
                  className="font-mono tabular-nums text-[#111113] dark:text-[#F4F4F6] font-semibold"
                >
                  {steps}
                </span>
              </div>
              <input
                id="img-gen-steps"
                type="range"
                min={1}
                max={80}
                step={1}
                value={steps}
                onChange={(e) => {
                  setSteps(Number(e.target.value));
                  setIsAutoTuned(false);
                }}
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <label
                  htmlFor="img-gen-cfg"
                  className="font-semibold text-zinc-600 dark:text-zinc-400"
                >
                  CFG Scale
                </label>
                <span
                  data-testid="img-gen-cfg-value"
                  className="font-mono tabular-nums text-[#111113] dark:text-[#F4F4F6] font-semibold"
                >
                  {cfgScale.toFixed(1)}
                </span>
              </div>
              <input
                id="img-gen-cfg"
                type="range"
                min={1}
                max={20}
                step={0.5}
                value={cfgScale}
                onChange={(e) => {
                  setCfgScale(Number(e.target.value));
                  setIsAutoTuned(false);
                }}
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div>
              <label
                htmlFor="img-gen-seed"
                className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Seed (-1 random)
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="img-gen-seed"
                  type="number"
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value))}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setSeed(-1)}
                  title="Randomize seed"
                  aria-label="Randomize seed"
                  className="h-8 w-8 flex items-center justify-center rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] text-slate-600 dark:text-slate-300 hover:text-[#111113] dark:hover:text-white shrink-0 cursor-pointer"
                >
                  <Dices className="w-3.5 h-3.5" />
                </button>
                {activeArtifact && (
                  <button
                    type="button"
                    onClick={() => setSeed(activeArtifact.seed)}
                    title={`Lock active seed (${activeArtifact.seed})`}
                    aria-label="Lock active seed"
                    className="h-8 w-8 flex items-center justify-center rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 shrink-0 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        <div className={isOnlineBackend ? 'col-span-2' : ''}>
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="img-gen-batch"
              className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400"
            >
              Batch Count
            </label>
            {mode === 'img2img' && img2imgInputMode === 'batch' && (
              <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                1 output / queued file
              </span>
            )}
          </div>
          <div
            id="img-gen-batch"
            role="radiogroup"
            aria-label="Batch Count"
            className="grid grid-cols-4 gap-1 h-8"
          >
            {[1, 2, 3, 4].map((count) => {
              const isBatchLocked = mode === 'img2img' && img2imgInputMode === 'batch';
              const activeCount = isBatchLocked ? 1 : batchCount;
              return (
                <button
                  key={count}
                  type="button"
                  role="radio"
                  aria-checked={activeCount === count}
                  disabled={isBatchLocked && count !== 1}
                  onClick={() => setBatchCount(count)}
                  className={`rounded-lg border font-mono text-xs font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                    activeCount === count
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {count}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {!isOnlineBackend && supportsSampler && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="img-gen-sampler"
              className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Sampler
            </label>
            <select
              id="img-gen-sampler"
              value={availableSamplers.includes(sampler) ? sampler : availableSamplers[0] || ''}
              onChange={(e) => {
                setSampler(e.target.value);
                setIsAutoTuned(false);
              }}
              className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {availableSamplers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="img-gen-scheduler"
              className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Scheduler
            </label>
            <select
              id="img-gen-scheduler"
              data-testid="img-gen-scheduler"
              value={scheduler || availableSchedulers[0] || ''}
              onChange={(e) => {
                setScheduler(e.target.value);
                setIsAutoTuned(false);
              }}
              className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {(scheduler && !availableSchedulers.includes(scheduler)
                ? [scheduler, ...availableSchedulers]
                : availableSchedulers
              ).map((sched) => (
                <option key={sched} value={sched}>
                  {sched}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </>
  );
};
