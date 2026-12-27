/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ManualCategory = 'all' | 'getting-started' | 'studios' | 'best-practices';

export interface ManualStepTip {
  title: string;
  detail: string;
}

export interface UserManualChapter {
  id: string;
  order: string;
  category: Exclude<ManualCategory, 'all'>;
  title: string;
  subtitle: string;
  summary: string;
  whenToUse: string;
  bestResultsTips: ManualStepTip[];
  recommendedSettings?: string;
}

export interface UserManualPlaybook {
  id: string;
  title: string;
  goal: string;
  steps: string[];
}

export const USER_MANUAL_CATEGORIES: ReadonlyArray<{
  id: ManualCategory;
  label: string;
}> = [
  { id: 'all', label: 'All Chapters' },
  { id: 'getting-started', label: 'Getting Started' },
  { id: 'studios', label: 'Studio Guides' },
  { id: 'best-practices', label: 'Getting the Best Results' },
];

export const USER_MANUAL_CHAPTERS: ReadonlyArray<UserManualChapter> = [
  {
    id: 'workspace-flow',
    order: '01',
    category: 'getting-started',
    title: 'How FrameVault Works & Workspace Navigation',
    subtitle: 'Web Scrapper · Gallery · Tools · Fun · Documentation · Settings',
    summary:
      'FrameVault opens directly into Capture Studio with full-width workspace pages across every studio — Capture, unified Local/SMB Gallery, creative Tools, Pixel Blast arcade, User Manual & Docs, and Settings pinned at the bottom above the account footer.',
    whenToUse:
      'Use number keys 1–8 to switch studios instantly (2 opens Gallery, 8 opens Settings, 9 jumps straight to Online SMB inside Gallery, and 0 opens Pixel Blast), or press Cmd/Ctrl+K to open the Command Palette and live-search SQLite Virtual Albums, tags, and saved files from anywhere.',
    bestResultsTips: [
      {
        title: 'Live Global Search & SQLite Backup / Restore',
        detail:
          'Press Cmd/Ctrl+K to search studios, Virtual Albums, tags, and saved files across folders directly from SQLite. Under Settings (key 8) → Storage & Maintenance, inspect live DB size/counts, export non-secret JSON backups, or restore in Merge / Replace mode.',
      },
      {
        title: 'Fast Cached Data with TanStack Query, Table & Virtual',
        detail:
          'Workspace state, gallery SQLite caches, sortable link/list tables, and large Virtual Album strips run on TanStack React Query, Table v9, and Virtual so switching tabs, sorting hundreds of rows, and scrolling big libraries stay instant and smooth.',
      },
      {
        title: 'Move selections effortlessly with + Tray',
        detail:
          'Stage favorite images in the floating Staging Tray from Capture Studio or Gallery, then dispatch them together into Photo Editor, GIF89a Motion, Batch AI Edit, or Pixel Blast.',
      },
      {
        title: 'Select groups like a desktop file manager',
        detail:
          'Click and drag anywhere around a grid to Marquee-select multiple thumbnails, hold Shift to select a range, or Ctrl/Cmd+Click to toggle individual picks. Capture Studio also supports K/X/U triage, 1–5 star ratings, and C to compare 2–4 shots.',
      },
      {
        title: 'Static media feel & touch-native mobile gestures',
        detail:
          'Photos stay static with zero distracting fade or zoom snap-back animations (subtle loading bars appear only while loading folders or files). On phones and tablets, tap once to toggle viewer chrome, swipe left/right to browse, and swipe down to return cleanly to the grid.',
      },
    ],
  },
  {
    id: 'capture-studio',
    order: '02',
    category: 'studios',
    title: 'Capture Studio: Fast Extraction & Data-Saving Mode',
    subtitle: 'Full-resolution masters · Bandwidth saver · Resumable .ZIP',
    summary:
      'Pull full-resolution source masters from webpages, nested gallery hubs, Picazor galleries, Instagram profiles, or pasted HTML manifests.',
    whenToUse:
      'Start here whenever you need clean highest-resolution originals from a gallery URL without manually opening dozens of pages.',
    bestResultsTips: [
      {
        title: 'Turn off Preview Images to save bandwidth',
        detail:
          'Disable the "Preview Images" toggle when extracting on metered connections or very large hubs — FrameVault still counts, inspects filenames/URLs, and exports ZIPs or folder saves without fetching preview thumbnails.',
      },
      {
        title: 'Paste raw HTML for authenticated pages',
        detail:
          'If a gallery requires an active login session in your own browser, copy the page HTML source and paste it into the HTML tab so FrameVault resolves the master image links offline.',
      },
      {
        title: 'Save directly to a local folder or resumable ZIP',
        detail:
          'On Chromium browsers, export directly into a local directory or generate a compressed .ZIP with Range 206 resume support for reliable large downloads.',
      },
    ],
    recommendedSettings: 'Large hubs: toggle Preview Images OFF · Export via Folder Save or .ZIP',
  },
  {
    id: 'folder-gallery',
    order: '03',
    category: 'studios',
    title: 'Folder Gallery: Unified Local Media & Video Previews',
    subtitle: 'Local folders · Nested browsing · Poster & hover previews',
    summary:
      'Inside the unified Gallery section (key 2), browse local folders and nested subfolders instantaneously with photos, videos, audio tracks, Grid/Masonry/List layouts, and AI human-portrait filtering.',
    whenToUse:
      'Open Local Folder inside Gallery whenever your photos, videos, or audio already live on disk and you want to cull, preview clips, and route assets to another studio without copying files.',
    bestResultsTips: [
      {
        title: 'See what every video is about without opening it',
        detail:
          'Video cards lazily extract a crisp poster frame (skipping blank intro frames) and show duration and resolution badges. On desktop, hover any video card for muted auto-play with a bottom scrub rail.',
      },
      {
        title: 'Switch Grid, Masonry & List for mixed media libraries',
        detail:
          'Use Grid when comparing crops at uniform height, Masonry for mixed wide landscapes and vertical portraits, or List view to scan filenames, resolutions, durations, and subfolder paths.',
      },
      {
        title: 'Virtual Albums, Smart Filters, Duplicates & Bulk Rename',
        detail:
          'Group items across folders into SQLite-backed Virtual Albums, filter by date, file size, or multiple tags at once, detect duplicate files, and preview collision-safe Bulk Rename plans from the gallery toolbar.',
      },
      {
        title: 'Side-by-Side Compare & Contact Sheet Export',
        detail:
          'Compare photos Side-by-Side or with an interactive Split Wipe divider, and export printable Contact Sheet PNGs using Dark, Paper, or White canvas themes.',
      },
      {
        title: 'Inspect at 100% with fast lightbox shortcuts',
        detail:
          'Open any item in the viewer and use ←/→ to step, +/- or 0/1/2 to zoom (100%/150%/200%), R to rotate, F to star, S to select, I for info/tags, H to hide UI chrome, and Space for photo slideshows.',
      },
    ],
    recommendedSettings:
      'Lightbox: ←/→ step · +/- or 0/1/2 zoom · R rotate · F star · S select · I info · H hide UI',
  },
  {
    id: 'smb-online-gallery',
    order: '03b',
    category: 'studios',
    title: 'Online SMB Inside Gallery: LAN, NAS & Video Streaming',
    subtitle: 'SMB2/SMB3 discovery · Saved settings · HTTP byte-range streaming',
    summary:
      'Switch to Online SMB inside the unified Gallery section (or press key 9) to discover Synology NAS, Windows, Samba, and macOS shares over your LAN, browse nested folders, and stream photos, videos, and audio live.',
    whenToUse:
      'Use Online SMB whenever high-resolution photo archives or video libraries live on another computer or studio NAS on your local network.',
    bestResultsTips: [
      {
        title: 'Probe shares automatically with Find Shares',
        detail:
          'Select any discovered device on TCP port 445 or mDNS and click Find Shares to inspect readable media shares before mounting.',
      },
      {
        title: 'Reconnect quickly with remembered connection settings',
        detail:
          'FrameVault remembers your last SMB host, share, folder path, and preferences across reloads — passwords are never written to browser storage or URLs.',
      },
      {
        title: 'Download single files or entire folders as .ZIP',
        detail:
          'Click the download button on any card, list row, lightbox view, or folder to save files straight to your device. If your browser blocks an automatic download, use the Ready-to-Save banner to save manually.',
      },
    ],
    recommendedSettings: 'Port 445 (SMB2/SMB3) · Nested subfolders & .ZIP downloads · Passwords kept volatile',
  },
  {
    id: 'video-player-and-gif',
    order: '03c',
    category: 'studios',
    title: 'Full-Featured Video Player & In-Player GIF Extractor',
    subtitle: 'Fullscreen · Speed & A-B loop · Captions · GIF89a clip export',
    summary:
      'Turn the Gallery viewer into a full media player for local and SMB videos and audio, complete with native fullscreen (plus cinema fallback), picture adjustments, captions, frame stepping, and one-click GIF clip export.',
    whenToUse:
      'Open any video or audio file inside Gallery to review footage frame-by-frame, load subtitles, capture sharp PNG snapshots, or turn a short highlight directly into a shareable GIF.',
    bestResultsTips: [
      {
        title: 'Use fullscreen, cinema fallback & auto-hiding controls',
        detail:
          'Press F or double-click the video to enter fullscreen; if a browser or embed blocks native fullscreen, FrameVault seamlessly switches to edge-to-edge cinema mode. Press Escape to exit cleanly.',
      },
      {
        title: 'Dial in playback speed, fit, A-B loop & picture controls',
        detail:
          'Open the Settings gear in the player bar to pick 0.25×–3× speed, cycle Fit / Crop Fill / Stretch (key A), set an A-B loop range, adjust live Brightness/Contrast/Saturation, or Flip H without affecting subtitle readability.',
      },
      {
        title: 'Load .srt / .vtt captions & scrub with frame previews',
        detail:
          'Attach local .srt or .vtt subtitle files and toggle them with C (captions stay un-flipped even if the video is mirrored). Hover anywhere along the seek bar to preview live frame thumbnails and click the timecode to toggle remaining time.',
      },
      {
        title: 'Extract crisp GIF89a clips straight from the player',
        detail:
          'Click the GIF button inside the video toolbar to trim a highlight (automatically pre-filled from your active A-B loop, or a smart 3-second window), pick FPS, width, speed, and Loop or Ping-Pong order, respect your live color/flip tweaks, preview instantly, and download.',
      },
      {
        title: 'Step frame-by-frame & save PNG snapshots',
        detail:
          'Pause and tap , or . (or the prev/next frame buttons) to inspect motion precisely, then click Snapshot to download the exact rendered frame as a PNG.',
      },
    ],
    recommendedSettings:
      'Shortcuts: Space/K play · J/L ±10s · F fullscreen · ,/. frame step · C captions · A fit · M mute · P PiP · B bookmark',
  },
  {
    id: 'photo-editor',
    order: '04',
    category: 'studios',
    title: 'Photo Editor & Pixel-Exact Converter',
    subtitle: '14-slider grading · 8-handle crop · Multi-format export',
    summary:
      'Color grade, crop precisely, annotate with brushes/text/stickers, and batch-convert across PNG, JPEG, WebP, AVIF, TIFF, ICO, and BMP.',
    whenToUse:
      'Use Photo Editor for deterministic, pixel-accurate framing and color grading prior to publishing or feeding clean references into AI Edit.',
    bestResultsTips: [
      {
        title: 'Keep Original Resolution when converting formats',
        detail:
          'Choose Original Resolution in the converter when migrating PNG/TIFF masters to WebP or AVIF so you shrink file size without accidental resampling.',
      },
      {
        title: 'Combine subtle Contrast + Clarity before AI Edit',
        detail:
          'Giving AI Edit a balanced, cleanly cropped reference photo yields significantly sharper structure and fewer lighting hallucinations.',
      },
      {
        title: 'Save favorite looks as presets',
        detail:
          'Dial in exposure, warmth, shadows, and vibrance across your 14 sliders, then apply presets consistently across a shoot.',
      },
    ],
    recommendedSettings: 'Web publishing: WebP or AVIF at 88–92% quality · Original pixels kept',
  },
  {
    id: 'gif-motion',
    order: '05',
    category: 'studios',
    title: 'GIF89a Motion & Video Frame Extractor',
    subtitle: 'Video clips · Frame bursts · Ping-pong loops',
    summary:
      'Extract crisp PNG frames from video clips or assemble multi-frame image bursts into smooth, looping GIF89a animations — or click the quick GIF button directly inside the Gallery video player.',
    whenToUse:
      'Turn short video snippets, before/after edits, or camera bursts into lightweight shareable loops. For one-click trimming straight from a playing clip, use the in-player GIF button in Gallery.',
    bestResultsTips: [
      {
        title: 'Use 12–15 FPS and 480–720px width for crisp motion',
        detail:
          'GIF palettes hold far cleaner gradients when width stays balanced rather than pushing 1080p at high frame rates.',
      },
      {
        title: 'Enable Ping-Pong Reverse for seamless cinemagraphs',
        detail:
          'Forward-then-backward playback removes jarring loop cuts on portraits, foliage, or AI variation sequences.',
      },
      {
        title: 'Quick tip: export straight from the video player',
        detail:
          'When already watching a video in Gallery, set an A-B Loop if desired and click GIF in the player bar to skip manual frame uploads.',
      },
    ],
  },
  {
    id: 'face-id-sort',
    order: '06',
    category: 'studios',
    title: 'Face & ID Sort: Offline Identity Clustering',
    subtitle: 'Local Python worker · Cluster merge · Folder export',
    summary:
      'Group photos by person automatically, merge look-alike clusters with a click, and export organized per-identity folders.',
    whenToUse:
      'Ideal after shoots, events, or multi-model captures when you need every shot of a specific person gathered neatly together.',
    bestResultsTips: [
      {
        title: 'Start with clear front-facing anchor frames',
        detail:
          'Include a few sharp, evenly lit portraits in your batch — embedding clustering anchors side profiles much more reliably when a frontal frame exists.',
      },
      {
        title: 'Inspect and merge edge clusters',
        detail:
          'Dramatic sunglasses or harsh shadow shoots sometimes split into two clusters; select both and merge them before exporting folders.',
      },
    ],
  },
  {
    id: 'ai-image-gen',
    order: '07',
    category: 'studios',
    title: 'AI Image Gen & AI Edit: Simple Mode, Advanced & Auto-Tuning',
    subtitle: 'Prompt-only default · Model auto-tuning · Local & Cloud',
    summary:
      'Create from scratch (Text to Image) or transform existing photos (AI Edit) using Online Gemini or local ComfyUI / SD WebUI / Forge.',
    whenToUse:
      'Stay in Prompt Only mode for quick everyday generation and AI edits; open Advanced Features & Options whenever you want Prompt Styles, Batch Queue, Inpaint Mask, Outpaint, or manual Steps/CFG control.',
    bestResultsTips: [
      {
        title: 'Let Auto-Tuning pick Steps & CFG per model',
        detail:
          'Selecting a checkpoint automatically loads its optimal parameters — for example, Qwen Image 2.1 Turbo auto-sets 8 steps, CFG 2.0, euler sampler, and simple scheduler; Flux Schnell uses 4 steps; standard Qwen 2.1 uses 24 steps at CFG 4.0.',
      },
      {
        title: 'Keep AI Edit instructions direct and specific',
        detail:
          'State exactly what should change and what should stay fixed (e.g., "Change the wool coat to tailored emerald linen while keeping the face, pose, and window light identical").',
      },
      {
        title: 'Automate full 10–100 image galleries with AI Workflow',
        detail:
          'Switch Mode to AI Workflow to describe an entire multi-stage shoot in one prompt (for example: 50 images of one character spanning illustrations, front turnarounds, profiles, and scenes). FrameVault compiles editable stages, optionally locks Image #1 as a consistency anchor, and exports organized stage folders as a .ZIP.',
      },
      {
        title: 'Open Advanced Features & Options for Inpaint & Outpaint',
        detail:
          'Reveal Advanced mode when you need Brush/Box Inpaint masking, 4-edge Outpaint canvas expansion, multi-reference Swaps (Image 2–5), curated Prompt Styles, or LLM Prompt Director concepts.',
      },
    ],
    recommendedSettings:
      'Qwen 2.1 Turbo: 8 steps · CFG 2.0 · euler | Flux Schnell: 4 steps · CFG 1.0 | SDXL: 28 steps · CFG 6.5',
  },
  {
    id: 'pixel-blast',
    order: '07b',
    category: 'studios',
    title: 'Pixel Blast: Arcade Puzzle & Smart AI Rival',
    subtitle: 'Send-and-play · Smart aspect grids · 2-ply AI rival · Mode & AI restart',
    summary:
      'Turn any curated artwork, local photo, Capture Studio image, SMB item, or Working Tray pick into a playable code-rain block puzzle under Fun (key 0). Race Solo (Timed 60s / Relaxed) or challenge an upgraded AI Rival across Easy, Medium, and Hard difficulties.',
    whenToUse:
      'Take a quick creative break or click Play in Pixel Blast from any gallery or lightbox — FrameVault switches directly to Pixel Blast, scrolls to the board, loads the image (with automatic proxy fallback for remote URLs), and launches a game sized to its aspect ratio.',
    bestResultsTips: [
      {
        title: 'Switch modes or show difficulty screen on Restart',
        detail:
          'Click Mode & AI next to Restart in the top bar, full-screen bar, or on the Pause, Level Clear, Game Over, and AI Race Result overlays to change Grid Size (12×12, 16×16, 20×20), Timed/Relaxed, or vs AI Rival difficulty. Check "Show this screen on Restart" inside the setup screen to make Restart and the R key open it automatically.',
      },
      {
        title: 'Race a genuinely smarter 2-ply AI Rival',
        detail:
          'The AI evaluates every legal placement using the exact same rules, avoids trapping isolated empty pockets, preserves landing zones for 2×2 squares and corners, looks ahead using the upcoming piece, and conserves Blast power-ups for emergencies or guaranteed finishes.',
      },
      {
        title: 'Keep Aspect Ratio & SQLite Image Decks',
        detail:
          'Toggle Keep Aspect vs Square Crop to play on square-cell grids matched to wide landscapes or tall portraits. Create, rename, and organize custom SQLite-backed decks alongside your Capture and Tray tabs.',
      },
      {
        title: 'Chain Double Blasts & Super Frenzy for extra Blasts',
        detail:
          'Clearing a row and column together triggers a Double Blast (+500 pts), and every 1,000 points awards a Super Frenzy (+1 Blast and +5s in Timed mode) — right-click or press B to spend a Blast when cornered.',
      },
    ],
    recommendedSettings: 'Keys: 0 open Pixel Blast · B blast · P pause · R restart/setup · M sound · Esc exit Full Size',
  },
  {
    id: 'prompt-and-hardware-best-practices',
    order: '08',
    category: 'best-practices',
    title: 'How to Get the Best Quality & Speed Out of FrameVault',
    subtitle: 'Prompt craft · Seed locking · End-to-end pipelines',
    summary:
      'Practical habits that noticeably improve visual fidelity, color consistency, and local GPU throughput across every studio.',
    whenToUse:
      'Review these techniques whenever outputs feel soft, overly stylized, or inconsistent across multiple edits.',
    bestResultsTips: [
      {
        title: 'Write prompts in visual order: Subject → Action → Lighting → Camera/Medium',
        detail:
          'Concrete lighting and material nouns ("soft north window light, brushed aluminum, natural skin texture") outperform vague buzzwords like "8k ultra hyperrealistic".',
      },
      {
        title: 'Lock your Seed in Advanced mode to iterate cleanly',
        detail:
          'Once a composition works, click Lock Active Seed next to the Seed box and tweak only a phrase or lighting cue so the framing stays anchored.',
      },
      {
        title: 'Never over-step Turbo or Lightning models',
        detail:
          'Distilled Turbo models like Qwen Image 2.1 Turbo and SDXL Turbo degrade if pushed to 30+ steps or high CFG. Keep them on their auto-tuned 4–8 steps and low CFG (1.0–2.5).',
      },
      {
        title: 'Use Original Resolution in AI Edit unless reframing',
        detail:
          'In Advanced AI Edit mode, keeping Original Resolution avoids distortion when retouching portraits or removing unwanted objects.',
      },
    ],
  },
];

