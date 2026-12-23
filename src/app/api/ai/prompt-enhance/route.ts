import { NextRequest, NextResponse } from 'next/server';
import {
  buildPromptDirectorSystemInstruction,
  buildPromptDirectorUserPrompt,
  matchStyleIdsFromText,
  normalizeAspectRatio,
  normalizeIntensity,
  normalizeStyleIdsList,
  parsePromptDirectorOutput,
  type PromptArchitectAction,
} from '@/utils/image-gen/promptArchitectLogic';
import {
  composeStyledNegativePrompt,
  composeStyledPrompt,
} from '@/utils/image-gen/imageGenStyles';
import {
  isGeminiApiKeyConfigured,
  mapGeminiOnlineError,
  runGeminiVisionChatTurn,
} from '@/server/geminiOnlineService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/ai/prompt-enhance',
    method: 'POST',
    actions: ['expand', 'variations', 'img2img-brief'],
    geminiConfigured: isGeminiApiKeyConfigured(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'Expected JSON body with "prompt".' },
        { status: 400 }
      );
    }

    const seedPrompt = String(body.prompt || body.seedPrompt || '').trim();
    const action: PromptArchitectAction =
      body.action === 'variations' || body.action === 'img2img-brief'
        ? body.action
        : 'expand';
    const negativePrompt = String(body.negativePrompt || '').trim();
    const selectedStyleIds = normalizeStyleIdsList(body.styleIds);
    const intensity = normalizeIntensity(body.intensity, 'balanced');
    const mode = body.mode === 'img2img' ? 'img2img' : 'txt2img';
    const referenceImageDataUrl =
      typeof body.referenceImageDataUrl === 'string' && body.referenceImageDataUrl.trim()
        ? body.referenceImageDataUrl.trim()
        : undefined;

    if (!seedPrompt && !referenceImageDataUrl) {
      return NextResponse.json(
        { error: 'Provide either a "prompt" or a "referenceImageDataUrl".' },
        { status: 400 }
      );
    }

    const useLlm = body.useLlm !== false && isGeminiApiKeyConfigured();
    if (useLlm) {
      const userPrompt = buildPromptDirectorUserPrompt({
        action,
        seedPrompt,
        negativePrompt,
        selectedStyleIds,
        mode,
        hasReferenceImage: Boolean(referenceImageDataUrl),
      });

      const { reply, model, durationMs } = await runGeminiVisionChatTurn({
        model: typeof body.model === 'string' ? body.model : undefined,
        history: [],
        userText: userPrompt,
        userImages: referenceImageDataUrl
          ? [{ id: 'ref-1', filename: 'reference.png', dataUrl: referenceImageDataUrl }]
          : [],
        systemPrompt: buildPromptDirectorSystemInstruction(),
      });

      const parsed = parsePromptDirectorOutput(reply, {
        fallbackPrompt: seedPrompt,
        fallbackNegative: negativePrompt,
        fallbackStyleIds: selectedStyleIds,
        fallbackIntensity: intensity,
      });

      return NextResponse.json({
        source: `gemini:${model}`,
        durationMs,
        ...parsed,
        composedPrompt: composeStyledPrompt(
          parsed.prompt,
          parsed.styleIds,
          parsed.intensity
        ),
        composedNegativePrompt: composeStyledNegativePrompt(
          parsed.negativePrompt,
          parsed.styleIds
        ),
      });
    }

    // Deterministic offline composer fallback when Gemini is not invoked or key absent
    const matchedStyles =
      selectedStyleIds.length > 0 ? selectedStyleIds : matchStyleIdsFromText(seedPrompt);
    const composedPrompt = composeStyledPrompt(seedPrompt, matchedStyles, intensity);
    const composedNegativePrompt = composeStyledNegativePrompt(negativePrompt, matchedStyles);

    return NextResponse.json({
      source: 'deterministic-style-composer',
      prompt: seedPrompt,
      negativePrompt,
      styleIds: matchedStyles,
      intensity,
      aspectRatio: normalizeAspectRatio(body.aspectRatio) || '1:1',
      composedPrompt,
      composedNegativePrompt,
    });
  } catch (err: unknown) {
    const mapped = mapGeminiOnlineError(err);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
}
