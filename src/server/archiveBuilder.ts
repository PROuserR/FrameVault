/**
 * @module archiveBuilder
 * Server-side `.zip` archive packager and resumable staging store.
 * Builds `STORE`/`DEFLATE` `.zip` archives via `JSZip` streaming (`streamFiles: true`)
 * under bounded `'zip'` concurrency, and temporarily stages built archives on `/tmp`
 * by UUIDv4 token so clients can stream and resume interrupted transfers via HTTP `Range` (`206`).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { Transform } from 'stream';
import { pipeline } from 'stream/promises';
import JSZip from 'jszip';
import {
  ArchiveFormat,
  getArchiveContentType,
  normalizeArchiveFormat,
} from '@/utils/scraper/downloader.ts';
import { acquireWorkloadPermit, withWorkloadLimit } from './workloadGovernor.ts';

export interface ArchiveEntry {
  /** Relative archive path, e.g. "photo_1.jpg" or "Gallery_A/photo_1.jpg" */
  path: string;
  data: Buffer | NodeJS.ReadableStream;
}

export interface BuiltArchiveResult {
  buffer: Buffer;
  format: ArchiveFormat;
  contentType: string;
}

export interface BuildArchiveOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export interface StagedArchiveMetadata {
  token: string;
  filename: string;
  format: ArchiveFormat;
  contentType: string;
  totalBytes: number;
  fileCount: number;
  archiveSha256?: string;
  createdAt: number;
}

