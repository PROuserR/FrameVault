import { NextRequest, NextResponse } from 'next/server';
import {
  AI_WORKFLOW_CONSISTENCY_OPTIONS,
  AI_WORKFLOW_TEMPLATES,
  MAX_WORKFLOW_TOTAL_IMAGES,
  type AiWorkflowConsistencyMode,
} from '@/utils/image-gen/aiWorkflowPlanner';
import {
  DEFAULT_SERVER_WORKFLOW_RUN_ITEMS,
  executeWorkflowOnServer,
  MAX_SERVER_WORKFLOW_RUN_ITEMS,
  planWorkflowOnServer,
} from '@/server/aiWorkflowService';
import { isGeminiApiKeyConfigured } from '@/server/geminiOnlineService';
import type { GeminiImageSize } from '@/utils/image-gen/localImageGenConfig';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/ai/workflow',
    method: 'POST',
    actions: ['plan', 'run'],
    geminiConfigured: isGeminiApiKeyConfigured(),
    templates: AI_WORKFLOW_TEMPLATES,
    consistencyModes: AI_WORKFLOW_CONSISTENCY_OPTIONS,
    limits: {
      maxPlanImages: MAX_WORKFLOW_TOTAL_IMAGES,
      maxServerRunImages: MAX_SERVER_WORKFLOW_RUN_ITEMS,
      defaultServerRunImages: DEFAULT_SERVER_WORKFLOW_RUN_ITEMS,
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'Expected JSON body with workflow "prompt".' },
        { status: 400 }
      );
    }

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      return NextResponse.json(
        { error: 'Provide a non-empty workflow "prompt" describing your gallery brief.' },
        { status: 400 }
      );
    }

    const action = body.action === 'run' ? 'run' : 'plan';
    const consistencyMode: AiWorkflowConsistencyMode | undefined =
      body.consistencyMode === 'prompt-only' ||
      body.consistencyMode === 'reference-edit' ||
      body.consistencyMode === 'chain-first-output'
        ? body.consistencyMode
        : undefined;

    const referenceImageDataUrl =
      typeof body.referenceImageDataUrl === 'string' ? body.referenceImageDataUrl : undefined;

    if (action === 'plan') {
      const planned = await planWorkflowOnServer({
        prompt,
        consistencyMode,
        referenceImageDataUrl,
        useLlm: body.useLlm !== false,
        llmModel: typeof body.llmModel === 'string' ? body.llmModel : undefined,
      });

      return NextResponse.json({
        action: 'plan',
        ...planned,
      });
    }

    const imageSize: GeminiImageSize =
      body.imageSize === '2K' || body.imageSize === '4K' ? body.imageSize : '1K';
    const responseType = body.responseType === 'zip' ? 'zip' : 'json';

    const executed = await executeWorkflowOnServer({
      prompt,
      consistencyMode,
      referenceImageDataUrl,
      useLlm: body.useLlm !== false,
      llmModel: typeof body.llmModel === 'string' ? body.llmModel : undefined,
      model: typeof body.model === 'string' ? body.model : undefined,
      imageSize,
      maxRunImages: typeof body.maxRunImages === 'number' ? body.maxRunImages : undefined,
      responseType,
    });

    if (responseType === 'zip') {
      if (!executed.zipBuffer) {
        return NextResponse.json(
          {
            error:
              executed.items[0]?.error ||
              'No workflow images were generated to package into a .zip archive.',
            plan: executed.plan,
            summary: executed.summary,
          },
          { status: 502 }
        );
      }
      return new Response(new Uint8Array(executed.zipBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Length': String(executed.zipBuffer.byteLength),
          'Content-Disposition': 'attachment; filename="framevault_workflow_gallery.zip"',
          'X-Workflow-Generated-Count': String(executed.summary.done),
          'Cache-Control': 'no-store',
        },
      });
    }

    return NextResponse.json({
      action: 'run',
      ...executed,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'AI workflow execution failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