export const USER_MANUAL_PLAYBOOKS: ReadonlyArray<UserManualPlaybook> = [
  {
    id: 'playbook-quick-ai-edit',
    title: '1-Minute Clean Photo Retouch (AI Edit)',
    goal: 'Remove distractions or restyle a local photo while preserving subject identity.',
    steps: [
      'Open Gallery (key 2) or drag your photo straight into AI Image Gen (key 6) -> AI Edit.',
      'Stay in Prompt Only mode for speed, verify your engine is Ready, and describe only what should change.',
      'Hit Apply AI Edit — if using Qwen Image 2.1 Turbo locally, auto-tuning runs at 8 steps / CFG 2.0 automatically.',
      'Switch to Before/After Compare on the output stage to verify details before exporting.',
    ],
  },
  {
    id: 'playbook-video-highlight-gif',
    title: 'Turn a Video Highlight into a Looping GIF',
    goal: 'Clip any moment from a local or LAN SMB video and export a clean client-side GIF89a.',
    steps: [
      'Open Gallery (key 2 for Local Folder, or key 9 for Online SMB) and hover a video card to spot the moment you want.',
      'Open the video in the player and optionally set an A-B Loop in the Settings gear to bracket the highlight.',
      'Click the GIF button inside the video player bar — start and end times pre-fill automatically.',
      'Choose FPS, width, playback speed, and Loop or Ping-Pong, click Create GIF, preview the result, and download.',
    ],
  },
  {
    id: 'playbook-bandwidth-scrape-to-gallery',
    title: 'Low-Data Gallery Harvest & Curated Archive',
    goal: 'Collect clean portrait assets without wasting mobile data or disk space.',
    steps: [
      'In Capture Studio (key 1), turn Preview Images OFF before pasting a large gallery or hub URL.',
      'Inspect the extracted count and filenames, filter or select desired items, and Save to Folder or export .ZIP.',
      'Open Gallery -> Local Folder (key 2) offline, enable Human Face Filter, and add top picks to + Tray.',
      'Send the + Tray straight to Photo Editor (key 3) to batch-convert keepers to WebP or AVIF.',
    ],
  },
  {
    id: 'playbook-advanced-outpaint-grade',
    title: 'Editorial Re-Frame & Color Grade Pipeline',
    goal: 'Expand a tight vertical crop into a widescreen header with film-grade color.',
    steps: [
      'Open AI Image Gen (key 6) -> AI Edit and click Open on Advanced Features & Options.',
      'Choose Outpaint, click a 16:9 preset or dial Left/Right edge padding, and prompt the surrounding scene.',
      'Click Send to Photo Editor on the generated result.',
      'Apply a balanced Curve/Golden Hour look and export exact target dimensions.',
    ],
  },
  {
    id: 'playbook-pixel-blast-race',
    title: 'Send Any Photo to Pixel Blast & Race the AI',
    goal: 'Launch an instant game from your own photo and dial in Solo or AI Rival difficulty.',
    steps: [
      'Open any photo in Capture Studio, Gallery, or a Lightbox and click Play in Pixel Blast — FrameVault moves straight there and starts immediately.',
      'Click Mode & AI next to Restart whenever you want to switch between Timed (60s), Relaxed, or vs AI Rival (Easy, Medium, or Hard) and pick 12×12, 16×16, or 20×20.',
      'Enable "Show this screen on Restart" inside the setup overlay if you want Restart or key R to always open mode selection.',
      'Save Blasts (key B or right-click) for tight spots and chain row + column Double Blasts to trigger Super Frenzy refills.',
    ],
  },
];

export function filterUserManualChapters(
  category: ManualCategory,
  searchQuery: string
): UserManualChapter[] {
  const q = searchQuery.trim().toLowerCase();
  return USER_MANUAL_CHAPTERS.filter((chapter) => {
    if (category !== 'all' && chapter.category !== category) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      chapter.title,
      chapter.subtitle,
      chapter.summary,
      chapter.whenToUse,
      chapter.recommendedSettings || '',
      ...chapter.bestResultsTips.map((t) => `${t.title} ${t.detail}`),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}
