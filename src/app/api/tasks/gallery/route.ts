import { NextRequest, NextResponse } from 'next/server';
import {
  buildParsedGalleryTasks,
  MAX_GALLERY_TASKS_PER_REQUEST,
  runGalleryTasksSequentially,
} from '@/server/galleryTasksService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/tasks/gallery',
    method: 'POST',
    actions: ['parse', 'run'],
    maxTasksPerRequest: MAX_GALLERY_TASKS_PER_REQUEST,
    description:
      'Divides pasted multi-line links or handles into clean deduplicated Gallery Tasks and extracts full-resolution galleries sequentially.',
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'Expected JSON body with "linksText" or "urls" array.' },
        { status: 400 }
      );
    }

    const action = body.action === 'parse' ? 'parse' : 'run';
    const tasks = buildParsedGalleryTasks({
      linksText: typeof body.linksText === 'string' ? body.linksText : undefined,
      urls: Array.isArray(body.urls) ? body.urls : undefined,
    });

    if (tasks.length === 0) {
      return NextResponse.json(
        { error: 'No valid webpage URLs or Instagram handles found in linksText / urls.' },
        { status: 400 }
      );
    }

    if (action === 'parse') {
      return NextResponse.json({
        action: 'parse',
        totalTasks: tasks.length,
        tasks,
      });
    }

    const outcome = await runGalleryTasksSequentially({
      tasks,
      followLinkedPages: body.followLinkedPages !== false,
      relayUrl: typeof body.relayUrl === 'string' ? body.relayUrl : undefined,
      instagramSession:
        typeof body.instagramSession === 'string' ? body.instagramSession : undefined,
      maxPosts: typeof body.maxPosts === 'number' ? body.maxPosts : undefined,
      includeMergedImages: body.includeMergedImages !== false,
    });

    return NextResponse.json(outcome);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gallery tasks execution failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
