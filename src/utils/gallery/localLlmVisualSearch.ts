'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Client-side Local Vision LLM Visual Search runner.
 * Evaluates gallery photos directly against the user's configured Local LLM
 * (Ollama, LM Studio, llama.cpp, OpenAI-compatible, or built-in Gemma 4 E2B),
 * with progressive match streaming, single-image model fallback, and SQLite caption caching.
 */

import {
  ensureImageDataUrlInBrowser,
  runCustomLlmCompletion,
} from '@/utils/assistant/customLlmClient';
import {
  usesCustomEndpointLlm,
  type CustomLlmSettings,
} from '@/utils/assistant/customLlmConfig';
import type { OpenAiChatMessage } from '@/utils/assistant/gemmaCaptionLogic';
import { getGalleryMediaKind, type FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { buildGalleryMetaKey } from '@/utils/gallery/galleryMetadataStore';
import {
  buildLocalLlmCaptionIndexPrompt,
  buildLocalLlmReferenceDescribePrompt,
  buildLocalLlmVisualScorePrompt,
  buildLocalLlmVisualSearchMatch,
  isSingleImageConstraintError,
  parseLocalLlmCaptionResponse,
  parseLocalLlmScoreResponse,
  resolveLocalLlmVisualBackend,
  sortAndFilterLocalLlmMatches,
} from '@/utils/gallery/localLlmVisualSearchLogic';
import {
  extractGalleryFileIdFromUrl,
  prepareGalleryItemsForVisualSearch,
  runVisualSearchRequest,
  type PreparedVisualSearchItem,
} from '@/utils/gallery/visualSearchClient';
import type {
  VisualSearchIndexStats,
  VisualSearchMatch,
  VisualSearchMode,
} from '@/utils/gallery/visualSearchLogic';

export interface LocalLlmVisualProgress {
  completed: number;
  total: number;
  backendLabel: string;
  matchesFound: number;
}

export interface LocalLlmVisualSearchResult {
  matches: VisualSearchMatch[];
  inspectedCount: number;
  durationMs: number;
  backendLabel: string;
  querySummary: string;
  indexStats: VisualSearchIndexStats | null;
}

async function consumeGemmaNdjsonReply(response: Response): Promise<string> {
  if (!response.body) {
    throw new Error('Gemma response stream unavailable.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let assembled = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      let ev: Record<string, unknown>;
      try {
        ev = JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (ev.type === 'delta' && typeof ev.text === 'string') {
        assembled += ev.text;
      } else if (ev.type === 'done' && typeof ev.reply === 'string' && ev.reply.trim()) {
        assembled = ev.reply;
      } else if (ev.type === 'error') {
        throw new Error(typeof ev.error === 'string' ? ev.error : 'Gemma inference error');
      }
    }
  }
  const tail = buffer.trim();
  if (tail) {
    try {
      const ev = JSON.parse(tail) as Record<string, unknown>;
      if (ev.type === 'done' && typeof ev.reply === 'string' && ev.reply.trim()) {
        assembled = ev.reply;
      } else if (ev.type === 'error') {
        throw new Error(typeof ev.error === 'string' ? ev.error : 'Gemma inference error');
      }
    } catch (err) {
      if (err instanceof Error && !/JSON/i.test(err.message)) throw err;
    }
  }
  return assembled.trim();
}

async function callLocalVisionModel(params: {
  settings: CustomLlmSettings;
  systemPrompt: string;
  userPrompt: string;
  images: Array<{ id: string; filename: string; dataUrl: string }>;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const { settings, systemPrompt, userPrompt, images, temperature = 0.15, maxTokens = 240, signal } = params;

  if (usesCustomEndpointLlm(settings.provider)) {
    const messages: OpenAiChatMessage[] = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          ...images.map((img) => ({
            type: 'image_url' as const,
            image_url: { url: img.dataUrl },
          })),
          { type: 'text' as const, text: userPrompt },
        ],
      },
    ];
    return runCustomLlmCompletion(settings, {
      messages,
      temperature,
      maxTokens,
      signal,
    });
  }

  const resp = await fetch('/api/ai/gemma/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      history: [],
      userText: userPrompt,
      userImages: images,
      systemPrompt,
      temperature,
      maxTokens,
    }),
    signal,
  });

  if (!resp.ok) {
    const errJson = await resp.json().catch(() => ({}));
    throw new Error(errJson?.error || `Local Gemma returned HTTP ${resp.status}`);
  }

  return consumeGemmaNdjsonReply(resp);
}

