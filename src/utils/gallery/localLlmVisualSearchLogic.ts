/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure prompt builders, response parsers, and scoring helpers for running
 * Visual Search directly with the user's configured Local Vision LLM
 * (Ollama, LM Studio, llama.cpp, OpenAI-compatible, or built-in Gemma 4 E2B).
 */

import { stripModelThoughtBlocks } from '@/utils/assistant/gemmaCaptionLogic';
import {
  getActiveEngineDisplayName,
  usesCustomEndpointLlm,
  type CustomLlmSettings,
} from '@/utils/assistant/customLlmConfig';
import {
  computeFingerprintSimilarity,
  matchesVisualSearchMinScore,
  type VisualFingerprint,
  type VisualSearchMatch,
  type VisualSearchMode,
} from '@/utils/gallery/visualSearchLogic';

export type LocalLlmVisualBackendKind = 'custom-endpoint' | 'builtin-gemma' | 'online-gemini-selected';

export interface LocalLlmVisualBackendInfo {
  kind: LocalLlmVisualBackendKind;
  displayName: string;
  canRunLocalVision: boolean;
  setupHint?: string;
}

/**
 * Resolves how Local LLM Visual Search should execute based on the user's LLM settings.
 */
export function resolveLocalLlmVisualBackend(
  settings: CustomLlmSettings
): LocalLlmVisualBackendInfo {
  if (usesCustomEndpointLlm(settings.provider)) {
    const model = settings.model.trim() || 'vision model';
    const providerLabel = settings.provider === 'ollama' ? 'Ollama' : 'Local LLM';
    return {
      kind: 'custom-endpoint',
      displayName: `${providerLabel} · ${model}`,
      canRunLocalVision: Boolean(settings.model.trim()),
      ...(settings.model.trim()
        ? {}
        : { setupHint: 'Select a vision-capable model (e.g. qwen2.5vl, gemma3, llava) in Settings.' }),
    };
  }

  if (settings.provider === 'gemini') {
    return {
      kind: 'online-gemini-selected',
      displayName: 'Local LLM (not selected in Settings)',
      canRunLocalVision: false,
      setupHint:
        'Your AI Engine in Settings is currently set to Online Gemini. Switch it to Ollama, LM Studio, llama.cpp, or Built-in Gemma 4 E2B to run Local LLM Visual Search.',
    };
  }

  return {
    kind: 'builtin-gemma',
    displayName: getActiveEngineDisplayName(settings),
    canRunLocalVision: true,
  };
}

function getModeEvaluationGuidance(mode: VisualSearchMode): string {
  switch (mode) {
    case 'style':
      return 'Prioritize visual style, color palette, lighting, mood, texture, and composition.';
    case 'subject':
      return 'Focus strictly on whether the requested person, character, animal, or object clearly appears in the image.';
    case 'visual':
      return 'Judge primarily by visual colors, dominant tones, framing, and layout similarity.';
    case 'semantic':
    default:
      return 'Judge by overall visible subject, scene, objects, mood, and visual similarity.';
  }
}

export function buildLocalLlmReferenceDescribePrompt(params: {
  queryText?: string;
  mode: VisualSearchMode;
}): { systemPrompt: string; userPrompt: string } {
  const modeHint = getModeEvaluationGuidance(params.mode);
  const queryLine = params.queryText?.trim()
    ? `The user also added this refinement: "${params.queryText.trim()}".`
    : '';
  return {
    systemPrompt:
      'You are a concise computer-vision analyst. Describe the visible content, colors, lighting, and style objectively.',
    userPrompt: [
      'Describe this reference image in 2 concise sentences (subjects, objects, setting, lighting, color palette, and art/photo style) so similar images in a gallery can be matched.',
      queryLine,
      modeHint,
      'Return plain text only (max 60 words).',
    ]
      .filter(Boolean)
      .join(' '),
  };
}

