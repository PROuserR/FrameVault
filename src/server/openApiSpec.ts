/**
 * @module openApiSpec
 * Generates a machine-readable OpenAPI 3.1.0 specification (`GET /api/openapi.json`)
 * describing every REST API route across all FrameVault studios for Swagger/OpenAPI
 * clients, SDKs, automation pipelines, and curl consumers.
 */
import { COLOR_PRESETS, DEFAULT_ADJUSTMENTS } from '@/utils/editor/imageFilterLogic.ts';
import { FAMOUS_ASPECT_PRESETS } from '@/utils/image-gen/famousAspectPresets.ts';

const jsonBody = (schema: Record<string, any>) => ({
  required: true,
  content: {
    'application/json': { schema },
  },
});

/**
 * Builds the complete OpenAPI 3.1.0 schema object for the running service instance.
 */
export function buildOpenApiDocument(serverUrl = 'http://localhost:3000') {
  const cleanServerUrl = (serverUrl || 'http://localhost:3000').replace(/\/+$/, '');
  const presetEnum = COLOR_PRESETS.map((p) => p.id);
  const aspectEnum = FAMOUS_ASPECT_PRESETS.map((p) => p.id);

  return {
    openapi: '3.1.0',
    info: {
      title: 'Ultimate Image Processor REST API',
      version: '1.1.0',
      description:
        'Complete headless REST API covering every FrameVault studio: full-resolution web & Gallery Task extraction, Instagram & deep link resolution, SMB LAN network browsing, stateless & batch image editing (famous aspect presets, color grading, transforms, text overlays), multi-format converter, animated GIF creation, AI face sorting & Gemma/Gemini vision, AI image generation, prompt architect, and automated AI gallery workflows.',
      license: {
        name: 'Apache-2.0',
      },
    },
    servers: [
      {
        url: cleanServerUrl,
        description: 'Active FrameVault Server',
      },
    ],
    tags: [
      { name: 'System & Presets', description: 'Health, OpenAPI schema, preset catalogs, and project export' },
      { name: 'Capture & Tasks', description: 'Webpage, nested hub, Instagram, deep resolution, and sequential Gallery Tasks' },
      { name: 'Delivery', description: 'File downloads, smart link extraction, proxies, links export, and resumable .zip archives' },
      { name: 'Processing & Editing', description: 'Stateless & batch Photo Editor, image inspection, and multi-format conversion' },
      { name: 'Animated GIF', description: 'Server-side GIF89a sequence rendering with boomerang/crossfade/captions' },
      { name: 'Local Batch Crop', description: 'Local filesystem directory scanning, previews, batch transforms, and .zip packaging' },
      { name: 'SMB Gallery', description: 'LAN SMB/CIFS device discovery, share enumeration, directory browsing, and file streaming' },
      { name: 'AI Vision & Face Sort', description: 'Gemini vision, face filtering, InsightFace clustering, Gemma captioning/chat, and custom LLM proxy' },
      { name: 'AI Generation & Workflows', description: 'Online Gemini & local Diffusion image synthesis, prompt enhancement, and automated gallery workflows' },
      { name: 'Auth & Profiles', description: 'Local SQLite user accounts, Bearer sessions, and synced user preferences' },
      { name: 'Local Storage', description: 'Persistent SQLite workspace state, virtual albums, gallery file store, backups, and Pixel Blast decks' },
      { name: 'Background Jobs', description: 'Async background worker queue with SSE live progress streaming, cancellation, and ZIP artifacts' },
      { name: 'Diagnostics & Telemetry', description: 'Structured runtime log ingestion, crash reporting, and redacted diagnostics export' },
    ],
    paths: {
      '/api/health': {
        get: {
          tags: ['System & Presets'],
          summary: 'Check service health, full endpoint index, and active capabilities',
          responses: { '200': { description: 'Service metadata, endpoint map, and limits.' } },
        },
      },
      '/api/openapi.json': {
        get: {
          tags: ['System & Presets'],
          summary: 'Retrieve the OpenAPI 3.1.0 specification document',
          responses: { '200': { description: 'OpenAPI 3.1.0 JSON schema.' } },
        },
      },
      '/api/presets': {
        get: {
          tags: ['System & Presets'],
          summary: 'List all studio presets, themes, famous aspect ratios, AI styles, schedulers, and workflow templates',
          parameters: [
            {
              name: 'category',
              in: 'query',
              required: false,
              schema: {
                type: 'string',
                enum: ['color', 'aspect', 'themes', 'ai-styles', 'ai-models', 'workflows', 'export', 'formats'],
              },
            },
          ],
          responses: { '200': { description: 'Preset catalog JSON payload.' } },
        },
      },
      '/api/export-full-project': {
        get: {
          tags: ['System & Presets'],
          summary: 'Download a clean .zip bundle of the FrameVault application source tree',
          responses: { '200': { description: 'Zip archive binary.' } },
        },
      },

      // --- Capture & Tasks ---
      '/api/scrape': {
        post: {
          tags: ['Capture & Tasks'],
          summary: 'Extract full-resolution images from a webpage URL, Instagram profile, HTML snippet, or manifest',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              url: { type: 'string' },
              customHtml: { type: 'string' },
              followLinkedPages: { type: 'boolean', default: true },
              relayUrl: { type: 'string' },
              instagramSession: { type: 'string' },
              maxPosts: { type: 'integer' },
            },
          }),
          responses: { '200': { description: 'Extracted images, resolution tiers, and stats.' } },
        },
      },
      '/api/scrape/discover-galleries': {
        post: {
          tags: ['Capture & Tasks'],
          summary: 'Discover and score child gallery links on a parent hub/category webpage',
          requestBody: jsonBody({
            type: 'object',
            required: ['url'],
            properties: {
              url: { type: 'string' },
              customHtml: { type: 'string' },
              relayUrl: { type: 'string' },
            },
          }),
          responses: { '200': { description: 'Scored child gallery candidates.' } },
        },
      },
      '/api/scrape/nested': {
        post: {
          tags: ['Capture & Tasks'],
          summary: 'Crawl multiple child galleries concurrently and merge unique full-res masters',
          requestBody: jsonBody({
            type: 'object',
            required: ['galleryUrls'],
            properties: {
              galleryUrls: { type: 'array', items: { type: 'string' } },
              followLinkedPages: { type: 'boolean', default: true },
              relayUrl: { type: 'string' },
            },
          }),
          responses: { '200': { description: 'Merged master image list and per-gallery stats.' } },
        },
      },
      '/api/tasks/gallery': {
        get: {
          tags: ['Capture & Tasks'],
          summary: 'Inspect Gallery Tasks contract and per-request limits',
          responses: { '200': { description: 'Gallery Tasks capabilities and limits.' } },
        },
        post: {
          tags: ['Capture & Tasks'],
          summary: 'Parse a multi-link list into Gallery Tasks or execute sequential full-res gallery extractions across all tasks',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['parse', 'run'], default: 'run' },
              linksText: { type: 'string', description: 'Newline or comma-separated webpage URLs / Instagram handles.' },
              urls: { type: 'array', items: { type: 'string' } },
              followLinkedPages: { type: 'boolean', default: true },
              includeMergedImages: { type: 'boolean', default: true },
              relayUrl: { type: 'string' },
            },
          }),
          responses: { '200': { description: 'Parsed tasks or per-task extraction results plus mergedImages.' } },
        },
      },
      '/api/instagram/profile': {
        post: {
          tags: ['Capture & Tasks'],
          summary: 'Extract paginated posts, carousels, and HD avatars from an Instagram profile',
          requestBody: jsonBody({
            type: 'object',
            required: ['url'],
            properties: {
              url: { type: 'string' },
              sessionCookie: { type: 'string' },
              maxPosts: { type: 'integer' },
              resumeCursor: { type: 'string' },
            },
          }),
          responses: { '200': { description: 'Instagram profile images and pagination cursors.' } },
        },
      },
      '/api/deep-resolve': {
        post: {
          tags: ['Capture & Tasks'],
          summary: 'Resolve candidate detail pages concurrently to uncover highest-resolution image URLs',
          requestBody: jsonBody({
            type: 'object',
            required: ['images'],
            properties: {
              images: { type: 'array', items: { type: 'object' } },
              relayUrl: { type: 'string' },
            },
          }),
          responses: { '200': { description: 'Upgraded full-resolution image entries.' } },
        },
      },

      // --- Delivery ---
      '/api/links': {
        get: {
          tags: ['Delivery'],
          summary: 'Export extracted master links as JSON, CSV, or TXT from a URL',
          parameters: [
            { name: 'url', in: 'query', required: false, schema: { type: 'string' } },
            { name: 'format', in: 'query', required: false, schema: { type: 'string', enum: ['json', 'csv', 'txt'] } },
          ],
          responses: { '200': { description: 'Links export payload.' } },
        },
        post: {
          tags: ['Delivery'],
          summary: 'Export supplied or scraped image links as JSON, CSV, or TXT',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              url: { type: 'string' },
              format: { type: 'string', enum: ['json', 'csv', 'txt'] },
              images: { type: 'array', items: { type: 'object' } },
            },
          }),
          responses: { '200': { description: 'Links export payload.' } },
        },
      },
      '/api/download-file': {
        get: {
          tags: ['Delivery'],
          summary: 'Fetch and download a remote image with fallback mirrors and sanitization',
          parameters: [
            { name: 'url', in: 'query', required: true, schema: { type: 'string' } },
            { name: 'filename', in: 'query', required: false, schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Binary image stream.' } },
        },
      },
      '/api/download-link': {
        get: {
          tags: ['Delivery'],
          summary: 'Download a direct file or smart-resolve a photo detail webpage into its full-res image',
          parameters: [
            { name: 'url', in: 'query', required: true, schema: { type: 'string' } },
            { name: 'filename', in: 'query', required: false, schema: { type: 'string' } },
            { name: 'smartImageResolve', in: 'query', required: false, schema: { type: 'string', enum: ['1', '0'] } },
          ],
          responses: { '200': { description: 'Binary asset attachment.' } },
        },
      },
      '/api/download-zip': {
        get: {
          tags: ['Delivery'],
          summary: 'Stream a staged .zip archive by token with HTTP Range (206 Partial Content) support',
          parameters: [
            { name: 'token', in: 'query', required: true, schema: { type: 'string' } },
            { name: 'resumable', in: 'query', required: false, schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Complete .zip binary.' }, '206': { description: 'Partial byte range.' } },
        },
        post: {
          tags: ['Delivery'],
          summary: 'Package selected image URLs into a verified .zip archive (direct binary or staged NDJSON progress)',
          requestBody: jsonBody({
            type: 'object',
            required: ['images'],
            properties: {
              format: { type: 'string', enum: ['zip'], default: 'zip' },
              images: { type: 'array', items: { type: 'object' } },
              includeChecksums: { type: 'boolean', default: true },
              streamProgress: { type: 'boolean', default: false },
            },
          }),
          responses: { '200': { description: 'Zip archive binary or NDJSON stream.' } },
        },
        delete: {
          tags: ['Delivery'],
          summary: 'Clean up a staged download archive token from temporary storage',
          parameters: [{ name: 'token', in: 'query', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Deletion confirmation.' } },
        },
      },
      '/api/proxy': {
        get: {
          tags: ['Delivery'],
          summary: 'Proxy remote image thumbnails safely for CORS-free client canvas rendering',
          parameters: [{ name: 'url', in: 'query', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Proxied image binary.' } },
        },
      },

      // --- Processing & Editing ---
      '/api/process': {
        get: {
          tags: ['Processing & Editing'],
          summary: 'Inspect supported presets, famous aspect ratios, adjustments, transforms, and output formats',
          responses: { '200': { description: 'Processing API schema & presets.' } },
        },
        post: {
          tags: ['Processing & Editing'],
          summary: 'Stateless Photo Editor: crop/aspectPreset, rotate/flip, resize, color grading, text overlay, format encode, and optional face detection',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    imageUrl: { type: 'string', format: 'uri' },
                    imageBase64: { type: 'string' },
                    preset: { type: 'string', enum: presetEnum, default: 'original' },
                    aspectPreset: { type: 'string', enum: aspectEnum },
                    applyAspectExportSize: { type: 'boolean', default: false },
                    transform: {
                      type: 'object',
                      properties: {
                        rotate: { type: 'number' },
                        flipH: { type: 'boolean' },
                        flipV: { type: 'boolean' },
                      },
                    },
                    textOverlay: {
                      type: 'object',
                      properties: {
                        text: { type: 'string' },
                        position: { type: 'string', enum: ['top', 'center', 'bottom'] },
                        color: { type: 'string' },
                        bgColor: { type: 'string' },
                        fontSize: { type: 'integer' },
                      },
                    },
                    adjustments: {
                      type: 'object',
                      description: `Adjustment keys: ${Object.keys(DEFAULT_ADJUSTMENTS).join(', ')}`,
                    },
                    crop: { type: 'object' },
                    resize: { type: 'object' },
                    format: { type: 'string', enum: ['keep', 'jpeg', 'png', 'webp', 'avif'], default: 'keep' },
                    quality: { type: 'integer', minimum: 40, maximum: 100, default: 90 },
                    detectFaces: { type: 'boolean', default: false },
                    responseType: { type: 'string', enum: ['binary', 'json'], default: 'binary' },
                  },
                },
              },
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['file'],
                  properties: {
                    file: { type: 'string', format: 'binary' },
                    options: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Processed binary image or JSON dataUri + metadata.' } },
        },
      },
      '/api/process/batch': {
        get: {
          tags: ['Processing & Editing'],
          summary: 'Inspect batch image processing limits and options',
          responses: { '200': { description: 'Batch limits and supported options.' } },
        },
        post: {
          tags: ['Processing & Editing'],
          summary: 'Apply Photo Editor transformations across up to 20 images returning JSON or a .zip archive',
          requestBody: jsonBody({
            type: 'object',
            required: ['images'],
            properties: {
              images: { type: 'array', maxItems: 20, items: { type: 'object' } },
              preset: { type: 'string', enum: presetEnum },
              aspectPreset: { type: 'string', enum: aspectEnum },
              format: { type: 'string', enum: ['keep', 'jpeg', 'png', 'webp', 'avif'] },
              responseType: { type: 'string', enum: ['json', 'zip'], default: 'json' },
            },
          }),
          responses: { '200': { description: 'Batch results array or binary .zip archive.' } },
        },
      },
      '/api/inspect': {
        post: {
          tags: ['Processing & Editing'],
          summary: 'Inspect technical image metadata (dimensions, format, color space, EXIF, and closest famous aspect ratios)',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              imageUrl: { type: 'string', format: 'uri' },
              imageBase64: { type: 'string' },
            },
          }),
          responses: { '200': { description: 'Technical metadata and matching aspect presets.' } },
        },
      },
      '/api/convert': {
        get: {
          tags: ['Processing & Editing'],
          summary: 'Inspect supported target image formats and conversion limits',
          responses: { '200': { description: 'Supported image formats.' } },
        },
        post: {
          tags: ['Processing & Editing'],
          summary: 'Convert an image to PNG, JPEG, WebP, AVIF, TIFF, ICO, BMP, or GIF with Original or Custom resolution',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              imageUrl: { type: 'string', format: 'uri' },
              imageBase64: { type: 'string' },
              targetFormat: { type: 'string', enum: ['png', 'jpeg', 'webp', 'avif', 'tiff', 'ico', 'bmp', 'gif'], default: 'webp' },
              quality: { type: 'integer', minimum: 10, maximum: 100, default: 90 },
              lossless: { type: 'boolean', default: false },
              resolutionMode: { type: 'string', enum: ['original', 'custom'] },
              customWidth: { type: 'integer' },
              customHeight: { type: 'integer' },
              responseType: { type: 'string', enum: ['binary', 'json'], default: 'binary' },
            },
          }),
          responses: { '200': { description: 'Converted binary image or JSON payload.' } },
        },
      },

      // --- Animated GIF ---
      '/api/gif': {
        get: {
          tags: ['Animated GIF'],
          summary: 'Inspect animated GIF encoder presets, playback orders, and frame limits',
          responses: { '200': { description: 'GIF options and limits.' } },
        },
        post: {
          tags: ['Animated GIF'],
          summary: 'Encode an animated GIF89a from image URLs, base64 frames, or multipart files with boomerang/crossfade/captions',
          requestBody: jsonBody({
            type: 'object',
            required: ['frames'],
            properties: {
              frames: { type: 'array', maxItems: 40, items: { type: 'string' } },
              fps: { type: 'integer', minimum: 1, maximum: 24, default: 6 },
              playbackOrder: { type: 'string', enum: ['forward', 'reverse', 'boomerang'], default: 'forward' },
              loopCount: { type: 'integer', default: 0 },
              aspectPreset: { type: 'string', enum: ['original', 'square', 'landscape', 'portrait', 'story', 'custom'], default: 'square' },
              maxEdge: { type: 'integer', default: 480 },
              fitMode: { type: 'string', enum: ['cover', 'contain'], default: 'cover' },
              crossfadeFrames: { type: 'integer', minimum: 0, maximum: 3, default: 0 },
              captionText: { type: 'string' },
              captionPosition: { type: 'string', enum: ['none', 'bottom', 'top'], default: 'bottom' },
              responseType: { type: 'string', enum: ['binary', 'json'], default: 'binary' },
            },
          }),
          responses: { '200': { description: 'Animated image/gif binary or JSON base64 response.' } },
        },
      },

      // --- Local Batch Crop ---
      '/api/crop-resize/scan-dir': {
        post: {
          tags: ['Local Batch Crop'],
          summary: 'Scan a local filesystem folder for supported images',
          requestBody: jsonBody({ type: 'object', required: ['directoryPath'], properties: { directoryPath: { type: 'string' }, recursive: { type: 'boolean', default: true } } }),
          responses: { '200': { description: 'List of local image files and metadata.' } },
        },
      },
      '/api/crop-resize/local-preview': {
        get: {
          tags: ['Local Batch Crop'],
          summary: 'Generate a downscaled preview image for a scanned local file',
          parameters: [
            { name: 'dir', in: 'query', required: true, schema: { type: 'string' } },
            { name: 'file', in: 'query', required: true, schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'JPEG preview binary.' } },
        },
      },
      '/api/crop-resize/process-dir': {
        post: {
          tags: ['Local Batch Crop'],
          summary: 'Execute batch crop, resize, color grading, and format conversion on local folder images',
          requestBody: jsonBody({ type: 'object', required: ['directoryPath'], properties: { directoryPath: { type: 'string' } } }),
          responses: { '200': { description: 'Processed batch archive staging token & stats.' } },
        },
      },
      '/api/crop-resize/download-zip': {
        post: {
          tags: ['Local Batch Crop'],
          summary: 'Download a .zip archive of batch-processed local images',
          requestBody: jsonBody({ type: 'object', properties: { token: { type: 'string' } } }),
          responses: { '200': { description: 'Zip archive binary.' } },
        },
      },

      // --- SMB Gallery ---
      '/api/smb/discover': {
        get: {
          tags: ['SMB Gallery'],
          summary: 'Detect local Wi-Fi/LAN network interfaces and discovery runtime context',
          responses: { '200': { description: 'Prioritized IPv4 Wi-Fi/LAN interfaces, presets, and runtimeContext.' } },
        },
        post: {
          tags: ['SMB Gallery'],
          summary: 'Scan Wi-Fi/LAN subnets or a target host for SMB devices via TCP 445/139, mDNS, NetBIOS NBSTAT, WS-Discovery, and ARP',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              subnetCidr: { type: 'string' },
              subnets: { type: 'array', items: { type: 'string' } },
              targetHost: { type: 'string' },
              port: { type: 'integer' },
              includePort139: { type: 'boolean' },
              includeCommonWifiSubnets: { type: 'boolean' },
            },
          }),
          responses: { '200': { description: 'Discovered SMB hosts with dialect, NetBIOS, mDNS, and interface metadata.' } },
        },
      },
      '/api/smb/shares': {
        post: {
          tags: ['SMB Gallery'],
          summary: 'List accessible SMB network shares on a host with credentials or guest auth',
          requestBody: jsonBody({ type: 'object', required: ['host'], properties: { host: { type: 'string' }, username: { type: 'string' }, password: { type: 'string' }, domain: { type: 'string' } } }),
          responses: { '200': { description: 'Available share names.' } },
        },
      },
      '/api/smb/browse': {
        post: {
          tags: ['SMB Gallery'],
          summary: 'List folders and images inside an SMB network share directory',
          requestBody: jsonBody({ type: 'object', required: ['host', 'share'], properties: { host: { type: 'string' }, share: { type: 'string' }, path: { type: 'string' } } }),
          responses: { '200': { description: 'Directories and media entries.' } },
        },
      },
      '/api/smb/file': {
        get: {
          tags: ['SMB Gallery'],
          summary: 'Stream an image or file directly from an SMB share',
          parameters: [
            { name: 'host', in: 'query', required: true, schema: { type: 'string' } },
            { name: 'share', in: 'query', required: true, schema: { type: 'string' } },
            { name: 'path', in: 'query', required: true, schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'File binary stream.' } },
        },
        delete: {
          tags: ['SMB Gallery'],
          summary: 'Close cached SMB client session(s)',
          responses: { '200': { description: 'Session disconnect status.' } },
        },
      },

      // --- AI Vision & Face Sort ---
      '/api/ai/visual-search': {
        get: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Inspect persisted SQLite visual similarity index stats and online embedding readiness',
          parameters: [{ name: 'scope', in: 'query', required: false, schema: { type: 'string', default: 'local' } }],
          responses: { '200': { description: 'Index counts, embedding model, and readiness.' } },
        },
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Index images and run natural-language visual search, style matching, subject search, or reference-image similarity',
          requestBody: jsonBody({
            type: 'object',
            required: ['items'],
            properties: {
              action: { type: 'string', enum: ['index', 'search', 'similar'], default: 'search' },
              scope: { type: 'string', default: 'local' },
              query: { type: 'string' },
              mode: { type: 'string', enum: ['semantic', 'style', 'subject', 'visual'], default: 'semantic' },
              engine: { type: 'string', enum: ['hybrid', 'local'], default: 'hybrid' },
              useAiRerank: { type: 'boolean', default: true },
              referenceItemId: { type: 'string' },
              referenceImageDataUrl: { type: 'string' },
              referenceGalleryFileId: { type: 'string' },
              minScore: { type: 'number', minimum: 0, maximum: 100 },
              limit: { type: 'integer', minimum: 1, maximum: 100 },
              items: { type: 'array', maxItems: 48, items: { type: 'object' } },
            },
          }),
          responses: { '200': { description: 'Ranked visual matches, match reasons, dominant colors, and index stats.' } },
        },
        delete: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Clear persisted visual search fingerprints and embeddings from SQLite',
          parameters: [{ name: 'scope', in: 'query', required: false, schema: { type: 'string' } }],
          responses: { '200': { description: 'Deleted index entry count and updated stats.' } },
        },
      },
      '/api/ai/human-face-filter': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Analyze up to 12 images via Gemini vision to detect visible human faces',
          requestBody: jsonBody({ type: 'object', required: ['images'], properties: { images: { type: 'array', maxItems: 12, items: { type: 'object' } } } }),
          responses: { '200': { description: 'Per-image face verdicts and confidence scores.' } },
        },
      },
      '/api/ai/classify-humans/status': {
        get: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Check InsightFace / ONNX human-face clustering runtime status',
          responses: { '200': { description: 'Local face classification runtime status.' } },
        },
      },
      '/api/ai/classify-humans/setup': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Verify or initialize InsightFace worker dependencies',
          responses: { '200': { description: 'Setup output.' } },
        },
      },
      '/api/ai/classify-humans/analyze-batch': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Extract face embeddings & bounding boxes for a batch of images',
          requestBody: jsonBody({ type: 'object', required: ['images'], properties: { images: { type: 'array', items: { type: 'object' } } } }),
          responses: { '200': { description: 'Detected faces & embeddings.' } },
        },
      },
      '/api/ai/classify-humans/cluster': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Cluster extracted face embeddings into person groups',
          requestBody: jsonBody({ type: 'object', required: ['faces'], properties: { faces: { type: 'array', items: { type: 'object' } }, threshold: { type: 'number' } } }),
          responses: { '200': { description: 'Person cluster assignments.' } },
        },
      },
      '/api/ai/classify-humans/disk-classify': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Run offline human face classification & clustering on a local folder',
          requestBody: jsonBody({ type: 'object', required: ['directoryPath'], properties: { directoryPath: { type: 'string' } } }),
          responses: { '200': { description: 'Disk face clusters.' } },
        },
      },
      '/api/ai/classify-humans/download-zip': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Package classified person folders into a .zip archive',
          requestBody: jsonBody({ type: 'object', required: ['clusters'], properties: { clusters: { type: 'array', items: { type: 'object' } } } }),
          responses: { '200': { description: 'Zip archive binary.' } },
        },
      },
      '/api/ai/classify-humans/export-disk': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Export classified person folders directly to an output directory',
          requestBody: jsonBody({ type: 'object', required: ['targetDir', 'clusters'], properties: { targetDir: { type: 'string' }, clusters: { type: 'array', items: { type: 'object' } } } }),
          responses: { '200': { description: 'Export summary.' } },
        },
      },
      '/api/ai/gemma/status': {
        get: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Check Gemma local llama.cpp server connectivity and loaded model',
          responses: { '200': { description: 'Gemma server status.' } },
        },
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Probe or configure local Gemma server endpoint',
          responses: { '200': { description: 'Gemma probe response.' } },
        },
      },
      '/api/ai/gemma/caption': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Caption an image using local Gemma vision',
          requestBody: jsonBody({ type: 'object', required: ['images'], properties: { images: { type: 'array', items: { type: 'object' } } } }),
          responses: { '200': { description: 'Generated captions.' } },
        },
      },
      '/api/ai/gemma/chat': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Multimodal vision chat with local Gemma server',
          requestBody: jsonBody({ type: 'object', properties: { userText: { type: 'string' }, history: { type: 'array', items: { type: 'object' } } } }),
          responses: { '200': { description: 'Assistant reply.' } },
        },
      },
      '/api/ai/gemma/disk-caption': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Batch caption images inside a local directory using Gemma',
          requestBody: jsonBody({ type: 'object', required: ['directoryPath'], properties: { directoryPath: { type: 'string' } } }),
          responses: { '200': { description: 'Directory caption results.' } },
        },
      },
      '/api/ai/gemma/export-zip': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Export images + paired .txt/.json caption sidecars as a .zip dataset',
          requestBody: jsonBody({ type: 'object', required: ['items'], properties: { items: { type: 'array', items: { type: 'object' } } } }),
          responses: { '200': { description: 'Dataset .zip archive.' } },
        },
      },
      '/api/ai/gemini/vision': {
        get: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Check Online Gemini Vision API readiness and available vision models',
          responses: { '200': { description: 'Configuration and model list.' } },
        },
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Stream multimodal chat, captioning, or dataset captioning using Online Gemini Vision',
          requestBody: jsonBody({ type: 'object', properties: { action: { type: 'string', enum: ['chat', 'caption', 'disk-caption'] }, userText: { type: 'string' } } }),
          responses: { '200': { description: 'NDJSON stream or JSON caption results.' } },
        },
      },
      '/api/ai/custom-llm': {
        post: {
          tags: ['AI Vision & Face Sort'],
          summary: 'Test or run completions against a custom OpenAI-compatible or Ollama LLM endpoint',
          requestBody: jsonBody({ type: 'object', properties: { action: { type: 'string', enum: ['test', 'chat'] }, provider: { type: 'string' }, baseUrl: { type: 'string' }, model: { type: 'string' } } }),
          responses: { '200': { description: 'Connection status or LLM completion reply.' } },
        },
      },

      // --- AI Generation & Workflows ---
      '/api/ai/gemini/image-gen': {
        get: {
          tags: ['AI Generation & Workflows'],
          summary: 'Inspect Online Gemini image generation readiness, models, famous aspect presets, and style presets',
          responses: { '200': { description: 'Configuration status, models, and style catalog.' } },
        },
        post: {
          tags: ['AI Generation & Workflows'],
          summary: 'Generate or edit images via Online Gemini with famous aspect presets, style stacking, and inpaint/outpaint support',
          requestBody: jsonBody({
            type: 'object',
            required: ['prompt'],
            properties: {
              model: { type: 'string' },
              mode: { type: 'string', enum: ['txt2img', 'img2img'], default: 'txt2img' },
              prompt: { type: 'string' },
              negativePrompt: { type: 'string' },
              styleIds: { type: 'array', items: { type: 'string' } },
              styleIntensity: { type: 'string', enum: ['subtle', 'balanced', 'bold'] },
              famousAspectPresetId: { type: 'string', enum: aspectEnum },
              aspectRatio: { type: 'string', enum: ['1:1', '3:4', '4:3', '9:16', '16:9'] },
              imageSize: { type: 'string', enum: ['1K', '2K', '4K'], default: '1K' },
              img2imgSubMode: { type: 'string', enum: ['inpaint', 'outpaint'] },
              initImageDataUrl: { type: 'string' },
              maskDataUrl: { type: 'string' },
            },
          }),
          responses: { '200': { description: 'Generated base64 image artifacts.' } },
        },
      },
      '/api/ai/local-image-gen': {
        post: {
          tags: ['AI Generation & Workflows'],
          summary: 'Proxy/test/discover/generate with SD WebUI (A1111/Forge), ComfyUI, OpenAI Images, or custom REST backends',
          requestBody: jsonBody({
            type: 'object',
            required: ['backend', 'baseUrl'],
            properties: {
              action: { type: 'string', enum: ['test', 'discover', 'generate'], default: 'generate' },
              backend: { type: 'string', enum: ['a1111', 'comfyui', 'openai-images', 'custom-rest'] },
              baseUrl: { type: 'string' },
              params: { type: 'object' },
            },
          }),
          responses: { '200': { description: 'Backend probe, discovered checkpoints/samplers/schedulers, or generated images.' } },
        },
      },
      '/api/ai/workflow': {
        get: {
          tags: ['AI Generation & Workflows'],
          summary: 'Inspect AI Gallery Workflow templates, consistency modes, and server execution limits',
          responses: { '200': { description: 'Workflow templates and consistency modes.' } },
        },
        post: {
          tags: ['AI Generation & Workflows'],
          summary: 'Plan or execute a multi-stage AI Gallery Workflow (e.g. 50-image character dataset or wardrobe edit batch)',
          requestBody: jsonBody({
            type: 'object',
            required: ['prompt'],
            properties: {
              action: { type: 'string', enum: ['plan', 'run'], default: 'plan' },
              prompt: { type: 'string' },
              consistencyMode: { type: 'string', enum: ['prompt-only', 'chain-first-output', 'reference-edit'] },
              referenceImageDataUrl: { type: 'string' },
              model: { type: 'string' },
              imageSize: { type: 'string', enum: ['1K', '2K', '4K'] },
              maxRunImages: { type: 'integer', minimum: 1, maximum: 24, default: 8 },
              responseType: { type: 'string', enum: ['json', 'zip'], default: 'json' },
            },
          }),
          responses: { '200': { description: 'Planned workflow stages/items, executed artifacts, or .zip archive.' } },
        },
      },
      '/api/ai/prompt-enhance': {
        get: {
          tags: ['AI Generation & Workflows'],
          summary: 'Check Prompt Architect readiness and actions',
          responses: { '200': { description: 'Prompt enhance status.' } },
        },
        post: {
          tags: ['AI Generation & Workflows'],
          summary: 'Upgrade a seed prompt, generate 3 variations, or compose an AI Edit work-order prompt with style stacking',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['expand', 'variations', 'img2img-brief'], default: 'expand' },
              prompt: { type: 'string' },
              negativePrompt: { type: 'string' },
              styleIds: { type: 'array', items: { type: 'string' } },
              intensity: { type: 'string', enum: ['subtle', 'balanced', 'bold'] },
              mode: { type: 'string', enum: ['txt2img', 'img2img'] },
              referenceImageDataUrl: { type: 'string' },
            },
          }),
          responses: { '200': { description: 'Enhanced prompt, negative prompt, matched styleIds, and variations.' } },
        },
      },
      '/api/ai/album-prompts': {
        post: {
          tags: ['AI Generation & Workflows'],
          summary: 'Generate per-image prompts across a directory or album of images using Online Gemini or Local Gemma',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              sourceDir: { type: 'string' },
              images: { type: 'array', items: { type: 'object' } },
              recursive: { type: 'boolean', default: true },
              limit: { type: 'integer', default: 100 },
              style: { type: 'string', default: 'detailed-gen' },
              engine: { type: 'string', enum: ['gemini', 'gemma', 'custom'], default: 'gemini' },
              model: { type: 'string' },
            },
          }),
          responses: { '200': { description: 'NDJSON stream of per-image prompts and final results.' } },
        },
      },

      // --- Auth & Profiles ---
      '/api/auth/register': {
        post: {
          tags: ['Auth & Profiles'],
          summary: 'Register a local SQLite account and issue a Bearer session token',
          responses: { '201': { description: 'Created user and session token.' } },
        },
      },
      '/api/auth/login': {
        post: {
          tags: ['Auth & Profiles'],
          summary: 'Sign in with local SQLite credentials and issue a Bearer session token',
          responses: { '200': { description: 'Authenticated user and session token.' } },
        },
      },
      '/api/auth/logout': {
        post: {
          tags: ['Auth & Profiles'],
          summary: 'Revoke the active Bearer session token',
          responses: { '200': { description: 'Session revoked.' } },
        },
      },
      '/api/auth/me': {
        get: {
          tags: ['Auth & Profiles'],
          summary: 'Verify the active Bearer token and return the current user profile summary',
          responses: { '200': { description: 'Current authenticated user or null.' } },
        },
      },
      '/api/profile/sync': {
        get: {
          tags: ['Auth & Profiles'],
          summary: 'Read saved profile settings, presets, and metadata for the signed-in user',
          responses: { '200': { description: 'Saved user profile payload.' } },
        },
        put: {
          tags: ['Auth & Profiles'],
          summary: 'Persist profile settings, presets, and metadata for the signed-in user',
          responses: { '200': { description: 'Updated user profile payload.' } },
        },
      },

      // --- Local Storage ---
      '/api/storage/state': {
        get: {
          tags: ['Local Storage'],
          summary: 'Read persisted SQLite workspace settings, gallery metadata, albums, and storage stats',
          responses: { '200': { description: 'Persisted workspace snapshot.' } },
        },
        put: {
          tags: ['Local Storage'],
          summary: 'Update one or more SQLite workspace setting keys',
          responses: { '200': { description: 'Updated setting state.' } },
        },
        post: {
          tags: ['Local Storage'],
          summary: 'Bulk update SQLite workspace setting keys',
          responses: { '200': { description: 'Updated setting state.' } },
        },
        delete: {
          tags: ['Local Storage'],
          summary: 'Delete a SQLite workspace setting key',
          responses: { '200': { description: 'Key deletion status.' } },
        },
      },
      '/api/storage/search': {
        get: {
          tags: ['Local Storage'],
          summary: 'Search persisted workspace albums, tagged media, and saved settings',
          responses: { '200': { description: 'Matching SQLite workspace records.' } },
        },
      },
      '/api/storage/backup': {
        get: {
          tags: ['Local Storage'],
          summary: 'Export workspace SQLite backup JSON (including Pixel Blast deck metadata) or ?format=stats cache metrics',
          responses: { '200': { description: 'Workspace JSON backup or storage statistics.' } },
        },
        post: {
          tags: ['Local Storage'],
          summary: 'Restore a previously exported workspace SQLite backup JSON payload',
          responses: { '200': { description: 'Restore summary.' } },
        },
      },
      '/api/storage/albums': {
        get: {
          tags: ['Local Storage'],
          summary: 'List all virtual workspace albums',
          responses: { '200': { description: 'Virtual albums list.' } },
        },
        post: {
          tags: ['Local Storage'],
          summary: 'Create a new virtual workspace album',
          responses: { '201': { description: 'Created virtual album.' } },
        },
      },
      '/api/storage/albums/[id]': {
        get: {
          tags: ['Local Storage'],
          summary: 'Retrieve a virtual album and its item metadata',
          responses: { '200': { description: 'Virtual album details.' } },
        },
        patch: {
          tags: ['Local Storage'],
          summary: 'Rename or update virtual album metadata',
          responses: { '200': { description: 'Updated virtual album.' } },
        },
        delete: {
          tags: ['Local Storage'],
          summary: 'Delete a virtual album and cascade-remove its item links',
          responses: { '200': { description: 'Deletion confirmation.' } },
        },
      },
      '/api/storage/albums/[id]/items': {
        get: {
          tags: ['Local Storage'],
          summary: 'List media items assigned to a virtual album',
          responses: { '200': { description: 'Album items list.' } },
        },
        post: {
          tags: ['Local Storage'],
          summary: 'Add media items to a virtual album',
          responses: { '200': { description: 'Updated album with added items.' } },
        },
        delete: {
          tags: ['Local Storage'],
          summary: 'Remove media items from a virtual album',
          responses: { '200': { description: 'Updated album after removals.' } },
        },
      },
      '/api/storage/gallery-meta': {
        get: {
          tags: ['Local Storage'],
          summary: 'Read starred/rating/tags gallery metadata entries',
          responses: { '200': { description: 'Gallery metadata map.' } },
        },
        put: {
          tags: ['Local Storage'],
          summary: 'Upsert gallery metadata entries into SQLite',
          responses: { '200': { description: 'Upserted entry count.' } },
        },
        delete: {
          tags: ['Local Storage'],
          summary: 'Delete a gallery metadata entry by metaKey',
          responses: { '200': { description: 'Deletion status.' } },
        },
      },
      '/api/storage/gallery-files': {
        get: {
          tags: ['Local Storage'],
          summary: 'Get local Gallery SQLite media-cache usage (file count and total bytes)',
          responses: { '200': { description: 'Gallery cache fileCount and totalBytes.' } },
        },
        post: {
          tags: ['Local Storage'],
          summary: 'Upload or persist local gallery folder media binaries into SQLite',
          responses: { '200': { description: 'Persisted file descriptors and URLs.' } },
        },
        delete: {
          tags: ['Local Storage'],
          summary: 'Clear persisted local gallery folder files from SQLite',
          responses: { '200': { description: 'Deleted row count.' } },
        },
      },
      '/api/storage/gallery-files/[id]': {
        get: {
          tags: ['Local Storage'],
          summary: 'Stream a persisted gallery folder file binary with Range support and sandboxed headers',
          responses: { '200': { description: 'File binary stream.' } },
        },
      },
      '/api/storage/duplicates': {
        post: {
          tags: ['Local Storage'],
          summary: 'Detect exact byte-identical (SHA-256) and perceptual near-duplicate gallery images with quality-aware Best Copy recommendations',
          requestBody: jsonBody({
            type: 'object',
            required: ['items'],
            properties: {
              scope: { type: 'string', default: 'local' },
              mode: { type: 'string', enum: ['smart', 'exact-content', 'perceptual', 'size', 'name'], default: 'smart' },
              sensitivity: { type: 'string', enum: ['strict', 'balanced', 'broad'], default: 'balanced' },
              keepStrategy: { type: 'string', enum: ['best-quality', 'highest-res', 'newest', 'oldest', 'largest', 'smallest'], default: 'best-quality' },
              items: { type: 'array', maxItems: 80, items: { type: 'object' } },
            },
          }),
          responses: { '200': { description: 'Duplicate groups, match badges, recommended keepers, and reclaimable bytes.' } },
        },
      },
      '/api/storage/studio-assets': {
        post: {
          tags: ['Local Storage'],
          summary: 'Persist uploaded files or image data URLs for Photo Editor, GIF Maker, or AI Gen in SQLite',
          responses: { '201': { description: 'Persisted studio asset descriptors and URLs.' } },
        },
        delete: {
          tags: ['Local Storage'],
          summary: 'Clear persisted studio assets for a specific creative studio scope from SQLite',
          responses: { '200': { description: 'Deleted row count.' } },
        },
      },
      '/api/storage/studio-assets/[id]': {
        get: {
          tags: ['Local Storage'],
          summary: 'Serve a persisted studio asset binary with sandboxed headers',
          responses: { '200': { description: 'Asset binary stream.' } },
        },
      },
      '/api/storage/pixel-blast-decks': {
        get: {
          tags: ['Local Storage'],
          summary: 'List saved Pixel Blast image decks',
          responses: { '200': { description: 'Pixel Blast decks list.' } },
        },
        post: {
          tags: ['Local Storage'],
          summary: 'Create a new Pixel Blast image deck',
          responses: { '201': { description: 'Created Pixel Blast deck.' } },
        },
        patch: {
          tags: ['Local Storage'],
          summary: 'Rename or reorder Pixel Blast image decks',
          responses: { '200': { description: 'Updated Pixel Blast decks.' } },
        },
        delete: {
          tags: ['Local Storage'],
          summary: 'Delete a Pixel Blast deck by id',
          responses: { '200': { description: 'Deletion confirmation and remaining decks.' } },
        },
      },
      '/api/storage/pixel-blast-cards': {
        get: {
          tags: ['Local Storage'],
          summary: 'List persisted Pixel Blast cards optionally filtered by deckId',
          responses: { '200': { description: 'Saved Pixel Blast card metadata.' } },
        },
        post: {
          tags: ['Local Storage'],
          summary: 'Upload or save Pixel Blast deck cards into SQLite',
          responses: { '200': { description: 'Saved Pixel Blast card metadata.' } },
        },
        patch: {
          tags: ['Local Storage'],
          summary: 'Reorder Pixel Blast cards or move a card between decks',
          responses: { '200': { description: 'Updated card order or deck assignment.' } },
        },
        delete: {
          tags: ['Local Storage'],
          summary: 'Delete a Pixel Blast card or clear cards in a deck',
          responses: { '200': { description: 'Deletion confirmation.' } },
        },
      },
      '/api/storage/pixel-blast-cards/[id]': {
        get: {
          tags: ['Local Storage'],
          summary: 'Serve persisted Pixel Blast card image bytes from SQLite',
          responses: { '200': { description: 'Binary image stream.' } },
        },
      },

      // --- Background Jobs ---
      '/api/jobs': {
        get: {
          tags: ['Background Jobs'],
          summary: 'List recent and active background worker jobs with current progress snapshots',
          responses: { '200': { description: 'Job queue snapshot list.' } },
        },
        post: {
          tags: ['Background Jobs'],
          summary: 'Enqueue an asynchronous background job (batch image process, gallery WebP ZIP export, or workspace task)',
          requestBody: jsonBody({
            type: 'object',
            required: ['kind', 'payload'],
            properties: {
              kind: { type: 'string', enum: ['batch-image-process', 'gallery-batch-export', 'workspace-task'] },
              title: { type: 'string' },
              payload: { type: 'object' },
            },
          }),
          responses: { '202': { description: 'Accepted job snapshot and SSE stream URL.' } },
        },
        delete: {
          tags: ['Background Jobs'],
          summary: 'Batch cancel all active jobs (?action=cancel-all) or clear finished jobs (?action=clear-terminal)',
          parameters: [
            { name: 'action', in: 'query', required: false, schema: { type: 'string', enum: ['cancel-all', 'clear-terminal'] } },
          ],
          responses: { '200': { description: 'Updated jobs list and queue statistics.' } },
        },
      },
      '/api/jobs/[id]': {
        get: {
          tags: ['Background Jobs'],
          summary: 'Fetch a background job snapshot or download its generated ZIP artifact (?download=1)',
          parameters: [
            { name: 'download', in: 'query', required: false, schema: { type: 'string', enum: ['1'] } },
          ],
          responses: { '200': { description: 'Job snapshot JSON or downloadable archive binary.' } },
        },
        delete: {
          tags: ['Background Jobs'],
          summary: 'Cancel a queued or running background job via AbortController',
          responses: { '200': { description: 'Updated cancelled job snapshot.' } },
        },
      },
      '/api/jobs/[id]/stream': {
        get: {
          tags: ['Background Jobs'],
          summary: 'Subscribe to Server-Sent Events (SSE) progress and completion updates for a job',
          responses: { '200': { description: 'text/event-stream emitting snapshot, progress, completed, failed, and cancelled events.' } },
        },
      },

      // --- Diagnostics & Telemetry ---
      '/api/diagnostics/crashes': {
        get: {
          tags: ['Diagnostics & Telemetry'],
          summary: 'List crash reports and diagnostics health summary',
          responses: { '200': { description: 'Diagnostics summary and filtered crash reports.' } },
        },
        post: {
          tags: ['Diagnostics & Telemetry'],
          summary: 'Submit or deduplicate a client or server crash report',
          responses: { '201': { description: 'Stored crash report entry.' } },
        },
        patch: {
          tags: ['Diagnostics & Telemetry'],
          summary: 'Update crash report resolution status (open, acknowledged, resolved)',
          responses: { '200': { description: 'Updated crash report entry.' } },
        },
        delete: {
          tags: ['Diagnostics & Telemetry'],
          summary: 'Clear stored crash reports from SQLite',
          responses: { '200': { description: 'Deleted crash count.' } },
        },
      },
      '/api/diagnostics/logs': {
        get: {
          tags: ['Diagnostics & Telemetry'],
          summary: 'Query structured diagnostic logs by level, source, or search term',
          responses: { '200': { description: 'Diagnostics summary and matching log entries.' } },
        },
        post: {
          tags: ['Diagnostics & Telemetry'],
          summary: 'Ingest a batch of structured client telemetry log events',
          responses: { '201': { description: 'Accepted event count.' } },
        },
        delete: {
          tags: ['Diagnostics & Telemetry'],
          summary: 'Clear stored diagnostic logs from SQLite',
          responses: { '200': { description: 'Deleted log count.' } },
        },
      },
      '/api/diagnostics/export': {
        get: {
          tags: ['Diagnostics & Telemetry'],
          summary: 'Download a redacted JSON diagnostics snapshot including runtime stats, crashes, and logs',
          responses: { '200': { description: 'Redacted diagnostics JSON attachment.' } },
        },
      },
    },
  };
}