async function resolveGalleryItemDataUrl(item: FolderGalleryItem): Promise<string> {
  const src = item.thumbnailUrl || item.previewUrl;
  return ensureImageDataUrlInBrowser(src, 384);
}

async function describeReferenceImage(params: {
  settings: CustomLlmSettings;
  referenceDataUrl: string;
  queryText: string;
  mode: VisualSearchMode;
  signal?: AbortSignal;
}): Promise<string> {
  const prompt = buildLocalLlmReferenceDescribePrompt({
    queryText: params.queryText,
    mode: params.mode,
  });
  return callLocalVisionModel({
    settings: params.settings,
    systemPrompt: prompt.systemPrompt,
    userPrompt: prompt.userPrompt,
    images: [{ id: 'ref-image', filename: 'reference.jpg', dataUrl: params.referenceDataUrl }],
    temperature: 0.2,
    maxTokens: 160,
    signal: params.signal,
  });
}

export async function runLocalLlmVisualSearch(params: {
  settings: CustomLlmSettings;
  photoPool: FolderGalleryItem[];
  queryText: string;
  mode: VisualSearchMode;
  minScore: number;
  referenceItem?: FolderGalleryItem | null;
  referenceImageDataUrl?: string;
  maxItems?: number;
  signal?: AbortSignal;
  onProgress?: (progress: LocalLlmVisualProgress, partialMatches: VisualSearchMatch[]) => void;
}): Promise<LocalLlmVisualSearchResult> {
  const startedAt = Date.now();
  const backend = resolveLocalLlmVisualBackend(params.settings);
  if (!backend.canRunLocalVision) {
    throw new Error(
      backend.setupHint ||
        'Configure Ollama, LM Studio, llama.cpp, or Built-in Gemma 4 E2B in Settings first.'
    );
  }

  const maxItems = params.maxItems ?? 48;
  const candidates = params.photoPool
    .filter((it) => getGalleryMediaKind(it) === 'image')
    .filter((it) => !params.referenceItem || it.id !== params.referenceItem.id)
    .slice(0, maxItems);

  if (candidates.length === 0) {
    throw new Error('No candidate photos available to inspect in this folder.');
  }

  let referenceDataUrl = params.referenceImageDataUrl || '';
  if (!referenceDataUrl && params.referenceItem) {
    referenceDataUrl = await resolveGalleryItemDataUrl(params.referenceItem);
  }

  let forceSingleImageReferenceText = false;
  let cachedReferenceDescription = '';

  const allMatches: VisualSearchMatch[] = [];
  const annotatedForSqlite: PreparedVisualSearchItem[] = [];
  let completedCount = 0;
  let succeededCount = 0;
  let firstError: Error | null = null;

  const concurrency = usesCustomEndpointLlm(params.settings.provider) ? 2 : 1;

  const evaluateCandidate = async (item: FolderGalleryItem): Promise<void> => {
    if (params.signal?.aborted) return;
    const itemKey = buildGalleryMetaKey('local', item);
    const dataUrl = await resolveGalleryItemDataUrl(item);
    if (params.signal?.aborted) return;

    let rawOutput = '';
    if (referenceDataUrl && !forceSingleImageReferenceText) {
      const prompt = buildLocalLlmVisualScorePrompt({
        queryText: params.queryText,
        hasInlineReferenceImage: true,
        mode: params.mode,
        filename: item.filename,
        tags: item.tags,
      });
      try {
        rawOutput = await callLocalVisionModel({
          settings: params.settings,
          systemPrompt: prompt.systemPrompt,
          userPrompt: prompt.userPrompt,
          images: [
            { id: 'reference', filename: 'reference.jpg', dataUrl: referenceDataUrl },
            { id: item.id, filename: item.filename, dataUrl },
          ],
          signal: params.signal,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (isSingleImageConstraintError(msg)) {
          forceSingleImageReferenceText = true;
        } else {
          throw err;
        }
      }
    }

    if (!rawOutput) {
      if (referenceDataUrl && !cachedReferenceDescription) {
        cachedReferenceDescription = await describeReferenceImage({
          settings: params.settings,
          referenceDataUrl,
          queryText: params.queryText,
          mode: params.mode,
          signal: params.signal,
        });
      }
      const prompt = buildLocalLlmVisualScorePrompt({
        queryText: params.queryText,
        referenceDescription: cachedReferenceDescription || undefined,
        hasInlineReferenceImage: false,
        mode: params.mode,
        filename: item.filename,
        tags: item.tags,
      });
      rawOutput = await callLocalVisionModel({
        settings: params.settings,
        systemPrompt: prompt.systemPrompt,
        userPrompt: prompt.userPrompt,
        images: [{ id: item.id, filename: item.filename, dataUrl }],
        signal: params.signal,
      });
    }

    const parsed = parseLocalLlmScoreResponse(
      rawOutput,
      `Inspected by ${backend.displayName}`
    );

    const match = buildLocalLlmVisualSearchMatch({
      id: item.id,
      itemKey,
      llmScore: parsed.score,
      llmReason: parsed.reason,
      mode: params.mode,
    });
    allMatches.push(match);
    succeededCount += 1;

    const galleryFileId = extractGalleryFileIdFromUrl(item.previewUrl);
    annotatedForSqlite.push({
      id: item.id,
      itemKey,
      filename: item.filename,
      ...(galleryFileId ? { galleryFileId } : { dataUrl }),
      ...(parsed.tags.length > 0 ? { tags: parsed.tags } : item.tags?.length ? { tags: item.tags } : {}),
      ...(parsed.caption ? { caption: parsed.caption } : {}),
    });
  };

  for (let start = 0; start < candidates.length; start += concurrency) {
    if (params.signal?.aborted) break;
    const batch = candidates.slice(start, start + concurrency);
    const settled = await Promise.allSettled(batch.map((it) => evaluateCandidate(it)));

    for (const res of settled) {
      completedCount += 1;
      if (res.status === 'rejected') {
        const errObj =
          res.reason instanceof Error ? res.reason : new Error(String(res.reason || 'Local LLM error'));
        if (errObj.name === 'AbortError' || params.signal?.aborted) {
          throw errObj;
        }
        if (!firstError) firstError = errObj;
      }
    }

    // Fail fast if initial connection to the local LLM server failed completely
    if (succeededCount === 0 && firstError) {
      throw firstError;
    }

    const currentMatches = sortAndFilterLocalLlmMatches(allMatches, params.minScore);
    params.onProgress?.(
      {
        completed: completedCount,
        total: candidates.length,
        backendLabel: backend.displayName,
        matchesFound: currentMatches.length,
      },
      currentMatches
    );
  }

  if (params.signal?.aborted) {
    throw new DOMException('Visual search aborted', 'AbortError');
  }

  const finalMatches = sortAndFilterLocalLlmMatches(allMatches, params.minScore);

  // Persist fingerprints & LLM-extracted captions/tags silently to local SQLite
  let indexStats: VisualSearchIndexStats | null = null;
  if (annotatedForSqlite.length > 0) {
    try {
      const idxRes = await runVisualSearchRequest({
        action: 'index',
        scope: 'local',
        mode: params.mode,
        engine: 'local',
        useAiRerank: false,
        items: annotatedForSqlite,
      });
      if (idxRes.ok) {
        indexStats = idxRes.data.indexStats;
      }
    } catch {
      // Non-fatal: search results already succeeded
    }
  }

  const trimmedQuery = params.queryText.trim();
  const querySummary =
    trimmedQuery && referenceDataUrl
      ? `Matches for "${trimmedQuery}" + reference (${backend.displayName})`
      : trimmedQuery
        ? `Matches for "${trimmedQuery}" (${backend.displayName})`
        : `Images similar to your reference (${backend.displayName})`;

  return {
    matches: finalMatches,
    inspectedCount: succeededCount,
    durationMs: Date.now() - startedAt,
    backendLabel: backend.displayName,
    querySummary,
    indexStats,
  };
}

export async function preIndexWithLocalLlm(params: {
  settings: CustomLlmSettings;
  photoPool: FolderGalleryItem[];
  mode: VisualSearchMode;
  maxItems?: number;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number, backendLabel: string) => void;
}): Promise<{ indexedCount: number; indexStats: VisualSearchIndexStats | null; backendLabel: string }> {
  const backend = resolveLocalLlmVisualBackend(params.settings);
  if (!backend.canRunLocalVision) {
    throw new Error(
      backend.setupHint ||
        'Configure Ollama, LM Studio, llama.cpp, or Built-in Gemma 4 E2B in Settings first.'
    );
  }

  const maxItems = params.maxItems ?? 48;
  const targets = params.photoPool
    .filter((it) => getGalleryMediaKind(it) === 'image')
    .slice(0, maxItems);
  if (targets.length === 0) {
    throw new Error('No photos found in this folder to pre-index.');
  }

  const preparedBase = await prepareGalleryItemsForVisualSearch(targets, maxItems);
  const prompt = buildLocalLlmCaptionIndexPrompt();
  const concurrency = usesCustomEndpointLlm(params.settings.provider) ? 2 : 1;

  const enriched: PreparedVisualSearchItem[] = [];
  let completed = 0;
  let succeeded = 0;
  let firstError: Error | null = null;

  for (let start = 0; start < targets.length; start += concurrency) {
    if (params.signal?.aborted) break;
    const slice = targets.slice(start, start + concurrency);
    const settled = await Promise.allSettled(
      slice.map(async (item, offset) => {
        const base = preparedBase[start + offset];
        const dataUrl = base?.dataUrl || (await resolveGalleryItemDataUrl(item));
        const raw = await callLocalVisionModel({
          settings: params.settings,
          systemPrompt: prompt.systemPrompt,
          userPrompt: prompt.userPrompt,
          images: [{ id: item.id, filename: item.filename, dataUrl }],
          temperature: 0.15,
          maxTokens: 180,
          signal: params.signal,
        });
        const parsed = parseLocalLlmCaptionResponse(raw);
        succeeded += 1;
        enriched.push({
          ...base,
          id: item.id,
          itemKey: base?.itemKey || buildGalleryMetaKey('local', item),
          filename: item.filename,
          ...(parsed.caption ? { caption: parsed.caption } : {}),
          ...(parsed.tags.length > 0 ? { tags: parsed.tags } : {}),
        });
      })
    );

    for (const res of settled) {
      completed += 1;
      if (res.status === 'rejected' && !firstError) {
        firstError = res.reason instanceof Error ? res.reason : new Error(String(res.reason));
      }
    }

    if (succeeded === 0 && firstError) {
      throw firstError;
    }
    params.onProgress?.(completed, targets.length, backend.displayName);
  }

  let indexStats: VisualSearchIndexStats | null = null;
  if (enriched.length > 0) {
    const idxRes = await runVisualSearchRequest({
      action: 'index',
      scope: 'local',
      mode: params.mode,
      engine: 'local',
      useAiRerank: false,
      items: enriched,
    });
    if (idxRes.ok) {
      indexStats = idxRes.data.indexStats;
    }
  }

  return {
    indexedCount: enriched.length,
    indexStats,
    backendLabel: backend.displayName,
  };
}
