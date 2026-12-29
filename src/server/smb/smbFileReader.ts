/**
 * Pipelined SMB2 file reading, Sharp thumbnail generation, and zero-RAM HTTP streaming.
 */
import crypto from 'crypto';
import path from 'path';
import sharp from 'sharp';
import {
  isHiddenOrSystemSmbPath,
  normalizeSmbSubPath,
  parseHttpByteRange,
} from '@/utils/smb/smbGalleryLogic.ts';
import {
  getGalleryMediaKind,
  getMediaMimeTypeByFilename,
  isSupportedGalleryImageFile,
  isSupportedGalleryMediaFile,
} from '@/utils/gallery/folderGalleryLogic.ts';
import {
  MAX_SMB_BUFFER_IMAGE_BYTES,
  MAX_SMB_STREAM_BYTES,
  MAX_SMB_THUMB_SOURCE_BYTES,
  MIME_BY_EXT,
  SMB2_ACCESS_READ_LIST,
  SMB2_CMD_CLOSE,
  SMB2_CMD_CREATE,
  SMB2_CMD_READ,
  SMB2_CREATE_DISP_OPEN,
  SMB2_FILE_ATTR_NORMAL,
  SMB2_SHARE_ACCESS_ALL,
  SMB_READ_CHUNK_BYTES,
  SMB_READ_PIPELINE,
  filetimeToUnixMs,
  type SmbOpenFileMetadata,
} from './smbTypes';
import {
  formatFriendlySmbError,
  getSmbSession,
  getThumbnailCache,
  disposePooledSmbConnection,
  getOrCreatePooledSmbConnection,
  isRetryableSmbConnectionError,
  schedulePoolIdleClose,
  withPooledSmbTree,
  type PooledSmbHandle,
} from './smbSessions';