export function sanitizeArchiveRelativePath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized
    .split('/')
    .map((segment) => segment.replace(/[<>:"|?*\x00-\x1f]/g, '_').trim())
    .filter((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
  return parts.length > 0 ? parts.join('/') : 'image.jpg';
}

const ALREADY_COMPRESSED_EXT = /\.(?:jpe?g|png|webp|avif|gif|heic|mp4|webm|zip)$/i;

export function populateZipFromEntries(entries: ArchiveEntry[]): JSZip {
  const zip = new JSZip();
  for (const entry of entries) {
    const safePath = sanitizeArchiveRelativePath(entry.path);
    const useStore = ALREADY_COMPRESSED_EXT.test(safePath);
    zip.file(safePath, entry.data as Buffer | NodeJS.ReadableStream, {
      compression: useStore ? 'STORE' : 'DEFLATE',
      compressionOptions: useStore ? undefined : { level: 3 },
    });
  }
  return zip;
}

export function nodeReadableToWebStream(
  nodeStream: NodeJS.ReadableStream & { destroy?: (err?: Error) => void },
  options: {
    signal?: AbortSignal;
    onFinalize?: (info: { completed: boolean }) => void | Promise<void>;
  } = {}
): ReadableStream<Uint8Array> {
  let cleaned = false;
  let completed = false;
  let abortListener: (() => void) | null = null;

  const finalize = async (isCompleted: boolean) => {
    if (cleaned) return;
    cleaned = true;
    if (abortListener && options.signal) {
      options.signal.removeEventListener('abort', abortListener);
      abortListener = null;
    }
    try {
      await options.onFinalize?.({ completed: isCompleted });
    } catch {
      // Never throw out of stream cleanup
    }
  };

  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (options.signal?.aborted) {
        try {
          nodeStream.destroy?.(new Error('Stream aborted'));
        } catch {}
        void finalize(false);
        try {
          controller.error(new Error('Stream aborted'));
        } catch {}
        return;
      }

      if (options.signal) {
        abortListener = () => {
          try {
            nodeStream.destroy?.(new Error('Stream aborted'));
          } catch {}
          void finalize(false);
          try {
            controller.close();
          } catch {}
        };
        options.signal.addEventListener('abort', abortListener, { once: true });
      }

      nodeStream.on('data', (chunk: Buffer | Uint8Array | string) => {
        if (cleaned) return;
        const view =
          typeof chunk === 'string'
            ? Buffer.from(chunk)
            : chunk instanceof Uint8Array
              ? chunk
              : Buffer.from(chunk);
        try {
          controller.enqueue(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
        } catch {
          try {
            nodeStream.destroy?.();
          } catch {}
          void finalize(false);
        }
      });

      nodeStream.once('end', () => {
        if (cleaned) return;
        completed = true;
        try {
          controller.close();
        } catch {}
        void finalize(true);
      });

      nodeStream.once('error', (err: Error) => {
        if (cleaned) return;
        try {
          controller.error(err);
        } catch {}
        void finalize(false);
      });

      nodeStream.once('close', () => {
        if (!cleaned) {
          void finalize(completed);
        }
      });
    },
    cancel() {
      try {
        nodeStream.destroy?.();
      } catch {}
      return finalize(false);
    },
  });
}

/**
 * Streams a populated `JSZip` instance directly as a Web `ReadableStream<Uint8Array>`
 * while holding a `'zip'` workload governor permit for the full lifetime of the stream.
 */
export async function streamZipObjectToWebStream(
  zip: JSZip,
  options: BuildArchiveOptions & {
    compression?: 'STORE' | 'DEFLATE';
    compressionOptions?: { level: number };
  } = {}
): Promise<ReadableStream<Uint8Array>> {
  const release = await acquireWorkloadPermit('zip', { signal: options.signal });
  let permitReleased = false;
  const safeRelease = () => {
    if (permitReleased) return;
    permitReleased = true;
    release();
  };

  try {
    options.onProgress?.(0);
    let lastPct = -1;
    const nodeStream = zip.generateNodeStream(
      {
        type: 'nodebuffer',
        streamFiles: true,
        ...(options.compression ? { compression: options.compression } : {}),
        ...(options.compressionOptions
          ? { compressionOptions: options.compressionOptions }
          : {}),
      },
      (metadata) => {
        const pct = Math.min(100, Math.max(0, Math.round(metadata.percent)));
        if (pct > lastPct) {
          lastPct = pct;
          options.onProgress?.(pct);
        }
      }
    );

    return nodeReadableToWebStream(nodeStream, {
      signal: options.signal,
      onFinalize: ({ completed }) => {
        if (completed && lastPct < 100) {
          options.onProgress?.(100);
        }
        safeRelease();
      },
    });
  } catch (err) {
    safeRelease();
    throw err;
  }
}

/**
 * Streams `ArchiveEntry[]` into a `.zip` Web `ReadableStream` without buffering the whole archive in RAM.
 */
export async function createStreamingArchiveResponseStream(
  entries: ArchiveEntry[],
  requestedFormat: ArchiveFormat = 'zip',
  options: BuildArchiveOptions = {}
): Promise<{
  stream: ReadableStream<Uint8Array>;
  format: ArchiveFormat;
  contentType: string;
}> {
  const format = normalizeArchiveFormat(requestedFormat);
  const contentType = getArchiveContentType(format);

  if (entries.length === 0) {
    throw new Error('Cannot build an empty archive.');
  }
  if (options.signal?.aborted) {
    throw new Error('Archive compression cancelled');
  }

  const zip = populateZipFromEntries(entries);
  const stream = await streamZipObjectToWebStream(zip, options);
  return { stream, format: 'zip', contentType };
}

/**
 * Packages binary entries into a fast `.zip` archive via `JSZip` under bounded `'zip'` concurrency.
 */
export async function buildCompressedArchive(
  entries: ArchiveEntry[],
  requestedFormat: ArchiveFormat = 'zip',
  options: BuildArchiveOptions = {}
): Promise<BuiltArchiveResult> {
  const format = normalizeArchiveFormat(requestedFormat);
  const contentType = getArchiveContentType(format);

  if (entries.length === 0) {
    throw new Error('Cannot build an empty archive.');
  }
  if (options.signal?.aborted) {
    throw new Error('Archive compression cancelled');
  }

  return withWorkloadLimit(
    'zip',
    async () => {
      options.onProgress?.(0);
      const zip = populateZipFromEntries(entries);
      let lastPct = -1;
      const nodeStream = zip.generateNodeStream(
        { type: 'nodebuffer', streamFiles: true },
        (metadata) => {
          const pct = Math.min(100, Math.max(0, Math.round(metadata.percent)));
          if (pct > lastPct) {
            lastPct = pct;
            options.onProgress?.(pct);
          }
        }
      );

      const chunks: Buffer[] = [];
      let totalLen = 0;
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          try {
            (nodeStream as { destroy?: (e?: Error) => void }).destroy?.(
              new Error('Archive compression cancelled')
            );
          } catch {}
          reject(new Error('Archive compression cancelled'));
        };

        if (options.signal?.aborted) {
          onAbort();
          return;
        }
        options.signal?.addEventListener('abort', onAbort, { once: true });

        nodeStream.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
          totalLen += chunk.byteLength;
        });
        nodeStream.once('end', () => {
          options.signal?.removeEventListener('abort', onAbort);
          resolve();
        });
        nodeStream.once('error', (err) => {
          options.signal?.removeEventListener('abort', onAbort);
          reject(err);
        });
      });

      if (lastPct < 100) options.onProgress?.(100);
      const buffer = Buffer.concat(chunks, totalLen);
      return { buffer, format: 'zip', contentType };
    },
    { signal: options.signal }
  );
}

