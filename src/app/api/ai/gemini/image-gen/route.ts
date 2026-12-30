/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  generateImagesWithGeminiOnline,
  isGeminiApiKeyConfigured,
  mapGeminiOnlineError,
} from '@/server/geminiOnlineService';
import { getBackgroundJobQueue, JobQueueError } from '@/server/jobQueue';
import { toWorkloadOverloadResponse } from '@/server/workloadGovernor';
import {
  GeminiAspectRatio,
  GeminiImageSize,
  mapDimensionsToGeminiAspectRatio,
  ONLINE_GEMINI_IMAGE_MODELS,
} from '@/utils/image-gen/localImageGenConfig';
import { FAMOUS_ASPECT_PRESETS } from '@/utils/image-gen/famousAspectPresets';
import {
  composeStyledNegativePrompt,
  composeStyledPrompt,
  IMAGE_GEN_STYLES,
} from '@/utils/image-gen/imageGenStyles';
import { normalizeIntensity, normalizeStyleIdsList } from '@/utils/image-gen/promptArchitectLogic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    configured: isGeminiApiKeyConfigured(),
    models: ONLINE_GEMINI_IMAGE_MODELS,
    famousAspectPresets: FAMOUS_ASPECT_PRESETS.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      ratioLabel: p.ratioLabel,
      genWidth: p.genWidth,
      genHeight: p.genHeight,
    })),
    styles: IMAGE_GEN_STYLES.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      tagline: s.tagline,
    })),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const model = typeof body?.model === 'string' ? body.model : undefined;
    const mode = body?.mode === 'img2img' ? 'img2img' : 'txt2img';
    const rawPrompt = String(body?.prompt || '');
    const rawNegativePrompt = String(body?.negativePrompt || '');
    const styleIds = normalizeStyleIdsList(body?.styleIds);
    const styleIntensity = normalizeIntensity(body?.styleIntensity, 'balanced');
    const prompt =
      styleIds.length > 0 && rawPrompt.trim()
        ? composeStyledPrompt(rawPrompt, styleIds, styleIntensity)
        : rawPrompt;
    const negativePrompt =
      styleIds.length > 0
        ? composeStyledNegativePrompt(rawNegativePrompt, styleIds)
        : rawNegativePrompt;

    const famousPreset =
      typeof body?.famousAspectPresetId === 'string'
        ? FAMOUS_ASPECT_PRESETS.find((p) => p.id === body.famousAspectPresetId.trim())
        : undefined;

    const width = Number(body?.width || famousPreset?.genWidth || 1024);
    const height = Number(body?.height || famousPreset?.genHeight || 1024);
    const aspectRatio = (
      typeof body?.aspectRatio === 'string' &&
      ['1:1', '3:4', '4:3', '9:16', '16:9'].includes(body.aspectRatio)
        ? body.aspectRatio
        : mapDimensionsToGeminiAspectRatio(width, height)
    ) as GeminiAspectRatio;
    const imageSize = (
      body?.imageSize === '2K' || body?.imageSize === '4K' ? body.imageSize : '1K'
    ) as GeminiImageSize;
    const batchCount = Number(body?.batchCount || 1);
    const img2imgSubMode =
      body?.img2imgSubMode === 'inpaint' || body?.img2imgSubMode === 'outpaint'
        ? body.img2imgSubMode
        : undefined;
    const initImageDataUrl =
      typeof body?.initImageDataUrl === 'string' ? body.initImageDataUrl : undefined;
    const maskDataUrl =
      typeof body?.maskDataUrl === 'string' ? body.maskDataUrl : undefined;
    const inpaintInvertMask = Boolean(body?.inpaintInvertMask);
    const outpaintPadding =
      body?.outpaintPadding && typeof body.outpaintPadding === 'object'
        ? {
            top: Number(body.outpaintPadding.top) || 0,
            bottom: Number(body.outpaintPadding.bottom) || 0,
            left: Number(body.outpaintPadding.left) || 0,
            right: Number(body.outpaintPadding.right) || 0,
          }
        : undefined;
    const extraReferences = Array.isArray(body?.extraReferences)
      ? body.extraReferences
          .filter(
            (ref: any) =>
              ref && typeof ref === 'object' && typeof ref.dataUrl === 'string' && ref.dataUrl.trim()
          )
          .slice(0, 4)
          .map((ref: any) => ({
            label: typeof ref.label === 'string' ? ref.label.trim().slice(0, 48) : undefined,
            dataUrl: String(ref.dataUrl),
          }))
      : undefined;

    if (body?.async === true || body?.backgroundJob === true) {
      const queue = getBackgroundJobQueue();
      const job = queue.enqueue({
        kind: 'ai-image-gen',
        title: typeof body?.title === 'string' ? body.title : undefined,
        payload: body as Record<string, unknown>,
      });
      return NextResponse.json(
        {
          job,
          streamUrl: `/api/jobs/${encodeURIComponent(job.id)}/stream`,
        },
        { status: 202 }
      );
    }

    const result = await generateImagesWithGeminiOnline({
      model,
      mode,
      img2imgSubMode,
      prompt,
      negativePrompt,
      aspectRatio,
      imageSize,
      batchCount,
      initImageDataUrl,
      maskDataUrl,
      inpaintInvertMask,
      outpaintPadding,
      extraReferences,
      signal: req.signal,
    });

    return NextResponse.json(result);
  } catch (err) {
    const overload = toWorkloadOverloadResponse(err);
    if (overload) return overload;
    if (err instanceof JobQueueError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const mapped = mapGeminiOnlineError(err);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
}
