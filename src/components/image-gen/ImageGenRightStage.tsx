'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Right-hand output stage for ImageGenStudio switching cleanly between the AI Workflow
 * contact sheet and the single/batch generation output canvas + inpaint/outpaint editor.
 */

import React, { type Dispatch, type RefObject, type SetStateAction } from 'react';
import dynamic from 'next/dynamic';
import type { GeneratedImageArtifact, ImageGenGenerationMode } from '@/utils/image-gen/localImageGenConfig';
import type {
  AiGalleryWorkflowPlan,
  AiWorkflowStepItem,
  AiWorkflowSummary,
} from '@/utils/image-gen/aiWorkflowPlanner';
import type {
  Img2ImgEditSubMode,
  InpaintSettings,
  InpaintTool,
  MaskCoverageStats,
  OutpaintGeometry,
  OutpaintSettings,
} from '@/utils/image-gen/inpaintOutpaintLogic';
import type { ImageGenQuickRecipe, ImageGenUiMode, QueuedGenJob } from '@/utils/image-gen/imageGenUxLogic';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { InpaintOutpaintCanvasHandle } from '@/components/image-gen/InpaintOutpaintCanvas';
import { AiWorkflowOutputStage } from '@/components/image-gen/AiWorkflowOutputStage';
import { ImageGenOutputStage } from '@/components/image-gen/ImageGenOutputStage';

const InpaintOutpaintCanvas = dynamic(
  () => import('@/components/image-gen/InpaintOutpaintCanvas').then((m) => m.InpaintOutpaintCanvas),
  { ssr: false }
);