async function openSmbFileForRead(
  tree: PooledSmbHandle['tree'],
  smbFilePath: string
): Promise<SmbOpenFileMetadata> {
  const pathBuf = Buffer.from(smbFilePath.replace(/\//g, '\\'), 'ucs2');
  const openRes = await tree.request(
    { type: SMB2_CMD_CREATE },
    {
      buffer: pathBuf,
      desiredAccess: SMB2_ACCESS_READ_LIST,
      fileAttributes: SMB2_FILE_ATTR_NORMAL,
      shareAccess: SMB2_SHARE_ACCESS_ALL,
      createDisposition: SMB2_CREATE_DISP_OPEN,
      createOptions: 0,
      nameOffset: 0x0078,
      createContextsOffset: 0x007a + pathBuf.length,
    }
  );
  const fileId = String(openRes.body?.fileId || '');
  if (!fileId) {
    throw new Error('Failed to open SMB file handle.');
  }
  const fileSize = Math.max(0, Number(openRes.body?.endOfFile || 0));
  const lastModified = filetimeToUnixMs(openRes.body?.lastWriteTime);
  return { fileId, fileSize, lastModified };
}

async function closeSmbFileHandle(tree: PooledSmbHandle['tree'], fileId: string): Promise<void> {
  if (!fileId) return;
  try {
    await tree.request({ type: SMB2_CMD_CLOSE }, { fileId });
  } catch {
    // ignore close error
  }
}

async function readSingleSmbChunk(
  tree: { request: (h: Record<string, unknown>, b: Record<string, unknown>) => Promise<{ body?: Record<string, unknown> }> },
  fileId: string,
  offset: number,
  length: number
): Promise<Buffer> {
  const collected: Buffer[] = [];
  let remaining = length;
  let cursor = offset;

  while (remaining > 0) {
    const lengthBuf = Buffer.allocUnsafe(4);
    lengthBuf.writeUInt32LE(remaining, 0);
    const offsetBuf = Buffer.allocUnsafe(8);
    offsetBuf.writeBigUInt64LE(BigInt(cursor), 0);

    const res = await tree.request(
      { type: SMB2_CMD_READ },
      {
        fileId,
        length: lengthBuf,
        offset: offsetBuf,
      }
    );
    const chunk = Buffer.isBuffer(res.body?.buffer)
      ? res.body.buffer
      : Buffer.from((res.body?.buffer as Uint8Array) || []);
    if (chunk.byteLength === 0) break;
    collected.push(chunk);
    cursor += chunk.byteLength;
    remaining -= chunk.byteLength;
  }

  return collected.length === 1 ? collected[0] : Buffer.concat(collected);
}

/**
 * Pipelines up to `pipelineWidth` concurrent 64 KB SMB2 `Read` requests (`creditCharge: 1`)
 * in strict byte order for dramatically higher throughput on large images & files.
 */
export async function readSmbFileRangePipelined(
  tree: { request: (h: Record<string, unknown>, b: Record<string, unknown>) => Promise<{ body?: Record<string, unknown> }> },
  fileId: string,
  fileSize: number,
  options: {
    startOffset?: number;
    endOffset?: number;
    chunkSize?: number;
    pipelineWidth?: number;
    onChunk: (chunk: Buffer, offset: number) => Promise<void> | void;
    shouldCancel?: () => boolean;
  }
): Promise<void> {
  const chunkSize = Math.max(4096, Math.min(SMB_READ_CHUNK_BYTES, options.chunkSize || SMB_READ_CHUNK_BYTES));
  const pipelineWidth = Math.max(1, Math.min(12, options.pipelineWidth || SMB_READ_PIPELINE));
  const start = Math.max(0, options.startOffset || 0);
  const end = Math.min(fileSize, options.endOffset ?? fileSize);

  let cursor = start;
  while (cursor < end) {
    if (options.shouldCancel?.()) return;
    const windowTasks: Array<{ offset: number; promise: Promise<Buffer> }> = [];
    for (let i = 0; i < pipelineWidth && cursor < end; i++) {
      const offset = cursor;
      const len = Math.min(chunkSize, end - offset);
      cursor += len;
      windowTasks.push({
        offset,
        promise: readSingleSmbChunk(tree, fileId, offset, len),
      });
    }

    const buffers = await Promise.all(windowTasks.map((t) => t.promise));
    for (let i = 0; i < buffers.length; i++) {
      if (options.shouldCancel?.()) return;
      const buf = buffers[i];
      if (buf.byteLength === 0) return;
      await options.onChunk(buf, windowTasks[i].offset);
    }
  }
}

async function readFullSmbBufferPipelined(
  tree: PooledSmbHandle['tree'],
  fileId: string,
  fileSize: number
): Promise<Buffer> {
  if (fileSize === 0) return Buffer.alloc(0);
  const out = Buffer.allocUnsafe(fileSize);
  let written = 0;
  await readSmbFileRangePipelined(
    tree as unknown as {
      request: (h: Record<string, unknown>, b: Record<string, unknown>) => Promise<{ body?: Record<string, unknown> }>;
    },
    fileId,
    fileSize,
    {
      onChunk(chunk, offset) {
        chunk.copy(out, offset);
        written = Math.max(written, offset + chunk.byteLength);
      },
    }
  );
  return written === fileSize ? out : out.subarray(0, written);
}

/**
 * Streams a single validated image file from an active opaque SMB session using a pooled
 * connection, pipelined 64 KB reads, and an LRU WebP thumbnail cache.
 */
export async function readSmbShareImage(params: {
  sessionId: string;
  relativePath: string;
  thumbnail?: boolean;
}): Promise<{ buffer: Buffer; contentType: string; etag: string }> {
  const session = getSmbSession(params.sessionId);
  if (!session) {
    const err = new Error('SMB gallery session has expired or is invalid. Reconnect to your share.');
    (err as Error & { statusCode?: number }).statusCode = 401;
    throw err;
  }

  const safePath = normalizeSmbSubPath(params.relativePath);
  if (!safePath || isHiddenOrSystemSmbPath(safePath) || !isSupportedGalleryImageFile({ name: safePath })) {
    const err = new Error('Unsupported or invalid SMB image path.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const ext = path.extname(safePath).toLowerCase();
  const rawMime = MIME_BY_EXT[ext] || 'application/octet-stream';
  const isVectorOrAnimated = ext === '.svg' || ext === '.gif' || ext === '.ico';
  const thumbCache = getThumbnailCache();

  return withPooledSmbTree(session, async (tree) => {
    const smbFilePath = safePath.replace(/\//g, '\\');
    const meta = await openSmbFileForRead(tree, smbFilePath);
    try {
      const capBytes = params.thumbnail ? MAX_SMB_THUMB_SOURCE_BYTES : MAX_SMB_BUFFER_IMAGE_BYTES;
      if (meta.fileSize > capBytes) {
        const err = new Error(
          `SMB image exceeds ${Math.round(capBytes / (1024 * 1024))} MB processing cap.`
        );
        (err as Error & { statusCode?: number }).statusCode = 413;
        throw err;
      }

      const thumbCacheKey = `${session.id}|${safePath}|${meta.fileSize}|${meta.lastModified}`;
      if (params.thumbnail && !isVectorOrAnimated) {
        const cached = thumbCache.get(thumbCacheKey);
        if (cached) {
          return {
            buffer: cached.buffer,
            contentType: cached.contentType,
            etag: cached.etag,
          };
        }
      }

      const rawBuf = await readFullSmbBufferPipelined(tree, meta.fileId, meta.fileSize);

      if (params.thumbnail && !isVectorOrAnimated) {
        try {
          const thumbBuf = await sharp(rawBuf, {
            animated: false,
            sequentialRead: true,
            failOn: 'none',
            limitInputPixels: 268_402_689,
          })
            .rotate()
            .resize({
              width: 640,
              height: 640,
              fit: 'inside',
              withoutEnlargement: true,
            })
            .webp({ quality: 80 })
            .toBuffer();

          const etag = `"smb-t-${crypto.createHash('sha1').update(thumbBuf).digest('hex').slice(0, 16)}"`;
          thumbCache.set(thumbCacheKey, {
            buffer: thumbBuf,
            contentType: 'image/webp',
            etag,
            byteLength: thumbBuf.byteLength,
          });
          return { buffer: thumbBuf, contentType: 'image/webp', etag };
        } catch {
          // Fallback cleanly to original bytes if sharp cannot decode this exotic image variant
        }
      }

      const etag = `"smb-f-${crypto
        .createHash('sha1')
        .update(`${safePath}|${meta.fileSize}|${meta.lastModified}`)
        .digest('hex')
        .slice(0, 16)}"`;
      return { buffer: rawBuf, contentType: rawMime, etag };
    } finally {
      await closeSmbFileHandle(tree, meta.fileId);
    }
  });
}

/**
 * Opens a zero-RAM streaming reader for full-resolution images OR regular non-image SMB files
 * (forced strictly to `application/octet-stream` + attachment for non-image files).
 * Supports files up to 2 GB cleanly using pipelined 64 KB SMB2 reads.
 */
export async function openSmbFileStream(params: {
  sessionId: string;
  relativePath: string;
  allowNonImageDownload?: boolean;
  ifNoneMatch?: string | null;
  rangeHeader?: string | null;
}): Promise<
  | { notModified: true; etag: string }
  | { rangeInvalid: true; totalSize: number; etag: string }
  | {
      notModified: false;
      rangeInvalid?: false;
      stream: ReadableStream<Uint8Array>;
      contentType: string;
      contentLength: number;
      totalSize: number;
      isPartial: boolean;
      rangeStart: number;
      rangeEnd: number;
      etag: string;
      filename: string;
      isImage: boolean;
      isMedia: boolean;
    }
> {
  const session = getSmbSession(params.sessionId);
  if (!session) {
    const err = new Error('SMB gallery session has expired or is invalid. Reconnect to your share.');
    (err as Error & { statusCode?: number }).statusCode = 401;
    throw err;
  }

  const safePath = normalizeSmbSubPath(params.relativePath);
  if (!safePath || isHiddenOrSystemSmbPath(safePath)) {
    const err = new Error('Unsupported or invalid SMB file path.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const isImage = isSupportedGalleryImageFile({ name: safePath });
  const isMedia = isSupportedGalleryMediaFile({ name: safePath });
  if (!isMedia && !params.allowNonImageDownload) {
    const err = new Error('Unsupported or invalid SMB media path.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const smbFilePath = safePath.replace(/\//g, '\\');
  const openWithRetry = async () => {
    const attempt = async () => {
      const h = await getOrCreatePooledSmbConnection(session);
      h.activeOps++;
      if (h.idleTimer) {
        clearTimeout(h.idleTimer);
        h.idleTimer = null;
      }
      try {
        const opened = await h.limit(() => openSmbFileForRead(h.tree, smbFilePath));
        return { handle: h, meta: opened };
      } catch (err) {
        h.activeOps = Math.max(0, h.activeOps - 1);
        schedulePoolIdleClose(h);
        throw err;
      }
    };

    try {
      return await attempt();
    } catch (err) {
      if (isRetryableSmbConnectionError(err)) {
        disposePooledSmbConnection(session.id);
        return await attempt();
      }
      throw err;
    }
  };

  const { handle, meta } = await openWithRetry();

  const releaseHandle = async () => {
    await closeSmbFileHandle(handle.tree, meta.fileId);
    handle.activeOps = Math.max(0, handle.activeOps - 1);
    schedulePoolIdleClose(handle);
  };

  if (meta.fileSize > MAX_SMB_STREAM_BYTES) {
    await releaseHandle();
    const err = new Error('SMB file exceeds 2 GB streaming limit.');
    (err as Error & { statusCode?: number }).statusCode = 413;
    throw err;
  }

  const etag = `"smb-s-${crypto
    .createHash('sha1')
    .update(`${safePath}|${meta.fileSize}|${meta.lastModified}`)
    .digest('hex')
    .slice(0, 16)}"`;

  if (params.ifNoneMatch && params.ifNoneMatch === etag && !params.rangeHeader) {
    await releaseHandle();
    return { notModified: true, etag };
  }

  const parsedRange = parseHttpByteRange(params.rangeHeader, meta.fileSize);
  if (parsedRange.kind === 'invalid') {
    await releaseHandle();
    return { rangeInvalid: true, totalSize: meta.fileSize, etag };
  }

  const isPartial = parsedRange.kind === 'range';
  const rangeStart = isPartial ? parsedRange.start : 0;
  const rangeEnd = isPartial ? parsedRange.end : Math.max(0, meta.fileSize - 1);
  const contentLength = isPartial ? parsedRange.contentLength : meta.fileSize;

  const ext = path.extname(safePath).toLowerCase();
  const resolvedMediaMime = isImage
    ? MIME_BY_EXT[ext] || getMediaMimeTypeByFilename(safePath)
    : getMediaMimeTypeByFilename(safePath);
  const contentType = isMedia ? resolvedMediaMime : 'application/octet-stream';
  const mediaKind = isMedia ? getGalleryMediaKind({ name: safePath }) : 'image';
  const filename = path.posix.basename(safePath).replace(/[\r\n"\\]/g, '_');

  let cancelled = false;
  let started = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      if (started) return;
      started = true;
      void (async () => {
        try {
          if (meta.fileSize > 0 && contentLength > 0) {
            await readSmbFileRangePipelined(
              handle.tree as unknown as {
                request: (
                  h: Record<string, unknown>,
                  b: Record<string, unknown>
                ) => Promise<{ body?: Record<string, unknown> }>;
              },
              meta.fileId,
              meta.fileSize,
              {
                startOffset: rangeStart,
                endOffset: rangeEnd + 1,
                pipelineWidth: mediaKind === 'image' ? SMB_READ_PIPELINE : 4,
                shouldCancel: () => cancelled || handle.closed,
                onChunk(chunk) {
                  if (cancelled) return;
                  controller.enqueue(new Uint8Array(chunk));
                },
              }
            );
          }
          if (!cancelled) controller.close();
        } catch (err) {
          if (!cancelled) {
            if (isRetryableSmbConnectionError(err)) {
              disposePooledSmbConnection(session.id);
            }
            controller.error(err);
          }
        } finally {
          await releaseHandle();
        }
      })();
    },
    cancel() {
      cancelled = true;
    },
  });

  return {
    notModified: false,
    stream,
    contentType,
    contentLength,
    totalSize: meta.fileSize,
    isPartial,
    rangeStart,
    rangeEnd,
    etag,
    filename,
    isImage,
    isMedia,
  };
}