export function buildLocalLlmVisualScorePrompt(params: {
  queryText?: string;
  referenceDescription?: string;
  hasInlineReferenceImage?: boolean;
  mode: VisualSearchMode;
  filename?: string;
  tags?: string[];
  existingCaption?: string;
}): { systemPrompt: string; userPrompt: string } {
  const query = (params.queryText || '').trim();
  const refDesc = (params.referenceDescription || '').trim();
  const modeGuidance = getModeEvaluationGuidance(params.mode);

  const intentLines: string[] = [];
  if (params.hasInlineReferenceImage) {
    intentLines.push('Image 1 is the REFERENCE image. Image 2 is the CANDIDATE gallery photo to evaluate.');
  }
  if (query && refDesc) {
    intentLines.push(`Search query: "${query}".`);
    intentLines.push(`Reference image description: "${refDesc}".`);
  } else if (query) {
    intentLines.push(`Search query: "${query}".`);
  } else if (refDesc) {
    intentLines.push(`Find images visually matching this reference description: "${refDesc}".`);
  } else if (params.hasInlineReferenceImage) {
    intentLines.push('Judge how visually and semantically similar Candidate Image 2 is to Reference Image 1.');
  }

  const metaHints: string[] = [];
  if (params.filename) metaHints.push(`Filename: ${params.filename}`);
  if (params.tags && params.tags.length > 0) metaHints.push(`Tags: ${params.tags.slice(0, 8).join(', ')}`);
  if (params.existingCaption) metaHints.push(`Existing caption: ${params.existingCaption}`);

  return {
    systemPrompt:
      'You are an accurate multimodal visual search judge. Inspect the visible pixels strictly and output ONLY valid compact JSON.',
    userPrompt: [
      ...intentLines,
      modeGuidance,
      metaHints.length > 0 ? `Metadata context (secondary to visible pixels): ${metaHints.join(' | ')}` : '',
      'Score how well the candidate image matches from 0 to 100:',
      '- 85-100: unmistakable strong match clearly showing the requested subject/scene/style',
      '- 71-84: solid clear match with minor differences',
      '- 40-70: weak or partial overlap only',
      '- 0-39: unrelated / does NOT contain what was requested',
      'Return ONLY raw JSON in this exact shape: {"score": 84, "reason": "4-8 word visible reason", "caption": "short 1-sentence description", "tags": ["tag1", "tag2", "tag3"]}',
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export function buildLocalLlmCaptionIndexPrompt(): { systemPrompt: string; userPrompt: string } {
  return {
    systemPrompt:
      'You are an objective computer-vision gallery indexer. Output ONLY valid compact JSON.',
    userPrompt:
      'Describe the visible subjects, setting, lighting, mood, and dominant colors of this image. Return ONLY raw JSON: {"caption": "concise 1-2 sentence visual description", "tags": ["5-8 lowercase keywords"]}',
  };
}

export interface ParsedLocalLlmScore {
  score: number;
  reason: string;
  caption: string;
  tags: string[];
}

function sanitizeParsedTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of raw) {
    if (typeof t !== 'string') continue;
    const clean = t.trim().toLowerCase().slice(0, 32);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 10) break;
  }
  return out;
}

/**
 * Extracts score/reason/caption/tags from local LLM output, tolerating markdown
 * code fences, `<thought>` blocks, trailing commas, or plain-text numeric verdicts.
 */
export function parseLocalLlmScoreResponse(
  rawText: string,
  fallbackReason = 'Evaluated by Local LLM vision'
): ParsedLocalLlmScore {
  const cleaned = stripModelThoughtBlocks(rawText || '').trim();
  if (!cleaned) {
    return { score: 0, reason: fallbackReason, caption: '', tags: [] };
  }

  const fencedMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidateBody = fencedMatch ? fencedMatch[1].trim() : cleaned;
  const start = candidateBody.indexOf('{');
  const end = candidateBody.lastIndexOf('}');

  if (start !== -1 && end > start) {
    const jsonSlice = candidateBody
      .slice(start, end + 1)
      .replace(/,\s*([}\]])/g, '$1');
    try {
      const parsed = JSON.parse(jsonSlice) as Record<string, unknown>;
      const rawScore = Number(parsed.score);
      const normalizedScore = Number.isFinite(rawScore)
        ? rawScore > 0 && rawScore <= 1 && String(parsed.score).includes('.')
          ? Math.round(rawScore * 100)
          : Math.round(rawScore)
        : 0;
      const reason =
        typeof parsed.reason === 'string' && parsed.reason.trim()
          ? parsed.reason.trim().slice(0, 90)
          : fallbackReason;
      const caption =
        typeof parsed.caption === 'string' ? parsed.caption.trim().slice(0, 400) : '';
      const tags = sanitizeParsedTags(parsed.tags);
      return {
        score: Math.max(0, Math.min(100, normalizedScore)),
        reason,
        caption,
        tags,
      };
    } catch {
      // Fall through to regex extraction
    }
  }

  const scoreMatch =
    cleaned.match(/"?score"?\s*[:=]\s*(\d{1,3})/i) ||
    cleaned.match(/\b(\d{1,3})\s*(?:%|\/\s*100)\b/i);
  const extractedScore = scoreMatch ? Number(scoreMatch[1]) : NaN;
  const finalScore = Number.isFinite(extractedScore)
    ? Math.max(0, Math.min(100, Math.round(extractedScore)))
    : 0;

  const reasonMatch = cleaned.match(/"?reason"?\s*[:=]\s*"([^"]{3,90})"/i);
  const finalReason = reasonMatch?.[1]?.trim() || fallbackReason;

  return {
    score: finalScore,
    reason: finalReason,
    caption: '',
    tags: [],
  };
}

