'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Manages AI Workflow Brief compilation, Prompt Script list editing/persistence,
 * sequential queue execution, anchor chaining, and stage-grouped ZIP export.
 */

import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import JSZip from 'jszip';
import type {
  GeneratedImageArtifact,
  ImageGenEndpointSettings,
  ReferenceImageSlot,
} from '@/utils/image-gen/localImageGenConfig';
import type { ComfyServerCapabilities } from '@/utils/image-gen/comfyWorkflowUtils';
import { generateImagesWithLocalBackend } from '@/utils/image-gen/localImageGenClient';
import { triggerBlobDownload } from '@/utils/scraper/downloader';
import { ensureImageDataUrlInBrowser } from '@/utils/assistant/customLlmClient';
import type { CustomLlmSettings } from '@/utils/assistant/customLlmConfig';
import {
  type AiGalleryWorkflowPlan,
  type AiWorkflowAspectRatio,
  type AiWorkflowConsistencyMode,
  type AiWorkflowStage,
  type AiWorkflowStepItem,
  type AiWorkflowTemplate,
  buildWorkflowStepRequestParams,
  expandWorkflowPlanToItems,
  planGalleryWorkflowWithLlm,
  summarizeWorkflowItems,
} from '@/utils/image-gen/aiWorkflowPlanner';
import {
  MAX_SAVED_PROMPT_SCRIPTS,
  compilePromptScriptToWorkflow,
  parsePromptScript,
  type PromptScriptTemplate,
  type SavedPromptScript,
} from '@/utils/image-gen/promptScriptLogic';
import { saveWorkspaceSettingToSqlite } from '@/utils/core/workspaceSqliteClient';
import { SQLITE_KV_KEYS } from '@/utils/core/workspacePersistenceLogic';
import type { AiWorkflowInputMode } from '@/components/image-gen/AiWorkflowPanel';

interface UseImageGenWorkflowParams {
  settings: ImageGenEndpointSettings;
  llmSettings: CustomLlmSettings;
  comfyCapabilities: ComfyServerCapabilities | null;
  extraReferences: ReferenceImageSlot[];
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  denoisingStrength: number;
  seed: number;
  isGenerating: boolean;
  isRunningBatch: boolean;
  setHistory: Dispatch<SetStateAction<GeneratedImageArtifact[]>>;
  setSelectedArtifactId: Dispatch<SetStateAction<string | null>>;
  onNotify?: (message: string) => void;
}

