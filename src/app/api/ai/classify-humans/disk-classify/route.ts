import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { scanDirectoryImages, isNonSymlinkWithinRoot } from '@/server/directoryImageService';
import { createSafeNdjsonSender } from '@/server/rateLimiter';
import {
  analyzeHumanImageBatch,
  clusterHumanProfilesOffline,
  mapClassifierError,
} from '@/server/humanClassifierService';
import {
  chunkItemsForAnalysis,
  FolderNamingMode,
  HumanImageBiometricProfile,
} from '@/utils/face-sort/humanClassifierLogic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { sourceDir, recursive = true, folderNamingMode = 'indexed', limit = 200 } = body || {};

  const mode: FolderNamingMode =
    folderNamingMode === 'descriptive' ? 'descriptive' : 'indexed';

  const stream = new ReadableStream({
    async start(controller) {
      const { send, close, isClosed } = createSafeNdjsonSender(controller, req.signal);

      try {
        if (!sourceDir || typeof sourceDir !== 'string' || !sourceDir.trim()) {
          send({ type: 'error', error: 'Directory path is required.', status: 400 });
          close();
          return;
        }

        const safeLimit = Math.max(1, Math.min(250, Number(limit) || 200));
        const { resolvedRoot, images } = await scanDirectoryImages(sourceDir, {
          recursive: Boolean(recursive),
          limit: safeLimit,
        });

        if (images.length === 0) {
          send({
            type: 'error',
            error: `No supported images found inside ${resolvedRoot}.`,
            status: 400,
          });
          close();
          return;
        }

        const indexedItems = images.map((img, idx) => ({
          imageId: `disk_${idx + 1}`,
          relativePath: img.relativePath,
          filename: img.filename,
          width: img.width,
          height: img.height,
          sizeBytes: img.sizeBytes,
          format: img.format,
        }));

        send({
          type: 'scanned',
          resolvedSourceDir: resolvedRoot,
          total: indexedItems.length,
          images: indexedItems,
        });

        const batches = chunkItemsForAnalysis(indexedItems, 10);
        const allProfiles: HumanImageBiometricProfile[] = [];
        let processedCount = 0;

        for (const batch of batches) {
          if (isClosed()) break;
          const payloadImages = [];
          for (const item of batch) {
            const absPath = path.resolve(resolvedRoot, item.relativePath);
            if (!isNonSymlinkWithinRoot(resolvedRoot, absPath)) continue;
            try {
              const stat = fs.lstatSync(absPath);
              if (stat.isSymbolicLink() || !stat.isFile()) continue;
            } catch {
              continue;
            }
            payloadImages.push({
              imageId: item.imageId,
              filename: item.filename,
              filePath: absPath,
            });
          }

          const batchProfiles = await analyzeHumanImageBatch(payloadImages);
          allProfiles.push(...batchProfiles);
          processedCount += batchProfiles.length;

          send({
            type: 'progress',
            stage: 'analyzing',
            processed: processedCount,
            total: indexedItems.length,
          });
        }

        if (!isClosed()) {
          send({
            type: 'progress',
            stage: 'clustering',
            processed: indexedItems.length,
            total: indexedItems.length,
          });

          const { clusters, manifest } = await clusterHumanProfilesOffline(allProfiles, mode);

          send({
            type: 'done',
            resolvedSourceDir: resolvedRoot,
            images: indexedItems,
            profiles: allProfiles,
            clusters,
            manifest,
          });
        }
      } catch (err: unknown) {
        const mapped = mapClassifierError(err);
        send({ type: 'error', error: mapped.message, status: mapped.status });
      } finally {
        close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
