/**
 * @module linkQueueLogic
 * Pure, testable logic for dividing a list of webpage gallery links into sequential tasks
 * (extract full-res gallery + optionally download gallery ZIP or individual full-res images)
 * executed strictly one task at a time with pause, resume, cancel, retry, and pace delay.
 */

export type LinkItemKind =
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'archive'
  | 'webpage'
  | 'file';

export type LinkQueueItemStatus =
  | 'pending'
  | 'extracting'
  | 'downloading'
  | 'done'
  | 'error'
  | 'skipped';

export type LinkTaskActionMode = 'extract-zip' | 'extract-images' | 'extract-only';

export interface LinkQueueItem {
  id: string;
  url: string;
  title: string;
  filename: string;
  kind: LinkItemKind;
  status: LinkQueueItemStatus;
  extractedCount?: number;
  unshrunkCount?: number;
  downloadedCount?: number;
  downloadedAs?: 'zip' | 'images' | 'folder' | null;
  progressDetail?: string;
  sizeBytes?: number;
  error?: string;
  addedAt: number;
  finishedAt?: number;
}

export interface ParsedLinkEntry {
  url: string;
  title: string;
  filename: string;
  kind: LinkItemKind;
}

export interface ParseLinkListResult {
  validLinks: ParsedLinkEntry[];
  duplicateCount: number;
  invalidLines: string[];
}

export interface LinkQueueSummary {
  total: number;
  pending: number;
  active: number;
  done: number;
  error: number;
  skipped: number;
  completed: number;
  percent: number;
  totalExtractedImages: number;
  totalUnshrunkImages: number;
  totalBytes: number;
}

export interface TaskProgressUpdate {
  status?: 'extracting' | 'downloading';
  title?: string;
  extractedCount?: number;
  unshrunkCount?: number;
  downloadedCount?: number;
  progressDetail?: string;
}

export interface RunTaskResult {
  title?: string;
  extractedCount: number;
  unshrunkCount: number;
  downloadedCount?: number;
  downloadedAs?: 'zip' | 'images' | 'folder' | null;
  sizeBytes?: number;
}

export interface SequentialRunOptions {
  items: LinkQueueItem[];
  delayMs?: number;
  maxItems?: number;
  onlyItemId?: string;
  shouldPause?: () => boolean;
  signal?: AbortSignal;
  runTask: (
    item: LinkQueueItem,
    ctx: {
      signal?: AbortSignal;
      reportProgress: (update: TaskProgressUpdate) => void;
    }
  ) => Promise<RunTaskResult>;
  onItemStart?: (item: LinkQueueItem, position: number, totalToRun: number) => void;
  onItemProgress?: (item: LinkQueueItem, update: TaskProgressUpdate) => void;
  onItemSuccess?: (item: LinkQueueItem, result: RunTaskResult) => void;
  onItemError?: (item: LinkQueueItem, errorMessage: string) => void;
  sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface SequentialRunResult {
  processed: number;
  succeeded: number;
  failed: number;
  totalExtractedImages: number;
  paused: boolean;
  cancelled: boolean;
}

export const LINK_QUEUE_STORAGE_KEY = 'framevault.galleryTasks.v2';

export const LINK_QUEUE_DELAY_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: 'No delay (0s)' },
  { value: 500, label: '0.5s between tasks' },
  { value: 1500, label: '1.5s between tasks' },
  { value: 3000, label: '3.0s between tasks' },
  { value: 5000, label: '5.0s between tasks' },
];

export const LINK_TASK_ACTION_OPTIONS: Array<{
  value: LinkTaskActionMode;
  label: string;
  shortLabel: string;
}> = [
  {
    value: 'extract-zip',
    label: 'Extract Full-Res Gallery & Download .ZIP',
    shortLabel: 'Extract + Download .ZIP',
  },
  {
    value: 'extract-images',
    label: 'Extract Full-Res Gallery & Save Images',
    shortLabel: 'Extract + Save Images',
  },
  {
    value: 'extract-only',
    label: 'Extract Galleries Only (Inspect Each Task)',
    shortLabel: 'Extract Only (Inspect)',
  },
];

export const SAMPLE_GALLERY_TASK_LINKS: string[] = [
  'https://photography-showcase.org/galleries/yosemite-wildlife',
  'https://arch-design-review.com/exhibits/brutalism-and-glass',
  'https://nordic-craft-supplies.com/collections/ceramics-and-tools',
];

const IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'avif',
  'gif',
  'bmp',
  'svg',
  'ico',
  'tif',
  'tiff',
  'heic',
  'heif',
]);
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'mkv', 'm4v', 'avi', 'ogv']);
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus']);
const DOCUMENT_EXTENSIONS = new Set([
  'pdf',
  'txt',
  'md',
  'csv',
  'json',
  'xml',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'epub',
]);
const ARCHIVE_EXTENSIONS = new Set(['zip', 'tar', 'gz', 'tgz', 'rar', '7z', 'bz2', 'xz']);
const WEBPAGE_EXTENSIONS = new Set(['html', 'htm', 'php', 'asp', 'aspx', 'jsp']);

function extractExtensionFromPath(pathname: string): string {
  const clean = pathname.split('/').pop() || '';
  const match = clean.match(/\.([a-z0-9]{2,6})$/i);
  return match ? match[1].toLowerCase() : '';
}

function parseUrlForInspection(rawUrl: string): URL | null {
  try {
    if (rawUrl.startsWith('/')) {
      return new URL(rawUrl, 'https://local.framevault.invalid');
    }
    return new URL(rawUrl);
  } catch {
    return null;
  }
}

export function classifyLinkKind(rawUrl: string): LinkItemKind {
  const parsed = parseUrlForInspection(rawUrl);
  if (!parsed) return 'webpage';

  const ext = extractExtensionFromPath(parsed.pathname);
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (AUDIO_EXTENSIONS.has(ext)) return 'audio';
  if (DOCUMENT_EXTENSIONS.has(ext)) return 'document';
  if (ARCHIVE_EXTENSIONS.has(ext)) return 'archive';
  if (WEBPAGE_EXTENSIONS.has(ext)) return 'webpage';

  const formatHint = (
    parsed.searchParams.get('format') ||
    parsed.searchParams.get('fm') ||
    parsed.searchParams.get('ext') ||
    ''
  ).toLowerCase();
  if (IMAGE_EXTENSIONS.has(formatHint)) return 'image';
  if (VIDEO_EXTENSIONS.has(formatHint)) return 'video';

  return 'webpage';
}

