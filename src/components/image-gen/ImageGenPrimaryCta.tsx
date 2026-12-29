'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AlertCircle, Loader2, Plus, Sparkles } from 'lucide-react';
import type { ImageGenGenerationMode } from '@/utils/image-gen/localImageGenConfig';
import type { ImageGenUiMode } from '@/utils/image-gen/imageGenUxLogic';
import type { Img2ImgEditSubMode } from '@/utils/image-gen/inpaintOutpaintLogic';

export interface ImageGenPrimaryCtaProps {
  genError: string | null;
  isRunningBatch: boolean;
  isGenerating: boolean;
  batchProgressText: string;
  batchSummary: {
    total: number;
    pending: number;
    done: number;
    error: number;
    completedPercent: number;
  };
  batchQueueLength: number;
  genStatus: string;
  genProgress: number;
  uiMode: ImageGenUiMode;
  mode: ImageGenGenerationMode;
  img2imgInputMode: 'single' | 'batch';
  img2imgSubMode: Img2ImgEditSubMode;
  batchCount: number;
  onCancelBatch: () => void;
  onCancelGeneration: () => void;
  onEnqueueCurrentJob: () => void;
  onStartBatchProcess: () => void;
  onGenerate: () => void;
}

export const ImageGenPrimaryCta: React.FC<ImageGenPrimaryCtaProps> = ({
  genError,
  isRunningBatch,
  isGenerating,
  batchProgressText,
  batchSummary,
  batchQueueLength,
  genStatus,
  genProgress,
  uiMode,
  mode,
  img2imgInputMode,
  img2imgSubMode,
  batchCount,
  onCancelBatch,
  onCancelGeneration,
  onEnqueueCurrentJob,
  onStartBatchProcess,
  onGenerate,
}) => {
  return (
    <>
      {genError && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3 rounded-xl bg-red-500/8 border border-red-500/25 text-xs text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{genError}</span>
        </div>
      )}

      <div className="pt-1 space-y-2">
        {isRunningBatch ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={onCancelBatch}
              className="w-full h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>
                Cancel Batch ({Math.min(batchSummary.total, batchSummary.done + batchSummary.error + 1)}/{batchSummary.total})
              </span>
            </button>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="truncate">{batchProgressText || 'Processing batch...'}</span>
                <span className="font-mono tabular-nums">
                  {batchSummary.completedPercent}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#EEEEEC] dark:bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-300"
                  style={{ width: `${Math.max(6, batchSummary.completedPercent)}%` }}
                />
              </div>
            </div>
          </div>
        ) : isGenerating ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancelGeneration}
                className="flex-1 h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                data-testid="img-gen-queue-add-btn"
                onClick={onEnqueueCurrentJob}
                title="Queue another prompt to auto-run next"
                className="h-10 px-3.5 rounded-xl border border-blue-600/35 bg-blue-600/10 hover:bg-blue-600/15 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Queue</span>
              </button>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="truncate">{genStatus || 'Generating...'}</span>
                <span className="font-mono tabular-nums">
                  {Math.round(genProgress * 100)}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#EEEEEC] dark:bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-300"
                  style={{ width: `${Math.max(8, Math.round(genProgress * 100))}%` }}
                />
              </div>
            </div>
          </div>
        ) : uiMode === 'pro' && mode === 'img2img' && img2imgInputMode === 'batch' ? (
          <button
            type="button"
            onClick={onStartBatchProcess}
            className="w-full h-10 px-4 rounded-xl bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {batchQueueLength === 0
                ? 'Process Batch Queue'
                : batchSummary.pending + batchSummary.error > 0
                  ? `Process Batch (${batchSummary.pending + batchSummary.error} Image${batchSummary.pending + batchSummary.error === 1 ? '' : 's'})`
                  : `Re-run Batch (${batchSummary.total} Image${batchSummary.total === 1 ? '' : 's'})`}
            </span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="img-gen-submit-btn"
            onClick={onGenerate}
            className="w-full h-10 px-4 rounded-xl bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {mode === 'img2img'
                ? uiMode === 'pro' && img2imgSubMode === 'inpaint'
                  ? 'Inpaint Masked Area'
                  : uiMode === 'pro' && img2imgSubMode === 'outpaint'
                    ? 'Outpaint Canvas'
                    : 'Apply AI Edit'
                : uiMode === 'pro' && batchCount > 1
                  ? `Generate ${batchCount} Images`
                  : 'Generate Image'}
            </span>
          </button>
        )}
      </div>
    </>
  );
};
