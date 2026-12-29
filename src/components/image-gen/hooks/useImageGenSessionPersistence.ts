'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { useEffect } from 'react';
import {
  type GeneratedImageArtifact,
  type ImageGenBackendType,
  type ImageGenEndpointSettings,
  type ImageGenGenerationMode,
  mapDimensionsToGeminiAspectRatio,
  type ReferenceImageSlot,
} from '@/utils/image-gen/localImageGenConfig';
import type { ImageGenStyleIntensity } from '@/utils/image-gen/imageGenStyles';
import type { BatchQueueItem } from '@/utils/image-gen/batchImageGenLogic';
import type { Img2ImgEditSubMode } from '@/utils/image-gen/inpaintOutpaintLogic';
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
import type { AiWorkflowConsistencyMode } from '@/utils/image-gen/aiWorkflowPlanner';

export interface UseImageGenSessionPersistenceArgs {
  settings: ImageGenEndpointSettings;
  pendingPromptDraft?: ImageGenPromptDraft | null;
  seededInitImage?: ScrapedImage | null;
  seededBatchImages?: ScrapedImage[] | null;
  studioWorkMode: 'single' | 'workflow';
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
  wfConsistencyMode: AiWorkflowConsistencyMode;
  wfReferenceDataUrl: string;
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
  setSteps: React.Dispatch<React.SetStateAction<number>>;
  setCfgScale: React.Dispatch<React.SetStateAction<number>>;
  setSampler: React.Dispatch<React.SetStateAction<string>>;
  setScheduler: React.Dispatch<React.SetStateAction<string>>;
  setSeed: React.Dispatch<React.SetStateAction<number>>;
  setDenoisingStrength: React.Dispatch<React.SetStateAction<number>>;
  setBatchCount: React.Dispatch<React.SetStateAction<number>>;
  setStudioWorkMode: React.Dispatch<React.SetStateAction<'single' | 'workflow'>>;
  setMode: React.Dispatch<React.SetStateAction<ImageGenGenerationMode>>;
  setImg2imgSubMode: React.Dispatch<React.SetStateAction<Img2ImgEditSubMode>>;
  setImg2imgInputMode: React.Dispatch<React.SetStateAction<'single' | 'batch'>>;
  setInitImageDataUrl: React.Dispatch<React.SetStateAction<string>>;
  setSourceNaturalSize: React.Dispatch<React.SetStateAction<{ width: number; height: number } | null>>;
  setMatchedInputLabel: React.Dispatch<React.SetStateAction<string>>;
  setWfBriefPrompt?: React.Dispatch<React.SetStateAction<string>>;
  setWfConsistencyMode: React.Dispatch<React.SetStateAction<AiWorkflowConsistencyMode>>;
  setWfReferenceDataUrl: React.Dispatch<React.SetStateAction<string>>;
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
  wfConsistencyMode,
  wfReferenceDataUrl,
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
  setWfConsistencyMode,
  setWfReferenceDataUrl,
  setExtraReferences,
  setBatchQueue,
  setHistory,
  setSelectedArtifactId,
}: UseImageGenSessionPersistenceArgs) {
  useEffect(() => {
    setUiMode(readImageGenUiMode(window.localStorage));
    setPromptHistory(readPromptHistory(window.localStorage));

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

          const hasIncomingBatch = Boolean(seededBatchImages && seededBatchImages.length > 0);
          const session = s.imageGenSession
            ? sanitizeImageGenSessionSnapshot(s.imageGenSession)
            : null;

          if (session && !pendingPromptDraft) {
            setPrompt(session.prompt);
            setNegativePrompt(session.negativePrompt);
            setSelectedStyleIds(session.selectedStyleIds);
            setStyleIntensity(session.styleIntensity);
            setActiveQuickEditId(session.activeQuickEditId);
            setActiveFamousPresetId(session.activeFamousPresetId);
            setWidth(session.width);
            setHeight(session.height);
            setSteps(session.steps);
            setCfgScale(session.cfgScale);
            setSampler(session.sampler);
            setScheduler(session.scheduler);
            setSeed(session.seed);
            setDenoisingStrength(session.denoisingStrength);
            setBatchCount(session.batchCount);

            if (!seededInitImage && !hasIncomingBatch) {
              setStudioWorkMode(session.studioWorkMode);
              setMode(session.mode);
              setImg2imgSubMode(session.img2imgSubMode);
              setImg2imgInputMode(session.img2imgInputMode);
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
              setWfConsistencyMode(session.wfConsistencyMode);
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
          } else if (s.imageGenDraft && !pendingPromptDraft && !prompt.trim()) {
            const draft = sanitizeImageGenDraftSnapshot(s.imageGenDraft);
            if (draft) {
              setMode(draft.mode);
              setImg2imgSubMode(draft.img2imgSubMode);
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

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasHydratedDraftRef.current) return;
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
      updatedAt: Date.now(),
    });
    if (draftSnapshot) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenDraft, draftSnapshot, 350, 900);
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
      wfConsistencyMode,
      wfReferenceDataUrl: resolvePersistableUrl(wfReferenceDataUrl, 'workflow-reference.png'),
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
      updatedAt: Date.now(),
    });

    if (sessionSnapshot) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenSession, sessionSnapshot, 350, 900);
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
    wfConsistencyMode,
    wfReferenceDataUrl,
    history,
    selectedArtifactId,
    sessionPersistVersion,
    resolvePersistableUrl,
    hasHydratedDraftRef,
  ]);
}
