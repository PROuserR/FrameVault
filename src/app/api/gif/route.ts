import { NextRequest, NextResponse } from 'next/server';
import {
  createAnimatedGifFromBuffers,
  MAX_GIF_EDGE_PX,
  MAX_GIF_INPUT_FRAMES,
  MAX_GIF_OUTPUT_STEPS,
  parseGifRequestOptions,
  resolveGifInputFrameBuffers,
} from '@/server/gifService';
import { ImageProcessError, MAX_PROCESS_IMAGE_BYTES } from '@/server/imageProcessService';
import { getBackgroundJobQueue, JobQueueError } from '@/server/jobQueue';
import { SANDBOX_MEDIA_CSP } from '@/server/networkSecurity';
import { toWorkloadOverloadResponse } from '@/server/workloadGovernor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/gif',
    method: 'POST',
    accepts: ['application/json', 'multipart/form-data'],
    playbackOrders: ['forward', 'reverse', 'boomerang'],
    aspectPresets: ['original', 'square', 'landscape', 'portrait', 'story', 'custom'],
    fitModes: ['cover', 'contain'],
    captionPositions: ['none', 'bottom', 'top'],
    responseTypes: ['binary', 'json'],
    limits: {
      maxInputFrames: MAX_GIF_INPUT_FRAMES,
      maxOutputSteps: MAX_GIF_OUTPUT_STEPS,
      maxEdgePx: MAX_GIF_EDGE_PX,
      maxFrameBytes: MAX_PROCESS_IMAGE_BYTES,
      fpsRange: [1, 24],
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    let rawParams: Record<string, any> = {};
    let frameBuffers: Buffer[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const optionsJson = formData.get('options');
      if (typeof optionsJson === 'string' && optionsJson.trim()) {
        try {
          rawParams = JSON.parse(optionsJson);
        } catch {
          return NextResponse.json(
            { error: 'Invalid JSON inside multipart "options" field.' },
            { status: 400 }
          );
        }
      } else {
        for (const key of [
          'fps',
          'playbackOrder',
          'loopCount',
          'aspectPreset',
          'maxEdge',
          'fitMode',
          'backgroundColor',
          'crossfadeFrames',
          'captionText',
          'captionPosition',
          'responseType',
        ]) {
          const v = formData.get(key);
          if (typeof v === 'string') rawParams[key] = v;
        }
      }

      const fileEntries = formData.getAll('files');
      const fallbackSingle = formData.get('file');
      const allEntries = fileEntries.length > 0 ? fileEntries : fallbackSingle ? [fallbackSingle] : [];
      if (allEntries.length > MAX_GIF_INPUT_FRAMES) {
        return NextResponse.json(
          { error: `Maximum ${MAX_GIF_INPUT_FRAMES} input frames allowed per GIF.` },
          { status: 400 }
        );
      }
      for (const entry of allEntries) {
        if (typeof entry === 'string') continue;
        if (entry.size > MAX_PROCESS_IMAGE_BYTES) {
          return NextResponse.json(
            { error: 'Uploaded frame exceeds the 25 MB limit.' },
            { status: 413 }
          );
        }
        frameBuffers.push(Buffer.from(await entry.arrayBuffer()));
      }
    } else {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return NextResponse.json(
          { error: 'Expected JSON body with "frames" array or multipart/form-data "files".' },
          { status: 400 }
        );
      }
      rawParams = body;
      if (body.async === true || body.backgroundJob === true) {
        const queue = getBackgroundJobQueue();
        const job = queue.enqueue({
          kind: 'gif-encode',
          title: typeof body.title === 'string' ? body.title : undefined,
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
      frameBuffers = await resolveGifInputFrameBuffers(body.frames);
    }

    const options = parseGifRequestOptions(rawParams);
    const result = await createAnimatedGifFromBuffers(frameBuffers, options, {
      signal: req.signal,
    });

    if (options.responseType === 'json') {
      const base64 = result.buffer.toString('base64');
      return NextResponse.json({
        success: true,
        mimeType: result.mimeType,
        width: result.width,
        height: result.height,
        inputFrameCount: result.inputFrameCount,
        sequenceStepCount: result.sequenceStepCount,
        durationMs: result.durationMs,
        sizeBytes: result.sizeBytes,
        imageBase64: base64,
        dataUri: `data:${result.mimeType};base64,${base64}`,
      });
    }

    return new Response(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        'Content-Type': 'image/gif',
        'Content-Length': result.sizeBytes.toString(),
        'Content-Disposition': 'inline; filename="framevault_animated.gif"',
        'X-Gif-Width': result.width.toString(),
        'X-Gif-Height': result.height.toString(),
        'X-Gif-Steps': result.sequenceStepCount.toString(),
        'X-Gif-Duration-Ms': result.durationMs.toString(),
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': SANDBOX_MEDIA_CSP,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    const overload = toWorkloadOverloadResponse(err);
    if (overload) return overload;
    if (err instanceof JobQueueError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof ImageProcessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : 'Animated GIF creation failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