const STAGED_ARCHIVE_DIR = path.join(os.tmpdir(), 'fullres-staged-archives');
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGED_ARCHIVE_TTL_MS = 15 * 60 * 1000;

async function pruneExpiredStagedArchives(): Promise<void> {
  try {
    const files = await fs.promises.readdir(STAGED_ARCHIVE_DIR);
    const now = Date.now();
    await Promise.all(
      files.map(async (name) => {
        const full = path.join(STAGED_ARCHIVE_DIR, name);
        const stat = await fs.promises.stat(full).catch(() => null);
        if (stat && now - stat.mtimeMs > STAGED_ARCHIVE_TTL_MS) {
          await fs.promises.unlink(full).catch(() => {});
        }
      })
    );
  } catch {
    // Directory may not exist yet
  }
}

/** Persists a built archive buffer in `/tmp` under a random UUIDv4 token for 15 minutes. */
export async function saveStagedArchive(
  buffer: Buffer,
  meta: Omit<StagedArchiveMetadata, 'token' | 'totalBytes' | 'createdAt'>
): Promise<StagedArchiveMetadata> {
  await fs.promises.mkdir(STAGED_ARCHIVE_DIR, { recursive: true });
  void pruneExpiredStagedArchives();

  const token = crypto.randomUUID();
  const fullMeta: StagedArchiveMetadata = {
    ...meta,
    token,
    totalBytes: buffer.length,
    createdAt: Date.now(),
  };

  const binPath = path.join(STAGED_ARCHIVE_DIR, `${token}.bin`);
  const metaPath = path.join(STAGED_ARCHIVE_DIR, `${token}.meta.json`);
  await Promise.all([
    fs.promises.writeFile(binPath, buffer),
    fs.promises.writeFile(metaPath, JSON.stringify(fullMeta), 'utf8'),
  ]);
  return fullMeta;
}

/**
 * Streams `ArchiveEntry[]` directly to a `/tmp` staged archive file while computing
 * SHA-256 and byte count on-the-fly — keeping full ZIP buffers out of Node.js heap.
 */
export async function saveStagedArchiveFromEntries(
  entries: ArchiveEntry[],
  meta: Omit<StagedArchiveMetadata, 'token' | 'totalBytes' | 'archiveSha256' | 'createdAt'>,
  options: BuildArchiveOptions = {}
): Promise<StagedArchiveMetadata> {
  if (entries.length === 0) {
    throw new Error('Cannot build an empty archive.');
  }
  if (options.signal?.aborted) {
    throw new Error('Archive compression cancelled');
  }

  return withWorkloadLimit(
    'zip',
    async () => {
      await fs.promises.mkdir(STAGED_ARCHIVE_DIR, { recursive: true });
      void pruneExpiredStagedArchives();

      const token = crypto.randomUUID();
      const binPath = path.join(STAGED_ARCHIVE_DIR, `${token}.bin`);
      const metaPath = path.join(STAGED_ARCHIVE_DIR, `${token}.meta.json`);

      options.onProgress?.(0);
      const zip = populateZipFromEntries(entries);
      let lastPct = -1;
      const zipStream = zip.generateNodeStream(
        { type: 'nodebuffer', streamFiles: true },
        (metadata) => {
          const pct = Math.min(100, Math.max(0, Math.round(metadata.percent)));
          if (pct > lastPct) {
            lastPct = pct;
            options.onProgress?.(pct);
          }
        }
      );

      const hasher = crypto.createHash('sha256');
      let totalBytes = 0;
      const meter = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          totalBytes += chunk.byteLength;
          hasher.update(chunk);
          cb(null, chunk);
        },
      });

      const writeStream = fs.createWriteStream(binPath);

      try {
        await pipeline(zipStream, meter, writeStream, {
          signal: options.signal,
        });
      } catch (err) {
        await fs.promises.unlink(binPath).catch(() => {});
        throw err;
      }

      if (lastPct < 100) options.onProgress?.(100);

      const fullMeta: StagedArchiveMetadata = {
        ...meta,
        token,
        totalBytes,
        archiveSha256: hasher.digest('hex'),
        createdAt: Date.now(),
      };
      await fs.promises.writeFile(metaPath, JSON.stringify(fullMeta), 'utf8');
      return fullMeta;
    },
    { signal: options.signal }
  );
}

