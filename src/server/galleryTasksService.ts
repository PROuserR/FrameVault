/**
 * @module galleryTasksService
 * Sequential Gallery Tasks service backing `GET|POST /api/tasks/gallery`.
 * Divides pasted multi-line/comma-separated links into deduplicated extraction tasks
 * and runs `scrapeSingleGallery` / `scrapeInstagramProfile` cleanly per task.
 */
import {
  parseLinkListInput,
  type ParsedLinkEntry,
} from '@/utils/scraper/linkQueueLogic.ts';
import { parseInstagramProfileUrl } from '@/utils/scraper/instagramExtractor.ts';
import { type ScrapedImage } from '@/utils/scraper/scraperLogic.ts';
import { scrapeInstagramProfile } from './instagramService.ts';
import { scrapeSingleGallery } from './galleryScraperService.ts';
import { isSafePublicExternalUrl } from './fetchHelpers.ts';

export const MAX_GALLERY_TASKS_PER_REQUEST = 25;

export interface ParsedGalleryTaskItem {
  id: string;
  index: number;
  url: string;
  label: string;
  isInstagram: boolean;
}

export interface ExecutedGalleryTaskResult {
  id: string;
  index: number;
  url: string;
  label: string;
  status: 'done' | 'error';
  title?: string;
  imageCount: number;
  fullResCount: number;
  error?: string;
  images: ScrapedImage[];
}

export interface RunGalleryTasksOutput {
  action: 'run';
  totalTasks: number;
  completedTasks: number;
  failedTasks: number;
  totalExtractedImages: number;
  tasks: ExecutedGalleryTaskResult[];
  mergedImages: ScrapedImage[];
}

export function buildParsedGalleryTasks(input: {
  linksText?: string;
  urls?: string[];
}): ParsedGalleryTaskItem[] {
  const combinedRaw = [
    typeof input.linksText === 'string' ? input.linksText : '',
    Array.isArray(input.urls) ? input.urls.filter((u) => typeof u === 'string').join('\n') : '',
  ]
    .filter(Boolean)
    .join('\n');

  const parsed = parseLinkListInput(combinedRaw);
  const items: ParsedGalleryTaskItem[] = [];
  const seen = new Set<string>();

  for (const entry of parsed.validLinks as ParsedLinkEntry[]) {
    if (seen.has(entry.url)) continue;
    seen.add(entry.url);
    items.push({
      id: `task-${items.length + 1}`,
      index: items.length,
      url: entry.url,
      label: entry.title || entry.filename,
      isInstagram: Boolean(parseInstagramProfileUrl(entry.url)),
    });
  }

  for (const line of combinedRaw.split(/[\r\n,]+/)) {
    const token = line.trim();
    if (/^(?:preset|mock):[a-z0-9_-]+$/i.test(token) && !seen.has(token)) {
      seen.add(token);
      items.push({
        id: `task-${items.length + 1}`,
        index: items.length,
        url: token,
        label: token.replace(/^(?:preset|mock):/i, ''),
        isInstagram: false,
      });
    }
  }

  return items.slice(0, MAX_GALLERY_TASKS_PER_REQUEST);
}

export async function runGalleryTasksSequentially(params: {
  tasks: ParsedGalleryTaskItem[];
  followLinkedPages?: boolean;
  relayUrl?: string;
  instagramSession?: string;
  maxPosts?: number;
  includeMergedImages?: boolean;
}): Promise<RunGalleryTasksOutput> {
  const {
    tasks,
    followLinkedPages = true,
    relayUrl,
    instagramSession,
    maxPosts,
    includeMergedImages = true,
  } = params;

  const safeRelay =
    relayUrl && isSafePublicExternalUrl(relayUrl) ? relayUrl.trim() : undefined;

  const executed: ExecutedGalleryTaskResult[] = [];
  const allImages: ScrapedImage[] = [];
  let completedTasks = 0;
  let failedTasks = 0;

  for (const task of tasks.slice(0, MAX_GALLERY_TASKS_PER_REQUEST)) {
    const igProfile = parseInstagramProfileUrl(task.url);

    if (igProfile) {
      const igRes = await scrapeInstagramProfile({
        profileUrl: igProfile.profileUrl,
        username: igProfile.username,
        sessionCookie: instagramSession,
        maxPosts,
        relayUrl: safeRelay,
      });

      if (!igRes.ok || !igRes.data) {
        failedTasks += 1;
        executed.push({
          id: task.id,
          index: task.index,
          url: task.url,
          label: task.label,
          status: 'error',
          imageCount: 0,
          fullResCount: 0,
          error: igRes.error || 'Failed to extract Instagram gallery task.',
          images: [],
        });
        continue;
      }

      const imgs = igRes.data.images || [];
      completedTasks += 1;
      allImages.push(...imgs);
      executed.push({
        id: task.id,
        index: task.index,
        url: task.url,
        label: task.label,
        status: 'done',
        title: igRes.data.pageTitle || `@${igProfile.username}`,
        imageCount: imgs.length,
        fullResCount: imgs.filter((img) => img.isUnshrunk).length,
        images: imgs,
      });
      continue;
    }

    const scrapeOutcome = await scrapeSingleGallery({
      url: task.url,
      followLinkedPages,
      relayUrl: safeRelay,
    });

    if (!scrapeOutcome.ok || !scrapeOutcome.result) {
      failedTasks += 1;
      executed.push({
        id: task.id,
        index: task.index,
        url: task.url,
        label: task.label,
        status: 'error',
        imageCount: 0,
        fullResCount: 0,
        error: scrapeOutcome.error || 'Failed to extract webpage gallery.',
        images: [],
      });
      continue;
    }

    const imgs = scrapeOutcome.result.images || [];
    completedTasks += 1;
    allImages.push(...imgs);
    executed.push({
      id: task.id,
      index: task.index,
      url: task.url,
      label: task.label,
      status: 'done',
      title: scrapeOutcome.result.pageTitle || task.label,
      imageCount: imgs.length,
      fullResCount: imgs.filter((img) => img.isUnshrunk).length,
      images: imgs,
    });
  }

  let mergedImages: ScrapedImage[] = [];
  if (includeMergedImages) {
    const seen = new Set<string>();
    for (const img of allImages) {
      const key = (img.fullUrl || img.thumbnailUrl || '').trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      mergedImages.push(img);
    }
  }

  return {
    action: 'run',
    totalTasks: tasks.length,
    completedTasks,
    failedTasks,
    totalExtractedImages: mergedImages.length || allImages.length,
    tasks: executed,
    mergedImages,
  };
}