export function sanitizeQueueFilename(rawName: string, fallback = 'gallery_task'): string {
  const cleaned = (rawName || '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  return cleaned || fallback;
}

export function deriveTaskTitleFromUrl(rawUrl: string, fallbackIndex = 1): string {
  const parsed = parseUrlForInspection(rawUrl);
  if (!parsed) return `Gallery Task ${String(fallbackIndex).padStart(2, '0')}`;

  const host = parsed.hostname.replace(/^www\./i, '');
  const segments = parsed.pathname.split('/').filter(Boolean);
  const lastSeg = segments[segments.length - 1] || '';

  if (lastSeg) {
    let decoded = lastSeg;
    try {
      decoded = decodeURIComponent(lastSeg);
    } catch {
      // keep raw
    }
    const readable = decoded
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    if (readable && readable.length >= 2) {
      const capitalized = readable
        .split(/\s+/)
        .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
        .join(' ');
      return host && host !== 'local.framevault.invalid'
        ? `${capitalized} (${host})`
        : capitalized;
    }
  }

  return host && host !== 'local.framevault.invalid'
    ? `${host} Gallery ${String(fallbackIndex).padStart(2, '0')}`
    : `Gallery Task ${String(fallbackIndex).padStart(2, '0')}`;
}

export function deriveFilenameFromUrl(rawUrl: string, fallbackIndex = 1): string {
  const fallbackStem = `gallery_task_${String(fallbackIndex).padStart(2, '0')}`;
  const parsed = parseUrlForInspection(rawUrl);
  if (!parsed) return fallbackStem;

  const segments = parsed.pathname.split('/').filter(Boolean);
  let lastSeg = segments[segments.length - 1] || '';
  try {
    lastSeg = decodeURIComponent(lastSeg);
  } catch {
    // Keep raw segment if percent-encoding is malformed
  }

  const candidate = sanitizeQueueFilename(
    lastSeg.replace(/\.(html?|php|aspx?|jsp)$/i, ''),
    ''
  );
  if (candidate) return candidate;

  const hostSlug = sanitizeQueueFilename(
    parsed.hostname.replace(/^www\./i, '').replace(/\./g, '_'),
    fallbackStem
  );
  return `${hostSlug}_${String(fallbackIndex).padStart(2, '0')}`;
}

export function ensureUniqueLinkFilename(
  filename: string,
  existingFilenames: Iterable<string>
): string {
  const taken = new Set<string>();
  for (const name of existingFilenames) {
    taken.add(name.toLowerCase());
  }

  const clean = sanitizeQueueFilename(filename, 'gallery_task');
  if (!taken.has(clean.toLowerCase())) {
    return clean;
  }

  const lastDot = clean.lastIndexOf('.');
  const hasExt = lastDot > 0 && lastDot < clean.length - 1;
  const stem = hasExt ? clean.slice(0, lastDot) : clean;
  const ext = hasExt ? clean.slice(lastDot) : '';

  let counter = 2;
  while (taken.has(`${stem}_${counter}${ext}`.toLowerCase())) {
    counter++;
  }
  return `${stem}_${counter}${ext}`;
}

function stripTrailingLinkPunctuation(token: string): string {
  let out = token.trim();
  if (
    (out.startsWith('<') && out.endsWith('>')) ||
    (out.startsWith('"') && out.endsWith('"')) ||
    (out.startsWith("'") && out.endsWith("'"))
  ) {
    out = out.slice(1, -1).trim();
  }
  while (/[.,;!?]+$/.test(out)) {
    out = out.slice(0, -1);
  }
  while (out.endsWith(')') && (out.match(/\(/g)?.length ?? 0) < (out.match(/\)/g)?.length ?? 0)) {
    out = out.slice(0, -1);
  }
  while (out.endsWith(']') && (out.match(/\[/g)?.length ?? 0) < (out.match(/\]/g)?.length ?? 0)) {
    out = out.slice(0, -1);
  }
  return out;
}

function normalizeCandidateUrl(rawCandidate: string): string | null {
  const cleaned = stripTrailingLinkPunctuation(rawCandidate);
  if (!cleaned) return null;

  if (cleaned.startsWith('/samples/') && !/\s/.test(cleaned)) {
    return cleaned;
  }

  // Normalize Instagram @handles into profile gallery URLs
  if (/^@[a-zA-Z0-9._]{1,30}$/.test(cleaned)) {
    return `https://www.instagram.com/${cleaned.slice(1)}/`;
  }

  const withScheme = /^www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+/i.test(cleaned)
    ? `https://${cleaned}`
    : cleaned;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Parses a pasted/imported list of webpage gallery URLs (newlines, commas, whitespace,
 * markdown links, or Instagram @handles) into deduplicated extraction tasks.
 */
export function parseLinkListInput(
  rawText: string,
  existingUrls: Iterable<string> = []
): ParseLinkListResult {
  const seen = new Set<string>();
  for (const url of existingUrls) {
    seen.add(url.trim());
  }

  const validLinks: ParsedLinkEntry[] = [];
  const invalidLines: string[] = [];
  let duplicateCount = 0;

  const lines = (rawText || '').split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const markdownMatches = Array.from(trimmed.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)).map(
      (m) => m[1]
    );

    let candidates: string[] = [];
    if (markdownMatches.length > 0) {
      candidates = markdownMatches;
    } else if (/https?:\/\/|\/samples\/|www\.|^@[a-zA-Z0-9._]{1,30}$/i.test(trimmed)) {
      const tokens = trimmed
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const urlLikeTokens = tokens.filter((t) =>
        /^(?:<|"|')?(?:https?:\/\/|www\.|\/samples\/|@[a-zA-Z0-9._]{1,30})/i.test(t)
      );
      candidates = urlLikeTokens.length > 0 ? urlLikeTokens : [trimmed];
    } else {
      candidates = [trimmed];
    }

    let lineHadAnyValidOrDuplicate = false;

    for (const candidate of candidates) {
      const normalized = normalizeCandidateUrl(candidate);
      if (!normalized) continue;
      lineHadAnyValidOrDuplicate = true;
      if (seen.has(normalized)) {
        duplicateCount++;
        continue;
      }
      seen.add(normalized);
      const idx = validLinks.length + 1;
      validLinks.push({
        url: normalized,
        title: deriveTaskTitleFromUrl(normalized, idx),
        filename: deriveFilenameFromUrl(normalized, idx),
        kind: classifyLinkKind(normalized),
      });
    }

    if (!lineHadAnyValidOrDuplicate) {
      invalidLines.push(trimmed);
    }
  }

  return {
    validLinks,
    duplicateCount,
    invalidLines,
  };
}

let queueIdSeq = 0;

function generateQueueItemId(now: number): string {
  queueIdSeq = (queueIdSeq + 1) % 100000;
  return `gt_${now}_${queueIdSeq}_${Math.random().toString(36).slice(2, 6)}`;
}

export function appendLinksToQueue(
  current: LinkQueueItem[],
  parsedLinks: ParsedLinkEntry[],
  now = Date.now()
): LinkQueueItem[] {
  if (parsedLinks.length === 0) return current;

  const existingUrls = new Set(current.map((item) => item.url));
  const takenFilenames = new Set(current.map((item) => item.filename.toLowerCase()));
  const next = [...current];

  for (const entry of parsedLinks) {
    if (existingUrls.has(entry.url)) continue;
    existingUrls.add(entry.url);

    const uniqueFilename = ensureUniqueLinkFilename(entry.filename, takenFilenames);
    takenFilenames.add(uniqueFilename.toLowerCase());

    next.push({
      id: generateQueueItemId(now),
      url: entry.url,
      title: entry.title || deriveTaskTitleFromUrl(entry.url, next.length + 1),
      filename: uniqueFilename,
      kind: entry.kind,
      status: 'pending',
      addedAt: now,
    });
  }

  return next;
}

export function removeLinkFromQueue(current: LinkQueueItem[], id: string): LinkQueueItem[] {
  return current.filter((item) => item.id !== id);
}

export function moveLinkInQueue(
  current: LinkQueueItem[],
  id: string,
  direction: 'up' | 'down'
): LinkQueueItem[] {
  const index = current.findIndex((item) => item.id === id);
  if (index === -1) return current;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= current.length) return current;

  const copy = [...current];
  const [moved] = copy.splice(index, 1);
  copy.splice(targetIndex, 0, moved);
  return copy;
}