export function parseLocalLlmCaptionResponse(rawText: string): { caption: string; tags: string[] } {
  const cleaned = stripModelThoughtBlocks(rawText || '').trim();
  if (!cleaned) return { caption: '', tags: [] };

  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1].trim() : cleaned;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(body.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1')) as Record<
        string,
        unknown
      >;
      const caption =
        typeof parsed.caption === 'string' ? parsed.caption.trim().slice(0, 500) : '';
      const tags = sanitizeParsedTags(parsed.tags);
      if (caption || tags.length > 0) {
        return { caption, tags };
      }
    } catch {
      // Fall back to plain-text caption
    }
  }

  return {
    caption: cleaned.replace(/^caption:\s*/i, '').slice(0, 400),
    tags: [],
  };
}

export function buildLocalLlmVisualSearchMatch(params: {
  id: string;
  itemKey: string;
  llmScore: number;
  llmReason: string;
  mode: VisualSearchMode;
  candidateFingerprint?: VisualFingerprint | null;
  referenceFingerprint?: VisualFingerprint | null;
  dominantColors?: string[];
}): VisualSearchMatch {
  const clampedLlm = Math.max(0, Math.min(100, Math.round(params.llmScore)));
  let visualScore = clampedLlm;
  let styleScore = clampedLlm;
  let finalScore = clampedLlm;

  if (params.candidateFingerprint && params.referenceFingerprint) {
    const breakdown = computeFingerprintSimilarity(
      params.referenceFingerprint,
      params.candidateFingerprint,
      params.mode
    );
    visualScore = Math.round(breakdown.overall * 100);
    styleScore = Math.round(breakdown.styleScore * 100);
    const refWeight = params.mode === 'style' ? 0.32 : params.mode === 'visual' ? 0.45 : 0.2;
    finalScore = Math.max(
      0,
      Math.min(100, Math.round(clampedLlm * (1 - refWeight) + visualScore * refWeight))
    );
  }

  return {
    id: params.id,
    itemKey: params.itemKey,
    score: finalScore,
    semanticScore: clampedLlm,
    visualScore,
    styleScore,
    reason: params.llmReason.trim().slice(0, 90) || 'Matched by Local LLM vision',
    dominantColors: (params.dominantColors || params.candidateFingerprint?.dominantColors || []).slice(
      0,
      3
    ),
    aiVerified: true,
  };
}

export function sortAndFilterLocalLlmMatches(
  matches: VisualSearchMatch[],
  minScore: number
): VisualSearchMatch[] {
  return matches
    .filter((m) => matchesVisualSearchMinScore(m.score, minScore))
    .sort((a, b) => b.score - a.score);
}

export function isSingleImageConstraintError(errorMessage: string): boolean {
  const lower = (errorMessage || '').toLowerCase();
  return (
    lower.includes('only supports 1 image') ||
    lower.includes('at most 1 image') ||
    lower.includes('single image') ||
    lower.includes('too many images') ||
    lower.includes('maximum number of images') ||
    lower.includes('multimodal input limit')
  );
}
