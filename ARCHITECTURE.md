# FrameVault — Architecture Overview

FrameVault is a **local-first, full-stack media workstation** built on Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Node.js, and an optional Python ML worker. It is designed to run cleanly on a single machine with zero required cloud accounts or external databases.

---

## System Diagram

```mermaid
flowchart TB
  subgraph Client["Browser Client (React 19 + TypeScript)"]
    UI["9 Full-Width Studios & Unified Gallery\n(Capture, Local/SMB Gallery, Video/Audio Player,\nEditor, GIF89a, Face Sort, AI Gen, Pixel Blast, Settings)"]
    TanStack["TanStack React Layer\nQuery v5 · Table v9 · Virtual v3"]
    Pure["Pure Logic Modules (src/utils/*.ts)\n92 test files via tsx --test"]
    BrowserAPI["Browser APIs\nCanvas / WebCodecs / Blob URLs\nGIF Encoder & Video Frame Previews"]
    LocalStore["localStorage (Zero-Setup Defaults)\nGallery stars/ratings/tags · Player prefs,\nPixel Blast records & restart setup toggle"]
    MemToken["In-Memory Bearer Token\n(never saved to localStorage)"]
  end

  subgraph Server["Next.js 16 App Router Server (Node.js 22+)"]
    API["69 API Routes + catch-all\n(/api/* + /api/openapi.json)"]
    Auth["Optional Auth & Profile Sync\n(/api/auth/* · /api/profile/sync)\nscrypt + SHA-256 session hashes"]
    Media["Image & Archive Pipelines\nSharp resize/convert/GIF · JSZip"]
    Scraper["Web Capture & Proxy\ngot-scraping · Cheerio · Playwright fallback\nSSRF & URL validation"]
    SMB["SMB2/SMB3 Proxy & Discovery\n(@miguel-cagide/smb2 · mDNS / NetBIOS / WS-Discovery)\nHTTP 206 byte-range streaming"]
    SQLite[("Local SQLite (node:sqlite)\ndata/framevault.sqlite (WAL)\nusers · sessions · user_profiles\nalbums · settings · pixel_blast_decks/cards")]
    WorkerMgr["Python Worker Manager\n(pythonClassifierWorker.ts)\nJSON-over-stdio RPC"]
  end

  subgraph External["Local Hardware, LAN & Optional AI"]
    LAN["LAN NAS / SMB Shares\n(TCP 445)"]
    Py["Python Worker\n(python/human_classifier.py)\nInsightFace · MediaPipe · OpenCV · scikit-learn"]
    Web["Public Web / Image Hosts"]
    AI["Optional AI Providers\nGemini API · Ollama · ComfyUI · SD WebUI"]
  end

  UI --> Pure
  UI --> BrowserAPI
  UI --> LocalStore
  UI --> MemToken
  UI -->|"REST / Media Streaming"| API
  MemToken -.->|"Authorization: Bearer"| Auth

  API --> Auth
  API --> Media
  API --> Scraper
  API --> SMB
  API --> WorkerMgr
  API -.->|"Optional"| AI

  Auth --> SQLite
  SMB -->|"Ephemeral session pool"| LAN
  Scraper -->|"Safe HTTP / Headless"| Web
  WorkerMgr -->|"child_process spawn"| Py
```

---

## How the Layers Fit Together