export function updateLinkFilename(
  current: LinkQueueItem[],
  id: string,
  rawName: string
): LinkQueueItem[] {
  const trimmed = rawName.trim();
  const cleanedSlug = sanitizeQueueFilename(trimmed, '');
  if (!cleanedSlug) return current;
  return current.map((item) =>
    item.id === id ? { ...item, title: trimmed, filename: cleanedSlug } : item
  );
}

export function resetFailedLinks(current: LinkQueueItem[]): LinkQueueItem[] {
  return current.map((item) =>
    item.status === 'error'
      ? {
          ...item,
          status: 'pending',
          error: undefined,
          progressDetail: undefined,
          finishedAt: undefined,
        }
      : item
  );
}

export function resetAllLinks(current: LinkQueueItem[]): LinkQueueItem[] {
  return current.map((item) => ({
    ...item,
    status: 'pending',
    error: undefined,
    progressDetail: undefined,
    extractedCount: undefined,
    unshrunkCount: undefined,
    downloadedCount: undefined,
    downloadedAs: undefined,
    sizeBytes: undefined,
    finishedAt: undefined,
  }));
}

export function clearCompletedLinks(current: LinkQueueItem[]): LinkQueueItem[] {
  return current.filter((item) => item.status !== 'done' && item.status !== 'skipped');
}

export function summarizeLinkQueue(items: LinkQueueItem[]): LinkQueueSummary {
  let pending = 0;
  let active = 0;
  let done = 0;
  let error = 0;
  let skipped = 0;
  let totalExtractedImages = 0;
  let totalUnshrunkImages = 0;
  let totalBytes = 0;

  for (const item of items) {
    if (item.status === 'pending') pending++;
    else if (item.status === 'extracting' || item.status === 'downloading') active++;
    else if (item.status === 'done') done++;
    else if (item.status === 'error') error++;
    else if (item.status === 'skipped') skipped++;

    if (item.extractedCount) totalExtractedImages += item.extractedCount;
    if (item.unshrunkCount) totalUnshrunkImages += item.unshrunkCount;
    if (item.status === 'done' && item.sizeBytes) totalBytes += item.sizeBytes;
  }

  const total = items.length;
  const completed = done + error + skipped;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

  return {
    total,
    pending,
    active,
    done,
    error,
    skipped,
    completed,
    percent,
    totalExtractedImages,
    totalUnshrunkImages,
    totalBytes,
  };
}