export function useImageGenWorkflow(params: UseImageGenWorkflowParams) {
  const {
    settings,
    llmSettings,
    comfyCapabilities,
    extraReferences,
    steps,
    cfgScale,
    sampler,
    scheduler,
    denoisingStrength,
    seed,
    isGenerating,
    isRunningBatch,
    setHistory,
    setSelectedArtifactId,
    onNotify,
  } = params;

  const [wfInputMode, setWfInputMode] = useState<AiWorkflowInputMode>('script');
  const [wfScriptText, setWfScriptText] = useState<string>('');
  const [wfScriptPrefix, setWfScriptPrefix] = useState<string>('');
  const [wfScriptSuffix, setWfScriptSuffix] = useState<string>('');
  const [wfScriptNeg, setWfScriptNeg] = useState<string>(
    'lowres, deformed, blurry, watermark, text'
  );
  const [wfScriptRatio, setWfScriptRatio] = useState<AiWorkflowAspectRatio>('3:4');
  const [wfSavedScripts, setWfSavedScripts] = useState<SavedPromptScript[]>([]);
  const [wfBriefPrompt, setWfBriefPrompt] = useState<string>('');
  const [wfConsistencyMode, setWfConsistencyMode] =
    useState<AiWorkflowConsistencyMode>('prompt-only');
  const [wfReferenceDataUrl, setWfReferenceDataUrl] = useState<string>('');
  const [wfAnchorOutputDataUrl, setWfAnchorOutputDataUrl] = useState<string>('');
  const [wfPlan, setWfPlan] = useState<AiGalleryWorkflowPlan | null>(null);
  const [wfItems, setWfItems] = useState<AiWorkflowStepItem[]>([]);
  const [wfIsPlanning, setWfIsPlanning] = useState<boolean>(false);
  const [wfPlanningStatus, setWfPlanningStatus] = useState<string>('');
  const [wfIsRunning, setWfIsRunning] = useState<boolean>(false);
  const [wfProgressText, setWfProgressText] = useState<string>('');
  const [wfError, setWfError] = useState<string | null>(null);
  const [wfIsExportingZip, setWfIsExportingZip] = useState<boolean>(false);
  const workflowAbortRef = useRef<AbortController | null>(null);

  const workflowSummary = summarizeWorkflowItems(wfItems);

  const compileWorkflowBrief = async (
    briefText: string,
    modeOverride?: AiWorkflowConsistencyMode
  ) => {
    const cleanText = briefText.trim();
    if (!cleanText || wfIsPlanning || wfIsRunning) return;
    setWfIsPlanning(true);
    setWfError(null);
    setWfPlanningStatus('Compiling workflow stages...');
    try {
      const effectiveConsistency = modeOverride ?? wfConsistencyMode;
      const nextPlan = await planGalleryWorkflowWithLlm(llmSettings, cleanText, {
        consistencyMode: effectiveConsistency,
        hasReferenceImage: Boolean(wfReferenceDataUrl),
        onStatus: setWfPlanningStatus,
      });
      setWfConsistencyMode(nextPlan.consistencyMode);
      setWfPlan(nextPlan);
      setWfAnchorOutputDataUrl('');
      setWfItems(expandWorkflowPlanToItems(nextPlan));
      onNotify?.(
        `Compiled ${nextPlan.totalTargetImages}-image workflow across ${nextPlan.stages.length} stages`
      );
    } catch (err: any) {
      setWfError(err?.message || 'Failed to compile workflow brief.');
    } finally {
      setWfIsPlanning(false);
      setWfPlanningStatus('');
    }
  };

  const handleApplyWorkflowTemplate = (tpl: AiWorkflowTemplate) => {
    setWfBriefPrompt(tpl.prompt);
    setWfConsistencyMode(tpl.consistencyMode);
    void compileWorkflowBrief(tpl.prompt, tpl.consistencyMode);
  };

  const buildCompiledScriptWorkflow = () => {
    const parsed = parsePromptScript(wfScriptText, {
      prefix: wfScriptPrefix,
      suffix: wfScriptSuffix,
      negativePrompt: wfScriptNeg,
      aspectRatio: wfScriptRatio,
      operation: wfConsistencyMode === 'reference-edit' ? 'edit' : 'generate',
    });
    if (parsed.steps.length === 0) {
      setWfError('Add at least one prompt to your list before running.');
      return null;
    }
    return {
      parsed,
      ...compilePromptScriptToWorkflow(
        parsed,
        wfConsistencyMode,
        wfPlan?.plannerSource.startsWith('Prompt Script') ? wfItems : undefined
      ),
    };
  };

  const executeWorkflowQueue = async (
    targetList?: AiWorkflowStepItem[],
    planOverride?: AiGalleryWorkflowPlan
  ) => {
    const activePlan = planOverride ?? wfPlan;
    if (wfIsRunning || isGenerating || isRunningBatch || !activePlan) return;
    const effectiveMode = planOverride ? planOverride.consistencyMode : wfConsistencyMode;
    if (effectiveMode === 'reference-edit' && !wfReferenceDataUrl) {
      setWfError('Upload or paste a Reference Photo for AI Edit workflow mode.');
      return;
    }

    const baseList = targetList
      ? targetList
      : wfItems.some((it) => it.status === 'pending' || it.status === 'error')
        ? wfItems
        : wfItems.map((it) => ({
            ...it,
            status: 'pending' as const,
            error: undefined,
            outputArtifact: undefined,
          }));

    if (!targetList && baseList !== wfItems) {
      setWfItems(baseList);
      setWfAnchorOutputDataUrl('');
    }

    const queue = baseList.filter((it) => it.status === 'pending' || it.status === 'error');
    if (queue.length === 0) return;

    setWfError(null);
    setWfIsRunning(true);
    setWfProgressText(`Starting automated workflow (${queue.length} shots)...`);

    const controller = new AbortController();
    workflowAbortRef.current = controller;

    let liveAnchorUrl =
      wfAnchorOutputDataUrl ||
      baseList.find((it) => it.index === 0 && it.status === 'done' && it.outputArtifact)
        ?.outputArtifact?.dataUrl ||
      '';

    let okCount = 0;
    let errCount = 0;

    try {
      const resolvedWfRefDataUrl = wfReferenceDataUrl
        ? wfReferenceDataUrl.startsWith('data:')
          ? wfReferenceDataUrl
          : await ensureImageDataUrlInBrowser(wfReferenceDataUrl, 4096)
        : undefined;
      if (liveAnchorUrl && !liveAnchorUrl.startsWith('data:')) {
        liveAnchorUrl = await ensureImageDataUrlInBrowser(liveAnchorUrl, 4096);
      }
      const resolvedExtraRefs =
        extraReferences.length > 0
          ? await Promise.all(
              extraReferences.map(async (ref) => ({
                ...ref,
                dataUrl: ref.dataUrl.startsWith('data:')
                  ? ref.dataUrl
                  : await ensureImageDataUrlInBrowser(ref.dataUrl, 4096),
              }))
            )
          : undefined;

      for (let qIdx = 0; qIdx < queue.length; qIdx++) {
        if (controller.signal.aborted) break;
        const slot = queue[qIdx];
        setWfProgressText(
          `Rendering #${slot.globalNumber} of ${activePlan.totalTargetImages}: ${slot.stageTitle}`
        );

        setWfItems((prev) =>
          prev.map((entry) =>
            entry.id === slot.id
              ? { ...entry, status: 'processing', error: undefined, startedAt: Date.now() }
              : entry
          )
        );

        try {
          const reqParams = buildWorkflowStepRequestParams({
            item: slot,
            consistencyMode: effectiveMode,
            referenceImageDataUrl: resolvedWfRefDataUrl,
            anchorOutputDataUrl: liveAnchorUrl || undefined,
            extraReferences: resolvedExtraRefs,
            settings,
            steps,
            cfgScale,
            sampler,
            scheduler,
            denoisingStrength,
            baseSeed: seed,
          });

          const results = await generateImagesWithLocalBackend(settings, reqParams, {
            signal: controller.signal,
            comfyCapabilities,
            onStatus: (statusMsg) => {
              setWfProgressText(
                `#${slot.globalNumber}/${activePlan.totalTargetImages}: ${statusMsg}`
              );
            },
          });
          if (!results[0]) {
            throw new Error(`No output returned for #${slot.globalNumber}`);
          }

          const artifact: GeneratedImageArtifact = {
            ...results[0],
            rawPrompt: slot.prompt,
          };

          if (slot.index === 0 && !liveAnchorUrl) {
            liveAnchorUrl = artifact.dataUrl;
            setWfAnchorOutputDataUrl(artifact.dataUrl);
          }

          okCount += 1;
          setWfItems((prev) =>
            prev.map((entry) =>
              entry.id === slot.id
                ? {
                    ...entry,
                    status: 'done',
                    error: undefined,
                    outputArtifact: artifact,
                    finishedAt: Date.now(),
                  }
                : entry
            )
          );
          setHistory((prev) => [artifact, ...prev]);
          setSelectedArtifactId(artifact.id);
        } catch (err: any) {
          if (err?.name === 'AbortError' || controller.signal.aborted) {
            setWfItems((prev) =>
              prev.map((entry) =>
                entry.id === slot.id
                  ? { ...entry, status: 'pending', error: undefined, startedAt: undefined }
                  : entry
              )
            );
            break;
          }
          errCount += 1;
          const errMessage = err?.message || 'Generation failed';
          setWfItems((prev) =>
            prev.map((entry) =>
              entry.id === slot.id
                ? {
                    ...entry,
                    status: 'error',
                    error: errMessage,
                    finishedAt: Date.now(),
                  }
                : entry
            )
          );
          if (
            /could not reach|connection refused|failed to fetch|networkerror|lost connection/i.test(
              errMessage
            )
          ) {
            setWfError(`${errMessage} Paused remaining workflow shots so you can reconnect first.`);
            break;
          }
        }
      }

      if (controller.signal.aborted) {
        onNotify?.(`Workflow paused (${okCount} generated this run)`);
      } else if (errCount > 0) {
        onNotify?.(`Workflow complete: ${okCount} done, ${errCount} failed`);
      } else {
        onNotify?.(`Workflow gallery complete: ${okCount} images generated`);
      }
    } finally {
      workflowAbortRef.current = null;
      setWfIsRunning(false);
      setWfProgressText('');
    }
  };

  const handleLoadScriptQueue = () => {
    if (wfIsRunning) return;
    setWfError(null);
    const compiled = buildCompiledScriptWorkflow();
    if (!compiled) return;
    setWfPlan(compiled.plan);
    setWfItems(compiled.items);
    onNotify?.(
      `Loaded ${compiled.items.length} script slot${compiled.items.length === 1 ? '' : 's'} into workflow queue.`
    );
  };

  const handleRunPromptScript = () => {
    if (wfIsRunning) return;
    setWfError(null);
    const compiled = buildCompiledScriptWorkflow();
    if (!compiled) return;
    setWfPlan(compiled.plan);
    setWfItems(compiled.items);
    void executeWorkflowQueue(compiled.items, compiled.plan);
  };

  const handleApplyScriptTemplate = (tpl: PromptScriptTemplate) => {
    setWfScriptText(tpl.script);
    setWfScriptPrefix(tpl.prefix);
    setWfScriptSuffix(tpl.suffix);
    setWfScriptRatio(tpl.aspectRatio);
    setWfConsistencyMode(tpl.consistencyMode);
    setWfError(null);
    const parsed = parsePromptScript(tpl.script, {
      prefix: tpl.prefix,
      suffix: tpl.suffix,
      negativePrompt: wfScriptNeg,
      aspectRatio: tpl.aspectRatio,
      operation: tpl.consistencyMode === 'reference-edit' ? 'edit' : 'generate',
    });
    const compiled = compilePromptScriptToWorkflow(parsed, tpl.consistencyMode);
    setWfPlan(compiled.plan);
    setWfItems(compiled.items);
    setWfAnchorOutputDataUrl('');
    onNotify?.(`Loaded "${tpl.label}" script (${compiled.items.length} images).`);
  };

  const handleSavePromptScript = (name: string) => {
    const cleanName = name.trim().slice(0, 64);
    if (!cleanName || !wfScriptText.trim()) return;
    const entry: SavedPromptScript = {
      id: `ps_${Date.now().toString(36)}`,
      name: cleanName,
      script: wfScriptText,
      prefix: wfScriptPrefix,
      suffix: wfScriptSuffix,
      negativePrompt: wfScriptNeg,
      aspectRatio: wfScriptRatio,
      consistencyMode: wfConsistencyMode,
      updatedAt: Date.now(),
    };
    const next = [entry, ...wfSavedScripts.filter((s) => s.name !== cleanName)].slice(
      0,
      MAX_SAVED_PROMPT_SCRIPTS
    );
    setWfSavedScripts(next);
    saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenPromptScripts, next, 0);
    onNotify?.(`Saved prompt script "${cleanName}".`);
  };

  const handleLoadSavedPromptScript = (saved: SavedPromptScript) => {
    setWfScriptText(saved.script);
    setWfScriptPrefix(saved.prefix);
    setWfScriptSuffix(saved.suffix);
    setWfScriptNeg(saved.negativePrompt);
    setWfScriptRatio(saved.aspectRatio);
    setWfConsistencyMode(saved.consistencyMode);
    setWfError(null);
    const parsed = parsePromptScript(saved.script, {
      prefix: saved.prefix,
      suffix: saved.suffix,
      negativePrompt: saved.negativePrompt,
      aspectRatio: saved.aspectRatio,
      operation: saved.consistencyMode === 'reference-edit' ? 'edit' : 'generate',
    });
    const compiled = compilePromptScriptToWorkflow(parsed, saved.consistencyMode);
    setWfPlan(compiled.plan);
    setWfItems(compiled.items);
    onNotify?.(`Loaded saved script "${saved.name}" (${compiled.items.length} images).`);
  };

  const handleDeleteSavedPromptScript = (id: string) => {
    const next = wfSavedScripts.filter((s) => s.id !== id);
    setWfSavedScripts(next);
    saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenPromptScripts, next, 0);
  };

  const handleUpdateWorkflowStage = (stageId: string, patch: Partial<AiWorkflowStage>) => {
    setWfPlan((prev) => {
      if (!prev) return prev;
      const nextStages = prev.stages.map((st) => (st.id === stageId ? { ...st, ...patch } : st));
      const nextTotal = nextStages.reduce((sum, st) => sum + st.count, 0);
      const nextPlan: AiGalleryWorkflowPlan = {
        ...prev,
        stages: nextStages,
        totalTargetImages: nextTotal,
      };
      setWfItems((prevItems) => expandWorkflowPlanToItems(nextPlan, prevItems));
      return nextPlan;
    });
  };

  const handleAddWorkflowStage = () => {
    setWfPlan((prev) => {
      if (!prev) return prev;
      const idx = prev.stages.length + 1;
      const newStage: AiWorkflowStage = {
        id: `wf-stage-custom-${Date.now().toString(36)}`,
        title: `Custom Stage ${idx}`,
        folderSlug: `${String(idx).padStart(2, '0')}-custom-stage-${idx}`,
        count: 5,
        operation: wfConsistencyMode === 'reference-edit' ? 'edit' : 'generate',
        promptTemplate: `${prev.subjectAnchor}, additional curated angle and moody studio lighting`,
        negativePrompt: 'lowres, deformed, blurry, watermark, text',
        aspectRatio: prev.stages[0]?.aspectRatio || '3:4',
        variationHints: [
          'clean three-quarter camera angle',
          'dramatic soft rim illumination',
          'editorial candid pose',
          'close detail portrait study',
          'balanced daylight backdrop',
        ],
      };
      const nextStages = [...prev.stages, newStage];
      const nextPlan: AiGalleryWorkflowPlan = {
        ...prev,
        stages: nextStages,
        totalTargetImages: nextStages.reduce((sum, st) => sum + st.count, 0),
      };
      setWfItems((prevItems) => expandWorkflowPlanToItems(nextPlan, prevItems));
      return nextPlan;
    });
  };

  const handleRemoveWorkflowStage = (stageId: string) => {
    setWfPlan((prev) => {
      if (!prev || prev.stages.length <= 1) return prev;
      const nextStages = prev.stages.filter((st) => st.id !== stageId);
      const nextPlan: AiGalleryWorkflowPlan = {
        ...prev,
        stages: nextStages,
        totalTargetImages: nextStages.reduce((sum, st) => sum + st.count, 0),
      };
      setWfItems((prevItems) => expandWorkflowPlanToItems(nextPlan, prevItems));
      return nextPlan;
    });
  };

  const handlePasteWorkflowRefFromClipboard = async () => {
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        for (const clipItem of items) {
          const imgType = clipItem.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await clipItem.getType(imgType);
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                setWfReferenceDataUrl(reader.result);
                onNotify?.('Pasted reference photo into AI Workflow');
              }
            };
            reader.readAsDataURL(blob);
            return;
          }
        }
      }
      setWfError('No image found in clipboard. Copy an image or drag a file.');
    } catch {
      setWfError('Clipboard image read blocked by browser permissions. Use Upload instead.');
    }
  };

  const handleRunSingleWorkflowItem = (slot: AiWorkflowStepItem) => {
    void executeWorkflowQueue([{ ...slot, status: 'pending', error: undefined }]);
  };

  const handleStopWorkflow = () => {
    workflowAbortRef.current?.abort();
  };

  const handleResetWorkflowQueue = () => {
    setWfAnchorOutputDataUrl('');
    setWfError(null);
    setWfItems((prev) =>
      prev.map((it) => ({
        ...it,
        status: 'pending',
        error: undefined,
        outputArtifact: undefined,
        startedAt: undefined,
        finishedAt: undefined,
      }))
    );
  };

  const handleRetryFailedWorkflow = () => {
    setWfError(null);
    setWfItems((prev) =>
      prev.map((it) => (it.status === 'error' ? { ...it, status: 'pending', error: undefined } : it))
    );
  };

  const handleExportWorkflowZip = async () => {
    const doneItems = wfItems.filter((it) => it.status === 'done' && it.outputArtifact);
    if (doneItems.length === 0 || wfIsExportingZip || !wfPlan) return;
    setWfIsExportingZip(true);
    try {
      const zip = new JSZip();
      for (const entry of doneItems) {
        const resp = await fetch(entry.outputArtifact!.dataUrl);
        const blob = await resp.blob();
        zip.file(entry.zipPath, blob);
      }
      zip.file(
        'workflow-manifest.json',
        JSON.stringify(
          {
            galleryTitle: wfPlan.galleryTitle,
            briefPrompt: wfPlan.briefPrompt,
            subjectAnchor: wfPlan.subjectAnchor,
            consistencyMode: wfConsistencyMode,
            exportedCount: doneItems.length,
            stages: wfPlan.stages.map((st) => ({
              title: st.title,
              count: st.count,
              operation: st.operation,
              aspectRatio: st.aspectRatio,
              promptTemplate: st.promptTemplate,
            })),
          },
          null,
          2
        )
      );
      const archiveBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(archiveBlob, `workflow-gallery-${doneItems.length}.zip`);
      onNotify?.(`Exported ${doneItems.length} workflow images into stage folders (.ZIP)`);
    } catch {
      setWfError('Failed to export workflow gallery ZIP.');
    } finally {
      setWfIsExportingZip(false);
    }
  };

  return {
    wfInputMode,
    setWfInputMode,
    wfScriptText,
    setWfScriptText,
    wfScriptPrefix,
    setWfScriptPrefix,
    wfScriptSuffix,
    setWfScriptSuffix,
    wfScriptNeg,
    setWfScriptNeg,
    wfScriptRatio,
    setWfScriptRatio,
    wfSavedScripts,
    setWfSavedScripts,
    wfBriefPrompt,
    setWfBriefPrompt,
    wfConsistencyMode,
    setWfConsistencyMode,
    wfReferenceDataUrl,
    setWfReferenceDataUrl,
    wfAnchorOutputDataUrl,
    setWfAnchorOutputDataUrl,
    wfPlan,
    setWfPlan,
    wfItems,
    setWfItems,
    wfIsPlanning,
    setWfIsPlanning,
    wfPlanningStatus,
    setWfPlanningStatus,
    wfIsRunning,
    wfProgressText,
    wfError,
    setWfError,
    wfIsExportingZip,
    workflowSummary,
    compileWorkflowBrief,
    handleApplyWorkflowTemplate,
    handleLoadScriptQueue,
    handleRunPromptScript,
    handleApplyScriptTemplate,
    handleSavePromptScript,
    handleLoadSavedPromptScript,
    handleDeleteSavedPromptScript,
    handleUpdateWorkflowStage,
    handleAddWorkflowStage,
    handleRemoveWorkflowStage,
    handlePasteWorkflowRefFromClipboard,
    executeWorkflowQueue,
    handleRunSingleWorkflowItem,
    handleStopWorkflow,
    handleResetWorkflowQueue,
    handleRetryFailedWorkflow,
    handleExportWorkflowZip,
  };
}