1. **Frontend & Client-Side Processing (`src/components/`, `src/utils/`)**
   - Organizes UI into 9 full-width React 19 studios (opening directly into Capture Studio, with Settings pinned at the bottom above the account footer and Pixel Blast under Fun) sharing a unified design system and Lightbox media player.
   - Uses **TanStack React Query v5** for deduplicated SQLite workspace caching, **TanStack Table v9** for sortable scraped-link and gallery list tables, and **TanStack Virtual v3** for smooth virtualized album and gallery scrolling.
   - Keeps business logic (sorting, filtering, key generation, GIF export math, URL parsing, SMB path sanitization, and Pixel Blast's zero-allocation 2-ply AI rival) in **pure TypeScript modules** decoupled from React so they run directly under `tsx --test` (**92 test files**).
   - Handles privacy-sensitive operations directly in the browser: reading local folders via `blob:` URLs, generating video hover previews, clipping GIFs straight from playback, and persisting guest-mode metadata in `localStorage`.

2. **Next.js App Router API Layer (`src/app/api/`, `src/server/`)**
   - Exposes **69 functional route handlers** (plus `[...notFound]` and `/api/openapi.json`) grouped by domain: scraping/proxy, image processing, local directory tools, SMB2/SMB3, SQLite storage/backup/search, Pixel Blast decks/cards, AI integrations, optional auth/profile sync, and project export.
   - Keeps secrets (API keys, SMB credentials, password hashes) strictly server-side.

3. **Sharp, Scraping & Playwright Services**
   - **Sharp** handles fast server-side resizing, format conversion (JPEG/PNG/WebP/AVIF), and thumbnail generation without shipping heavy WASM codecs to the browser.
   - **got-scraping + Cheerio** handle lightweight HTML/gallery extraction first, falling back to **Playwright** (`playwright-core`) only when pages require headless JS rendering.
   - Outbound fetch helpers validate schemes and block private/loopback/metadata hosts before fetching user-supplied URLs.

4. **SMB2/SMB3 LAN Proxy (`src/server/smbService.ts`, `src/app/api/smb/*`)**
   - Browsers cannot speak SMB over TCP 445 directly, so the Node server acts as a controlled bridge.
   - Supports LAN discovery (mDNS `_smb._tcp.local`, NetBIOS NBSTAT, WS-Discovery, TCP 445 SMB2 Negotiate), share browsing, and ephemeral authenticated sessions.
   - `/api/smb/file` parses HTTP `Range` headers and returns **`206 Partial Content`** with `Accept-Ranges: bytes` and `Content-Range`, allowing smooth seeking in `<video>` and `<audio>` elements without downloading entire files first.

5. **Local SQLite & Optional Auth (`src/server/sqliteDb.ts`, `src/server/authLogic.ts`)**
   - Uses Node 22's built-in **`node:sqlite`** (`DatabaseSync`) with WAL journaling, foreign keys, and **prepared statements**—zero cloud setup and zero native C++ addon builds.
   - Three normalized tables: `users`, `sessions` (with `ON DELETE CASCADE`), and `user_profiles`.
   - Passwords use per-user salted `scrypt` + `timingSafeEqual`; session tokens are stored only as **SHA-256 hashes** on the server and kept strictly in JS memory on the client (`Authorization: Bearer`). Secret-like fields (API keys, cookies, passwords, session keys) are recursively stripped before saving profiles.

6. **Python ML Worker (`src/server/pythonClassifierWorker.ts`, `python/human_classifier.py`)**
   - Isolates heavy native CV/ML dependencies (`insightface`, `mediapipe`, `onnxruntime`, `opencv-python-headless`, `scikit-learn`) inside a separate Python child process managed by `pythonEnvSetup.ts`.
   - Communicates via line-delimited JSON over stdio so Node's event loop stays responsive and Python crashes can't bring down the web server.

7. **Next.js 16 Modular Structure & Automated Guardrails**
   - **Thin Route Layer (`src/app/api/`, `src/app/view-image/route.ts`)**: Route handlers validate input, delegate work to `src/server/*`, and format HTTP responses.
   - **Domain-Split Backend Services (`src/server/`)**: Large services use barrel facades over focused modules (for example, `src/server/smbService.ts` re-exports `src/server/smb/{smbTypes,smbSessions,smbDiscovery,smbBrowser,smbFileReader}.ts`).
   - **Pure Client/Shared Logic (`src/utils/`)**: Business logic and workflow builders are decoupled from React and split by feature (for example, `src/utils/image-gen/comfyWorkflowUtils.ts` re-exports `src/utils/image-gen/comfy/{comfyTypesAndPresets,comfyCapabilities,comfyGraphBuilder,comfyTemplateInspector}.ts`).
   - **Feature-Scoped UI & Hooks (`src/components/<feature>/`)**: Oversized studio components are decomposed into cohesive hooks and panel subcomponents (`hooks/`, `*Inspector.tsx`, `*TransportBar.tsx`, `*Card.tsx`, `*Section.tsx`).
   - **Automated Boundary & Size Tests (`src/server/boundary.test.ts`)**: Fails CI/tests if any non-server module imports `@/server/*`, relative `server/`, or Node-only packages (`node:*`, `sharp`, `playwright-core`, `got-scraping`, `@miguel-cagide/smb2`), or if any `.ts`/`.tsx` source file in `src/` exceeds **2,000 lines**.

---

## Key Request Flows

- **Seeking a LAN SMB video:** Browser `<video>` requests `/api/smb/file?sessionId=...&path=...` with a `Range: bytes=...` header → route validates the session and path → `smbService` reads only that byte slice over SMB2/3 → server responds `206 Partial Content` with `Content-Range`.
- **Optional profile sync:** User signs in via `POST /api/auth/login` → server verifies `scrypt` hash, stores SHA-256 token hash in SQLite, returns opaque token → client holds token in memory → `PUT`/`GET /api/profile/sync` saves or restores theme, workspace prefs, export presets, and gallery metadata.

---

## Honest Trade-Offs & Limitations

| Decision | Why I Chose It | Honest Trade-Off |
| --- | --- | --- |
| **`localStorage` defaults + optional `node:sqlite`** | Zero-setup privacy and offline usability; works immediately after cloning without running Postgres or Docker. | Not built for multi-device sync or concurrent multi-user writes. `node:sqlite` is also still experimental in Node 22. |
| **In-memory bearer token (no auth cookie)** | Avoids CSRF risks and works reliably inside sandboxed iframes and `localhost`. | Signing state resets on a full page refresh (users simply sign back in if they want to sync). |
| **In-memory SMB sessions & synchronous batch routes** | Simple, fast, and avoids external infrastructure dependencies for a single-user local tool. | Won't scale across multiple server instances or serverless cold starts; long jobs lack durable queues/retries. |
| **Single Next.js monolith (UI + 69 API routes)** | Shared TypeScript types, one dev command (`bun run dev`), and easy navigation for a portfolio app. | Larger blast radius and heavier bundle/dependency footprint than splitting media workers into separate services. |
| **No cloud storage for user media** | Keeps user photos/videos strictly on local disk or LAN shares; avoids egress/storage costs. | Shareable links or cross-device media access aren't available without object storage (e.g., S3/GCS/R2). |

---

## What I'd Change for Multi-User Production

1. **Database:** Replace `node:sqlite` with **PostgreSQL + Drizzle ORM** (with versioned migrations) for concurrent writes, indexing, and real multi-device sync.
2. **Background Jobs:** Move scraping, batch Sharp conversions, and Python clustering behind a durable queue (e.g., **Redis + BullMQ**) with job status polling/SSE, retries, and cancellation.
3. **Auth & Deployment:** Use standard `HttpOnly; Secure; SameSite` cookies (or OAuth/OIDC) plus rate limiting, structured logging, a multi-stage **`Dockerfile`** (Node + Python + Playwright), and a GitHub Actions CI pipeline running `lint`, `test`, and `build`.
4. **Shared Session State:** Store ephemeral session metadata in Redis or avoid stateful SMB sessions outside trusted local/self-hosted deployments.