interface ImageGenRightStageProps {
  studioWorkMode: 'single' | 'workflow' | 'album';
  setStudioWorkMode: Dispatch<SetStateAction<'single' | 'workflow' | 'album'>>;
  wfPlan: AiGalleryWorkflowPlan | null;
  wfItems: AiWorkflowStepItem[];
  workflowSummary: AiWorkflowSummary;
  wfIsRunning: boolean;
  wfIsExportingZip: boolean;
  wfAnchorOutputDataUrl: string;
  handleRunSingleWorkflowItem: (slot: AiWorkflowStepItem) => void;
  handleExportWorkflowZip: () => Promise<void>;
  handleDownloadSingle: (art: GeneratedImageArtifact, filename?: string) => Promise<void>;
  handleUseAsImg2Img: (art: GeneratedImageArtifact) => void;
  onStageInTray?: (targets: ScrapedImage[]) => void;
  onSendToImageEditor?: (targets: ScrapedImage[]) => void;
  onSendToGifMaker?: (targets: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (targets: ScrapedImage[]) => void;
  uiMode: ImageGenUiMode;
  mode: ImageGenGenerationMode;
  img2imgInputMode: 'single' | 'batch';
  img2imgSubMode: Img2ImgEditSubMode;
  initImageDataUrl: string;
  history: GeneratedImageArtifact[];
  stageViewMode: 'editor' | 'output';
  setStageViewMode: Dispatch<SetStateAction<'editor' | 'output'>>;
  inpaintCanvasRef: RefObject<InpaintOutpaintCanvasHandle | null>;
  inpaintTool: InpaintTool;
  setInpaintTool: Dispatch<SetStateAction<InpaintTool>>;
  inpaintBrushSize: number;
  setInpaintBrushSize: Dispatch<SetStateAction<number>>;
  inpaintSettings: InpaintSettings;
  setInpaintSettings: Dispatch<SetStateAction<InpaintSettings>>;
  outpaintSettings: OutpaintSettings;
  setOutpaintSettings: Dispatch<SetStateAction<OutpaintSettings>>;
  setSourceNaturalSize: Dispatch<SetStateAction<{ width: number; height: number }>>;
  setInpaintMaskDataUrl: Dispatch<SetStateAction<string>>;
  setInpaintMaskStats: Dispatch<SetStateAction<MaskCoverageStats | null>>;
  setOutpaintCompositeDataUrl: Dispatch<SetStateAction<string>>;
  setOutpaintMaskDataUrl: Dispatch<SetStateAction<string>>;
  setOutpaintGeo: Dispatch<SetStateAction<OutpaintGeometry | null>>;
  activeArtifact: GeneratedImageArtifact | null;
  compareMode: boolean;
  setCompareMode: Dispatch<SetStateAction<boolean>>;
  setSelectedArtifactId: Dispatch<SetStateAction<string | null>>;
  handleApplyStarterPrompt: (starterPrompt: string, starterNegative: string) => void;
  handleApplyQuickRecipe: (recipe: ImageGenQuickRecipe) => void;
  queuedJobs: QueuedGenJob[];
  handleCancelQueuedJob: (jobId: string) => void;
  handleReuseParameters: (art: GeneratedImageArtifact) => void;
  batchDoneCount: number;
  isExportingBatchZip: boolean;
  isExportingZip: boolean;
  handleExportBatchZip: () => Promise<void>;
  handleExportSessionZip: () => Promise<void>;
  handleClearHistory: () => void;
}

export const ImageGenRightStage: React.FC<ImageGenRightStageProps> = ({
  studioWorkMode,
  setStudioWorkMode,
  wfPlan,
  wfItems,
  workflowSummary,
  wfIsRunning,
  wfIsExportingZip,
  wfAnchorOutputDataUrl,
  handleRunSingleWorkflowItem,
  handleExportWorkflowZip,
  handleDownloadSingle,
  handleUseAsImg2Img,
  onStageInTray,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToGemmaCaptioner,
  uiMode,
  mode,
  img2imgInputMode,
  img2imgSubMode,
  initImageDataUrl,
  history,
  stageViewMode,
  setStageViewMode,
  inpaintCanvasRef,
  inpaintTool,
  setInpaintTool,
  inpaintBrushSize,
  setInpaintBrushSize,
  inpaintSettings,
  setInpaintSettings,
  outpaintSettings,
  setOutpaintSettings,
  setSourceNaturalSize,
  setInpaintMaskDataUrl,
  setInpaintMaskStats,
  setOutpaintCompositeDataUrl,
  setOutpaintMaskDataUrl,
  setOutpaintGeo,
  activeArtifact,
  compareMode,
  setCompareMode,
  setSelectedArtifactId,
  handleApplyStarterPrompt,
  handleApplyQuickRecipe,
  queuedJobs,
  handleCancelQueuedJob,
  handleReuseParameters,
  batchDoneCount,
  isExportingBatchZip,
  isExportingZip,
  handleExportBatchZip,
  handleExportSessionZip,
  handleClearHistory,
}) => {
  return (
    <div className="lg:col-span-7 xl:col-span-8 space-y-5 min-w-0">
      {studioWorkMode === 'workflow' ? (
        <AiWorkflowOutputStage
          plan={wfPlan}
          items={wfItems}
          summary={workflowSummary}
          isRunningWorkflow={wfIsRunning}
          isExportingZip={wfIsExportingZip}
          anchorOutputDataUrl={wfAnchorOutputDataUrl}
          onRunSingleItem={handleRunSingleWorkflowItem}
          onExportWorkflowZip={() => void handleExportWorkflowZip()}
          onDownloadSingle={(art, filename) => void handleDownloadSingle(art, filename)}
          onUseAsImg2Img={(art) => {
            setStudioWorkMode('single');
            handleUseAsImg2Img(art);
          }}
          onStageInTray={onStageInTray}
          onSendToImageEditor={onSendToImageEditor}
          onSendToGifMaker={onSendToGifMaker}
        />
      ) : (
        <>
          {uiMode === 'pro' &&
            mode === 'img2img' &&
            img2imgInputMode === 'single' &&
            initImageDataUrl &&
            img2imgSubMode !== 'standard' && (
              <>
                {history.length > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <div
                      role="tablist"
                      aria-label="Studio Stage View"
                      className="inline-flex p-1 rounded-xl fv-surface border border-[#E2E2DF] dark:border-white/[0.08] gap-1"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={stageViewMode === 'editor'}
                        onClick={() => setStageViewMode('editor')}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          stageViewMode === 'editor'
                            ? 'bg-[#111113] text-white dark:bg-blue-600'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                        }`}
                      >
                        {img2imgSubMode === 'inpaint'
                          ? 'Inpaint Mask Editor'
                          : 'Outpaint Frame Editor'}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={stageViewMode === 'output'}
                        onClick={() => setStageViewMode('output')}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          stageViewMode === 'output'
                            ? 'bg-[#111113] text-white dark:bg-blue-600'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                        }`}
                      >
                        Generated Result ({history.length})
                      </button>
                    </div>
                  </div>
                )}

                {(stageViewMode === 'editor' || !activeArtifact) && (
                  <InpaintOutpaintCanvas
                    ref={inpaintCanvasRef}
                    sourceDataUrl={initImageDataUrl}
                    subMode={img2imgSubMode}
                    tool={inpaintTool}
                    onToolChange={setInpaintTool}
                    brushSize={inpaintBrushSize}
                    onBrushSizeChange={setInpaintBrushSize}
                    invertMask={inpaintSettings.invertMask}
                    onInvertMaskChange={(invert) =>
                      setInpaintSettings((prev) => ({ ...prev, invertMask: invert }))
                    }
                    outpaintSettings={outpaintSettings}
                    onOutpaintPaddingChange={(nextPad) =>
                      setOutpaintSettings((prev) => ({ ...prev, padding: nextPad }))
                    }
                    onNaturalSizeDetected={(sz) => setSourceNaturalSize(sz)}
                    onInpaintMaskChange={(maskUrl, stats) => {
                      setInpaintMaskDataUrl(maskUrl);
                      setInpaintMaskStats(stats);
                    }}
                    onOutpaintCompositeChange={(compositeUrl, maskUrl, geo) => {
                      setOutpaintCompositeDataUrl(compositeUrl);
                      setOutpaintMaskDataUrl(maskUrl);
                      setOutpaintGeo(geo);
                    }}
                  />
                )}
              </>
            )}

          <ImageGenOutputStage
            showStage={
              !(
                uiMode === 'pro' &&
                mode === 'img2img' &&
                img2imgInputMode === 'single' &&
                initImageDataUrl &&
                img2imgSubMode !== 'standard' &&
                (stageViewMode === 'editor' || !activeArtifact)
              )
            }
            isAdvancedMode={uiMode === 'pro'}
            activeArtifact={activeArtifact}
            history={history}
            compareMode={compareMode}
            onCompareModeChange={setCompareMode}
            onSelectArtifactId={setSelectedArtifactId}
            onApplyStarterPrompt={handleApplyStarterPrompt}
            onApplyRecipe={handleApplyQuickRecipe}
            queuedJobs={queuedJobs}
            onCancelQueuedJob={handleCancelQueuedJob}
            onDownloadSingle={(art) => void handleDownloadSingle(art)}
            onUseAsImg2Img={handleUseAsImg2Img}
            onReuseParameters={handleReuseParameters}
            onStageInTray={onStageInTray}
            onSendToImageEditor={onSendToImageEditor}
            onSendToGifMaker={onSendToGifMaker}
            onSendToGemmaCaptioner={onSendToGemmaCaptioner}
            batchDoneCount={batchDoneCount}
            isExportingBatchZip={isExportingBatchZip}
            isExportingZip={isExportingZip}
            onExportBatchZip={() => void handleExportBatchZip()}
            onExportSessionZip={() => void handleExportSessionZip()}
            onClearHistory={handleClearHistory}
          />
        </>
      )}
    </div>
  );
};
