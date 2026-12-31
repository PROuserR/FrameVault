'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { useEffect, useRef } from 'react';
import {
  type GeneratedImageArtifact,
  type ImageGenBackendType,
  type ImageGenEndpointSettings,
  type ImageGenGenerationMode,
  type ImageGenResolutionMode,
  mapDimensionsToGeminiAspectRatio,
  type ReferenceImageSlot,
} from '@/utils/image-gen/localImageGenConfig';
import type { ImageGenStyleIntensity } from '@/utils/image-gen/imageGenStyles';
import type { BatchQueueItem, BatchResolutionMode } from '@/utils/image-gen/batchImageGenLogic';
import type {
  Img2ImgEditSubMode,
  InpaintSettings,
  OutpaintSettings,
} from '@/utils/image-gen/inpaintOutpaintLogic';
import type { PromptHistoryEntry, ImageGenUiMode } from '@/utils/image-gen/imageGenUxLogic';
import {
  readImageGenUiMode,
  readPromptHistory,
} from '@/utils/image-gen/imageGenUxLogic';
import type { ImageGenPromptDraft } from '@/utils/image-gen/promptArchitectLogic';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import {
  sanitizeSavedPromptScripts,
  type SavedPromptScript,
} from '@/utils/image-gen/promptScriptLogic';
import {
  fetchWorkspaceStateFromSqlite,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import {
  SQLITE_KV_KEYS,
  sanitizeImageGenDraftSnapshot,
} from '@/utils/core/workspacePersistenceLogic';
import { sanitizeImageGenSessionSnapshot } from '@/utils/core/creativeStudioPersistence';
import type {
  AiWorkflowAspectRatio,
  AiWorkflowConsistencyMode,
} from '@/utils/image-gen/aiWorkflowPlanner';
import {
  IMAGE_GEN_FORM_STATE_STORAGE_KEY,
  readImageGenFormStateFromStorage,
  sanitizeImageGenFormState,
  shouldApplyRemoteImageGenSnapshot,
  writeImageGenFormStateToStorage,
  type ImageGenFormStateSnapshot,
} from '@/utils/image-gen/imageGenFormPersistence';

export interface UseImageGenSessionPersistenceArgs {
  settings: ImageGenEndpointSettings;
  pendingPromptDraft?: ImageGenPromptDraft | null;
  seededInitImage?: ScrapedImage | null;
  seededBatchImages?: ScrapedImage[] | null;
  studioWorkMode: 'single' | 'workflow' | 'album';
  mode: ImageGenGenerationMode;
  img2imgSubMode: Img2ImgEditSubMode;
  img2imgInputMode: 'single' | 'batch';
  prompt: string;
  negativePrompt: string;
  selectedStyleIds: string[];
  styleIntensity: ImageGenStyleIntensity;
  activeQuickEditId: string | null;
  activeFamousPresetId: string | null;
  width: number;
  height: number;
  enforceCustomExactPixels: boolean;
  img2imgResolutionMode: ImageGenResolutionMode;
  batchResolutionMode: BatchResolutionMode;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  seed: number;
  denoisingStrength: number;
  batchCount: number;
  initImageDataUrl: string;
  extraReferences: ReferenceImageSlot[];
  batchQueue: BatchQueueItem[];
  wfBriefPrompt?: string;
  wfScriptText: string;
  wfScriptPrefix: string;
  wfScriptSuffix: string;
  wfScriptNeg: string;
  wfScriptRatio: AiWorkflowAspectRatio;
  wfConsistencyMode: AiWorkflowConsistencyMode;
  wfReferenceDataUrl: string;
  inpaintSettings: InpaintSettings;
  outpaintSettings: OutpaintSettings;
  history: GeneratedImageArtifact[];
  selectedArtifactId: string | null;
  sessionPersistVersion: number;
  hasHydratedDraftRef: React.MutableRefObject<boolean>;
  resolvePersistableUrl: (rawUrl: string | undefined, filename: string, idHint?: string) => string;
  measureDataUrlDimensions: (dataUrl: string) => Promise<{ width?: number; height?: number }>;
  setUiMode: React.Dispatch<React.SetStateAction<ImageGenUiMode>>;
  setPromptHistory: React.Dispatch<React.SetStateAction<PromptHistoryEntry[]>>;
  setWfSavedScripts: React.Dispatch<React.SetStateAction<SavedPromptScript[]>>;
  setPrompt: React.Dispatch<React.SetStateAction<string>>;
  setNegativePrompt: React.Dispatch<React.SetStateAction<string>>;
  setSelectedStyleIds: React.Dispatch<React.SetStateAction<string[]>>;
  setStyleIntensity: React.Dispatch<React.SetStateAction<ImageGenStyleIntensity>>;
  setActiveQuickEditId: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveFamousPresetId: React.Dispatch<React.SetStateAction<string | null>>;
  setWidth: React.Dispatch<React.SetStateAction<number>>;
  setHeight: React.Dispatch<React.SetStateAction<number>>;
  setEnforceCustomExactPixels: React.Dispatch<React.SetStateAction<boolean>>;
  setImg2imgResolutionMode: React.Dispatch<React.SetStateAction<ImageGenResolutionMode>>;
  setBatchResolutionMode: React.Dispatch<React.SetStateAction<BatchResolutionMode>>;
  setSteps: React.Dispatch<React.SetStateAction<number>>;
  setCfgScale: React.Dispatch<React.SetStateAction<number>>;
  setSampler: React.Dispatch<React.SetStateAction<string>>;
  setScheduler: React.Dispatch<React.SetStateAction<string>>;
  setSeed: React.Dispatch<React.SetStateAction<number>>;
  setDenoisingStrength: React.Dispatch<React.SetStateAction<number>>;
  setBatchCount: React.Dispatch<React.SetStateAction<number>>;
  setStudioWorkMode: React.Dispatch<React.SetStateAction<'single' | 'workflow' | 'album'>>;
  setMode: React.Dispatch<React.SetStateAction<ImageGenGenerationMode>>;
  setImg2imgSubMode: React.Dispatch<React.SetStateAction<Img2ImgEditSubMode>>;
  setImg2imgInputMode: React.Dispatch<React.SetStateAction<'single' | 'batch'>>;
  setInitImageDataUrl: React.Dispatch<React.SetStateAction<string>>;
  setSourceNaturalSize: React.Dispatch<React.SetStateAction<{ width: number; height: number } | null>>;
  setMatchedInputLabel: React.Dispatch<React.SetStateAction<string>>;
  setWfBriefPrompt?: React.Dispatch<React.SetStateAction<string>>;
  setWfScriptText: React.Dispatch<React.SetStateAction<string>>;
  setWfScriptPrefix: React.Dispatch<React.SetStateAction<string>>;
  setWfScriptSuffix: React.Dispatch<React.SetStateAction<string>>;
  setWfScriptNeg: React.Dispatch<React.SetStateAction<string>>;
  setWfScriptRatio: React.Dispatch<React.SetStateAction<AiWorkflowAspectRatio>>;
  setWfConsistencyMode: React.Dispatch<React.SetStateAction<AiWorkflowConsistencyMode>>;
  setWfReferenceDataUrl: React.Dispatch<React.SetStateAction<string>>;
  setInpaintSettings: React.Dispatch<React.SetStateAction<InpaintSettings>>;
  setOutpaintSettings: React.Dispatch<React.SetStateAction<OutpaintSettings>>;
  setExtraReferences: React.Dispatch<React.SetStateAction<ReferenceImageSlot[]>>;
  setBatchQueue: React.Dispatch<React.SetStateAction<BatchQueueItem[]>>;
  setHistory: React.Dispatch<React.SetStateAction<GeneratedImageArtifact[]>>;
  setSelectedArtifactId: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useImageGenSessionPersistence({
  settings,
  pendingPromptDraft,
  seededInitImage,
  seededBatchImages,
  studioWorkMode,
  mode,
  img2imgSubMode,
  img2imgInputMode,
  prompt,
  negativePrompt,
  selectedStyleIds,
  styleIntensity,
  activeQuickEditId,
  activeFamousPresetId,
  width,
  height,
  enforceCustomExactPixels,
  img2imgResolutionMode,
  batchResolutionMode,
  steps,
  cfgScale,
  sampler,
  scheduler,
  seed,
  denoisingStrength,
  batchCount,
  initImageDataUrl,
  extraReferences,
  batchQueue,
  wfBriefPrompt,
  wfScriptText,
  wfScriptPrefix,
  wfScriptSuffix,
  wfScriptNeg,
  wfScriptRatio,
  wfConsistencyMode,
  wfReferenceDataUrl,
  inpaintSettings,
  outpaintSettings,
  history,
  selectedArtifactId,
  sessionPersistVersion,
  hasHydratedDraftRef,
  resolvePersistableUrl,
  measureDataUrlDimensions,
  setUiMode,
  setPromptHistory,
  setWfSavedScripts,
  setPrompt,
  setNegativePrompt,
  setSelectedStyleIds,
  setStyleIntensity,
  setActiveQuickEditId,
  setActiveFamousPresetId,
  setWidth,
  setHeight,
  setEnforceCustomExactPixels,
  setImg2imgResolutionMode,
  setBatchResolutionMode,
  setSteps,
  setCfgScale,
  setSampler,
  setScheduler,
  setSeed,
  setDenoisingStrength,
  setBatchCount,
  setStudioWorkMode,
  setMode,
  setImg2imgSubMode,
  setImg2imgInputMode,
  setInitImageDataUrl,
  setSourceNaturalSize,
  setMatchedInputLabel,
  setWfBriefPrompt,
  setWfScriptText,
  setWfScriptPrefix,
  setWfScriptSuffix,
  setWfScriptNeg,
  setWfScriptRatio,
  setWfConsistencyMode,
  setWfReferenceDataUrl,
  setInpaintSettings,
  setOutpaintSettings,
  setExtraReferences,
  setBatchQueue,
  setHistory,
  setSelectedArtifactId,
}: UseImageGenSessionPersistenceArgs) {
  const localHydratedRef = useRef(false);
  const localUpdatedAtRef = useRef<number | null>(null);
  const skipNextLocalSaveRef = useRef(false);

  const applyFormSnapshot = (
    snap: ImageGenFormStateSnapshot,
    preserveIncomingSeedMode: boolean
  ) => {
    setPrompt(snap.prompt);
    setNegativePrompt(snap.negativePrompt);
    setSelectedStyleIds(snap.selectedStyleIds);
    setStyleIntensity(snap.styleIntensity);
    setActiveQuickEditId(snap.activeQuickEditId);
    setActiveFamousPresetId(snap.activeFamousPresetId);
    setWidth(snap.width);
    setHeight(snap.height);
    setEnforceCustomExactPixels(snap.enforceCustomExactPixels);
    setImg2imgResolutionMode(snap.img2imgResolutionMode);
    setBatchResolutionMode(snap.batchResolutionMode);
    setSteps(snap.steps);
    setCfgScale(snap.cfgScale);
    setSampler(snap.sampler);
    setScheduler(snap.scheduler);
    setSeed(snap.seed);
    setDenoisingStrength(snap.denoisingStrength);
    setBatchCount(snap.batchCount);
    setWfScriptText(snap.wfScriptText);
    setWfScriptPrefix(snap.wfScriptPrefix);
    setWfScriptSuffix(snap.wfScriptSuffix);
    setWfScriptNeg(snap.wfScriptNeg);
    setWfScriptRatio(snap.wfScriptRatio);
    setWfConsistencyMode(snap.wfConsistencyMode);
    setInpaintSettings(snap.inpaintSettings);
    setOutpaintSettings(snap.outpaintSettings);
    if (!preserveIncomingSeedMode) {
      setStudioWorkMode(snap.studioWorkMode);
      setMode(snap.mode);
      setImg2imgSubMode(snap.img2imgSubMode);
      setImg2imgInputMode(snap.img2imgInputMode);
    }
  };

  useEffect(() => {
    setUiMode(readImageGenUiMode(window.localStorage));
    setPromptHistory(readPromptHistory(window.localStorage));

    const hasIncomingBatch = Boolean(seededBatchImages && seededBatchImages.length > 0);
    const hasIncomingSeed = Boolean(seededInitImage) || hasIncomingBatch;

    // 1. Instant synchronous restore from localStorage (zero flash, survives rapid reloads & offline)
    const localForm = readImageGenFormStateFromStorage(window.localStorage);
    if (localForm && !pendingPromptDraft) {
      localUpdatedAtRef.current = localForm.updatedAt;
      skipNextLocalSaveRef.current = true;
      applyFormSnapshot(localForm, hasIncomingSeed);
    }
    localHydratedRef.current = true;

    // 2. Async restore from SQLite for cross-session persistence, assets, history, and newer timestamps
    let cancelled = false;
    void fetchWorkspaceStateFromSqlite()
      .then((ws) => {
        if (cancelled) return;
        if (ws?.settings) {
          const s = ws.settings;
          if (s.imageGenUiMode === 'simple' || s.imageGenUiMode === 'pro') {
            setUiMode(s.imageGenUiMode);
          }
          if (Array.isArray(s.imageGenPromptHistory) && s.imageGenPromptHistory.length > 0) {
            setPromptHistory((s.imageGenPromptHistory as PromptHistoryEntry[]).slice(0, 20));
          }
          if (Array.isArray(s.imageGenPromptScripts)) {
            setWfSavedScripts(sanitizeSavedPromptScripts(s.imageGenPromptScripts));
          }

          const session = s.imageGenSession
            ? sanitizeImageGenSessionSnapshot(s.imageGenSession)
            : null;

          if (session && !pendingPromptDraft) {
            const shouldApplyRemoteForm = shouldApplyRemoteImageGenSnapshot(
              localUpdatedAtRef.current,
              session.updatedAt
            );

            if (shouldApplyRemoteForm) {
              localUpdatedAtRef.current = session.updatedAt;
              skipNextLocalSaveRef.current = true;
              const mergedForm = sanitizeImageGenFormState({
                studioWorkMode: session.studioWorkMode,
                mode: session.mode,
                img2imgSubMode: session.img2imgSubMode,
                img2imgInputMode: session.img2imgInputMode,
                prompt: session.prompt,
                negativePrompt: session.negativePrompt,
                selectedStyleIds: session.selectedStyleIds,
                styleIntensity: session.styleIntensity,
                activeQuickEditId: session.activeQuickEditId,
                activeFamousPresetId: session.activeFamousPresetId,
                width: session.width,
                height: session.height,
                enforceCustomExactPixels: session.enforceCustomExactPixels ?? true,
                img2imgResolutionMode: session.img2imgResolutionMode ?? 'original',
                batchResolutionMode: session.batchResolutionMode ?? 'original',
                steps: session.steps,
                cfgScale: session.cfgScale,
                sampler: session.sampler,
                scheduler: session.scheduler,
                seed: session.seed,
                denoisingStrength: session.denoisingStrength,
                batchCount: session.batchCount,
                wfScriptText: session.wfScriptText ?? '',
                wfScriptPrefix: session.wfScriptPrefix ?? '',
                wfScriptSuffix: session.wfScriptSuffix ?? '',
                wfScriptNeg: session.wfScriptNeg ?? 'lowres, deformed, blurry, watermark, text',
                wfScriptRatio: session.wfScriptRatio ?? '3:4',
                wfConsistencyMode: session.wfConsistencyMode,
                inpaintSettings: session.inpaintSettings,
                outpaintSettings: session.outpaintSettings,
                updatedAt: session.updatedAt,
              });
              if (mergedForm) {
                applyFormSnapshot(mergedForm, hasIncomingSeed);
                writeImageGenFormStateToStorage(window.localStorage, mergedForm);
              }
            }

            if (!hasIncomingSeed) {
              if (session.initImageDataUrl) {
                setInitImageDataUrl(session.initImageDataUrl);
                void measureDataUrlDimensions(session.initImageDataUrl).then((dims) => {
                  if (!cancelled && dims.width && dims.height) {
                    setSourceNaturalSize({ width: dims.width, height: dims.height });
                    const ratioLabel = mapDimensionsToGeminiAspectRatio(dims.width, dims.height);
                    setMatchedInputLabel(`${dims.width}×${dims.height} (${ratioLabel})`);
                  }
                });
              }
              setWfBriefPrompt?.(session.wfBriefPrompt);
              if (session.wfReferenceDataUrl) {
                setWfReferenceDataUrl(session.wfReferenceDataUrl);
              }
            }

            if (session.extraReferences.length > 0) {
              setExtraReferences(
                session.extraReferences.map((r) => ({
                  id: r.id,
                  label: r.label,
                  dataUrl: r.dataUrl,
                  filename: r.label,
                }))
              );
            }
            if (!hasIncomingBatch && session.batchQueue.length > 0) {
              setBatchQueue(
                session.batchQueue.map((b) => ({
                  id: b.id,
                  filename: b.filename,
                  sourceDataUrl: b.sourceDataUrl,
                  sourceWidth: b.width,
                  sourceHeight: b.height,
                  status: 'pending' as const,
                }))
              );
            }
            if (session.history.length > 0) {
              setHistory(
                session.history.map((h) => ({
                  id: h.id,
                  dataUrl: h.dataUrl,
                  width: h.width,
                  height: h.height,
                  seed: h.seed,
                  prompt: h.prompt,
                  negativePrompt: h.negativePrompt,
                  model: h.model || settings.model,
                  backend: (h.backend as ImageGenBackendType) || settings.backend,
                  steps: h.steps,
                  cfgScale: h.cfgScale,
                  sampler: h.sampler,
                  mode: session.mode,
                  durationMs: 0,
                  createdAt: h.createdAt,
                  ...(h.sourceInitDataUrl ? { sourceInitDataUrl: h.sourceInitDataUrl } : {}),
                }))
              );
              setSelectedArtifactId(session.selectedArtifactId);
            }
          } else if (s.imageGenDraft && !pendingPromptDraft && !localForm) {
            const draft = sanitizeImageGenDraftSnapshot(s.imageGenDraft);
            if (
              draft &&
              shouldApplyRemoteImageGenSnapshot(localUpdatedAtRef.current, draft.updatedAt)
            ) {
              localUpdatedAtRef.current = draft.updatedAt;
              skipNextLocalSaveRef.current = true;
              if (!hasIncomingSeed) setMode(draft.mode);
              if (!hasIncomingSeed) setImg2imgSubMode(draft.img2imgSubMode);
              setPrompt(draft.prompt);
              setNegativePrompt(draft.negativePrompt);
              setWidth(draft.width);
              setHeight(draft.height);
              setSteps(draft.steps);
              setCfgScale(draft.cfgScale);
              setSampler(draft.sampler);
              setScheduler(draft.scheduler);
              setDenoisingStrength(draft.denoisingStrength);
              setBatchCount(draft.batchCount);
            }
          }
        }
        hasHydratedDraftRef.current = true;
      })
      .catch(() => {
        if (!cancelled) {
          hasHydratedDraftRef.current = true;
        }
      });

    // 3. Cross-tab sync: keep multiple open browser tabs/pages in sync via storage events
    const onStorageChange = (ev: StorageEvent) => {
      if (ev.key !== IMAGE_GEN_FORM_STATE_STORAGE_KEY || !ev.newValue) return;
      try {
        const parsed = sanitizeImageGenFormState(JSON.parse(ev.newValue));
        if (!parsed) return;
        if (
          localUpdatedAtRef.current !== null &&
          parsed.updatedAt <= localUpdatedAtRef.current
        ) {
          return;
        }
        localUpdatedAtRef.current = parsed.updatedAt;
        skipNextLocalSaveRef.current = true;
        applyFormSnapshot(parsed, false);
      } catch {
        // ignore invalid storage payload
      }
    };
    window.addEventListener('storage', onStorageChange);

    return () => {
      cancelled = true;
      window.removeEventListener('storage', onStorageChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Immediate synchronous localStorage persistence for all prompt & generation settings
  useEffect(() => {
    if (!localHydratedRef.current) return;
    if (skipNextLocalSaveRef.current) {
      skipNextLocalSaveRef.current = false;
      return;
    }
    const now = Date.now();
    const formSnapshot = sanitizeImageGenFormState({
      studioWorkMode,
      mode,
      img2imgSubMode,
      img2imgInputMode,
      prompt,
      negativePrompt,
      selectedStyleIds,
      styleIntensity,
      activeQuickEditId,
      activeFamousPresetId,
      width,
      height,
      enforceCustomExactPixels,
      img2imgResolutionMode,
      batchResolutionMode,
      steps,
      cfgScale,
      sampler,
      scheduler,
      seed,
      denoisingStrength,
      batchCount,
      wfScriptText,
      wfScriptPrefix,
      wfScriptSuffix,
      wfScriptNeg,
      wfScriptRatio,
      wfConsistencyMode,
      inpaintSettings,
      outpaintSettings,
      updatedAt: now,
    });
    if (formSnapshot) {
      localUpdatedAtRef.current = formSnapshot.updatedAt;
      writeImageGenFormStateToStorage(window.localStorage, formSnapshot);
    }
  }, [
    studioWorkMode,
    mode,
    img2imgSubMode,
    img2imgInputMode,
    prompt,
    negativePrompt,
    selectedStyleIds,
    styleIntensity,
    activeQuickEditId,
    activeFamousPresetId,
    width,
    height,
    enforceCustomExactPixels,
    img2imgResolutionMode,
    batchResolutionMode,
    steps,
    cfgScale,
    sampler,
    scheduler,
    seed,
    denoisingStrength,
    batchCount,
    wfScriptText,
    wfScriptPrefix,
    wfScriptSuffix,
    wfScriptNeg,
    wfScriptRatio,
    wfConsistencyMode,
    inpaintSettings,
    outpaintSettings,
  ]);

  // Background SQLite persistence for full session (prompts, settings, workflow scripts, refs, history)
  useEffect(() => {
    if (!hasHydratedDraftRef.current) return;
    const now = localUpdatedAtRef.current ?? Date.now();

    const draftSnapshot = sanitizeImageGenDraftSnapshot({
      mode,
      img2imgSubMode,
      prompt,
      negativePrompt,
      width,
      height,
      steps,
      cfgScale,
      sampler,
      scheduler,
      denoisingStrength,
      batchCount,
      updatedAt: now,
    });
    if (draftSnapshot) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenDraft, draftSnapshot, 250, 600);
    }

    const sessionSnapshot = sanitizeImageGenSessionSnapshot({
      studioWorkMode,
      mode,
      img2imgSubMode,
      img2imgInputMode,
      prompt,
      negativePrompt,
      selectedStyleIds,
      styleIntensity,
      activeQuickEditId,
      activeFamousPresetId,
      width,
      height,
      enforceCustomExactPixels,
      img2imgResolutionMode,
      batchResolutionMode,
      steps,
      cfgScale,
      sampler,
      scheduler,
      seed,
      denoisingStrength,
      batchCount,
      initImageDataUrl: resolvePersistableUrl(initImageDataUrl, 'init-reference.png'),
      extraReferences: extraReferences
        .slice(0, 6)
        .map((r) => ({
          id: r.id,
          dataUrl: resolvePersistableUrl(r.dataUrl, r.filename || `${r.label}.png`, r.id),
          label: r.label,
          role: r.label,
        }))
        .filter((r) => Boolean(r.dataUrl)),
      batchQueue: batchQueue
        .slice(0, 40)
        .map((b) => ({
          id: b.id,
          filename: b.filename,
          sourceDataUrl: resolvePersistableUrl(b.sourceDataUrl, b.filename, b.id),
          width: b.sourceWidth,
          height: b.sourceHeight,
        }))
        .filter((b) => Boolean(b.sourceDataUrl)),
      wfBriefPrompt: wfBriefPrompt || '',
      wfScriptText,
      wfScriptPrefix,
      wfScriptSuffix,
      wfScriptNeg,
      wfScriptRatio,
      wfConsistencyMode,
      wfReferenceDataUrl: resolvePersistableUrl(wfReferenceDataUrl, 'workflow-reference.png'),
      inpaintSettings,
      outpaintSettings,
      history: history
        .slice(0, 10)
        .map((h) => ({
          id: h.id,
          dataUrl: resolvePersistableUrl(h.dataUrl, `${h.id}.png`, h.id),
          prompt: h.rawPrompt || h.prompt,
          negativePrompt: h.negativePrompt,
          backend: h.backend,
          model: h.model,
          width: h.width,
          height: h.height,
          seed: h.seed,
          steps: h.steps,
          cfgScale: h.cfgScale,
          sampler: h.sampler,
          createdAt: h.createdAt,
          filename: `${h.id}.png`,
          ...(h.sourceInitDataUrl
            ? {
                sourceInitDataUrl: resolvePersistableUrl(
                  h.sourceInitDataUrl,
                  `${h.id}-source.png`
                ),
              }
            : {}),
        }))
        .filter((h) => Boolean(h.dataUrl)),
      selectedArtifactId,
      updatedAt: now,
    });

    if (sessionSnapshot) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenSession, sessionSnapshot, 250, 600);
    }
  }, [
    studioWorkMode,
    mode,
    img2imgSubMode,
    img2imgInputMode,
    prompt,
    negativePrompt,
    selectedStyleIds,
    styleIntensity,
    activeQuickEditId,
    activeFamousPresetId,
    width,
    height,
    enforceCustomExactPixels,
    img2imgResolutionMode,
    batchResolutionMode,
    steps,
    cfgScale,
    sampler,
    scheduler,
    seed,
    denoisingStrength,
    batchCount,
    initImageDataUrl,
    extraReferences,
    batchQueue,
    wfBriefPrompt,
    wfScriptText,
    wfScriptPrefix,
    wfScriptSuffix,
    wfScriptNeg,
    wfScriptRatio,
    wfConsistencyMode,
    wfReferenceDataUrl,
    inpaintSettings,
    outpaintSettings,
    history,
    selectedArtifactId,
    sessionPersistVersion,
    resolvePersistableUrl,
    hasHydratedDraftRef,
  ]);
}
