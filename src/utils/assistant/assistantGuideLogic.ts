/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { UnifiedEditorTool, WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';
import { IMAGE_GEN_STYLES } from '@/utils/image-gen/imageGenStyles';
import { isCreativePromptRequest } from '@/utils/image-gen/promptArchitectLogic';
import { buildAssistantTaskSystemInstruction } from '@/utils/assistant/assistantTaskRunner';

export interface AssistantActionTarget {
  id: string;
  label: string;
  tab: WorkspaceTabId;
  editorTool?: UnifiedEditorTool;
  description: string;
}

export interface AssistantQuickPrompt {
  id: string;
  label: string;
  prompt: string;
}

export interface AssistantAppContext {
  activeTab: WorkspaceTabId;
  extractedCount: number;
  trayCount: number;
}

export const STUDIO_DIRECTORY_META: Record<
  WorkspaceTabId,
  { name: string; summary: string; keyActions: string[] }
> = {
  home: {
    name: 'Overview & Vision',
    summary:
      'Executive workstation hub defining the FrameVault sovereign media OS vision, architectural pillars, studio bento matrix, live telemetry, and quick-start workflows.',
    keyActions: [
      'Explore architectural pillars: Local Sovereignty, Master Extraction, Perceptual Intelligence, and Complete Pipeline',
      'Jump directly to any studio using the interactive Bento Studio Matrix',
      'Launch curated quick-start workflows including Nature Exhibition Extraction and Duplicate Audits',
    ],
  },
  scraper: {
    name: 'Capture Studio',
    summary:
      'Extract full-resolution images from webpages, nested multi-gallery hubs, Instagram profiles, in-tab relays, or pasted HTML—then verify lossless .ZIP or direct folder downloads.',
    keyActions: [
      'Paste any webpage URL and click Extract Full Images',
      'Toggle Follow Linked Detail Webpages to un-shrink thumbnails',
      'Switch tabs for Nested Galleries, Instagram Profile, Open-Tab Harvester, or Paste HTML',
      'Use SHA-256 Verify Checksums to audit every downloaded image before finishing',
    ],
  },
  gallery: {
    name: 'Gallery',
    summary:
      'Unified static media gallery combining Local Folder and Online SMB LAN/NAS shares with photos, video & audio playback, single & folder .ZIP downloads, smart filters (date, size, multi-tag), duplicate detection, bulk rename plans, SQLite cross-folder Virtual Albums, Side-by-Side / Split Wipe image compare, Contact Sheet export, and fullscreen player with in-player GIF89a clip export.',
    keyActions: [
      'Switch cleanly between Local Folder and Online SMB inside the single Gallery section (keys 2 / 9)',
      'Create SQLite Virtual Albums, filter by date/size/multi-tag, detect duplicates, and generate bulk rename plans',
      'Compare photos Side-by-Side or with Split Wipe, or export printable Contact Sheets (Dark / Paper / White)',
      'Download individual files or whole folders as .ZIP (with Ready-to-Save fallback banner if browser blocks auto-download)',
    ],
  },
  editor: {
    name: 'Photo Editor',
    summary:
      'Unified gallery-style image editor combining Rotate & Flip, Paint & Erase brushwork, Text overlays, Stickers & Image stamps, Aspect-Ratio Crop & Resize, Color Filters & AR Lenses, and Convert Format (PNG, JPEG, WebP, AVIF, ICO, BMP, TIFF, GIF).',
    keyActions: [
      'Switch between Rotate, Paint, Text, Stickers, Crop, Filters, and Convert Format from one unified toolbar',
      'Use Ctrl/⌘+Z to Undo, Ctrl/⌘+Shift+Z or Ctrl/⌘+Y to Redo, and Delete/Backspace to remove selected overlays',
      'Convert images between PNG, JPEG, WebP, AVIF, ICO, BMP, TIFF, and GIF or batch-export processed sets',
    ],
  },
  gif: {
    name: 'GIF89a Motion',
    summary:
      'Build looping animated GIFs from extracted images or trim segments from video clips with 256-color quantization, Bayer dithering, boomerang loops, and text captions.',
    keyActions: [
      'Extract frames from a local or URL video clip (trimmer shortcuts: Space, I/O, [/], ←/→)',
      'Reorder frames, tune FPS / boomerang loop / crossfade, and export GIF89a',
    ],
  },
  classifier: {
    name: 'Face & ID Sort',
    summary:
      'Filter out landscapes and non-person frames using AI human face detection and cluster recurring portraits by identity.',
    keyActions: [
      'Isolate portraits with AI person detection',
      'Group matching faces into identity clusters and export sorted sets',
    ],
  },
  generate: {
    name: 'AI Image Gen',
    summary:
      'Generate or transform images (Text to Image and AI Edit) with Online Gemini AI or local SD WebUI / Forge, ComfyUI, OpenAI-compatible Images API, and custom REST servers.',
    keyActions: [
      'Stack up to 3 Prompt Styles (Cinema, Illustration, 3D Craft, Print) and adjust Style Strength',
      'Click Surprise Mix to pair a creative prompt with matching artistic styles',
      'Switch to AI Edit and paste (Ctrl/⌘+V) or drop a reference photo to restyle or edit',
    ],
  },
  pixelblast: {
    name: 'Pixel Blast',
    summary:
      'Time-based block puzzle arcade game inspired by PROuserR/Pixel-Blast where completing rows or columns dissolves the animated code-rain cover to reveal hidden FrameVault images.',
    keyActions: [
      'Play with curated arcade artworks, Capture Studio photos, Working Tray items, or uploaded files',
      'Use Blast power-ups (right-click or B) to clear random lines and send revealed art straight to Photo Editor or AI Gen & Edit',
    ],
  },
  docs: {
    name: 'User Manual & Docs',
    summary:
      'Interactive User Manual, full Keyboard Shortcuts reference (workspace, Capture triage, Gallery lightbox, video player, Photo Editor, clip trimmer), Tech Stack & Rationale, API endpoints, OpenAPI 3.1 reference, and local connection guides.',
    keyActions: [
      'Browse the interactive User Manual, playbooks, and categorized keyboard shortcuts',
      'Review Tech Stack (including SQLite persistence), REST endpoints, and OpenAPI 3.1 specification',
    ],
  },
  settings: {
    name: 'Settings',
    summary:
      'Unified configuration hub for Look & Feel themes (full dark & light parity), AI Assistant & Image Gen engines, Batch Export Presets, Capture defaults, and SQLite Database Backup & Restore (live stats, non-secret JSON export, Merge/Replace restore).',
    keyActions: [
      'Export or restore your local SQLite database (settings, stars, ratings, tags, virtual albums) under Storage & Maintenance',
      'Customize themes, accent hue, typography, corners, and spacing density',
      'Configure Online Gemini, Ollama, OpenAI-compatible, ComfyUI, and SD WebUI backends',
    ],
  },
};

export function getAssistantQuickPrompts(
  activeTab: WorkspaceTabId
): AssistantQuickPrompt[] {
  const baseTour: AssistantQuickPrompt = {
    id: 'tour',
    label: 'Give me a tour of the app',
    prompt: 'Give me a quick overview of all the studios in FrameVault and how they connect.',
  };

  switch (activeTab) {
    case 'scraper':
      return [
        {
          id: 'scraper-fullres',
          label: 'How to capture full-res images?',
          prompt: 'How do I capture full-resolution images from a webpage or Instagram profile without getting thumbnails?',
        },
        {
          id: 'scraper-triage',
          label: 'Triage & compare shortcuts',
          prompt: 'What keyboard shortcuts exist for triaging, starring, comparing, and navigating?',
        },
        baseTour,
      ];
    case 'gallery':
      return [
        {
          id: 'gallery-organize',
          label: 'Albums, compare & downloads',
          prompt: 'How do SQLite virtual albums, smart filters, image compare, contact sheets, and SMB folder downloads work?',
        },
        {
          id: 'smb-discover',
          label: 'How to discover SMB devices?',
          prompt: 'How does Online SMB Gallery discover NAS, Mac, or Windows shares on my local network?',
        },
        {
          id: 'gallery-shortcuts',
          label: 'Gallery & player shortcuts',
          prompt: 'What keyboard shortcuts exist for the Gallery viewer, video player, and global search?',
        },
      ];
    case 'editor':
      return [
        {
          id: 'editor-tools',
          label: 'How to use Rotate, Paint & Stickers?',
          prompt: 'How do all 7 tools inside the unified Photo Editor work together?',
        },
        {
          id: 'editor-batch',
          label: 'Batch crop or grade multiple photos',
          prompt: 'How can I apply crop sizes or color filters cleanly across multiple images?',
        },
        baseTour,
      ];
    case 'gif':
      return [
        {
          id: 'gif-video',
          label: 'Turn a video clip into a GIF',
          prompt: 'How do I extract frames from a video clip and export a crisp looping GIF89a?',
        },
        {
          id: 'gif-quality',
          label: 'Improve GIF loops & dithering',
          prompt: 'What settings control boomerang looping, frame delay, and Bayer dithering?',
        },
        baseTour,
      ];
    case 'classifier':
      return [
        {
          id: 'face-isolate',
          label: 'Filter only human portraits',
          prompt: 'How do I exclude landscapes and group photos by person identity?',
        },
        baseTour,
      ];
    case 'generate':
      return [
        {
          id: 'gen-craft-prompt',
          label: 'Write a detailed image prompt for me',
          prompt:
            'Write a vivid image prompt for an atmospheric architectural greenhouse at sunrise, plus suggest negative keywords and style.',
        },
        {
          id: 'gen-styles',
          label: 'How do Prompt Styles work?',
          prompt: 'How do I combine Prompt Styles, adjust Style Strength, or use Surprise Mix in AI Image Gen?',
        },
        {
          id: 'gen-img2img',
          label: 'Restyle or edit a photo (AI Edit)',
          prompt: 'How do I load an image into AI Edit and transform its style?',
        },
      ];
    case 'docs':
      return [
        baseTour,
        {
          id: 'docs-shortcuts',
          label: 'All keyboard shortcuts',
          prompt: 'What keyboard shortcuts exist across FrameVault?',
        },
        {
          id: 'docs-backup',
          label: 'SQLite backup & restore',
          prompt: 'How do I export or restore my SQLite database backup in Settings?',
        },
      ];
    case 'pixelblast':
      return [
        {
          id: 'pb-images',
          label: 'Play with my images',
          prompt: 'How do I load captured or uploaded photos into Pixel Blast?',
        },
        {
          id: 'pb-controls',
          label: 'Blasts & Super Frenzy',
          prompt: 'How do Blast power-ups and Super Frenzy scoring work in Pixel Blast?',
        },
        baseTour,
      ];
    case 'settings':
    default:
      return [
        {
          id: 'settings-backup',
          label: 'SQLite backup & restore',
          prompt: 'How do I export or restore my SQLite database backup in Settings?',
        },
        {
          id: 'settings-engines',
          label: 'Connect Gemini or local AI',
          prompt: 'How do I configure Online Gemini or connect local Ollama / ComfyUI / SD WebUI?',
        },
        baseTour,
      ];
  }
}

export function buildAssistantSystemPrompt(ctx: AssistantAppContext): string {
  const current = STUDIO_DIRECTORY_META[ctx.activeTab];
  const directoryLines = (Object.keys(STUDIO_DIRECTORY_META) as WorkspaceTabId[])
    .map((tab) => `- ${STUDIO_DIRECTORY_META[tab].name}: ${STUDIO_DIRECTORY_META[tab].summary}`)
    .join('\n');

  return [
    'You are the FrameVault AI Assistant, a friendly, concise, expert guide built into the FrameVault creative studio app.',
    `The user is currently viewing "${current.name}". Extracted images in session: ${ctx.extractedCount}. Items staged in Working Tray: ${ctx.trayCount}.`,
    'Available FrameVault studios:',
    directoryLines,
    'Latest platform capabilities & SQLite persistence:',
    '- FrameVault uses local SQLite storage (`node:sqlite`, `data/framevault.sqlite`) for workspace settings, stars, ratings, tags, and cross-folder Virtual Albums (with performance indexes and parameterized queries). Secrets like SMB passwords and API tokens are never saved to SQLite or backups.',
    '- Settings → Storage & Maintenance → SQLite Database Backup & Restore shows live DB size/row counts, exports a non-secret JSON backup, and restores backups in Merge or Replace mode (5 MB cap, atomic transaction, inline confirmation).',
    '- Global Search inside the Command Palette (⌘K / Ctrl+K) live-searches SQLite Virtual Albums, tags, and saved files across folders and jumps straight to Gallery with the matching filter active.',
    '- Gallery uses static media viewing with subtle loading bars only (no photo fade/zoom snap-back animations), deferred search filtering, O(1) folder indexing, and memoized cards/list rows for fast browsing of large libraries.',
    '- Gallery workflows include single-file & whole-folder .ZIP downloads (with a Ready-to-Save fallback banner if blocked), Smart Filters (date, size, multi-tag AND), Duplicate Detection (exact/size/filename), Bulk Rename plans, Side-by-Side & Split Wipe Image Compare, Contact Sheet Canvas PNG export (Dark / Paper / White), and full video/audio playback with in-player GIF89a export.',
    'Complete keyboard shortcuts:',
    '- Global & Selection: Cmd/Ctrl+K (Command Palette + live SQLite search), 1-8 (switch studios), 9 (jump to Gallery · Online SMB), Drag Box (marquee select), Shift+Click (range), Ctrl/⌘+Click (toggle), Ctrl/⌘+A (select visible), Esc (clear/exit/close).',
    '- Capture Studio Triage (when selected): K (keep), X (reject), U (clear flag), 1-5 / 0 (star rating), C (compare 2-4 selected images).',
    '- Gallery Lightbox (photos): ←/→ (prev/next), +/- (zoom), 0/1/2 (100%/150%/200%), Space (slideshow), R (rotate 90°), F (star/favorite), S (toggle select), I (info/tags), H (hide/show UI), Esc.',
    '- Video & Audio Player: Space/K (play/pause), J/L (±10s), ↑/↓ (volume ±5%), </> (speed 0.25×-3×), 0-9 (0%-90% seek), F (fullscreen/cinema fallback), ,/. (frame step), A (cycle fit mode), C (captions), M (mute), P (PiP), B (add timestamp bookmark).',
    '- Photo Editor: Ctrl/⌘+Z (undo), Ctrl/⌘+Shift+Z or Ctrl/⌘+Y (redo), Delete/Backspace (remove selected overlay).',
    '- GIF89a Clip Trimmer: Space (play/pause), I/O (set In/Out point), [/] (jump to In/Out), ←/→ (step ±0.5s).',
    '- AI Image Gen (AI Edit): Ctrl/⌘+V (paste reference image).',
    '- Working Tray stages selected images so you can pass them between Gallery, Photo Editor, GIF89a Motion, Face & ID Sort, AI Image Gen (AI Edit), and the AI Assistant.',
    '- AI Engines in the top header lets users pick Online Gemini AI, Ollama, or OpenAI-compatible endpoints.',
    `- AI Image Gen supports mixing visual style presets (${IMAGE_GEN_STYLES.map((s) => s.name).join(', ')}). When the user asks you to write or improve an image generation prompt (or attaches an image to restyle), format your answer with crisp "Prompt:" and "Negative:" lines and optionally name 1-2 matching style presets so they can click "Use in AI Image Gen" right away.`,
    buildAssistantTaskSystemInstruction(),
    'Always give clear, step-by-step guidance referencing exact studio and button names. If the user attaches images, analyze them directly and suggest helpful next studios (e.g., Photo Editor, AI Edit, GIF89a).',
  ].join('\n');
}

interface GuideRule {
  id: string;
  keywords: RegExp;
  reply: string;
}

const APP_GUIDE_RULES: GuideRule[] = [
  {
    id: 'tour',
    keywords: /\b(tour|overview|all studios|what can this app|how does.*app work|walkthrough|help me start|get started)\b/i,
    reply: [
      '**Welcome to FrameVault** — here is how the 8 studios fit together:',
      '1. **Capture Studio**: Extract full-resolution images from webpages, nested multi-gallery hubs, or Instagram profiles, then save them cleanly with lossless SHA-256 verification.',
      '2. **Gallery (Local Folder + Online SMB)**: Static media browsing (no photo fade/zoom snap-backs), LAN SMB2/SMB3 shares (**9**), single & folder **.ZIP** downloads, **SQLite Virtual Albums**, **Smart Filters**, **Duplicates & Bulk Rename**, **Side-by-Side / Split Wipe Compare**, **Contact Sheets**, and a fullscreen video/audio player with **GIF89a** clip export.',
      '3. **Photo Editor**: One unified canvas for **Rotate & Flip**, **Paint & Erase**, **Text**, **Stickers & Images**, **Crop & Resize**, **Filters & AR Lenses**, and **Convert Format**.',
      '4. **GIF89a Motion**: Turn video clips or photo sequences into crisp looping animated GIFs.',
      '5. **Face & ID Sort**: Filter out landscapes to keep only human portraits and cluster recurring faces.',
      '6. **AI Image Gen**: Create images from text or restyle photos (**AI Edit**) with **Prompt Styles**, **Surprise Mix**, Online Gemini AI, ComfyUI, or SD WebUI.',
      '7. **User Manual & Docs**: Interactive user guide, full **Keyboard Shortcuts**, Tech Stack (with SQLite), and API sandbox. Press **⌘K** / **Ctrl+K** anytime for **Global Search** across studios, albums, tags, and saved files!',
      '8. **Settings**: Themes (dark & light parity), AI engines, export presets, and **SQLite Database Backup & Restore**.',
    ].join('\n'),
  },
  {
    id: 'shortcuts',
    keywords: /\b(shortcut|shortcuts|hotkey|hotkeys|keyboard|keybind|keybindings|keys)\b/i,
    reply: [
      '**FrameVault Keyboard Shortcuts** (also under **User Manual & Docs**, key **7**):',
      '- **Global**: `⌘K / Ctrl+K` Command Palette + live SQLite search · `1–8` switch studios · `9` Gallery · Online SMB · `Drag Box` marquee · `Shift+Click` range · `Ctrl/⌘+Click` toggle · `Ctrl/⌘+A` select visible · `Esc` clear/close.',
      '- **Capture Triage** (selected): `K` keep · `X` reject · `U` clear flag · `1–5` / `0` rating · `C` compare 2–4.',
      '- **Gallery Lightbox**: `← / →` prev/next · `+ / -` zoom · `0 / 1 / 2` 100%/150%/200% · `Space` slideshow · `R` rotate · `F` star · `S` select · `I` info/tags · `H` hide UI.',
      '- **Video & Audio Player**: `Space / K` play/pause · `J / L` ±10s · `↑ / ↓` volume · `< / >` speed · `0–9` seek % · `F` fullscreen · `, / .` frame step · `A` fit · `C` captions · `M` mute · `P` PiP · `B` bookmark.',
      '- **Photo Editor / GIF Trimmer / AI Edit**: Editor `Ctrl/⌘+Z` undo, `Ctrl/⌘+Shift+Z` / `Ctrl/⌘+Y` redo, `Delete` remove overlay · Trimmer `Space`, `I / O` In/Out, `[ / ]` jump, `← / →` ±0.5s · AI Edit `Ctrl/⌘+V` paste photo.',
    ].join('\n'),
  },
  {
    id: 'sqlite-backup',
    keywords: /\b(sqlite|backup|export backup|restore|database|global search|command palette|cmd\+k|ctrl\+k)\b/i,
    reply: [
      'FrameVault stores your workspace settings, stars, ratings, tags, and cross-folder **Virtual Albums** in a local **SQLite database** (`data/framevault.sqlite`):',
      '- **Global Search** (`⌘K / Ctrl+K`): Type any album name, tag, or saved filename to search SQLite live from anywhere and jump straight to Gallery with that view active.',
      '- **Backup & Restore**: Open **Settings** (**8**) → **Storage & Maintenance** → **SQLite Database Backup & Restore** to view live DB size and row counts, click **Export Backup** for a non-secret JSON snapshot, or click **Restore JSON** and confirm **Merge** or **Replace** (5 MB limit, atomic transaction).',
      '- Secrets such as SMB passwords, cookies, and API tokens are automatically stripped and never stored in backups.',
    ].join('\n'),
  },
  {
    id: 'gallery-tools',
    keywords: /\b(virtual album|albums|smart filter|duplicate|duplicates|bulk rename|contact sheet|split wipe|compare|side-by-side)\b/i,
    reply: [
      'Both **Local Folder** and **Online SMB** galleries include the full organizing and review toolkit:',
      '- **Virtual Albums**: Group photos and videos across different folders into persistent SQLite collections directly from the **Virtual Albums** bar.',
      '- **Smart Filters**: Filter by date presets/ranges, file size buckets, and multi-tag AND matching (with deferred search for fast typing on large libraries).',
      '- **Duplicates & Bulk Rename**: Open **Tools** in the gallery toolbar to detect exact, size, or filename duplicates and generate collision-safe bulk rename plans.',
      '- **Compare & Contact Sheet**: Select 2+ photos to open **Side-by-Side / Split Wipe Compare**, or export a **Contact Sheet** PNG (`Dark`, `Paper`, or `White` canvas theme).',
    ].join('\n'),
  },
  {
    id: 'smb-gallery',
    keywords: /\b(smb|smb2|smb3|nas|samba|cifs|network share|unc|discover device|online gallery|port 445)\b/i,
    reply: [
      'Switch to **Online SMB** inside the unified **Gallery** (press **9** or open **Gallery** → **Online SMB**) to discover, stream, and download from network shares:',
      '- Click **Scan LAN** to probe your subnet on TCP **port 445** (SMB2/SMB3 Negotiate) and mDNS (`_smb._tcp.local`).',
      '- Select a discovered device or paste an address like `smb://192.168.1.50/Photos` or `\\\\Studio-NAS.local\\Pictures`, enter credentials if required, and click **Connect & Open Online Gallery**.',
      '- Click the download icon on any file or folder to save single items or `.ZIP` folder archives directly to your device (with a **Ready to Save** banner fallback if your browser pauses auto-downloads).',
      '- Host and folder preferences persist in SQLite, while passwords remain only in volatile server session memory and are never saved in URLs or backups.',
    ].join('\n'),
  },
  {
    id: 'capture-lossless',
    keywords: /\b(download|zip|miss|missing|checksum|sha-?256|lossless|verify|extract|scrape|crawl|instagram|harvester|un-shrink|full[- ]?res)\b/i,
    reply: [
      'To capture full-resolution images and ensure zero missing files:',
      '- In **Capture Studio**, keep **Follow Linked Detail Webpages** checked so thumbnail links automatically upgrade to full-res master files.',
      '- For multi-gallery pages, Instagram profiles, or blocked tabs, switch the source tabs (**Nested Galleries**, **Instagram Profile**, or **Open-Tab Harvester**).',
      '- Every **.ZIP** or **Direct Folder Save** validates downloaded image bytes, retries failed transfers automatically, and lets you inspect exact counts and **SHA-256 Checksums** before finishing.',
      '- Inside **Gallery** (**Local Folder** & **Online SMB**), you can also download individual files or entire folders as `.ZIP` with the **Ready to Save** fallback banner.',
    ].join('\n'),
  },
  {
    id: 'photo-editor',
    keywords: /\b(edit|editor|rotate|flip|paint|brush|erase|text|sticker|crop|resize|filter|lens|color grade|grading|convert|format|webp|avif|png|jpeg|jpg|ico|bmp|tiff)\b/i,
    reply: [
      'All editing and format conversion tools live inside one unified **Photo Editor**:',
      '- Use the top tool selector to switch cleanly between **Rotate & Flip**, **Paint & Erase**, **Text**, **Stickers & Images**, **Crop & Resize**, **Filters & Lenses**, and **Convert Format**.',
      '- Use `Ctrl/⌘+Z` to undo, `Ctrl/⌘+Shift+Z` / `Ctrl/⌘+Y` to redo, and `Delete` / `Backspace` to remove a selected overlay element.',
      '- Inside **Convert Format**, drop any image (or send one from **Capture**, **Folder Gallery**, **Working Tray**, or **AI Image Gen**) to convert it to **PNG, JPEG, WebP, AVIF, ICO, BMP, TIFF, or GIF** with quality, matte background, scaling, and batch ZIP export.',
    ].join('\n'),
  },
  {
    id: 'image-gen',
    keywords: /\b(style|styles|surprise mix|image gen|generate|ai edit|img2img|comfy|a1111|webui|forge|prompt|cfg|seed|banana)\b/i,
    reply: [
      'In **AI Image Gen**, you can synthesize or restyle images online or locally:',
      '- **Prompt Styles**: Click up to **3 styles** across **Cinema**, **Illustration**, **3D Craft**, and **Print** to fuse aesthetics together, choose **Subtle / Balanced / Bold** strength, or preview the compiled prompt before generating.',
      '- **Surprise Mix**: Click **Surprise Mix** above the Prompt box to load an inventive scene paired with complementary styles.',
      '- **AI Edit**: Switch Mode to **AI Edit** (or click **AI Edit** on any photo) and drop or paste (`Ctrl/⌘+V`) a reference photo.',
    ].join('\n'),
  },
  {
    id: 'gif-motion',
    keywords: /\b(gif|gif89a|video|clip|frame|frames|boomerang|dither|animation|loop|subtitle|caption|fullscreen|preview|bookmark|marker)\b/i,
    reply: [
      'FrameVault supports both an **in-player video GIF extractor** and the dedicated **GIF89a Motion** studio:',
      '- **Quick in-player GIF**: Open any video in **Gallery**, optionally set an **A-B Loop**, and click the **GIF** button in the player bar to trim, choose **Loop** or **Ping-Pong**, preview live, and download a **GIF89a**.',
      '- **Video player controls**: Press **F** for fullscreen (with cinema fallback), **,** / **.** to step frame-by-frame, **C** to toggle `.srt`/`.vtt` captions, **A** to cycle fit modes, **B** to add a timestamp bookmark, and hover desktop video cards or the seek bar for instant frame previews.',
      '- **GIF89a Motion studio**: Upload video clips or photo bursts to reorder frames, tune FPS and Bayer dithering, add text overlays, and export 256-color **GIF89a** animations (trimmer keys: `Space`, `I/O`, `[/]`, `←/→`).',
    ].join('\n'),
  },
  {
    id: 'face-sort',
    keywords: /\b(face|portrait|identity|cluster|classifier|person|exclude landscape)\b/i,
    reply: [
      'Open **Face & ID Sort** to isolate and organize portraits:',
      '- Run AI person scanning to separate portraits from landscapes or background clutter.',
      '- Group recurring faces into identity clusters so you can preview or export shots of specific people.',
    ].join('\n'),
  },
  {
    id: 'folder-gallery',
    keywords: /\b(folder|local files|pick folder|working tray|tray|stage|zoom|masonry|swipe|static|animation)\b/i,
    reply: [
      'Use the unified **Gallery** (**Local Folder** & **Online SMB**) and the **Working Tray** to browse media smoothly:',
      '- Photos stay **static with no distracting fade or zoom snap-back animations** — only subtle loading bars appear when loading folders or files.',
      '- In **Gallery → Local Folder**, click **Pick Folder** to inspect photos, videos, and audio with lazy video posters, muted hover previews, zoom (`+/-`, `0/1/2`), sorting, list table view, and fullscreen playback (tap once to hide/show UI chrome; swipe left/right/down on mobile).',
      '- Add images to the **Working Tray** (`+ Tray`) to carry a working set across **Photo Editor**, **GIF89a Motion**, **Face Sort**, **AI Image Gen**, or right here into **AI Assistant**.',
    ].join('\n'),
  },
  {
    id: 'engines-setup',
    keywords: /\b(setting|settings|config|configure|engine|engines|gemini|ollama|openai|api|cors|setup|theme|dark|light|preset|presets)\b/i,
    reply: [
      'All preferences live in one place under **Settings** (bottom of the sidebar, gear button in the header, or press **8**):',
      '- **Appearance & Themes**: Switch presets, accent color, typography, corner radius, and workspace spacing with full dark & light mode parity.',
      '- **AI Engines**: Connect **Built-in Gemma**, **Online Gemini**, **Ollama**, **OpenAI API**, **ComfyUI**, or **A1111 / Forge**.',
      '- **SQLite Backup & Restore**: Under **Storage & Maintenance**, check live DB size and counts, export non-secret JSON backups, or restore backups in Merge/Replace mode.',
      '- **Export Presets & Capture**: Create WebP/JPEG/PNG batch presets, toggle Capture **Data Saver** previews, set proxy/Instagram defaults, or reset stored preferences.',
    ].join('\n'),
  },
];

/**
 * Answers questions about using FrameVault directly when the user asks an app-guidance
 * question without an active LLM or as an instant fallback. Returns null if the question
 * does not match app-navigation/help topics.
 */
export function answerAppGuideOffline(
  question: string,
  ctx: AssistantAppContext
): { reply: string; matchedTopic: string } | null {
  const q = question.trim();
  if (!q) return null;
  if (isCreativePromptRequest(q)) return null;

  for (const rule of APP_GUIDE_RULES) {
    if (rule.keywords.test(q)) {
      return { reply: rule.reply, matchedTopic: rule.id };
    }
  }

  // Fallback contextual guidance when user explicitly asks "where", "how", or "help"
  if (/\b(how|where|help|guide|what|why|can i)\b/i.test(q)) {
    const current = STUDIO_DIRECTORY_META[ctx.activeTab];
    return {
      matchedTopic: `context-${ctx.activeTab}`,
      reply: [
        `You are currently in **${current.name}** — ${current.summary}`,
        ...current.keyActions.map((step) => `- ${step}`),
        'Ask me about **SQLite backup & restore**, **global search (⌘K)**, **virtual albums & smart filters**, **keyboard shortcuts**, **Photo Editor tools**, **GIF89a**, or **AI Image Gen styles** anytime.',
      ].join('\n'),
    };
  }

  return null;
}

/**
 * Extracts up to 3 relevant clickable navigation buttons from an assistant prompt/response
 * so users can jump straight to the recommended studio or editor tool.
 */
export function suggestAssistantActions(
  text: string,
  activeTab: WorkspaceTabId
): AssistantActionTarget[] {
  const hay = text.toLowerCase();
  const actions: AssistantActionTarget[] = [];
  const seen = new Set<string>();

  const add = (action: AssistantActionTarget) => {
    if (seen.has(action.id)) return;
    seen.add(action.id);
    actions.push(action);
  };

  if (/\b(capture studio|extract|scrape|crawl|instagram|checksum|harvester|lossless)\b/.test(hay) && activeTab !== 'scraper') {
    add({
      id: 'go-scraper',
      label: 'Open Capture Studio',
      tab: 'scraper',
      description: 'Extract images & verify checksums',
    });
  }
  if (/\b(folder gallery|pick folder|local folder|virtual album|smart filter|contact sheet|duplicate|bulk rename|split wipe)\b/.test(hay) && activeTab !== 'gallery') {
    add({
      id: 'go-gallery',
      label: 'Open Gallery',
      tab: 'gallery',
      description: 'Virtual albums, smart filters, compare & media player',
    });
  }
  if (/\b(online smb|smb gallery|smb|nas|network share)\b/.test(hay) && activeTab !== 'gallery') {
    add({
      id: 'go-smb',
      label: 'Open Gallery · Online SMB',
      tab: 'gallery',
      description: 'Discover LAN devices & SMB shares inside Gallery',
    });
  }
  if (/\b(sticker|stickers)\b/.test(hay)) {
    add({
      id: 'go-editor-stickers',
      label: activeTab === 'editor' ? 'Jump to Stickers' : 'Open Editor · Stickers',
      tab: 'editor',
      editorTool: 'stickers',
      description: 'Insert badges & image cutouts',
    });
  } else if (/\b(crop|resize)\b/.test(hay)) {
    add({
      id: 'go-editor-crop',
      label: activeTab === 'editor' ? 'Jump to Crop' : 'Open Editor · Crop',
      tab: 'editor',
      editorTool: 'crop',
      description: 'Aspect-ratio frame & batch resize',
    });
  } else if (/\b(color filter|color filters|lenses|color grade|filters & lenses|filters & ar)\b/.test(hay)) {
    add({
      id: 'go-editor-filters',
      label: activeTab === 'editor' ? 'Jump to Filters' : 'Open Editor · Filters',
      tab: 'editor',
      editorTool: 'filters',
      description: 'Color grading & AR lenses',
    });
  } else if (/\b(photo editor|rotate|paint|brush|text overlay)\b/.test(hay) && activeTab !== 'editor') {
    add({
      id: 'go-editor',
      label: 'Open Photo Editor',
      tab: 'editor',
      description: 'Rotate, paint, text, crop & filters',
    });
  }
  if (/\b(gif89a|gif|boomerang|video clip)\b/.test(hay) && activeTab !== 'gif') {
    add({
      id: 'go-gif',
      label: 'Open GIF89a Motion',
      tab: 'gif',
      description: 'Create looping GIFs from clips or frames',
    });
  }
  if (/\b(face & id|face sort|portrait|identity|classifier)\b/.test(hay) && activeTab !== 'classifier') {
    add({
      id: 'go-classifier',
      label: 'Open Face & ID Sort',
      tab: 'classifier',
      description: 'Filter & cluster portraits',
    });
  }
  if (/\b(ai image gen|prompt style|surprise mix|ai edit|img2img|comfyui|webui|generate)\b/.test(hay) && activeTab !== 'generate') {
    add({
      id: 'go-generate',
      label: 'Open AI Image Gen',
      tab: 'generate',
      description: 'Generate & style AI images',
    });
  }
  if (/\b(pixel blast|pixelblast|puzzle|arcade game|code rain)\b/.test(hay) && activeTab !== 'pixelblast') {
    add({
      id: 'go-pixelblast',
      label: 'Open Pixel Blast',
      tab: 'pixelblast',
      description: 'Play the block puzzle & image reveal arcade game',
    });
  }
  if (/\b(setup & runtime|openapi|rest api|cors|user manual|shortcuts|keyboard)\b/.test(hay) && activeTab !== 'docs') {
    add({
      id: 'go-docs',
      label: 'Open User Manual & Docs',
      tab: 'docs',
      description: 'View user manual, shortcuts, API & runtime docs',
    });
  }
  if (/\b(settings|theme|themes|export preset|ai engine|data saver|ollama|comfyui|sqlite|backup|restore)\b/.test(hay) && activeTab !== 'settings') {
    add({
      id: 'go-settings',
      label: 'Open Settings',
      tab: 'settings',
      description: 'SQLite backup/restore, themes, AI engines & presets',
    });
  }

  return actions.slice(0, 3);
}
