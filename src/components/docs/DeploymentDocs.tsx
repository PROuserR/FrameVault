'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Terminal,
  Copy,
  Check,
  Server,
  Box,
  Play,
  FileJson,
  Loader2,
  Sliders,
  ExternalLink,
  Layers,
  Keyboard,
  BookOpen,
  Search,
  X,
  Compass,
  Sparkles,
} from 'lucide-react';
import { COLOR_PRESETS, type ColorPresetId } from '@/utils/editor/imageFilterLogic';
import { fetchApiJson } from '@/utils/core/safeFetchJson';
import {
  USER_MANUAL_CATEGORIES,
  USER_MANUAL_PLAYBOOKS,
  filterUserManualChapters,
  type ManualCategory,
} from '@/utils/docs/userManualContent';

type DocsSectionTab = 'manual' | 'api';
type SnippetLang = 'curl' | 'typescript' | 'python';

function createValidGradientSamplePng(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 96, 96);
    grad.addColorStop(0, '#2563eb');
    grad.addColorStop(0.5, '#f59e0b');
    grad.addColorStop(1, '#ec4899');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 96, 96);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(48, 48, 22, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas.toDataURL('image/png');
}

const STUDIO_PARTITION_DOCS = [
  {
    partition: 'Web Scrapper',
    studio: '1 · Capture Studio',
    highlights:
      'Extracts full-res masters from webpages, Picazor galleries/detail pages (with HTML paste fallback), nested multi-gallery hubs, and 3-tier Instagram profiles, paired with Explorer Marquee box selection, data-saving preview toggle, and resumable Range 206 .ZIP / direct-folder saves.',
  },
  {
    partition: 'Gallery',
    studio: '2 · Gallery (Local Folder + Online SMB)',
    highlights:
      'Unified local folder and LAN SMB2/SMB3 media gallery with photos, video & audio playback (HTTP byte-range streaming), lazy poster & hover video previews, seek-bar frame thumbnails, fullscreen player with captions & picture adjustments, in-player GIF89a clip extraction, Grid/Masonry/List layouts, AI human-face filtering, saved SMB settings, mobile tap/swipe gestures, and one-click studio handoffs.',
  },
  {
    partition: 'Tools',
    studio: '3–6 · Photo Editor, GIF89a Motion, Face & ID Sort & AI Image Gen',
    highlights:
      'Unified Photo Editor (Rotate, Paint, Text, Stickers, 8-Handle Crop, 14-Slider Grading + AR Lenses, Original/Custom Resolution Format Converter), Client GIF89a + Video Frame Extractor, InsightFace/Gemini clustering, and Prompt-Only/Advanced AI Image Gen (Online Gemini, ComfyUI Zero-JSON, SD WebUI / Forge) with automatic per-model tuning and Brush/Rect Inpaint & Outpaint.',
  },
  {
    partition: 'Fun',
    studio: '0 · Pixel Blast Arcade',
    highlights:
      'Turn curated art or any Capture Studio, Gallery, SMB, or Working Tray photo into a smart aspect-matched code-rain block puzzle. Play Solo (Timed 60s / Relaxed) or race a 2-ply AI Rival (Easy / Medium / Hard) with Blast conservation, Mode & AI restart controls, SQLite decks, and full-size mode.',
  },
  {
    partition: 'Documentation',
    studio: '7 · User Manual & Docs',
    highlights:
      'Complete User Manual & best-practice workflows paired with Tech Stack & Rationale, interactive REST API sandbox (/api/health, /api/process, /api/convert, /api/storage/backup, /api/storage/search, /api/ai/gemini/image-gen), OpenAPI 3.1 schema, codebase export, and full keyboard shortcut reference.',
  },
  {
    partition: 'Settings',
    studio: '8 · Unified Settings & SQLite Backup',
    highlights:
      'Pinned at the bottom above the account footer — single consolidated hub for Appearance & Studio Themes (dark & light parity), AI Assistant/Image Gen engines, Batch Export Presets, Capture defaults, and SQLite Database Backup & Restore (live DB size/row stats, non-secret JSON export, atomic Merge/Replace restore).',
  },
];

const WORKSPACE_SHORTCUTS = [
  { keys: '⌘K / Ctrl+K', action: 'Command Palette + live SQLite global search (albums, tags, files)' },
  { keys: '1 – 8', action: 'Switch Studios (Capture → Gallery → Tools → Docs → Settings)' },
  { keys: '9', action: 'Jump straight to Gallery · Online SMB' },
  { keys: '0', action: 'Open Pixel Blast arcade & AI Rival race' },
  { keys: 'Drag Box', action: 'Marquee select anywhere around gallery grids' },
  { keys: 'Shift + Click', action: 'Select contiguous range in gallery' },
  { keys: 'Ctrl/⌘ + Click', action: 'Toggle individual image selection' },
  { keys: 'Ctrl/⌘ + A', action: 'Select all matching visible images' },
  { keys: 'Esc', action: 'Clear selection / exit fullscreen / close modal' },
];

const STUDIO_TOOL_SHORTCUTS = [
  { keys: 'K / X / U', action: 'Capture triage: Keep / Reject / Clear flag' },
  { keys: '1 – 5 / 0', action: 'Capture triage: Set 1–5★ rating / clear' },
  { keys: 'C', action: 'Capture triage: Compare 2–4 selected images' },
  { keys: 'Ctrl/⌘ + Z', action: 'Photo Editor: Undo' },
  { keys: 'Ctrl/⌘ + Shift + Z', action: 'Photo Editor: Redo (also Ctrl/⌘ + Y)' },
  { keys: 'Delete / Backspace', action: 'Photo Editor: Remove selected overlay' },
  { keys: 'Ctrl/⌘ + V', action: 'AI Edit: Paste reference photo from clipboard' },
  { keys: 'Space · I / O · [ / ]', action: 'GIF trimmer: Play · In/Out · Jump · ←/→ ±0.5s' },
  { keys: 'B · P · R · M', action: 'Pixel Blast: Blast · Pause · Restart/Setup · Sound' },
];