export function formatLinkQueueAsText(items: LinkQueueItem[]): string {
  return items.map((item) => item.url).join('\n');
}

export function interruptibleSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

/**
 * Runs gallery extraction (+ optional full-res download) tasks strictly one by one
 * with live per-task progress callbacks, clean pause/resume boundaries, cancel abort,
 * optional pace delay, and resilient continuation past single-task failures.
 */
export async function runSequentialLinkQueue(
  options: SequentialRunOptions
): Promise<SequentialRunResult> {
  const {
    items,
    delayMs = 0,
    maxItems,
    onlyItemId,
    shouldPause,
    signal,
    runTask,
    onItemStart,
    onItemProgress,
    onItemSuccess,
    onItemError,
    sleepFn = interruptibleSleep,
  } = options;

  const candidates = onlyItemId
    ? items.filter((item) => item.id === onlyItemId)
    : items.filter((item) => item.status === 'pending');

  const targets =
    typeof maxItems === 'number' && maxItems > 0 ? candidates.slice(0, maxItems) : candidates;

  let processed = 0;
  let succeeded = 0;
  let failed = 0;
  let totalExtractedImages = 0;

  for (let i = 0; i < targets.length; i++) {
    if (signal?.aborted) {
      return {
        processed,
        succeeded,
        failed,
        totalExtractedImages,
        paused: false,
        cancelled: true,
      };
    }
    if (shouldPause?.()) {
      return {
        processed,
        succeeded,
        failed,
        totalExtractedImages,
        paused: true,
        cancelled: false,
      };
    }

    const item = targets[i];
    onItemStart?.(item, i + 1, targets.length);

    try {
      const result = await runTask(item, {
        signal,
        reportProgress: (update) => {
          if (!signal?.aborted) {
            onItemProgress?.(item, update);
          }
        },
      });
      if (signal?.aborted) {
        return {
          processed,
          succeeded,
          failed,
          totalExtractedImages,
          paused: false,
          cancelled: true,
        };
      }
      processed++;
      succeeded++;
      totalExtractedImages += result.extractedCount || 0;
      onItemSuccess?.(item, result);
    } catch (err: unknown) {
      if (signal?.aborted) {
        return {
          processed,
          succeeded,
          failed,
          totalExtractedImages,
          paused: false,
          cancelled: true,
        };
      }
      processed++;
      failed++;
      const message = err instanceof Error ? err.message : 'Task failed';
      onItemError?.(item, message);
    }

    const hasMore = i < targets.length - 1;
    if (hasMore) {
      if (signal?.aborted) {
        return {
          processed,
          succeeded,
          failed,
          totalExtractedImages,
          paused: false,
          cancelled: true,
        };
      }
      if (shouldPause?.()) {
        return {
          processed,
          succeeded,
          failed,
          totalExtractedImages,
          paused: true,
          cancelled: false,
        };
      }
      if (delayMs > 0) {
        await sleepFn(delayMs, signal);
      }
    }
  }

  return {
    processed,
    succeeded,
    failed,
    totalExtractedImages,
    paused: false,
    cancelled: Boolean(signal?.aborted),
  };
}

export function loadPersistedLinkQueue(): LinkQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LINK_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is LinkQueueItem =>
          Boolean(entry) &&
          typeof entry.id === 'string' &&
          typeof entry.url === 'string'
      )
      .map((entry, idx) => ({
        ...entry,
        title: entry.title || deriveTaskTitleFromUrl(entry.url, idx + 1),
        filename: entry.filename || deriveFilenameFromUrl(entry.url, idx + 1),
        kind: entry.kind || classifyLinkKind(entry.url),
        status:
          entry.status === 'extracting' || entry.status === 'downloading'
            ? 'pending'
            : entry.status || 'pending',
        progressDetail: undefined,
      }));
  } catch {
    return [];
  }
}

export function savePersistedLinkQueue(items: LinkQueueItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LINK_QUEUE_STORAGE_KEY, JSON.stringify(items.slice(0, 500)));
  } catch {
    // Ignore storage quota errors
  }
}