export async function getStagedArchiveMeta(token: string): Promise<StagedArchiveMetadata | null> {
  if (!UUID_V4_RE.test(token)) {
    return null;
  }
  const metaPath = path.join(STAGED_ARCHIVE_DIR, `${token}.meta.json`);
  try {
    const metaRaw = await fs.promises.readFile(metaPath, 'utf8');
    return JSON.parse(metaRaw) as StagedArchiveMetadata;
  } catch {
    return null;
  }
}

/**
 * Opens a disk-backed `ReadableStream` for a staged archive (supporting optional inclusive `start`/`end`
 * byte ranges for `206 Partial Content`), deleting temporary files on completion if requested.
 */
export async function openStagedArchiveReadStream(
  token: string,
  options: {
    start?: number;
    end?: number;
    consumeOnComplete?: boolean;
    signal?: AbortSignal;
  } = {}
): Promise<{
  stream: ReadableStream<Uint8Array>;
  meta: StagedArchiveMetadata;
  byteLength: number;
} | null> {
  if (!UUID_V4_RE.test(token)) {
    return null;
  }
  const binPath = path.join(STAGED_ARCHIVE_DIR, `${token}.bin`);
  const metaPath = path.join(STAGED_ARCHIVE_DIR, `${token}.meta.json`);

  try {
    const [metaRaw, stat] = await Promise.all([
      fs.promises.readFile(metaPath, 'utf8'),
      fs.promises.stat(binPath),
    ]);
    const meta = JSON.parse(metaRaw) as StagedArchiveMetadata;
    const fileSize = stat.size;
    const hasStart = typeof options.start === 'number';
    const hasEnd = typeof options.end === 'number';
    const start = hasStart ? options.start! : 0;
    const end = hasEnd ? options.end! : fileSize - 1;
    const byteLength = fileSize === 0 ? 0 : Math.max(0, end - start + 1);

    const fileStream = fs.createReadStream(
      binPath,
      hasStart || hasEnd ? { start, end } : undefined
    );

    const stream = nodeReadableToWebStream(fileStream, {
      signal: options.signal,
      onFinalize: async ({ completed }) => {
        if (options.consumeOnComplete && completed) {
          await deleteStagedArchive(token);
        }
      },
    });

    return {
      stream,
      meta: {
        ...meta,
        totalBytes: meta.totalBytes || fileSize,
      },
      byteLength,
    };
  } catch {
    return null;
  }
}

/** Reads a staged archive and its metadata without deleting it (used for HTTP Range resumes). */
export async function readStagedArchive(
  token: string
): Promise<{ buffer: Buffer; meta: StagedArchiveMetadata } | null> {
  if (!UUID_V4_RE.test(token)) {
    return null;
  }
  const binPath = path.join(STAGED_ARCHIVE_DIR, `${token}.bin`);
  const metaPath = path.join(STAGED_ARCHIVE_DIR, `${token}.meta.json`);

  try {
    const [metaRaw, buffer] = await Promise.all([
      fs.promises.readFile(metaPath, 'utf8'),
      fs.promises.readFile(binPath),
    ]);
    const meta = JSON.parse(metaRaw) as StagedArchiveMetadata;
    return { buffer, meta };
  } catch {
    return null;
  }
}

/** Deletes a staged archive binary and metadata pair from `/tmp`. */
export async function deleteStagedArchive(token: string): Promise<void> {
  if (!UUID_V4_RE.test(token)) return;
  const binPath = path.join(STAGED_ARCHIVE_DIR, `${token}.bin`);
  const metaPath = path.join(STAGED_ARCHIVE_DIR, `${token}.meta.json`);
  await Promise.all([
    fs.promises.unlink(binPath).catch(() => {}),
    fs.promises.unlink(metaPath).catch(() => {}),
  ]);
}

/** Reads a staged archive once and immediately deletes the temporary files on completion. */
export async function consumeStagedArchive(
  token: string
): Promise<{ buffer: Buffer; meta: StagedArchiveMetadata } | null> {
  try {
    return await readStagedArchive(token);
  } finally {
    await deleteStagedArchive(token);
  }
}