const LIGHTBOX_SHORTCUTS = [
  { keys: '← / →', action: 'Previous / next item' },
  { keys: '+ / -', action: 'Zoom in / out (photos)' },
  { keys: '0 / 1 / 2', action: 'Zoom 100% / 150% / 200% (photos)' },
  { keys: 'Space', action: 'Toggle slideshow (photos)' },
  { keys: 'R', action: 'Rotate item 90°' },
  { keys: 'F', action: 'Star / favorite item' },
  { keys: 'S', action: 'Toggle selection' },
  { keys: 'I', action: 'Toggle info, rating & tags panel' },
  { keys: 'H', action: 'Hide / show viewer UI chrome' },
  { keys: 'Esc', action: 'Close info / show UI / exit viewer' },
];

const VIDEO_PLAYER_SHORTCUTS = [
  { keys: 'Space / K', action: 'Play or pause video / audio' },
  { keys: 'J / L', action: 'Seek backward / forward 10 seconds' },
  { keys: '↑ / ↓', action: 'Volume up / down 5%' },
  { keys: '< / >', action: 'Playback speed down / up (0.25× – 3×)' },
  { keys: '0 – 9', action: 'Jump to 0% – 90% of timeline' },
  { keys: 'F', action: 'Toggle fullscreen (cinema fallback when blocked)' },
  { keys: ', / .', action: 'Step previous / next frame' },
  { keys: 'A', action: 'Cycle Fit / Crop Fill / Stretch' },
  { keys: 'C', action: 'Toggle loaded .srt / .vtt captions' },
  { keys: 'M', action: 'Mute / unmute audio' },
  { keys: 'P', action: 'Toggle Picture-in-Picture' },
  { keys: 'B', action: 'Add timestamp bookmark marker' },
];

const TECH_STACK_DOCS = [
  {
    layer: 'Framework, State & UI',
    stack: 'Next.js 16 · React 19 · TypeScript 7 · Tailwind CSS v4 · TanStack React',
    rationale:
      'App Router delivers both full-width studio views and co-located /api/* server routes in one repo. TanStack React Query v5, Table v9, and Virtual v3 power cached SQLite queries, sortable link/list tables, and smooth virtualized browsing across large libraries.',
  },
  {
    layer: 'Local Database & Search',
    stack: 'SQLite (node:sqlite) · Indexed Search · Atomic Backup/Restore',
    rationale:
      'Stores workspace settings, stars, ratings, tags, Pixel Blast decks/cards, and cross-folder Virtual Albums in data/framevault.sqlite with performance PRAGMAs, parameterized LIKE-escaped global search (⌘K), and transactional JSON backup/restore (secret-stripped, 5 MB cap).',
  },
  {
    layer: 'Client Media & GIF Engine',
    stack: 'HTML5 Video/Audio · Canvas 2D · Pure TS GIF89a Encoder',
    rationale:
      'Static photo viewing (no distracting transitions), poster extraction, hover/seek frame previews, printable Contact Sheet PNG export, Side-by-Side / Split Wipe compare, PNG snapshots, and in-player GIF89a encoding run 100% locally in the browser.',
  },
  {
    layer: 'LAN SMB & Streaming',
    stack: '@miguel-cagide/smb2 · HTTP Byte-Range Streaming',
    rationale:
      'Connects directly to NAS, Windows, Samba, and macOS shares over TCP port 445 while serving video/audio via Range 206 requests and single-file or folder .ZIP downloads with a Ready-to-Save fallback banner.',
  },
  {
    layer: 'Image & Capture Backend',
    stack: 'sharp · cheerio · got-scraping · playwright-core · jszip · @google/genai',
    rationale:
      'sharp handles high-speed server thumbnails and multi-format conversion (WebP/AVIF/PNG/JPEG/TIFF); cheerio, got-scraping, and playwright-core cover static and JS-rendered captures; jszip builds resumable archives; @google/genai powers optional cloud AI.',
  },
  {
    layer: 'Testing & Tooling',
    stack: 'Node Built-in Test Runner (node:test) · tsx · tsc --noEmit',
    rationale:
      'Pure logic modules (SQLite backup/search, compare, metadata, tools, video player state, GIF export planning, assistant guide, manual search) are tested directly in milliseconds via tsx with zero extra test-framework bloat.',
  },
];

/**
 * Documentation hub containing the interactive User Manual (explaining the app and how to get
 * the best quality/speed out of every studio) plus Setup, Architecture & Consumer REST API docs.
 */
