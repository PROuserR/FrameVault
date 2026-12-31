import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import {
  isNonSymlinkWithinRoot,
  scanDirectoryImages,
} from '@/server/directoryImageService';
import {
  getOnlineGeminiClient,
  isGeminiApiKeyConfigured,
  mapGeminiOnlineError,
  parseDataUrlToInlinePart,
  resolveAllowedVisionModel,
} from '@/server/geminiOnlineService';
import { fetchRemoteImageAsDataUrl, normalizeFileToJpegDataUrl } from '@/server/gemmaChatService';
import { getGemmaServerManager } from '@/server/gemmaServerManager';
import { createSafeNdjsonSender } from '@/server/rateLimiter';
import {
  buildAlbumPromptSystemInstruction,
  buildAlbumPromptUserInstruction,
  normalizeAlbumPromptStyle,
  sanitizeGeneratedImagePrompt,
} from '@/utils/image-gen/albumPromptLogic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const {
    sourceDir,
    images: inputImages,
    recursive = true,
    limit = 100,
    style = 'detailed-gen',
    customGuidance = '',
    prefix = '',
    suffix = '',
    engine = 'gemini', // 'gemini' | 'gemma' | 'custom'
    model,
    baseUrl,
    provider,
    apiKey,
  } = body || {};

  const promptStyle = normalizeAlbumPromptStyle(style);

  const stream = new ReadableStream({
    async start(controller) {
      const { send, close, isClosed } = createSafeNdjsonSender(controller, req.signal);

      try {
        let itemsToProcess: Array<{
          id: string;
          filename: string;
          relativePath: string;
          dataUrl?: string;
          remoteUrl?: string;
          serverAbsPath?: string;
        }> = [];

        // 1. Resolve source items either from server directory scan or client supplied list/album
        if (typeof sourceDir === 'string' && sourceDir.trim()) {
          const safeLimit = Math.max(1, Math.min(150, Number(limit) || 100));
          const scan = await scanDirectoryImages(sourceDir, {
            recursive: Boolean(recursive),
            limit: safeLimit,
          });

          if (scan.images.length === 0) {
            send({
              type: 'error',
              error: `No supported images found inside ${scan.resolvedRoot}.`,
              status: 400,
            });
            close();
            return;
          }

          itemsToProcess = scan.images.map((img, idx) => ({
            id: `dir_${idx + 1}`,
            filename: img.filename,
            relativePath: img.relativePath,
            serverAbsPath: path.resolve(/*turbopackIgnore: true*/ scan.resolvedRoot, img.relativePath),
          }));

          send({
            type: 'scanned',
            resolvedSourceDir: scan.resolvedRoot,
            total: itemsToProcess.length,
          });
        } else if (Array.isArray(inputImages) && inputImages.length > 0) {
          const safeInput = inputImages.slice(0, 150);
          itemsToProcess = safeInput.map((item: any, idx: number) => ({
            id: String(item.id || `img_${idx + 1}`),
            filename: String(item.filename || `image_${idx + 1}.jpg`),
            relativePath: String(item.relativePath || item.filename || `image_${idx + 1}.jpg`),
            dataUrl: typeof item.dataUrl === 'string' ? item.dataUrl : undefined,
            remoteUrl: typeof item.remoteUrl === 'string' ? item.remoteUrl : undefined,
          }));

          send({
            type: 'scanned',
            total: itemsToProcess.length,
          });
        } else {
          send({
            type: 'error',
            error: 'Provide either a "sourceDir" directory path or an array of "images".',
            status: 400,
          });
          close();
          return;
        }

        // 2. Ensure engine is ready
        let resolvedEngine = String(engine || 'gemini');
        if (resolvedEngine === 'gemini' && !isGeminiApiKeyConfigured()) {
          resolvedEngine = 'gemma';
        }

        if (resolvedEngine === 'gemma') {
          send({ type: 'status', message: 'Loading local Gemma 4 E2B multimodal model...' });
          await getGemmaServerManager().ensureReady();
        } else if (resolvedEngine === 'gemini') {
          if (!isGeminiApiKeyConfigured()) {
            send({
              type: 'error',
              error: 'Online AI requires GEMINI_API_KEY in Settings > Secrets or switch engine to Local Gemma / Custom LLM.',
              status: 400,
            });
            close();
            return;
          }
        }

        const systemInstruction = buildAlbumPromptSystemInstruction(promptStyle);
        const userInstruction = buildAlbumPromptUserInstruction({
          style: promptStyle,
          customGuidance: typeof customGuidance === 'string' ? customGuidance : undefined,
        });

        const results: Array<{
          id: string;
          filename: string;
          relativePath: string;
          prompt: string;
          engineLabel: string;
          durationMs: number;
          error?: string;
        }> = [];

        // 3. Process each image sequentially with streaming updates
        for (let i = 0; i < itemsToProcess.length; i++) {
          if (isClosed()) break;
          const target = itemsToProcess[i];
          const itemStartedAt = Date.now();

          send({
            type: 'progress',
            current: i + 1,
            total: itemsToProcess.length,
            filename: target.filename,
          });

          try {
            let jpegDataUrl = '';
            if (target.serverAbsPath) {
              const absPath = target.serverAbsPath;
              let isRegular = false;
              try {
                const stat = fs.lstatSync(/*turbopackIgnore: true*/ absPath);
                isRegular = !stat.isSymbolicLink() && stat.isFile();
              } catch {
                isRegular = false;
              }
              if (!isRegular) {
                throw new Error('Image file missing or invalid on disk.');
              }
              jpegDataUrl = await normalizeFileToJpegDataUrl(absPath, 768);
            } else if (target.dataUrl && target.dataUrl.startsWith('data:')) {
              jpegDataUrl = target.dataUrl;
            } else if (target.remoteUrl && target.remoteUrl.startsWith('http')) {
              jpegDataUrl = await fetchRemoteImageAsDataUrl(target.remoteUrl, undefined, 768);
            } else {
              throw new Error('Missing image data payload.');
            }

            let rawOutput = '';
            let usedEngineLabel = 'Online · Gemini 4 Hydrogen';

            if (resolvedEngine === 'gemini') {
              const ai = getOnlineGeminiClient();
              const visionModel = resolveAllowedVisionModel(model);
              usedEngineLabel = `Online · ${visionModel}`;
              const inlinePart = parseDataUrlToInlinePart(jpegDataUrl);
              if (!inlinePart) throw new Error('Invalid image payload.');

              const resp = await ai.models.generateContent({
                model: visionModel,
                contents: {
                  parts: [inlinePart, { text: userInstruction }],
                },
                config: {
                  systemInstruction,
                },
              });
              rawOutput = resp.text ?? '';
            } else {
              // Local Gemma via server proxy
              usedEngineLabel = 'Gemma 4 E2B (Open-Source Local)';
              const { runLocalGemmaCompletion } = await import('@/server/gemmaChatService');
              rawOutput = await runLocalGemmaCompletion({
                messages: [
                  { role: 'system', content: systemInstruction },
                  {
                    role: 'user',
                    content: [
                      { type: 'image_url', image_url: { url: jpegDataUrl } },
                      { type: 'text', text: userInstruction },
                    ],
                  },
                ],
                temperature: 0.3,
                maxTokens: 250,
                signal: req.signal,
              });
            }

            const prompt = sanitizeGeneratedImagePrompt(rawOutput, {
              prefix: typeof prefix === 'string' ? prefix : undefined,
              suffix: typeof suffix === 'string' ? suffix : undefined,
            });

            if (!prompt) {
              throw new Error('Model returned empty prompt response.');
            }

            const itemResult = {
              id: target.id,
              filename: target.filename,
              relativePath: target.relativePath,
              prompt,
              engineLabel: usedEngineLabel,
              durationMs: Date.now() - itemStartedAt,
            };
            results.push(itemResult);
            send({ type: 'item', index: i, total: itemsToProcess.length, result: itemResult });
          } catch (itemErr: any) {
            const errResult = {
              id: target.id,
              filename: target.filename,
              relativePath: target.relativePath,
              prompt: '',
              engineLabel: resolvedEngine,
              durationMs: Date.now() - itemStartedAt,
              error: itemErr?.message || 'Prompt generation failed',
            };
            results.push(errResult);
            send({ type: 'item', index: i, total: itemsToProcess.length, result: errResult });
          }
        }

        if (!isClosed()) {
          send({ type: 'done', results });
        }
      } catch (err: any) {
        const mapped = mapGeminiOnlineError(err);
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
