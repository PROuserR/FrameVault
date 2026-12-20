<div align="center">

# 🎞️ FrameVault
### Capture, Stream, Play, Edit & Generate — All in One Local-First Studio

[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![TypeScript 7](https://img.shields.io/badge/TypeScript-7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-2F855A?style=for-the-badge)](https://www.apache.org/licenses/LICENSE-2.0)

> **Your complete media workstation in the browser.** Grab full-resolution images from the web, browse local folders & LAN SMB shares in one unified media gallery, watch videos with previews & captions, clip GIFs straight out of playback, edit with precision, and create with local or cloud AI — no forced cloud uploads.

[✨ Highlights](#-why-youll-love-framevault) · [📸 Visual Tour](#-visual-studio-tour) · [🎬 Video & GIF Player](#-video-previews-full-player--instant-gif-clips) · [⌨️ Shortcuts](#-keyboard--mobile-gestures) · [🧠 Tech Stack](#-tech-stack--why-we-chose-it) · [🚀 Quick Start](#-quick-start)

<br />

<img src="docs/screenshots/capture-studio.png" alt="FrameVault Capture Studio in Obsidian Atelier dark theme showing webpage, nested gallery, Instagram, Open-Tab Harvester, Paste HTML, and Save Data preview toggle" width="100%" />

</div>

---

## ✨ Why You'll Love FrameVault

Most tools make you juggle a downloader, a gallery app, a video player, a GIF converter, a photo editor, and an AI UI. **FrameVault** puts all of them under one sleek **Obsidian Atelier** roof (with calibrated **Dark** & **Light** modes):

- 🌐 **True Full-Res Capture** — Un-shrinks CDN thumbnails into original masters from webpages, nested hubs, Picazor, and Instagram.
- 🗂️ **One Unified Gallery** — Browse **Local Folders** and **LAN SMB2/SMB3 NAS shares** side by side with photos, videos, and audio.
- 🎬 **Cinema-Grade Media Player** — Fullscreen playback, smart video previews, subtitles, A-B loop, live color tweaks, frame stepping, and PNG snapshots.
- 🎞️ **Instant Video-to-GIF** — Turn any playing clip into a crisp looping **GIF89a** right inside the browser — zero uploads, zero FFmpeg.
- 📱 **Feels Native on Mobile** — Tap to hide the UI for clean slideshows, swipe left/right to browse, and swipe down to exit.
- 🎨 **Pixel-Exact Editing & AI** — 7-tool Photo Editor, offline Face & ID clustering, and AI Image Gen / AI Edit with automatic per-model tuning.

---

## 🧩 At a Glance: The 8 Studios

| Key | Studio | What It Does |
| :---: | :--- | :--- |
| **`1`** | 🌐 **Capture Studio** | Pull full-res masters from URLs, nested hubs, Picazor, or Instagram with Save Data mode & resumable `.ZIP` downloads |
| **`2`** | 🗂️ **Gallery** | Unified **Local Folder** + **Online SMB** media browser with video previews, fullscreen player & in-player GIF export |
| **`3`** | 🎨 **Photo Editor** | Rotate, Paint, Text, Stickers, 8-Handle Crop, 14-Slider Grading + AR Lenses, and 8-Format Converter |
| **`4`** | 🎞️ **GIF89a Motion** | Build looping GIFs from photo bursts or video clips with 256-color quantization, dithering, captions & boomerang loops |
| **`5`** | 🧑‍🤝‍🧑 **Face & ID Sort** | Filter portraits and cluster recurring faces offline (`InsightFace` / `MediaPipe`) or with Gemini vision |
| **`6`** | 🤖 **AI Image Gen** | Prompt-Only default + Advanced controls, **AI Edit**, Inpaint/Outpaint, and auto-tuned ComfyUI, Forge & Gemini |
| **`7`** | 📖 **User Manual & Docs** | Searchable manual, workflows, Tech Stack & Rationale, shortcuts, OpenAPI 3.1 & live REST API sandbox |
| **`8`** | 📡 **Jump to Online SMB** | Opens **Gallery** directly on the **LAN / NAS SMB2/SMB3** browser |
| **`9`** | ⚙️ **Settings** | Themes, accent colors, AI engines, batch export presets & Capture defaults |

> 💡 **Power move:** Press **`⌘K` / `Ctrl+K`** anywhere to open the **Command Palette** and jump straight to any studio or action.

---

## 📸 Visual Studio Tour

### 🌐 1. Capture Studio — *Grab Originals, Skip Thumbnails*
*(Shown in the hero banner above)*

- 🔍 **Smart CDN Un-Shrinking** — Upgrades thumbnails across **Picazor**, **WordPress**, **Wikimedia**, **Unsplash**, **Cloudinary**, **Shopify**, **Flickr**, **Pinterest**, **YouTube**, `<picture>` / `srcset`, and Schema.org `contentUrl`.
- 🕸️ **Nested Multi-Gallery Crawler** — Discovers and queues child galleries across paginated hub pages automatically.
- 📸 **3-Tier Instagram Pipeline** — Combines TLS-fingerprinted HTTP (`got-scraping`), SSR JSON parsing, and `playwright-core` fallback for carousels & HD avatars.
- 📶 **Save Data Mode** — Toggle **Hide Previews** on metered connections while keeping counts, filenames, folder saves, and `.ZIP` exports intact.
- 📦 **Resumable `.ZIP` & `SHA256SUMS`** — Range `206` resumable archives, direct disk saves, and checksum verification so nothing goes missing.

---

### 🗂️ 2. Unified Gallery — *Local Folders + LAN SMB Shares*

<img src="docs/screenshots/folder-gallery.png" alt="FrameVault Folder Gallery displaying a curated fine-art collection with subfolder filter, AI Person filter, zoom slider, Grid/Masonry/List modes, and quick Send to studio actions" width="100%" />

- 📂 **Local & Network in One Place** — Switch cleanly between **Local Folder** (key `2`) and **Online SMB** (key `8`) without leaving the Gallery.
- 📡 **SMB2 / SMB3 LAN Discovery** — Scan your network on TCP port **445** & mDNS to browse Synology NAS, Windows, Samba, and macOS shares.
- 🔐 **Remembers Setup, Never Passwords** — Saves your last SMB host, share, folder path, and options across reloads while keeping passwords strictly in volatile server memory.
- 🌳 **Nested Folders & Big-Library Speed** — Smoothly handles large nested folders with Grid, Masonry, and List layouts, instant search, favorites (`★`), and AI human-portrait filtering.
- 🖱️ **Desktop Box Selection** — Drag a marquee anywhere around the grid, use `Shift + Click`, `Ctrl/⌘ + Click`, or `Ctrl/⌘ + A`, and send picks straight to the **`+ Tray`**.

---

### 🎬 Video Previews, Full Player & Instant GIF Clips

Turn the Gallery into a complete media player for both **local** and **LAN SMB** videos and audio (streamed over HTTP byte ranges for instant seeking!):

- 👀 **Smart Video Previews** — Lazily grabs a sharp poster frame (skipping blank intro frames) and shows duration & resolution badges on cards, list rows, and filmstrips.
- 🖱️ **Hover Auto-Play Scrubbing** — On desktop, hover any video card for muted preview playback with a sleek bottom scrub rail.
- 🖥️ **Fullscreen + Cinema Fallback** — Press **`F`** or double-click for native fullscreen (automatically falls back to edge-to-edge cinema mode if a browser or iframe blocks it).
- 🎚️ **Pro Playback Controls** — Auto-hiding UI, `0.25×`–`3×` speed, Fit / Crop Fill / Stretch modes, **A-B loop**, remaining time toggle, and live hover **seek-bar frame thumbnails**.
- 🎨 **Live Picture Adjustments & Captions** — Tweak **Brightness**, **Contrast**, **Saturation**, and **Flip H** live. Load local **`.srt` / `.vtt`** captions that stay readable and *un-flipped* even if the video is mirrored.
- 📸 **Frame-Accurate Tools** — Pause and step frame-by-frame with **`,`** / **`.`**, then hit **Snapshot** to save the exact rendered frame as a PNG.
- 🎞️ **Built-In GIF Clip Extractor** — Click **`GIF`** right inside the video player bar! Your active **A-B loop** pre-fills the trim range automatically (or a smart 3s window). Pick FPS, width, speed, and **Loop** or **Ping-Pong**, keep your live color/flip tweaks, preview immediately, and download a pure client-side **GIF89a**.

---

### 🎨 3. Unified Photo Editor & Exact-Pixel Converter

<img src="docs/screenshots/photo-editor.png" alt="FrameVault Unified Photo Editor showing 7 integrated tools, 6-photo queue strip, Rotate and Orientation panel, and direct PNG/JPEG/WebP export controls" width="100%" />

Seven darkroom tools sharing one queue strip:
- 🔄 **Rotate & Flip** — Fine tilt (`-180°` to `+180°`), `±90°`, mirror, and matte/transparent fills
- 🖌️ **Paint & Erase** — Freehand brush markup with undoable eraser
- 🔤 **Text** & 🧩 **Stickers** — Typography overlays and layered image cutouts
- ✂️ **8-Handle Crop & Resize** — Locked/freeform aspect ratios + `sharp` directory batch processing
- 🎛️ **14-Slider Grading + 9 AR Lenses** — Noir, Sepia, Golden Hour, Matte Film, Cyber Neon, and face-anchored lenses
- 🔁 **8-Format Converter** — `PNG`, `JPEG`, `WebP`, `AVIF`, `TIFF`, `ICO`, `BMP`, `GIF` with **Original Resolution** preservation & batch `.ZIP` export

---

### 🤖 4. AI Image Studio — *Simple by Default, Powerful When You Want It*

| ⚡ Clean Default (`Prompt Only`) | 🎛️ Full Control & Auto-Tuning (`Advanced`) |
| :---: | :---: |
| <img src="docs/screenshots/ai-image-prompt-only.png" alt="AI Image Studio in default Prompt Only mode showing clean Text to Image and AI Edit toggle, prompt box, and Advanced Features & Options drawer" width="100%" /> | <img src="docs/screenshots/ai-image-advanced-qwen.png" alt="AI Image Studio in Advanced mode with ComfyUI Qwen Image 2.1 Turbo auto-tuned to 8 steps and CFG 2.0, zero-JSON graph automation, and AI Prompt Director" width="100%" /> |

- 🪶 **Zero-Clutter Default** — Open, pick **Text to Image** or **AI Edit**, type a prompt, and press `Ctrl/⌘ + Enter`.
- 🎯 **Automatic Model Tuning** — Picks the sweet-spot steps, CFG, and sampler automatically (e.g., **Qwen Image 2.1 Turbo** → `8 steps · CFG 2.0 · euler`, **Flux.1 Schnell** → `4 steps · CFG 1.0`).
- 🔌 **3 Engine Backends** — **ComfyUI** (zero-JSON graph builder + custom API JSON drop-in), **Online Gemini / Custom REST / OpenAI Images**, and **SD WebUI / Forge**.
- 🖌️ **Inpaint & Outpaint** — Feathered brush & box masks, 4-edge canvas expansion, multi-reference swaps, **35 Prompt Styles**, and a live **Before/After** split slider.

---

### 📖 5. Built-In User Manual & Dual-Theme Parity

<img src="docs/screenshots/user-manual.png" alt="FrameVault User Manual and Best Practices in calibrated Light mode showing searchable chapters, recommended workflows, and Setup & REST API switch" width="100%" />

- 📚 **Searchable Manual & Playbooks** — Step-by-step guides covering Capture, Gallery, SMB streaming, Video Player, GIF extraction, Photo Editor, Face Sort, and AI recipes.
- ☀️🌙 **Dark & Light Modes** — Switch instantly from the header with calibrated contrast for accurate photo judging.

---

## ⌨️ Keyboard & Mobile Gestures

### 🌍 Workspace & Gallery
| Input | Action |
| :--- | :--- |
| **`⌘K` / `Ctrl+K`** | Open Command Palette |
| **`1` – `9`** | Switch studios (`2` Gallery · `8` Online SMB · `9` Settings) |
| **Drag Box** | Marquee select across gallery grids |
| **`Shift + Click` / `Ctrl+Click`** | Range / toggle selection |
| **`Ctrl/⌘ + A` / `Esc`** | Select all visible / clear, exit fullscreen, or close modal |
| **Tap Image** *(Mobile & Desktop)* | Toggle viewer UI on/off for distraction-free slideshows |
| **Swipe Left / Right / Down** *(Mobile)* | Next / previous media · swipe down to return to grid |

### 🎬 Video & Audio Player
| Key | Action | Key | Action |
| :---: | :--- | :---: | :--- |
| **`Space` / `K`** | Play / pause | **`F`** | Fullscreen (or cinema fallback) |
| **`J` / `L`** | Seek `-10s` / `+10s` | **`,` / `.`** | Step previous / next frame |
| **`↑` / `↓`** | Volume `±5%` | **`A`** | Cycle Fit / Crop Fill / Stretch |
| **`<` / `>`** | Speed `0.25×` – `3×` | **`C`** | Toggle `.srt` / `.vtt` captions |
| **`0` – `9`** | Jump to `0%`–`90%` | **`M` / `P`** | Mute / Picture-in-Picture |

---

## 🧠 Tech Stack & Why We Chose It

Every package is chosen for **local-first speed**, **minimal complexity**, and **zero unnecessary dependencies**:

| Layer | Technologies | Why We Chose It |
| :--- | :--- | :--- |
| **⚡ Framework & UI** | Next.js 16 · React 19 · TypeScript 7 · Tailwind CSS v4 | One repo for both a snappy SPA UI and co-located `/api/*` routes, strict typing, and zero-runtime dark/light styling. |
| **✨ Motion & Icons** | Motion 12 · Lucide React | Smooth spring transitions for mobile gestures and viewer chrome paired with crisp, tree-shakable icons. |
| **🎬 Client Media & GIF** | HTML5 Video/Audio · Canvas 2D · Pure TS GIF89a Encoder | Poster frames, hover/seek previews, live adjustments, PNG snapshots, and GIF clip exports run 100% in the browser — instant and FFmpeg-free. |
| **📡 LAN SMB Streaming** | `@miguel-cagide/smb2` · HTTP Byte Ranges (`206`) | Connects straight to NAS/Windows/macOS shares on port 445 while seeking huge videos without downloading full files. |
| **🛠️ Capture & Imaging** | `sharp` · `cheerio` · `got-scraping` · `playwright-core` · `jszip` · `@google/genai` | Fast server thumbnails & multi-format conversion, resilient static/JS web scraping, resumable ZIPs, and optional Gemini AI. |
| **🧪 Testing & Tooling** | Node `node:test` · `tsx` · `tsc --noEmit` | Runs unit tests for video logic, previews, GIF export, and manual search in milliseconds with zero test-framework bloat. |

---

## 🚀 Quick Start

### 📋 Prerequisites
- **Node.js 20+** (22+ recommended) & **npm 10+**
- *(Optional)* **Python 3.10+** (`npm run setup:python`) for offline Face & ID clustering
- *(Optional)* **ComfyUI**, **SD WebUI / Forge**, **Ollama**, or **`llama.cpp`** for local AI

### 🔑 1. Environment Variables *(Optional)*
Copy `.env.example` to `.env`:

| Variable | Needed For |
| :--- | :--- |
| `GEMINI_API_KEY` | Cloud AI Image Gen / AI Edit, AI Human Face Filter & AI Assistant |
| `APP_URL` | Public origin URL (defaults to `http://localhost:3000`) |
| `CHROMIUM_PATH` | Local Chromium path for Playwright Instagram fallbacks |
| `GEMMA_*` | Local `llama-server` Gemma 4 E2B multimodal inference options |

### 💻 2. Install, Test & Launch
```bash
npm install       # Install dependencies
npm run dev       # Start FrameVault on http://localhost:3000
npm test          # Run unit test suite (node:test via tsx)
npm run lint      # Strict TypeScript check (tsc --noEmit)
npm run build     # Build production bundles
npm start         # Run production server
```

---

## 🔌 REST API Snapshot

Inspect **`GET /api/openapi.json`** or open **User Manual & Docs → Setup & REST API** inside the app for the live sandbox:

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service status, capabilities & active catalogs |
| `GET` | `/api/openapi.json` | Machine-readable OpenAPI 3.1.0 spec |
| `POST` | `/api/scrape` · `/discover-galleries` · `/nested` | Web, Picazor, Instagram & multi-gallery extraction |
| `GET/POST` | `/api/smb/discover` · `/shares` · `/browse` · `/file` | LAN SMB2/SMB3 discovery, browsing & Range `206` media streaming |
| `POST` | `/api/process` · `/api/convert` · `/api/gif` | Stateless grading, 8-format conversion & GIF89a generation |
| `POST` | `/api/download-zip` · `GET /api/download-file` | Resumable Range `206` `.ZIP` archives & master downloads |
| `POST` | `/api/ai/gemini/image-gen` · `/api/ai/local-image-gen` | Online Gemini & local ComfyUI / Forge / REST generation |
| `POST` | `/api/ai/workflow` · `/api/tasks/gallery` | Multi-stage AI gallery workflows & batch URL queues |
| `POST` | `/api/ai/human-face-filter` · `/classify-humans/*` | Portrait detection & offline identity clustering |
| `GET` | `/api/presets` · `/api/export-full-project` | Aspect/color/theme presets & downloadable codebase `.ZIP` |

---

## 📁 Project Layout

```text
├── docs/screenshots/      # UI screenshots featured above
├── next.config.ts         # Next.js 16 tuning, compression & headers
├── src/
│   ├── App.tsx            # Workspace shell, lazy studios & cross-studio handoffs
│   ├── app/api/           # Scrape, SMB streaming, sharp, ZIP, GIF & AI routes
│   ├── components/        # Modular React 19 studios, video player & GIF modal
│   ├── hooks/             # Marquee selection & keyboard shortcuts
│   ├── server/            # SMB client, sharp processing, crawlers & AI workers
│   └── utils/             # Pure logic, GIF89a encoder, User Manual & *.test.ts
```

---

## 🔒 Privacy & 📜 License

- 🛡️ Keep `.env` secrets, cookies, and personal media out of Git.
- 🧠 SMB passwords and session tokens live only in volatile server memory during active sessions — never in URLs or browser storage.
- 📄 Licensed under **Apache-2.0**.

<div align="center">

**Built for photographers, archivists, video tinkerers, and local-AI creators. Happy creating! ✨**

</div>