export const DeploymentDocs: React.FC = () => {
  const [docsSection, setDocsSection] = useState<DocsSectionTab>('manual');
  const [manualCategory, setManualCategory] = useState<ManualCategory>('all');
  const [manualQuery, setManualQuery] = useState<string>('');

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [snippetLang, setSnippetLang] = useState<SnippetLang>('curl');

  // Live Consumer API Tester state
  const [selectedPreset, setSelectedPreset] = useState<ColorPresetId>('golden_hour');
  const [selectedFormat, setSelectedFormat] = useState<'webp' | 'png' | 'jpeg'>('webp');
  const [isTestingHealth, setIsTestingHealth] = useState(false);
  const [isTestingProcess, setIsTestingProcess] = useState(false);
  const [isTestingEndpoint, setIsTestingEndpoint] = useState<string | null>(null);
  const [apiTestResult, setApiTestResult] = useState<{
    endpoint: string;
    status: number;
    summary: string;
    jsonPreview: string;
    outputDataUri?: string;
    error?: string;
  } | null>(null);

  const visibleManualChapters = useMemo(
    () => filterUserManualChapters(manualCategory, manualQuery),
    [manualCategory, manualQuery]
  );

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleTestHealth = async () => {
    setIsTestingHealth(true);
    try {
      const parsed = await fetchApiJson('/api/health');
      setApiTestResult({
        endpoint: 'GET /api/health',
        status: parsed.status,
        summary: parsed.ok ? 'Service healthy & OpenAPI ready' : 'Health check failed',
        jsonPreview: JSON.stringify(parsed.data, null, 2),
        error: parsed.error || undefined,
      });
    } catch (err: any) {
      setApiTestResult({
        endpoint: 'GET /api/health',
        status: 500,
        summary: 'Network error',
        jsonPreview: '',
        error: err?.message || 'Request failed',
      });
    } finally {
      setIsTestingHealth(false);
    }
  };

  const handleTestProcess = async () => {
    setIsTestingProcess(true);
    try {
      const sampleDataUri = createValidGradientSamplePng();
      const parsed = await fetchApiJson('/api/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: sampleDataUri,
          preset: selectedPreset,
          resize: { mode: 'exact', width: 96, height: 96, lockAspect: false },
          format: selectedFormat,
          quality: 90,
          responseType: 'json',
        }),
      });
      const data = parsed.data || {};
      const redacted = { ...data };
      if (typeof redacted.imageBase64 === 'string') {
        redacted.imageBase64 = `<base64 ${redacted.imageBase64.length} chars>`;
      }
      if (typeof redacted.dataUri === 'string') {
        redacted.dataUri = `<dataUri ${redacted.dataUri.length} chars>`;
      }

      setApiTestResult({
        endpoint: 'POST /api/process',
        status: parsed.status,
        summary: parsed.ok
          ? `Processed ${data.width}×${data.height} ${String(data.format || '').toUpperCase()} (${data.sizeBytes} bytes)`
          : 'Processing failed',
        jsonPreview: JSON.stringify(redacted, null, 2),
        outputDataUri: typeof data.dataUri === 'string' ? data.dataUri : undefined,
        error: parsed.error || undefined,
      });
    } catch (err: any) {
      setApiTestResult({
        endpoint: 'POST /api/process',
        status: 500,
        summary: 'Request failed',
        jsonPreview: '',
        error: err?.message || 'Request failed',
      });
    } finally {
      setIsTestingProcess(false);
    }
  };

  const handleTestExtraEndpoint = async (kind: 'presets' | 'gif' | 'workflow') => {
    setIsTestingEndpoint(kind);
    try {
      if (kind === 'presets') {
        const parsed = await fetchApiJson('/api/presets?category=aspect');
        setApiTestResult({
          endpoint: 'GET /api/presets?category=aspect',
          status: parsed.status,
          summary: parsed.ok
            ? `Loaded ${parsed.data?.data?.presets?.length ?? 0} famous aspect presets`
            : 'Preset lookup failed',
          jsonPreview: JSON.stringify(parsed.data, null, 2),
          error: parsed.error || undefined,
        });
      } else if (kind === 'workflow') {
        const parsed = await fetchApiJson('/api/ai/workflow', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'plan',
            useLlm: false,
            prompt:
              'Generate 12 images about a blonde woman character: first 4 are illustration concepts, next 4 are front view portraits, and last 4 are street lifestyle scenes.',
          }),
        });
        setApiTestResult({
          endpoint: 'POST /api/ai/workflow (plan)',
          status: parsed.status,
          summary: parsed.ok
            ? `Planned ${parsed.data?.plan?.stages?.length ?? 0} stages · ${parsed.data?.summary?.total ?? 0} steps`
            : 'Workflow planning failed',
          jsonPreview: JSON.stringify(parsed.data?.plan || parsed.data, null, 2),
          error: parsed.error || undefined,
        });
      } else {
        const frame1 = createValidGradientSamplePng();
        const parsed = await fetchApiJson('/api/gif', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frames: [frame1, frame1],
            fps: 4,
            playbackOrder: 'boomerang',
            maxEdge: 120,
            captionText: 'FrameVault API',
            responseType: 'json',
          }),
        });
        const data = parsed.data || {};
        const redacted = { ...data };
        if (typeof redacted.imageBase64 === 'string') {
          redacted.imageBase64 = `<base64 ${redacted.imageBase64.length} chars>`;
        }
        if (typeof redacted.dataUri === 'string') {
          redacted.dataUri = `<dataUri ${redacted.dataUri.length} chars>`;
        }
        setApiTestResult({
          endpoint: 'POST /api/gif',
          status: parsed.status,
          summary: parsed.ok
            ? `Encoded ${data.width}×${data.height} GIF (${data.sequenceStepCount} steps, ${data.sizeBytes} bytes)`
            : 'GIF encoding failed',
          jsonPreview: JSON.stringify(redacted, null, 2),
          outputDataUri: typeof data.dataUri === 'string' ? data.dataUri : undefined,
          error: parsed.error || undefined,
        });
      }
    } catch (err: any) {
      setApiTestResult({
        endpoint: kind,
        status: 500,
        summary: 'Request failed',
        jsonPreview: '',
        error: err?.message || 'Request failed',
      });
    } finally {
      setIsTestingEndpoint(null);
    }
  };

  const processSnippet =
    snippetLang === 'curl'
      ? `curl -X POST http://localhost:3000/api/process \\
  -H "Content-Type: application/json" \\
  -d '{
    "imageUrl": "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=1600",
    "preset": "golden_hour",
    "resize": { "mode": "maxEdge", "maxEdge": 1280 },
    "format": "webp",
    "quality": 90
  }' --output graded_portrait.webp`
      : snippetLang === 'typescript'
        ? `const res = await fetch('http://localhost:3000/api/process', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    imageUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=1600',
    preset: 'golden_hour',
    resize: { mode: 'maxEdge', maxEdge: 1280 },
    format: 'webp',
    responseType: 'json',
  }),
});
const { dataUri, width, height } = await res.json();`
        : `import requests

resp = requests.post(
    "http://localhost:3000/api/process",
    json={
        "imageUrl": "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=1600",
        "preset": "golden_hour",
        "resize": {"mode": "maxEdge", "maxEdge": 1280},
        "format": "webp",
    },
    timeout=30,
)
resp.raise_for_status()
open("graded_portrait.webp", "wb").write(resp.content)`;

  const convertSnippet =
    snippetLang === 'curl'
      ? `curl -X POST http://localhost:3000/api/convert \\
  -H "Content-Type: application/json" \\
  -d '{
    "imageUrl": "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=1600",
    "targetFormat": "avif",
    "resolutionMode": "original",
    "quality": 90,
    "stripMetadata": true
  }' --output converted.avif`
      : snippetLang === 'typescript'
        ? `const res = await fetch('http://localhost:3000/api/convert', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    imageUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=1600',
    targetFormat: 'avif',
    resolutionMode: 'original',
    quality: 90,
    stripMetadata: true,
    responseType: 'json',
  }),
});
const { dataUri, width, height } = await res.json();`
        : `import requests

resp = requests.post(
    "http://localhost:3000/api/convert",
    json={
        "imageUrl": "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=1600",
        "targetFormat": "avif",
        "resolutionMode": "original",
        "quality": 90,
    },
    timeout=30,
)
open("converted.avif", "wb").write(resp.content)`;

  const imageGenSnippet =
    snippetLang === 'curl'
      ? `curl -X POST http://localhost:3000/api/ai/gemini/image-gen \\
  -H "Content-Type: application/json" \\
  -d '{
    "mode": "txt2img",
    "prompt": "Minimalist brutalist concrete gallery bathed in golden sunlight",
    "aspectRatio": "16:9",
    "imageSize": "2K"
  }'`
      : snippetLang === 'typescript'
        ? `const res = await fetch('http://localhost:3000/api/ai/gemini/image-gen', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    mode: 'txt2img',
    prompt: 'Minimalist brutalist concrete gallery bathed in golden sunlight',
    aspectRatio: '16:9',
    imageSize: '2K',
  }),
});
const { images } = await res.json();`
        : `import requests

gen = requests.post(
    "http://localhost:3000/api/ai/gemini/image-gen",
    json={
        "mode": "txt2img",
        "prompt": "Minimalist brutalist concrete gallery bathed in golden sunlight",
        "aspectRatio": "16:9",
        "imageSize": "2K",
    },
    timeout=60,
).json()`;

  const scrapeSnippet =
    snippetLang === 'curl'
      ? `curl -X POST http://localhost:3000/api/scrape \\
  -H "Content-Type: application/json" \\
  -d '{"url": "https://en.wikipedia.org/wiki/Yosemite_National_Park"}'`
      : snippetLang === 'typescript'
        ? `const res = await fetch('http://localhost:3000/api/scrape', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ url: 'https://en.wikipedia.org/wiki/Yosemite_National_Park' }),
});
const { images, stats } = await res.json();`
        : `import requests

data = requests.post(
    "http://localhost:3000/api/scrape",
    json={"url": "https://en.wikipedia.org/wiki/Yosemite_National_Park"},
    timeout=30,
).json()
print(len(data["images"]), "masters extracted")`;

  const faceFilterSnippet =
    snippetLang === 'curl'
      ? `curl -X POST http://localhost:3000/api/ai/human-face-filter \\
  -H "Content-Type: application/json" \\
  -d '{"images": [{"id": "img_1", "url": "https://example.com/portrait.jpg"}]}'`
      : snippetLang === 'typescript'
        ? `const res = await fetch('http://localhost:3000/api/ai/human-face-filter', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    images: [{ id: 'img_1', url: 'https://example.com/portrait.jpg' }],
  }),
});
const { results } = await res.json();`
        : `import requests

verdicts = requests.post(
    "http://localhost:3000/api/ai/human-face-filter",
    json={"images": [{"id": "img_1", "url": "https://example.com/portrait.jpg"}]},
    timeout=30,
).json()`;

  const archiveSnippet =
    snippetLang === 'curl'
      ? `curl -X POST http://localhost:3000/api/download-zip \\
  -H "Content-Type: application/json" \\
  -d '{"format": "zip", "images": [{"url": "https://example.com/photo.jpg", "filename": "photo.jpg"}]}' \\
  --output framevault_archive.zip`
      : snippetLang === 'typescript'
        ? `const res = await fetch('http://localhost:3000/api/download-zip', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    format: 'zip',
    images: [{ url: 'https://example.com/photo.jpg', filename: 'photo.jpg' }],
  }),
});
const blob = await res.blob();`
        : `import requests

archive = requests.post(
    "http://localhost:3000/api/download-zip",
    json={"format": "zip", "images": [{"url": "https://example.com/photo.jpg", "filename": "photo.jpg"}]},
    timeout=60,
)
open("framevault_archive.zip", "wb").write(archive.content)`;

  const gifSnippet =
    snippetLang === 'curl'
      ? `curl -X POST http://localhost:3000/api/gif \\
  -H "Content-Type: application/json" \\
  -d '{
    "frames": ["https://example.com/1.jpg", "https://example.com/2.jpg"],
    "fps": 6,
    "playbackOrder": "boomerang",
    "maxEdge": 480,
    "captionText": "Made with FrameVault"
  }' --output animation.gif`
      : snippetLang === 'typescript'
        ? `const res = await fetch('http://localhost:3000/api/gif', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    frames: ['https://example.com/1.jpg', 'https://example.com/2.jpg'],
    fps: 6,
    playbackOrder: 'boomerang',
    responseType: 'json',
  }),
});
const { dataUri, durationMs } = await res.json();`
        : `import requests

gif = requests.post(
    "http://localhost:3000/api/gif",
    json={"frames": ["https://example.com/1.jpg", "https://example.com/2.jpg"], "fps": 6, "playbackOrder": "boomerang"},
    timeout=60,
)
open("animation.gif", "wb").write(gif.content)`;

  const workflowSnippet =
    snippetLang === 'curl'
      ? `curl -X POST http://localhost:3000/api/ai/workflow \\
  -H "Content-Type: application/json" \\
  -d '{
    "action": "plan",
    "prompt": "Generate 50 images about a blonde woman: first 10 illustration concepts, next 10 front view, and so on."
  }'`
      : snippetLang === 'typescript'
        ? `const res = await fetch('http://localhost:3000/api/ai/workflow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    action: 'plan',
    prompt: 'Generate 50 images about a blonde woman: first 10 illustration concepts, next 10 front view, and so on.',
  }),
});
const { plan, items } = await res.json();`
        : `import requests

wf = requests.post(
    "http://localhost:3000/api/ai/workflow",
    json={"action": "plan", "prompt": "Generate 50 images about a blonde woman: first 10 illustration concepts, next 10 front view."},
    timeout=30,
).json()`;

  const tasksSnippet =
    snippetLang === 'curl'
      ? `curl -X POST http://localhost:3000/api/tasks/gallery \\
  -H "Content-Type: application/json" \\
  -d '{
    "action": "run",
    "linksText": "https://en.wikipedia.org/wiki/Yosemite_National_Park\\nhttps://example.com/gallery-2"
  }'`
      : snippetLang === 'typescript'
        ? `const res = await fetch('http://localhost:3000/api/tasks/gallery', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    action: 'run',
    linksText: 'https://en.wikipedia.org/wiki/Yosemite_National_Park\\nhttps://example.com/gallery-2',
  }),
});
const { tasks, mergedImages } = await res.json();`
        : `import requests

batch = requests.post(
    "http://localhost:3000/api/tasks/gallery",
    json={"action": "run", "linksText": "https://en.wikipedia.org/wiki/Yosemite_National_Park"},
    timeout=60,
).json()`;

  const presetsSnippet =
    snippetLang === 'curl'
      ? `curl http://localhost:3000/api/presets?category=aspect`
      : snippetLang === 'typescript'
        ? `const res = await fetch('http://localhost:3000/api/presets?category=aspect');
const { data } = await res.json();`
        : `import requests

presets = requests.get("http://localhost:3000/api/presets", params={"category": "aspect"}, timeout=15).json()`;

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* Documentation Header & Section Switcher */}
      <div className="fv-surface rounded-2xl border border-[#E2E2DF] dark:border-white/[0.08] p-4 sm:p-7 transition-colors space-y-5 min-w-0 max-w-full overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Documentation · User Manual · REST API &amp; Setup</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
              {docsSection === 'manual'
                ? 'FrameVault User Manual & Best Practices'
                : 'FrameVault Architecture, API & Self-Hosting'}
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-3xl leading-relaxed">
              {docsSection === 'manual'
                ? 'Learn how every FrameVault studio works together and pick up proven settings, model recipes, and shortcuts to get cleaner, faster results.'
                : 'Headless consumer REST endpoints, OpenAPI 3.1 schema, interactive API sandbox, and self-hosting commands.'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Documentation Sections"
            className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex p-1 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0 self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={docsSection === 'manual'}
              data-testid="docs-tab-user-manual"
              onClick={() => setDocsSection('manual')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                docsSection === 'manual'
                  ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              <Compass className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>User Manual</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={docsSection === 'api'}
              data-testid="docs-tab-api-setup"
              onClick={() => setDocsSection('api')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                docsSection === 'api'
                  ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              <Server className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Setup &amp; REST API</span>
            </button>
          </div>
        </div>

        {/* SECTION 1: USER MANUAL */}
        {docsSection === 'manual' && (
          <section
            aria-labelledby="user-manual-heading"
            data-testid="docs-user-manual-section"
            className="space-y-8 pt-2 border-t border-[#E2E2DF] dark:border-white/[0.08]"
          >
            {/* Filter & Search Toolbar */}
            <div className="space-y-3 pt-2">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-0.5">
                  <h2
                    id="user-manual-heading"
                    className="text-base font-display font-bold text-[#111113] dark:text-[#F4F4F6]"
                  >
                    User Manual
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Step-by-step explanations and recommended settings for all 9 studios
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={manualQuery}
                    onChange={(e) => setManualQuery(e.target.value)}
                    aria-label="Search User Manual"
                    placeholder="Search manual (e.g. Qwen, AI Edit)..."
                    className="w-full h-8 pl-8 pr-7 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {manualQuery && (
                    <button
                      type="button"
                      onClick={() => setManualQuery('')}
                      aria-label="Clear manual search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div
                role="tablist"
                aria-label="User Manual Categories"
                className="inline-flex flex-wrap p-0.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] max-w-full"
              >
                {USER_MANUAL_CATEGORIES.map((cat) => {
                  const active = manualCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`manual-cat-${cat.id}`}
                      onClick={() => setManualCategory(cat.id)}
                      className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Chapter Cards */}
            {visibleManualChapters.length > 0 ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {visibleManualChapters.map((chapter) => (
                  <article
                    key={chapter.id}
                    data-testid={`manual-chapter-${chapter.id}`}
                    className="p-4 sm:p-5 rounded-xl bg-[#F6F6F4]/70 dark:bg-[#09090B]/90 border border-[#E2E2DF] dark:border-white/[0.08] flex flex-col justify-between gap-4 min-w-0"
                  >
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-3 text-[11px] font-mono text-blue-600 dark:text-blue-400">
                          <span className="shrink-0 whitespace-nowrap">Chapter {chapter.order}</span>
                          <span className="text-zinc-500 dark:text-zinc-400 truncate min-w-0">
                            {chapter.subtitle}
                          </span>
                        </div>
                        <h3 className="text-base font-display font-bold text-[#111113] dark:text-[#F4F4F6] leading-snug">
                          {chapter.title}
                        </h3>
                        <p className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                          {chapter.summary}
                        </p>
                      </div>

                      <div className="text-xs text-zinc-600 dark:text-zinc-400 pl-3 border-l-2 border-blue-600/45 leading-relaxed">
                        <strong className="text-[#111113] dark:text-zinc-200 font-semibold">
                          When to use:{' '}
                        </strong>
                        {chapter.whenToUse}
                      </div>

                      <div className="space-y-2 pt-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          How to get the best results
                        </div>
                        <ul className="space-y-2">
                          {chapter.bestResultsTips.map((tip) => (
                            <li
                              key={tip.title}
                              className="p-2.5 rounded-lg bg-white dark:bg-[#141418] border border-[#E2E2DF]/90 dark:border-white/[0.07] space-y-0.5"
                            >
                              <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                                {tip.title}
                              </div>
                              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                                {tip.detail}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {chapter.recommendedSettings && (
                      <div className="pt-2.5 border-t border-[#E2E2DF] dark:border-white/[0.07] text-[11px] font-mono text-zinc-600 dark:text-zinc-300">
                        {chapter.recommendedSettings}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="py-10 px-4 rounded-xl border border-dashed border-[#E2E2DF] dark:border-white/[0.1] text-center space-y-2">
                <p className="text-sm text-zinc-600 dark:text-zinc-300">
                  No User Manual chapters match &ldquo;{manualQuery.trim()}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setManualQuery('');
                    setManualCategory('all');
                  }}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Show all chapters
                </button>
              </div>
            )}

            {/* Proven End-to-End Playbooks */}
            <div
              data-testid="docs-user-manual-playbooks"
              className="pt-4 border-t border-[#E2E2DF] dark:border-white/[0.08] space-y-4"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <div>
                  <h3 className="text-sm font-display font-bold text-[#111113] dark:text-[#F4F4F6]">
                    Recommended End-to-End Workflows
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Combine FrameVault studios cleanly for higher output quality with fewer clicks
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {USER_MANUAL_PLAYBOOKS.map((pb) => (
                  <div
                    key={pb.id}
                    className="p-4 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3 min-w-0"
                  >
                    <div className="space-y-1">
                      <h4 className="text-xs sm:text-[13px] font-bold text-[#111113] dark:text-[#F4F4F6]">
                        {pb.title}
                      </h4>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                        {pb.goal}
                      </p>
                    </div>
                    <ol className="space-y-1.5 text-[11px] text-zinc-700 dark:text-zinc-300 leading-relaxed list-decimal list-inside">
                      {pb.steps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Keyboard Shortcuts Reference inside Manual */}
            <div className="p-4 sm:p-5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6] flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Essential Keyboard &amp; Selection Shortcuts</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setDocsSection('api')}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Open REST API &amp; Self-Hosting →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-xs">
                {WORKSPACE_SHORTCUTS.map((sc) => (
                  <div
                    key={sc.keys}
                    className="flex items-center justify-between gap-2 py-1 border-b border-[#E2E2DF]/70 dark:border-white/[0.06]"
                  >
                    <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-mono text-[11px] text-[#111113] dark:text-zinc-100 shrink-0">
                      {sc.keys}
                    </kbd>
                    <span className="text-[11px] text-zinc-600 dark:text-zinc-400 text-right">
                      {sc.action}
                    </span>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Capture Triage, Photo Editor, AI Edit &amp; GIF Trimmer
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-xs">
                  {STUDIO_TOOL_SHORTCUTS.map((sc) => (
                    <div
                      key={sc.keys}
                      className="flex items-center justify-between gap-2 py-1 border-b border-[#E2E2DF]/70 dark:border-white/[0.06]"
                    >
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-mono text-[11px] text-[#111113] dark:text-zinc-100 shrink-0">
                        {sc.keys}
                      </kbd>
                      <span className="text-[11px] text-zinc-600 dark:text-zinc-400 text-right">
                        {sc.action}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="pt-2 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Gallery Lightbox Shortcuts (Photos)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-xs">
                  {LIGHTBOX_SHORTCUTS.map((sc) => (
                    <div
                      key={sc.keys}
                      className="flex items-center justify-between gap-2 py-1 border-b border-[#E2E2DF]/70 dark:border-white/[0.06]"
                    >
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-mono text-[11px] text-[#111113] dark:text-zinc-100 shrink-0">
                        {sc.keys}
                      </kbd>
                      <span className="text-[11px] text-zinc-600 dark:text-zinc-400 text-right">
                        {sc.action}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="pt-2 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Video &amp; Audio Player Shortcuts
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-xs">
                  {VIDEO_PLAYER_SHORTCUTS.map((sc) => (
                    <div
                      key={sc.keys}
                      className="flex items-center justify-between gap-2 py-1 border-b border-[#E2E2DF]/70 dark:border-white/[0.06]"
                    >
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-mono text-[11px] text-[#111113] dark:text-zinc-100 shrink-0">
                        {sc.keys}
                      </kbd>
                      <span className="text-[11px] text-zinc-600 dark:text-zinc-400 text-right">
                        {sc.action}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* SECTION 2: ARCHITECTURE, SETUP & CONSUMER REST API */}
        {docsSection === 'api' && (
          <section
            aria-label="Setup and REST API Documentation"
            data-testid="docs-api-setup-section"
            className="space-y-6 pt-2 border-t border-[#E2E2DF] dark:border-white/[0.08]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                OpenAPI 3.1 schema, consumer API sandbox, and headless Node.js / Python runtime setup.
              </div>
              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <a
                  href="/api/openapi.json"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-800 dark:text-zinc-100 hover:border-blue-500/60 transition-colors whitespace-nowrap"
                >
                  <FileJson className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>OpenAPI 3.1 JSON</span>
                  <ExternalLink className="w-3 h-3 opacity-60" />
                </a>
                <a
                  href="/api/export-full-project"
                  download="framevault_codebase.zip"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>Download Codebase (.ZIP)</span>
                </a>
              </div>
            </div>

            {/* Studio Partitions & Keyboard Shortcuts Overview */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 min-w-0">
              <div className="xl:col-span-8 p-4 sm:p-5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3 min-w-0">
                <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6] flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Partitioned Studio Architecture</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {STUDIO_PARTITION_DOCS.map((item) => (
                    <div
                      key={item.partition}
                      className="p-3 rounded-lg bg-white dark:bg-[#141418] border border-[#E2E2DF] dark:border-white/[0.08] space-y-1"
                    >
                      <div className="text-[11px] font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400 font-semibold">
                        {item.partition}
                      </div>
                      <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        {item.studio}
                      </div>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {item.highlights}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="xl:col-span-4 p-4 sm:p-5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3">
                <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6] flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Explorer &amp; Studio Shortcuts</span>
                </h3>
                <div className="space-y-2 text-xs">
                  {WORKSPACE_SHORTCUTS.map((sc) => (
                    <div
                      key={sc.keys}
                      className="flex items-center justify-between gap-2 py-1 border-b border-[#E2E2DF]/70 dark:border-white/[0.06] last:border-b-0"
                    >
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-mono text-[11px] text-[#111113] dark:text-zinc-100 shrink-0">
                        {sc.keys}
                      </kbd>
                      <span className="text-[11px] text-zinc-600 dark:text-zinc-400 text-right">
                        {sc.action}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="pt-2 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] space-y-2 text-xs">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Gallery Lightbox Shortcuts
                  </div>
                  {LIGHTBOX_SHORTCUTS.map((sc) => (
                    <div
                      key={sc.keys}
                      className="flex items-center justify-between gap-2 py-1 border-b border-[#E2E2DF]/70 dark:border-white/[0.06] last:border-b-0"
                    >
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-mono text-[11px] text-[#111113] dark:text-zinc-100 shrink-0">
                        {sc.keys}
                      </kbd>
                      <span className="text-[11px] text-zinc-600 dark:text-zinc-400 text-right">
                        {sc.action}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="pt-2 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] space-y-2 text-xs">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Media Player Shortcuts
                  </div>
                  {VIDEO_PLAYER_SHORTCUTS.map((sc) => (
                    <div
                      key={sc.keys}
                      className="flex items-center justify-between gap-2 py-1 border-b border-[#E2E2DF]/70 dark:border-white/[0.06] last:border-b-0"
                    >
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-mono text-[11px] text-[#111113] dark:text-zinc-100 shrink-0">
                        {sc.keys}
                      </kbd>
                      <span className="text-[11px] text-zinc-600 dark:text-zinc-400 text-right">
                        {sc.action}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Tech Stack & Rationale */}
            <div
              data-testid="docs-tech-stack-section"
              className="p-4 sm:p-5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3 min-w-0"
            >
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6] flex items-center gap-2">
                  <Box className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Tech Stack &amp; Architecture Rationale</span>
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Core packages verified against <code className="font-mono">package.json</code> and why each layer was chosen for local-first speed and reliability.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {TECH_STACK_DOCS.map((item) => (
                  <div
                    key={item.layer}
                    className="p-3.5 rounded-lg bg-white dark:bg-[#141418] border border-[#E2E2DF] dark:border-white/[0.08] space-y-1.5 min-w-0"
                  >
                    <div className="text-[11px] font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400 font-semibold">
                      {item.layer}
                    </div>
                    <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] break-words">
                      {item.stack}
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {item.rationale}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Consumer API Sandbox */}
            <div className="p-4 sm:p-5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6] flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Interactive Consumer API Sandbox</span>
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Verify live JSON responses from <code className="font-mono">GET /api/health</code> and <code className="font-mono">POST /api/process</code> directly against this server.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Color preset for API process test"
                    value={selectedPreset}
                    onChange={(e) => setSelectedPreset(e.target.value as ColorPresetId)}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-zinc-800 dark:text-zinc-100"
                  >
                    {COLOR_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        Preset: {p.label}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Output format for API process test"
                    value={selectedFormat}
                    onChange={(e) => setSelectedFormat(e.target.value as 'webp' | 'png' | 'jpeg')}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-zinc-800 dark:text-zinc-100"
                  >
                    <option value="webp">Format: WebP</option>
                    <option value="png">Format: PNG</option>
                    <option value="jpeg">Format: JPEG</option>
                  </select>

                  <button
                    type="button"
                    onClick={handleTestHealth}
                    disabled={isTestingHealth}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-zinc-800 dark:text-zinc-100 hover:border-blue-500/60 disabled:opacity-50 cursor-pointer"
                  >
                    {isTestingHealth ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 text-emerald-600" />}
                    <span>Test /api/health</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTestExtraEndpoint('presets')}
                    disabled={isTestingEndpoint !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-zinc-800 dark:text-zinc-100 hover:border-blue-500/60 disabled:opacity-50 cursor-pointer"
                  >
                    {isTestingEndpoint === 'presets' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 text-blue-500" />}
                    <span>Test /api/presets</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTestExtraEndpoint('workflow')}
                    disabled={isTestingEndpoint !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-zinc-800 dark:text-zinc-100 hover:border-blue-500/60 disabled:opacity-50 cursor-pointer"
                  >
                    {isTestingEndpoint === 'workflow' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 text-violet-500" />}
                    <span>Test /api/ai/workflow</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTestExtraEndpoint('gif')}
                    disabled={isTestingEndpoint !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-zinc-800 dark:text-zinc-100 hover:border-blue-500/60 disabled:opacity-50 cursor-pointer"
                  >
                    {isTestingEndpoint === 'gif' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 text-amber-500" />}
                    <span>Test /api/gif</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestProcess}
                    disabled={isTestingProcess}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
                  >
                    {isTestingProcess ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    <span>Run /api/process Sample</span>
                  </button>
                </div>
              </div>

              {apiTestResult && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-[#E2E2DF] dark:border-white/[0.08]">
                  <div className={apiTestResult.outputDataUri ? 'lg:col-span-9 space-y-2' : 'lg:col-span-12 space-y-2'}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#111113] dark:text-zinc-100">
                        {apiTestResult.endpoint} → HTTP {apiTestResult.status}
                      </span>
                      <span className={apiTestResult.error ? 'text-rose-600 dark:text-rose-400 font-medium' : 'text-emerald-600 dark:text-emerald-400 font-medium'}>
                        {apiTestResult.error || apiTestResult.summary}
                      </span>
                    </div>
                    {apiTestResult.jsonPreview && (
                      <pre className="bg-[#09090B] border border-white/[0.08] text-zinc-200 p-3 rounded-lg font-mono text-[11px] max-h-52 overflow-auto">
                        {apiTestResult.jsonPreview}
                      </pre>
                    )}
                  </div>

                  {apiTestResult.outputDataUri && (
                    <div className="lg:col-span-3 flex flex-col items-center justify-center p-3 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]">
                      <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                        Processed Output Preview
                      </span>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={apiTestResult.outputDataUri}
                        alt="API process sample output"
                        className="w-24 h-24 rounded-md object-contain border border-[#E2E2DF] dark:border-white/[0.08]"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* REST API Consumer Snippets */}
            <div className="pt-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <h3 className="text-base font-display font-bold text-[#111113] dark:text-[#F4F4F6]">
                  REST API Consumer Integration
                </h3>
                <div className="inline-flex rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] p-0.5 bg-[#EEEEEC] dark:bg-[#09090B]">
                  {(['curl', 'typescript', 'python'] as SnippetLang[]).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setSnippetLang(lang)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md capitalize cursor-pointer transition-colors ${
                        snippetLang === lang
                          ? 'bg-blue-600 text-white'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {lang === 'curl' ? 'cURL' : lang === 'typescript' ? 'TypeScript' : 'Python'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
                {[
                  {
                    id: 'api-process',
                    method: 'POST',
                    path: '/api/process',
                    desc: 'Stateless image crop, resize, studio preset / 14-slider color grading, format conversion (JPEG/PNG/WebP/AVIF), and optional AI face metadata.',
                    code: processSnippet,
                  },
                  {
                    id: 'api-convert',
                    method: 'POST',
                    path: '/api/convert',
                    desc: 'Converts images across PNG, JPEG, WebP, AVIF, TIFF, ICO, BMP, and GIF while keeping original resolution or applying custom dimensions.',
                    code: convertSnippet,
                  },
                  {
                    id: 'api-image-gen',
                    method: 'POST',
                    path: '/api/ai/gemini/image-gen',
                    desc: 'Server-side Gemini Text to Image, AI Edit, Brush/Rect Inpaint, and Outpaint synthesis with 1K/2K/4K resolution control.',
                    code: imageGenSnippet,
                  },
                  {
                    id: 'api-scrape',
                    method: 'POST',
                    path: '/api/scrape',
                    desc: 'Extracts full-resolution master URLs from webpages, Picazor galleries, Instagram profiles, HTML uploads, or Harvester JSON manifests.',
                    code: scrapeSnippet,
                  },
                  {
                    id: 'api-face',
                    method: 'POST',
                    path: '/api/ai/human-face-filter',
                    desc: 'Evaluates up to 12 images via Gemini multimodal vision to retain human portraits and exclude landscapes/icons.',
                    code: faceFilterSnippet,
                  },
                  {
                    id: 'api-zip',
                    method: 'POST',
                    path: '/api/download-zip',
                    desc: 'Builds compressed .zip archives cleanly (supports NDJSON progress streaming and GET Range 206 resume).',
                    code: archiveSnippet,
                  },
                  {
                    id: 'api-gif',
                    method: 'POST',
                    path: '/api/gif',
                    desc: 'Creates animated GIF89a sequences from frame URLs/uploads with boomerang ordering, crossfades, and captions.',
                    code: gifSnippet,
                  },
                  {
                    id: 'api-workflow',
                    method: 'POST',
                    path: '/api/ai/workflow',
                    desc: 'Plans and executes multi-stage AI Gallery Workflows (e.g. 50-image character datasets or reference-consistent edits).',
                    code: workflowSnippet,
                  },
                  {
                    id: 'api-tasks',
                    method: 'POST',
                    path: '/api/tasks/gallery',
                    desc: 'Parses multi-line URL lists into sequential Gallery Tasks and extracts full-resolution masters from each.',
                    code: tasksSnippet,
                  },
                  {
                    id: 'api-presets',
                    method: 'GET',
                    path: '/api/presets',
                    desc: 'Returns famous aspect presets (Instagram, iPhone Wallpaper), color presets, studio themes, AI styles, and workflow templates.',
                    code: presetsSnippet,
                  },
                ].map((item) => (
                  <div key={item.id} className="space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-mono font-semibold text-zinc-950 dark:text-zinc-100">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                          {item.method}
                        </span>
                        <span>{item.path}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(item.code, item.id)}
                        className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded cursor-pointer"
                        aria-label={`Copy ${item.path} example`}
                      >
                        {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <p className="text-zinc-600 dark:text-zinc-400">{item.desc}</p>
                    <pre className="bg-[#09090B] border border-white/[0.08] text-zinc-200 p-3 rounded-lg font-mono text-[11px] overflow-x-auto">
                      {item.code}
                    </pre>
                  </div>
                ))}
              </div>
            </div>

            {/* Local Development & Production Steps */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-[#E2E2DF] dark:border-white/[0.08] min-w-0">
              <div className="space-y-3 min-w-0">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-blue-600 dark:text-blue-500" />
                    <span>1. Local Development (Bun + Node.js 22+)</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        'bun install\nbun run setup:python\nbun run dev',
                        'dev'
                      )
                    }
                    className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    title="Copy commands"
                    aria-label="Copy local development commands"
                  >
                    {copiedId === 'dev' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Install dependencies with Bun, optionally bootstrap the offline Python AI worker, and start Next.js 16 on port 3000:
                </p>
                <div className="bg-[#09090B] border border-white/[0.08] text-zinc-100 p-3.5 rounded-lg font-mono text-xs leading-relaxed overflow-x-auto">
                  <code>
                    bun install<br />
                    bun run setup:python<br />
                    bun run dev<br />
                    # Open http://localhost:3000
                  </code>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
                    <Box className="w-4 h-4 text-blue-600 dark:text-blue-500" />
                    <span>2. Test, Type-Check &amp; Production Build</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        'bun run test\nbun run lint\nbun run build\nbun run start',
                        'prod'
                      )
                    }
                    className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    title="Copy commands"
                    aria-label="Copy test and production commands"
                  >
                    {copiedId === 'prod' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Run the unit test suite, verify TypeScript types, build Next.js production bundles, and launch the server:
                </p>
                <div className="bg-[#09090B] border border-white/[0.08] text-zinc-100 p-3.5 rounded-lg font-mono text-xs leading-relaxed overflow-x-auto">
                  <code>
                    bun run test &amp;&amp; bun run lint<br />
                    bun run build<br />
                    bun run start
                  </code>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
