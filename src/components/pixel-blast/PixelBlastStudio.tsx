'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bomb,
  Bot,
  ChevronLeft,
  ChevronRight,
  Dices,
  Download,
  Expand,
  Film,
  FolderOpen,
  Gamepad2,
  ImagePlus,
  Images,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Trophy,
  Upload,
  User,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import {
  PIXEL_BLAST_CURATED_IMAGES,
  type PixelBlastImageItem,
} from '@/utils/pixel-blast/pixelBlastAssets';
import {
  applyCustomOrderAndExclusions,
  filterCardsForDeck,
  moveDeckCardByDelta,
  moveDeckCardToTarget,
  pickNextDeckAfterDelete,
  pickSelectedImageForDeck,
  removeDeckCard,
  resolveActiveDeckId,
} from '@/utils/pixel-blast/pixelBlastDeckLogic';
import {
  filterFolderImageFiles,
  formatRelativeSubfolderLabel,
  getFolderRootLabel,
  getSubfolderCount,
  pickRandomIndex,
  stripImageExtension,
} from '@/utils/pixel-blast/pixelBlastFolderLogic';
import { pixelBlastAudio } from '@/utils/pixel-blast/pixelBlastAudio';
import { pixelBlastMusic } from '@/utils/pixel-blast/pixelBlastMusic';
import {
  DEFAULT_PIXEL_BLAST_MUSIC_PREFS,
  PIXEL_BLAST_MUSIC_TRACKS,
  getMusicTrackById,
  readPixelBlastMusicPrefs,
  writePixelBlastMusicPrefs,
  type PixelBlastMusicPrefs,
  type PixelBlastMusicTrackId,
} from '@/utils/pixel-blast/pixelBlastMusicLogic';
import {
  RIVAL_DIFFICULTY_OPTIONS,
  chooseRivalMove,
  formatRaceClock,
  getRivalDifficultyConfig,
  type RivalDifficulty,
} from '@/utils/pixel-blast/pixelBlastRivalLogic';
import { RivalBoardCanvas } from '@/components/pixel-blast/RivalBoardCanvas';
import {
  FRENZY_SCORE_STEP,
  GRID_SIZE_OPTIONS,
  VIVID_BLOCK_PALETTE,
  advanceToNextLevel,
  canPlaceShape,
  computeRevealProgress,
  computeSmartBoardGeometry,
  createInitialBoard,
  createInitialGameState,
  findAnyValidPlacement,
  getPreviewLinesOnPlacement,
  getShapeById,
  placeShapeAndResolve,
  readPixelBlastRecords,
  triggerBlastPowerUp,
  writePixelBlastRecords,
  type PixelBlastGameState,
  type PixelBlastGridSize,
  type PixelBlastMode,
  type PixelBlastRecords,
} from '@/utils/pixel-blast/pixelBlastLogic';
import {
  createPixelBlastDeckInSqlite,
  deletePixelBlastCardFromSqlite,
  deletePixelBlastDeckInSqlite,
  fetchPixelBlastDecksAndCardsFromSqlite,
  fetchWorkspaceStateFromSqlite,
  movePixelBlastCardToDeckInSqlite,
  renamePixelBlastDeckInSqlite,
  reorderPixelBlastCardsInSqlite,
  savePixelBlastCardFilesToSqlite,
  savePixelBlastUrlCardToSqlite,
  saveWorkspaceSettingToSqlite,
  type PixelBlastDeck,
} from '@/utils/core/workspaceSqliteClient';
import {
  SQLITE_KV_KEYS,
  sanitizePixelBlastSessionSnapshot,
} from '@/utils/core/workspacePersistenceLogic';

export interface PixelBlastIncomingImage {
  item: ScrapedImage;
  nonce: number;
  sourceLabel?: string;
}

interface PixelBlastStudioProps {
  extractedImages: ScrapedImage[];
  trayImages: ScrapedImage[];
  incomingImage?: PixelBlastIncomingImage | null;
  onSendToImageEditor: (targets: ScrapedImage[]) => void;
  onSendToGifMaker: (targets: ScrapedImage[]) => void;
  onSendToImageGen: (target: ScrapedImage) => void;
  onStageInTray: (targets: ScrapedImage[], customNotice?: string) => void;
  onNotify?: (message: string) => void;
}

type ImageDeckTab = 'curated' | 'capture' | 'tray';
type PixelBlastViewMode = 'standard' | 'full';
type PixelBlastOpponentMode = 'solo' | 'rival';
type RaceEndReason = 'completed' | 'player_stuck' | 'rival_stuck';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface Star {
  x: number;
  y: number;
  speed: number;
  size: number;
  alpha: number;
}

interface CodeGlyph {
  char: string;
  color: string;
  speed: number;
  phase: number;
}

const ASCII_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*+=-';
const CODE_COLORS = [
  '#38bdf8',
  '#4ade80',
  '#c084fc',
  '#fbbf24',
  '#fb7185',
  '#2dd4bf',
  '#818cf8',
];

function inferImageFormat(filename: string): ScrapedImage['format'] {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'png';
  if (lower.endsWith('.webp')) return 'webp';
  if (lower.endsWith('.gif')) return 'gif';
  if (lower.endsWith('.avif')) return 'avif';
  if (lower.endsWith('.svg')) return 'svg';
  return 'jpg';
}

function toScrapedImage(item: PixelBlastImageItem): ScrapedImage {
  const w = item.width || 1024;
  const h = item.height || 1024;
  return {
    id: `pb-${item.id}-${Date.now()}`,
    thumbnailUrl: item.thumbnailUrl || item.url,
    fullUrl: item.url,
    isUnshrunk: false,
    unshrinkMethod: 'Pixel Blast Studio',
    altText: item.title,
    format: inferImageFormat(item.filename),
    width: w,
    height: h,
    aspectRatio: `${w}:${h}`,
    resolutionTier: w >= 1920 ? '4k' : w >= 1000 ? 'hd' : 'medium',
    filename: item.filename,
    sourceContext: 'Pixel Blast',
  };
}

function fromScrapedImage(
  img: ScrapedImage,
  sourceKind: 'capture' | 'tray',
  sourceLabel: string
): PixelBlastImageItem {
  return {
    id: `${sourceKind}-${img.id}`,
    title: img.altText || img.filename || 'FrameVault Image',
    sourceLabel,
    sourceKind,
    url: img.fullUrl || img.thumbnailUrl,
    thumbnailUrl: img.thumbnailUrl || img.fullUrl,
    filename: img.filename || 'pixel_blast_image.jpg',
    width: img.width,
    height: img.height,
  };
}

const DIRECT_SQLITE_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

async function prepareImageBlobForSqlite(
  file: Blob,
  filename: string
): Promise<{ blob: Blob; filename: string; width?: number; height?: number } | null> {
  const mime = (file.type || '').toLowerCase();
  if (DIRECT_SQLITE_IMAGE_MIMES.has(mime) && file.size > 0 && file.size <= 9_500_000) {
    return { blob: file, filename };
  }
  if (typeof document === 'undefined' || typeof URL === 'undefined') return null;

  const tempUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = tempUrl;
    });
    const natW = img.naturalWidth || 1024;
    const natH = img.naturalHeight || 1024;
    const maxDim = 2048;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const outBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.9)
    );
    if (!outBlob) return null;
    const baseName = filename.replace(/\.[^.]+$/, '') || 'artwork';
    return { blob: outBlob, filename: `${baseName}.webp`, width: w, height: h };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(tempUrl);
  }
}

function drawBeveledBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  outer: string,
  inner: string,
  alpha = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  const pad = Math.max(1, Math.floor(size * 0.08));
  const stroke = Math.max(1.5, Math.floor(size * 0.09));
  ctx.fillStyle = '#09090b';
  ctx.fillRect(x + 0.5, y + 0.5, size - 1, size - 1);

  ctx.strokeStyle = outer;
  ctx.lineWidth = stroke;
  ctx.strokeRect(
    x + stroke * 0.6,
    y + stroke * 0.6,
    size - stroke * 1.2,
    size - stroke * 1.2
  );

  const innerPad = Math.max(stroke + 1, pad + stroke * 0.7);
  if (size - innerPad * 2 > 1) {
    ctx.fillStyle = inner;
    ctx.fillRect(x + innerPad, y + innerPad, size - innerPad * 2, size - innerPad * 2);
  }
  ctx.restore();
}

const ShapePreviewCanvas: React.FC<{
  shapeId: number;
  colorIndex: number;
  label: string;
}> = ({ shapeId, colorIndex, label }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const shape = getShapeById(shapeId);
  const color = VIVID_BLOCK_PALETTE[colorIndex % VIVID_BLOCK_PALETTE.length];

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cell = 24;
    const totalW = shape.cols * cell;
    const totalH = shape.rows * cell;
    const ox = Math.floor((w - totalW) / 2);
    const oy = Math.floor((h - totalH) / 2);

    for (const [dr, dc] of shape.cells) {
      drawBeveledBlock(ctx, ox + dc * cell, oy + dr * cell, cell, color.outer, color.inner);
    }
  }, [shape, color]);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
        {label}
      </span>
      <div className="w-[74px] h-[66px] rounded-xl bg-[#0B0B0F] border border-[var(--fv-border)] flex items-center justify-center">
        <canvas ref={ref} width={64} height={58} className="w-[64px] h-[58px]" />
      </div>
      <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
        {shape.name}
      </span>
    </div>
  );
};

export const PixelBlastStudio: React.FC<PixelBlastStudioProps> = ({
  extractedImages,
  trayImages,
  incomingImage,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToImageGen,
  onStageInTray,
  onNotify,
}) => {
  const [gridSize, setGridSize] = useState<PixelBlastGridSize>(16);
  const [keepAspectRatio, setKeepAspectRatio] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<PixelBlastViewMode>('standard');
  const [opponentMode, setOpponentMode] = useState<PixelBlastOpponentMode>('solo');
  const [rivalDifficulty, setRivalDifficulty] = useState<RivalDifficulty>('medium');
  const [showSetupOnRestart, setShowSetupOnRestart] = useState<boolean>(false);
  const [rivalState, setRivalState] = useState<PixelBlastGameState | null>(null);
  const [raceElapsedSec, setRaceElapsedSec] = useState<number>(0);
  const [raceWinner, setRaceWinner] = useState<'player' | 'rival' | null>(null);
  const [raceEndReason, setRaceEndReason] = useState<RaceEndReason | null>(null);
  const [raceScores, setRaceScores] = useState<{ player: number; rival: number }>({
    player: 0,
    rival: 0,
  });
  const [loadedImageDims, setLoadedImageDims] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [mode, setMode] = useState<PixelBlastMode>('timed');
  const [records, setRecords] = useState<PixelBlastRecords>(() => ({
    topScore: 0,
    bestLevel: 1,
    totalImagesRevealed: 0,
    soundEnabled: true,
  }));
  const [musicPrefs, setMusicPrefs] = useState<PixelBlastMusicPrefs>(() => ({
    ...DEFAULT_PIXEL_BLAST_MUSIC_PREFS,
  }));
  const [isMusicPreviewing, setIsMusicPreviewing] = useState(false);
  const [gameState, setGameState] = useState<PixelBlastGameState>(() => ({
    ...createInitialGameState(16, 'timed'),
    phase: 'TITLE',
  }));
  const [deckTab, setDeckTab] = useState<ImageDeckTab>('curated');
  const [decks, setDecks] = useState<PixelBlastDeck[]>(() => [
    { id: 'default', name: 'Main Deck', sortOrder: 0, cardCount: 0, createdAt: 0, updatedAt: 0 },
  ]);
  const [activeDeckId, setActiveDeckId] = useState<string>('default');
  const [deckActionMode, setDeckActionMode] = useState<
    'idle' | 'create' | 'rename' | 'confirm-delete'
  >('idle');
  const [deckNameDraft, setDeckNameDraft] = useState<string>('');
  const [deckActionBusy, setDeckActionBusy] = useState<boolean>(false);
  const [uploadedItems, setUploadedItems] = useState<PixelBlastImageItem[]>([]);
  const [hiddenExternalIds, setHiddenExternalIds] = useState<string[]>([]);
  const [captureOrderIds, setCaptureOrderIds] = useState<string[]>([]);
  const [trayOrderIds, setTrayOrderIds] = useState<string[]>([]);
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [dragOverCardId, setDragOverCardId] = useState<string | null>(null);
  const [folderFiles, setFolderFiles] = useState<File[]>([]);
  const [folderMeta, setFolderMeta] = useState<{
    rootName: string;
    subfolderCount: number;
  } | null>(null);
  const [activeFolderIndex, setActiveFolderIndex] = useState<number>(-1);
  const [activeFolderItem, setActiveFolderItem] = useState<PixelBlastImageItem | null>(null);
  const [selectedImageId, setSelectedImageId] = useState<string>(
    PIXEL_BLAST_CURATED_IMAGES[0]?.id ?? ''
  );
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const [calloutBanner, setCalloutBanner] = useState<{
    text: string;
    kind: PixelBlastGameState['lastClearKind'];
    id: number;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullStageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const luckyObjectUrlRef = useRef<string | null>(null);
  const lastIncomingNonceRef = useRef<number>(0);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const hoverCellRef = useRef<{ row: number; col: number } | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const starsRef = useRef<Star[]>([]);
  const glyphsRef = useRef<CodeGlyph[][]>([]);
  const stateRef = useRef<PixelBlastGameState>(gameState);
  const rivalStateRef = useRef<PixelBlastGameState | null>(rivalState);
  const opponentModeRef = useRef<PixelBlastOpponentMode>(opponentMode);
  const rivalDifficultyRef = useRef<RivalDifficulty>(rivalDifficulty);
  const raceWinnerRef = useRef<'player' | 'rival' | null>(raceWinner);
  const raceElapsedSecRef = useRef<number>(raceElapsedSec);
  const recordsRef = useRef<PixelBlastRecords>(records);
  const calloutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepAspectRatioRef = useRef<boolean>(keepAspectRatio);
  const clampedFrameRef = useRef<boolean>(false);
  const hasHydratedSqliteRef = useRef<boolean>(false);
  const [fullStageSize, setFullStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  stateRef.current = gameState;
  rivalStateRef.current = rivalState;
  opponentModeRef.current = opponentMode;
  rivalDifficultyRef.current = rivalDifficulty;
  raceWinnerRef.current = raceWinner;
  raceElapsedSecRef.current = raceElapsedSec;
  recordsRef.current = records;
  keepAspectRatioRef.current = keepAspectRatio;

  const uploadedItemsRef = useRef<PixelBlastImageItem[]>(uploadedItems);
  uploadedItemsRef.current = uploadedItems;
  const activeDeckIdRef = useRef<string>(activeDeckId);
  activeDeckIdRef.current = activeDeckId;
  const showSetupOnRestartRef = useRef<boolean>(showSetupOnRestart);
  showSetupOnRestartRef.current = showSetupOnRestart;

  // Hydrate persisted records, music preferences, saved decks & image cards, and game session from localStorage + SQLite
  useEffect(() => {
    setRecords(readPixelBlastRecords());
    setMusicPrefs(readPixelBlastMusicPrefs());
    try {
      const savedRestartPref = window.localStorage.getItem('fv_pixel_blast_setup_on_restart_v1');
      if (savedRestartPref === 'true') {
        setShowSetupOnRestart(true);
      }
    } catch {
      // ignore storage access errors
    }

    let cancelled = false;
    void Promise.all([
      fetchWorkspaceStateFromSqlite(),
      fetchPixelBlastDecksAndCardsFromSqlite(),
    ])
      .then(([ws, deckBundle]) => {
        if (cancelled) return;

        const restoredDecks: PixelBlastDeck[] =
          deckBundle && deckBundle.decks.length > 0
            ? deckBundle.decks
            : [
                {
                  id: 'default',
                  name: 'Main Deck',
                  sortOrder: 0,
                  cardCount: 0,
                  createdAt: 0,
                  updatedAt: 0,
                },
              ];

        const restoredCards: PixelBlastImageItem[] =
          deckBundle && Array.isArray(deckBundle.cards)
            ? deckBundle.cards.map((c) => ({
                id: c.id,
                deckId: c.deckId || 'default',
                title: c.title,
                sourceLabel: c.sourceLabel,
                sourceKind: c.sourceKind,
                url: c.url,
                thumbnailUrl: c.thumbnailUrl,
                filename: c.filename,
                ...(typeof c.width === 'number' ? { width: c.width } : {}),
                ...(typeof c.height === 'number' ? { height: c.height } : {}),
              }))
            : [];

        if (ws?.settings) {
          const s = ws.settings;
          if (s.pixelBlastRecords && typeof s.pixelBlastRecords === 'object') {
            const rec = s.pixelBlastRecords as Partial<PixelBlastRecords>;
            const synced = writePixelBlastRecords({
              topScore: Math.max(0, Math.round(Number(rec.topScore) || 0)),
              bestLevel: Math.max(1, Math.round(Number(rec.bestLevel) || 1)),
              totalImagesRevealed: Math.max(
                0,
                Math.round(Number(rec.totalImagesRevealed) || 0)
              ),
              soundEnabled: typeof rec.soundEnabled === 'boolean' ? rec.soundEnabled : true,
            });
            setRecords(synced);
          }

          if (s.pixelBlastMusic && typeof s.pixelBlastMusic === 'object') {
            const m = s.pixelBlastMusic as Partial<PixelBlastMusicPrefs>;
            const validTrack = PIXEL_BLAST_MUSIC_TRACKS.some((t) => t.id === m.trackId)
              ? (m.trackId as PixelBlastMusicTrackId)
              : DEFAULT_PIXEL_BLAST_MUSIC_PREFS.trackId;
            const rawVol = Number(m.volume);
            const syncedMusic = writePixelBlastMusicPrefs({
              enabled:
                typeof m.enabled === 'boolean'
                  ? m.enabled
                  : DEFAULT_PIXEL_BLAST_MUSIC_PREFS.enabled,
              trackId: validTrack,
              volume: Number.isFinite(rawVol)
                ? Math.min(1, Math.max(0, rawVol))
                : DEFAULT_PIXEL_BLAST_MUSIC_PREFS.volume,
            });
            setMusicPrefs(syncedMusic);
          }

          const snap =
            lastIncomingNonceRef.current === 0 && s.pixelBlastSession
              ? sanitizePixelBlastSessionSnapshot(s.pixelBlastSession)
              : null;

          if (lastIncomingNonceRef.current === 0) {
            const resolvedDeckId = resolveActiveDeckId(restoredDecks, snap?.activeDeckId);
            setDecks(restoredDecks);
            setActiveDeckId(resolvedDeckId);

            const mergedDeck = [...restoredCards];
            if (snap?.uploadedItems) {
              const seenIds = new Set(mergedDeck.map((c) => c.id));
              for (const legacyItem of snap.uploadedItems) {
                if (!seenIds.has(legacyItem.id)) {
                  mergedDeck.push({ ...legacyItem, deckId: resolvedDeckId });
                  seenIds.add(legacyItem.id);
                }
              }
            }
            if (mergedDeck.length > 0) {
              setUploadedItems(mergedDeck);
            }

            const activeDeckCards = filterCardsForDeck(mergedDeck, resolvedDeckId);

            if (snap) {
              setGridSize(snap.gridSize);
              setKeepAspectRatio(snap.keepAspectRatio);
              setOpponentMode(snap.opponentMode);
              setRivalDifficulty(snap.rivalDifficulty);
              setMode(snap.mode);

              if (snap.hiddenExternalIds && snap.hiddenExternalIds.length > 0) {
                setHiddenExternalIds(snap.hiddenExternalIds);
              }
              if (snap.captureOrderIds && snap.captureOrderIds.length > 0) {
                setCaptureOrderIds(snap.captureOrderIds);
              }
              if (snap.trayOrderIds && snap.trayOrderIds.length > 0) {
                setTrayOrderIds(snap.trayOrderIds);
              }

              const candidates: PixelBlastImageItem[] = [
                ...activeDeckCards,
                ...PIXEL_BLAST_CURATED_IMAGES,
                ...extractedImages.map((img) => fromScrapedImage(img, 'capture', 'Capture Studio')),
                ...trayImages.map((img) => fromScrapedImage(img, 'tray', 'Working Tray')),
              ];
              if (
                snap.selectedImageId &&
                candidates.some((item) => item.id === snap.selectedImageId)
              ) {
                setSelectedImageId(snap.selectedImageId);
              } else if (activeDeckCards[0]) {
                setSelectedImageId(activeDeckCards[0].id);
              } else if (mergedDeck[0]) {
                setSelectedImageId(mergedDeck[0].id);
              }

              if (snap.gameState) {
                setGameState(snap.gameState);
              }
              if (snap.rivalState) {
                setRivalState(snap.rivalState);
              }
              setRaceElapsedSec(snap.raceElapsedSec);
              setRaceScores(snap.raceScores);
            } else if (activeDeckCards[0]) {
              setSelectedImageId(activeDeckCards[0].id);
            } else if (restoredCards[0]) {
              setSelectedImageId(restoredCards[0].id);
            }
          } else {
            // Preserve saved decks and cards non-destructively without disturbing an active incoming game
            setDecks(restoredDecks);
            if (restoredCards.length > 0) {
              setUploadedItems((prev) => {
                const seenIds = new Set(prev.map((c) => c.id));
                const extras = restoredCards.filter((c) => !seenIds.has(c.id));
                return extras.length > 0 ? [...prev, ...extras] : prev;
              });
            }
          }
        } else if (lastIncomingNonceRef.current === 0) {
          const resolvedDeckId = resolveActiveDeckId(restoredDecks, 'default');
          setDecks(restoredDecks);
          setActiveDeckId(resolvedDeckId);
          if (restoredCards.length > 0) {
            setUploadedItems(restoredCards);
            const activeDeckCards = filterCardsForDeck(restoredCards, resolvedDeckId);
            setSelectedImageId((activeDeckCards[0] || restoredCards[0]).id);
          }
        } else {
          setDecks(restoredDecks);
          if (restoredCards.length > 0) {
            setUploadedItems((prev) => {
              const seenIds = new Set(prev.map((c) => c.id));
              const extras = restoredCards.filter((c) => !seenIds.has(c.id));
              return extras.length > 0 ? [...prev, ...extras] : prev;
            });
          }
        }

        hasHydratedSqliteRef.current = true;
      })
      .catch(() => {
        if (!cancelled) {
          hasHydratedSqliteRef.current = true;
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Build available image pool (scoped by active deck + respecting custom card order and per-card deletions)
  const rawCaptureItems = useMemo(
    () =>
      extractedImages
        .filter((img) => Boolean(img.fullUrl || img.thumbnailUrl))
        .slice(0, 24)
        .map((img) => fromScrapedImage(img, 'capture', 'Capture Studio')),
    [extractedImages]
  );

  const rawTrayItems = useMemo(
    () =>
      trayImages
        .filter((img) => Boolean(img.fullUrl || img.thumbnailUrl))
        .slice(0, 24)
        .map((img) => fromScrapedImage(img, 'tray', 'Working Tray')),
    [trayImages]
  );

  const captureItems = useMemo(
    () => applyCustomOrderAndExclusions(rawCaptureItems, captureOrderIds, hiddenExternalIds),
    [rawCaptureItems, captureOrderIds, hiddenExternalIds]
  );

  const trayItems = useMemo(
    () => applyCustomOrderAndExclusions(rawTrayItems, trayOrderIds, hiddenExternalIds),
    [rawTrayItems, trayOrderIds, hiddenExternalIds]
  );

  const activeDeckUploadedItems = useMemo(
    () => filterCardsForDeck(uploadedItems, activeDeckId),
    [uploadedItems, activeDeckId]
  );

  const deckCardCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const card of uploadedItems) {
      const dId = card.deckId || 'default';
      counts.set(dId, (counts.get(dId) || 0) + 1);
    }
    return counts;
  }, [uploadedItems]);

  const activeDeckObj = useMemo(
    () => decks.find((d) => d.id === activeDeckId) || decks[0] || null,
    [decks, activeDeckId]
  );

  const curatedPlusUploaded = useMemo(
    () => [
      ...(activeFolderItem ? [activeFolderItem] : []),
      ...activeDeckUploadedItems,
      ...PIXEL_BLAST_CURATED_IMAGES,
    ],
    [activeFolderItem, activeDeckUploadedItems]
  );

  const activeDeckItems = useMemo(() => {
    if (deckTab === 'capture') return captureItems;
    if (deckTab === 'tray') return trayItems;
    return curatedPlusUploaded;
  }, [deckTab, captureItems, trayItems, curatedPlusUploaded]);

  const allImages = useMemo(
    () => [
      ...(activeFolderItem ? [activeFolderItem] : []),
      ...activeDeckUploadedItems,
      ...PIXEL_BLAST_CURATED_IMAGES,
      ...captureItems,
      ...trayItems,
    ],
    [activeFolderItem, activeDeckUploadedItems, captureItems, trayItems]
  );

  const currentImage = useMemo<PixelBlastImageItem | null>(
    () =>
      allImages.find((item) => item.id === selectedImageId) ||
      allImages[0] ||
      PIXEL_BLAST_CURATED_IMAGES[0] ||
      null,
    [allImages, selectedImageId]
  );

  const canMoveCurrentCardToOtherDeck = useMemo(
    () =>
      decks.length > 1 &&
      Boolean(currentImage) &&
      activeDeckUploadedItems.some((c) => c.id === currentImage?.id),
    [decks.length, currentImage, activeDeckUploadedItems]
  );

  // Persist active Pixel Blast session (board, score, rival, settings, and active deck state) to SQLite
  useEffect(() => {
    if (!hasHydratedSqliteRef.current) return;
    const snapshot = sanitizePixelBlastSessionSnapshot({
      gridSize,
      keepAspectRatio,
      opponentMode,
      rivalDifficulty,
      mode,
      selectedImageId,
      activeDeckId,
      uploadedItems: activeDeckUploadedItems.slice(0, 16),
      hiddenExternalIds,
      captureOrderIds,
      trayOrderIds,
      gameState,
      rivalState,
      raceElapsedSec,
      raceScores,
      savedAt: Date.now(),
    });
    if (snapshot) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.pixelBlastSession, snapshot, 300, 800);
    }
  }, [
    gridSize,
    keepAspectRatio,
    opponentMode,
    rivalDifficulty,
    mode,
    selectedImageId,
    activeDeckId,
    activeDeckUploadedItems,
    hiddenExternalIds,
    captureOrderIds,
    trayOrderIds,
    gameState,
    rivalState,
    raceElapsedSec,
    raceScores,
  ]);

  // Clean up lucky folder object URL on unmount
  useEffect(() => {
    return () => {
      if (luckyObjectUrlRef.current) {
        URL.revokeObjectURL(luckyObjectUrlRef.current);
        luckyObjectUrlRef.current = null;
      }
    };
  }, []);

  // Enable recursive folder selection on hidden input
  useEffect(() => {
    const el = folderInputRef.current;
    if (!el) return;
    el.setAttribute('webkitdirectory', '');
    el.setAttribute('directory', '');
  }, []);

  // Accept incoming images sent from Capture Studio, Gallery, SMB Gallery, or Working Tray
  useEffect(() => {
    if (!incomingImage || incomingImage.nonce === lastIncomingNonceRef.current) return;
    lastIncomingNonceRef.current = incomingImage.nonce;
    const targetDeckId = activeDeckIdRef.current || 'default';
    const item = fromScrapedImage(
      incomingImage.item,
      'capture',
      incomingImage.sourceLabel || 'FrameVault Studio'
    );
    const incomingId = `pbcard_sent_${incomingImage.nonce}_${Math.random().toString(36).slice(2, 7)}`;
    const mapped: PixelBlastImageItem = {
      ...item,
      id: incomingId,
      deckId: targetDeckId,
      sourceKind: 'upload',
      sourceLabel: incomingImage.sourceLabel || 'FrameVault Studio',
    };
    setUploadedItems((prev) => {
      const deduped = prev.filter(
        (p) => !(p.url === mapped.url && (p.deckId || 'default') === targetDeckId)
      );
      return [mapped, ...deduped];
    });
    setSelectedImageId(mapped.id);
    setDeckTab('curated');
    particlesRef.current = [];
    setCalloutBanner(null);
    setIsMusicPreviewing(false);
    setRaceWinner(null);
    setRaceEndReason(null);
    raceWinnerRef.current = null;
    setRaceElapsedSec(0);
    const isRival = opponentModeRef.current === 'rival';
    const effectiveMode: PixelBlastMode = isRival ? 'relaxed' : mode;
    const incomingDims =
      mapped.width && mapped.height && mapped.width > 0 && mapped.height > 0
        ? { width: mapped.width, height: mapped.height }
        : { width: 1, height: 1 };
    const geom = computeSmartBoardGeometry({
      baseGridSize: gridSize,
      imageWidth: incomingDims.width,
      imageHeight: incomingDims.height,
      keepAspectRatio: keepAspectRatioRef.current,
      maxCanvasSide: 640,
    });
    setGameState(
      createInitialGameState(gridSize, effectiveMode, Math.random, {
        rows: geom.rows,
        cols: geom.cols,
      })
    );
    if (isRival) {
      setRivalState(
        createInitialGameState(gridSize, 'relaxed', Math.random, {
          rows: geom.rows,
          cols: geom.cols,
        })
      );
    } else {
      setRivalState(null);
    }
    onNotify?.(`Started Pixel Blast with "${mapped.title}"!`);

    // Persist sent image into SQLite pixel_blast_cards scoped to targetDeckId
    const rawUrl = mapped.url;
    void (async () => {
      let saved: Awaited<ReturnType<typeof savePixelBlastCardFilesToSqlite>> = null;
      if (rawUrl.startsWith('blob:') || rawUrl.startsWith('/api/smb/') || rawUrl.startsWith('data:')) {
        try {
          const resp = await fetch(rawUrl);
          if (resp.ok) {
            const rawBlob = await resp.blob();
            const prepared = await prepareImageBlobForSqlite(rawBlob, mapped.filename);
            if (prepared) {
              saved = await savePixelBlastCardFilesToSqlite(
                [
                  {
                    id: mapped.id,
                    deckId: targetDeckId,
                    file: prepared.blob,
                    title: mapped.title,
                    sourceLabel: mapped.sourceLabel,
                    sourceKind: 'upload',
                    filename: prepared.filename,
                    width: prepared.width ?? mapped.width,
                    height: prepared.height ?? mapped.height,
                  },
                ],
                targetDeckId
              );
            }
          }
        } catch {
          // fallback below for data/http urls
        }
      }
      if (!saved && (rawUrl.startsWith('http://') || rawUrl.startsWith('https://') || rawUrl.startsWith('data:'))) {
        saved = await savePixelBlastUrlCardToSqlite({
          id: mapped.id,
          deckId: targetDeckId,
          title: mapped.title,
          sourceLabel: mapped.sourceLabel,
          sourceKind: 'upload',
          filename: mapped.filename,
          url: rawUrl,
          width: mapped.width,
          height: mapped.height,
        });
      }
      if (saved) {
        const persisted = saved.find((c) => c.id === mapped.id);
        if (persisted) {
          setUploadedItems((prev) =>
            prev.map((p) =>
              p.id === mapped.id
                ? {
                    ...p,
                    deckId: persisted.deckId,
                    url: persisted.url,
                    thumbnailUrl: persisted.thumbnailUrl,
                  }
                : p
            )
          );
        }
      }
    })();
  }, [incomingImage, gridSize, mode, onNotify]);

  // Compute smart square-cell board geometry for the current image
  const effectiveImageDims = useMemo(() => {
    if (loadedImageDims && loadedImageDims.width > 0 && loadedImageDims.height > 0) {
      return loadedImageDims;
    }
    if (
      currentImage?.width &&
      currentImage?.height &&
      currentImage.width > 0 &&
      currentImage.height > 0
    ) {
      return { width: currentImage.width, height: currentImage.height };
    }
    return { width: 1, height: 1 };
  }, [loadedImageDims, currentImage?.width, currentImage?.height]);

  const boardGeometry = useMemo(
    () =>
      computeSmartBoardGeometry({
        baseGridSize: gridSize,
        imageWidth: effectiveImageDims.width,
        imageHeight: effectiveImageDims.height,
        keepAspectRatio,
        maxCanvasSide: 640,
      }),
    [gridSize, effectiveImageDims, keepAspectRatio]
  );

  clampedFrameRef.current = boardGeometry.clamped;

  // Compute active canvas pixel size from the running game board (keeps cells strictly square!)
  const activeRows = gameState.phase === 'TITLE' ? boardGeometry.rows : gameState.gridRows;
  const activeCols = gameState.phase === 'TITLE' ? boardGeometry.cols : gameState.gridCols;
  const maxCanvasSide = viewMode === 'full' ? 768 : 640;
  const activeCellPx = Math.max(16, Math.floor(maxCanvasSide / Math.max(activeRows, activeCols)));
  const activeCanvasWidth = activeCols * activeCellPx;
  const activeCanvasHeight = activeRows * activeCellPx;
  const activeAspect = activeCanvasWidth / activeCanvasHeight;
  const displayMaxWidth = Math.min(640, Math.round(540 * activeAspect));
  const fullStageFit = useMemo(() => {
    if (viewMode !== 'full' || fullStageSize.w <= 0 || fullStageSize.h <= 0) return null;
    const availW = Math.max(180, fullStageSize.w - 24);
    const isStackedMobile = fullStageSize.w < 700;
    if (isStackedMobile) {
      const fitW = Math.floor(availW);
      return { w: fitW, h: Math.floor(fitW / activeAspect) };
    }
    const availH = Math.max(180, fullStageSize.h - 24);
    const fitW = Math.floor(Math.min(availW, availH * activeAspect));
    const fitH = Math.floor(fitW / activeAspect);
    return { w: fitW, h: fitH };
  }, [viewMode, fullStageSize.w, fullStageSize.h, activeAspect]);
  const isCompactLandscapeTitle = activeAspect > 1.32;

  // Measure immersive Full Size stage and lock body scroll while expanded
  useEffect(() => {
    if (viewMode !== 'full') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const el = fullStageRef.current;
    let rafId = 0;
    const measure = () => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const w = Math.floor(rect.width);
        const h = Math.floor(rect.height);
        setFullStageSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    const updateSize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    };
    measure();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    if (ro && el) ro.observe(el);
    window.addEventListener('resize', updateSize, { passive: true });

    return () => {
      document.body.style.overflow = prevOverflow;
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [viewMode]);

  // Load current HTMLImageElement for crisp canvas painting and natural aspect detection
  // Falls back through /api/proxy for remote URLs lacking CORS headers.
  useEffect(() => {
    setImageLoadFailed(false);
    setLoadedImageDims(null);
    loadedImageRef.current = null;
    const rawUrl = currentImage?.url;
    if (!rawUrl) return;

    let cancelled = false;
    const isRemoteHttp = rawUrl.startsWith('http://') || rawUrl.startsWith('https://');
    const attempts: Array<{ src: string; crossOrigin: string | null }> = [
      { src: rawUrl, crossOrigin: 'anonymous' },
      ...(isRemoteHttp
        ? [
            {
              src: `/api/proxy?url=${encodeURIComponent(rawUrl)}`,
              crossOrigin: 'anonymous',
            },
          ]
        : []),
      { src: rawUrl, crossOrigin: null },
    ];

    const tryAttempt = (index: number) => {
      if (cancelled) return;
      if (index >= attempts.length) {
        setImageLoadFailed(true);
        return;
      }
      const attempt = attempts[index];
      const img = new Image();
      if (attempt.crossOrigin) {
        img.crossOrigin = attempt.crossOrigin;
      }
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        if (cancelled) return;
        loadedImageRef.current = img;
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          setLoadedImageDims({ width: img.naturalWidth, height: img.naturalHeight });
        }
      };
      img.onerror = () => {
        tryAttempt(index + 1);
      };
      img.src = attempt.src;
    };

    tryAttempt(0);
    return () => {
      cancelled = true;
    };
  }, [currentImage?.url]);

  // Keep untouched boards automatically matched to the active image's smart aspect ratio
  useEffect(() => {
    setGameState((prev) => {
      if (prev.gridRows === boardGeometry.rows && prev.gridCols === boardGeometry.cols) {
        return prev;
      }
      const isUntouched = prev.board.every((row) => row.every((cell) => cell === 0));
      if (prev.phase === 'TITLE' || (prev.phase === 'PLAYING' && isUntouched)) {
        return {
          ...prev,
          gridRows: boardGeometry.rows,
          gridCols: boardGeometry.cols,
          board: createInitialBoard(boardGeometry.rows, boardGeometry.cols),
        };
      }
      return prev;
    });
    setRivalState((prev) => {
      if (!prev) return prev;
      if (prev.gridRows === boardGeometry.rows && prev.gridCols === boardGeometry.cols) {
        return prev;
      }
      const isUntouched = prev.board.every((row) => row.every((cell) => cell === 0));
      if (prev.phase === 'TITLE' || (prev.phase === 'PLAYING' && isUntouched)) {
        return {
          ...prev,
          gridRows: boardGeometry.rows,
          gridCols: boardGeometry.cols,
          board: createInitialBoard(boardGeometry.rows, boardGeometry.cols),
        };
      }
      return prev;
    });
  }, [boardGeometry.rows, boardGeometry.cols]);

  // Initialize ASCII code-rain matrix whenever board dimensions change
  useEffect(() => {
    const matrix: CodeGlyph[][] = Array.from({ length: activeRows }, () =>
      Array.from({ length: activeCols }, () => ({
        char: ASCII_CHARS[Math.floor(Math.random() * ASCII_CHARS.length)],
        color: CODE_COLORS[Math.floor(Math.random() * CODE_COLORS.length)],
        speed: 0.4 + Math.random() * 1.4,
        phase: Math.random() * 100,
      }))
    );
    glyphsRef.current = matrix;
  }, [activeRows, activeCols]);

  // Initialize starfield for Title screen
  useEffect(() => {
    starsRef.current = Array.from({ length: 160 }, () => ({
      x: Math.random(),
      y: Math.random(),
      speed: 0.04 + Math.random() * 0.14,
      size: 1 + Math.random() * 1.8,
      alpha: 0.35 + Math.random() * 0.65,
    }));
  }, []);

  const flashCallout = useCallback(
    (text: string, kind: PixelBlastGameState['lastClearKind']) => {
      if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
      setCalloutBanner({ text, kind, id: Date.now() });
      calloutTimerRef.current = setTimeout(() => {
        setCalloutBanner(null);
      }, 1500);
    },
    []
  );

  const spawnBurstParticles = useCallback(
    (rows: number[], cols: number[], gridRows: number, gridCols: number, colorHex: string) => {
      const canvas = canvasRef.current;
      const cell = canvas ? canvas.width / gridCols : Math.floor(640 / Math.max(gridRows, gridCols));
      const next: Particle[] = [...particlesRef.current];

      for (const r of rows) {
        for (let c = 0; c < gridCols; c += 2) {
          next.push({
            x: (c + 0.5) * cell,
            y: (r + 0.5) * cell,
            vx: (Math.random() - 0.5) * 260,
            vy: (Math.random() - 0.5) * 260 - 40,
            life: 0,
            maxLife: 0.45 + Math.random() * 0.35,
            color: Math.random() > 0.35 ? colorHex : '#ffffff',
            size: 3 + Math.random() * 4,
          });
        }
      }
      for (const c of cols) {
        for (let r = 0; r < gridRows; r += 2) {
          next.push({
            x: (c + 0.5) * cell,
            y: (r + 0.5) * cell,
            vx: (Math.random() - 0.5) * 260,
            vy: (Math.random() - 0.5) * 260 - 40,
            life: 0,
            maxLife: 0.45 + Math.random() * 0.35,
            color: Math.random() > 0.35 ? colorHex : '#ffffff',
            size: 3 + Math.random() * 4,
          });
        }
      }
      particlesRef.current = next.slice(-260);
    },
    []
  );

  const persistRecordsIfHigher = useCallback(
    (score: number, level: number, revealedDelta = 0) => {
      const prev = recordsRef.current;
      const nextTop = Math.max(prev.topScore, score);
      const nextLevel = Math.max(prev.bestLevel, level);
      const nextTotal = prev.totalImagesRevealed + revealedDelta;
      if (
        nextTop !== prev.topScore ||
        nextLevel !== prev.bestLevel ||
        nextTotal !== prev.totalImagesRevealed
      ) {
        const updated = writePixelBlastRecords({
          ...prev,
          topScore: nextTop,
          bestLevel: nextLevel,
          totalImagesRevealed: nextTotal,
        });
        setRecords(updated);
      }
    },
    []
  );

  const handleStartGame = useCallback(() => {
    particlesRef.current = [];
    setCalloutBanner(null);
    setIsMusicPreviewing(false);
    const isRival = opponentModeRef.current === 'rival';
    const effectiveMode: PixelBlastMode = isRival ? 'relaxed' : mode;
    const fresh = createInitialGameState(gridSize, effectiveMode, Math.random, {
      rows: boardGeometry.rows,
      cols: boardGeometry.cols,
    });
    setGameState(fresh);
    setRaceElapsedSec(0);
    setRaceWinner(null);
    setRaceEndReason(null);
    raceWinnerRef.current = null;
    if (isRival) {
      setRivalState(
        createInitialGameState(gridSize, 'relaxed', Math.random, {
          rows: boardGeometry.rows,
          cols: boardGeometry.cols,
        })
      );
    } else {
      setRivalState(null);
    }
    if (recordsRef.current.soundEnabled) pixelBlastAudio.playPlace();
  }, [gridSize, mode, boardGeometry.rows, boardGeometry.cols]);

  const handleOpenSetup = useCallback(() => {
    particlesRef.current = [];
    setCalloutBanner(null);
    setIsMusicPreviewing(false);
    setRaceElapsedSec(0);
    setRaceWinner(null);
    setRaceEndReason(null);
    raceWinnerRef.current = null;
    setRivalState(null);
    const effectiveMode: PixelBlastMode = opponentModeRef.current === 'rival' ? 'relaxed' : mode;
    setGameState({
      ...createInitialGameState(gridSize, effectiveMode, Math.random, {
        rows: boardGeometry.rows,
        cols: boardGeometry.cols,
      }),
      phase: 'TITLE',
    });
  }, [gridSize, mode, boardGeometry.rows, boardGeometry.cols]);

  const handleRestart = useCallback(() => {
    if (showSetupOnRestartRef.current) {
      handleOpenSetup();
    } else {
      handleStartGame();
    }
  }, [handleOpenSetup, handleStartGame]);

  const handleToggleShowSetupOnRestart = useCallback((checked: boolean) => {
    setShowSetupOnRestart(checked);
    try {
      window.localStorage.setItem('fv_pixel_blast_setup_on_restart_v1', checked ? 'true' : 'false');
    } catch {
      // ignore storage access errors
    }
  }, []);

  const handleToggleAspectRatio = useCallback(() => {
    const next = !keepAspectRatioRef.current;
    setKeepAspectRatio(next);
    const st = stateRef.current;
    const isUntouched = st.board.every((row) => row.every((cell) => cell === 0));
    if (st.phase === 'PLAYING' && !isUntouched) {
      onNotify?.(
        next
          ? 'Keep Aspect Ratio will apply on the next game or level.'
          : 'Square Crop will apply on the next game or level.'
      );
    } else {
      onNotify?.(
        next
          ? 'Board blocks will smartly match each image aspect ratio.'
          : 'Board locked to classic square crop.'
      );
    }
  }, [onNotify]);

  const handleTogglePause = useCallback(() => {
    setGameState((prev) => {
      if (prev.phase === 'PLAYING') return { ...prev, phase: 'PAUSED' };
      if (prev.phase === 'PAUSED') return { ...prev, phase: 'PLAYING' };
      return prev;
    });
    setRivalState((prev) => {
      if (!prev) return prev;
      if (prev.phase === 'PLAYING') return { ...prev, phase: 'PAUSED' };
      if (prev.phase === 'PAUSED') return { ...prev, phase: 'PLAYING' };
      return prev;
    });
  }, []);

  const handleToggleSound = useCallback(() => {
    setRecords((prev) =>
      writePixelBlastRecords({ ...prev, soundEnabled: !prev.soundEnabled })
    );
  }, []);

  const handleToggleMusic = useCallback(() => {
    setMusicPrefs((prev) => {
      const next = writePixelBlastMusicPrefs({ ...prev, enabled: !prev.enabled });
      if (!next.enabled) setIsMusicPreviewing(false);
      return next;
    });
  }, []);

  const handleSelectMusicTrack = useCallback((trackId: PixelBlastMusicTrackId) => {
    setMusicPrefs((prev) =>
      writePixelBlastMusicPrefs({ ...prev, trackId, enabled: true })
    );
  }, []);

  const handleMusicVolumeChange = useCallback((volume: number) => {
    setMusicPrefs((prev) => writePixelBlastMusicPrefs({ ...prev, volume }));
  }, []);

  const handleToggleMusicPreview = useCallback(() => {
    setIsMusicPreviewing((prev) => {
      const next = !prev;
      if (next) {
        setMusicPrefs((m) =>
          m.enabled ? m : writePixelBlastMusicPrefs({ ...m, enabled: true })
        );
      }
      return next;
    });
  }, []);

  const isMusicActive =
    musicPrefs.enabled &&
    ((gameState.phase === 'PLAYING' && !raceWinner) ||
      (gameState.phase !== 'PLAYING' && isMusicPreviewing));

  // Sync procedural soundtrack playback cleanly with active gameplay & preview state
  useEffect(() => {
    if (isMusicActive) {
      pixelBlastMusic.start(musicPrefs.trackId, musicPrefs.volume);
    } else {
      pixelBlastMusic.stop();
    }
  }, [isMusicActive, musicPrefs.trackId, musicPrefs.volume]);

  useEffect(() => {
    pixelBlastMusic.setTrack(musicPrefs.trackId);
  }, [musicPrefs.trackId]);

  useEffect(() => {
    pixelBlastMusic.setVolume(musicPrefs.volume);
  }, [musicPrefs.volume]);

  // Stop music cleanly on unmount
  useEffect(() => {
    return () => {
      pixelBlastMusic.stop();
    };
  }, []);

  const handleTriggerBlast = useCallback(() => {
    const prev = stateRef.current;
    if (prev.phase !== 'PLAYING' || raceWinnerRef.current) return;
    if (prev.blasts <= 0) {
      if (!findAnyValidPlacement(prev.board, prev.activeShapeId)) {
        const stuckState: PixelBlastGameState = {
          ...prev,
          phase: 'GAME_OVER',
          noMoveReason: 'stuck',
          lastCallout: 'No valid moves left',
          lastClearKind: 'none',
        };
        setGameState(stuckState);
        persistRecordsIfHigher(stuckState.score, stuckState.level, 0);
        if (opponentModeRef.current === 'rival' && !raceWinnerRef.current) {
          raceWinnerRef.current = 'rival';
          setRaceWinner('rival');
          setRaceEndReason('player_stuck');
          setRaceScores((s) => ({ ...s, rival: s.rival + 1 }));
          flashCallout('No valid moves left · AI Won', 'none');
        } else {
          flashCallout('No valid moves left', 'none');
        }
        if (recordsRef.current.soundEnabled) pixelBlastAudio.playGameOver();
        return;
      }
      flashCallout('No Blasts left!', 'none');
      if (recordsRef.current.soundEnabled) pixelBlastAudio.playInvalid();
      return;
    }

    const res = triggerBlastPowerUp(prev);
    if (!res.used) return;

    const palette = VIVID_BLOCK_PALETTE[prev.colorIndex % VIVID_BLOCK_PALETTE.length];
    spawnBurstParticles(
      res.blastedRow !== null ? [res.blastedRow] : [],
      res.blastedCol !== null ? [res.blastedCol] : [],
      prev.gridRows,
      prev.gridCols,
      palette.outer
    );
    setGameState(res.nextState);

    if (res.levelCleared) {
      persistRecordsIfHigher(res.nextState.score, res.nextState.level, 1);
      if (opponentModeRef.current === 'rival' && !raceWinnerRef.current) {
        raceWinnerRef.current = 'player';
        setRaceWinner('player');
        setRaceEndReason('completed');
        setRaceScores((s) => ({ ...s, player: s.player + 1 }));
        flashCallout(`You Won! · ${formatRaceClock(raceElapsedSecRef.current)}`, 'level');
      } else {
        flashCallout('Image Revealed!', 'level');
      }
      if (recordsRef.current.soundEnabled) pixelBlastAudio.playLevelUp();
    } else if (res.gameOver) {
      persistRecordsIfHigher(res.nextState.score, res.nextState.level, 0);
      if (opponentModeRef.current === 'rival' && !raceWinnerRef.current) {
        raceWinnerRef.current = 'rival';
        setRaceWinner('rival');
        setRaceEndReason('player_stuck');
        setRaceScores((s) => ({ ...s, rival: s.rival + 1 }));
        flashCallout('No valid moves left · AI Won', 'none');
      } else {
        flashCallout('No valid moves left', 'none');
      }
      if (recordsRef.current.soundEnabled) pixelBlastAudio.playGameOver();
    } else {
      flashCallout('Line Blasted!', 'blast');
      if (recordsRef.current.soundEnabled) pixelBlastAudio.playBlastPowerUp();
    }
  }, [flashCallout, persistRecordsIfHigher, spawnBurstParticles]);

  const handleNextLevel = useCallback(() => {
    const pool = activeDeckItems.length > 0 ? activeDeckItems : allImages;
    const idx = pool.findIndex((item) => item.id === currentImage?.id);
    const nextImg = pool.length > 0 ? pool[(idx + 1) % pool.length] : null;
    if (nextImg) setSelectedImageId(nextImg.id);

    const nextGeo = computeSmartBoardGeometry({
      baseGridSize: gridSize,
      imageWidth: nextImg?.width,
      imageHeight: nextImg?.height,
      keepAspectRatio,
      maxCanvasSide: 640,
    });

    particlesRef.current = [];
    setRaceElapsedSec(0);
    setRaceWinner(null);
    setRaceEndReason(null);
    raceWinnerRef.current = null;
    if (opponentModeRef.current === 'rival') {
      setRivalState(
        createInitialGameState(gridSize, 'relaxed', Math.random, {
          rows: nextGeo.rows,
          cols: nextGeo.cols,
        })
      );
    } else {
      setRivalState(null);
    }
    setGameState((prev) => {
      const next = advanceToNextLevel(prev, Math.random, {
        rows: nextGeo.rows,
        cols: nextGeo.cols,
      });
      persistRecordsIfHigher(next.score, next.level, 0);
      return next;
    });
    flashCallout('Next Level · +3 Blasts', 'none');
    if (recordsRef.current.soundEnabled) pixelBlastAudio.playPlace();
  }, [activeDeckItems, allImages, currentImage?.id, flashCallout, gridSize, keepAspectRatio, persistRecordsIfHigher]);

  const handlePlaceAtCell = useCallback(
    (row: number, col: number) => {
      const prev = stateRef.current;
      if (prev.phase !== 'PLAYING' || raceWinnerRef.current) return;
      const res = placeShapeAndResolve(prev, row, col);
      if (!res.placed) {
        if (recordsRef.current.soundEnabled) pixelBlastAudio.playInvalid();
        return;
      }

      const palette = VIVID_BLOCK_PALETTE[prev.colorIndex % VIVID_BLOCK_PALETTE.length];
      setGameState(res.nextState);

      if (res.clearedRows.length > 0 || res.clearedCols.length > 0) {
        spawnBurstParticles(
          res.clearedRows,
          res.clearedCols,
          prev.gridRows,
          prev.gridCols,
          palette.outer
        );
      }

      if (res.levelCleared) {
        persistRecordsIfHigher(res.nextState.score, res.nextState.level, 1);
        if (opponentModeRef.current === 'rival' && !raceWinnerRef.current) {
          raceWinnerRef.current = 'player';
          setRaceWinner('player');
          setRaceEndReason('completed');
          setRaceScores((s) => ({ ...s, player: s.player + 1 }));
          flashCallout(`You Won! · ${formatRaceClock(raceElapsedSecRef.current)}`, 'level');
        } else {
          flashCallout('Image Revealed!', 'level');
        }
        if (recordsRef.current.soundEnabled) pixelBlastAudio.playLevelUp();
      } else if (res.gameOver) {
        persistRecordsIfHigher(res.nextState.score, res.nextState.level, 0);
        if (opponentModeRef.current === 'rival' && !raceWinnerRef.current) {
          raceWinnerRef.current = 'rival';
          setRaceWinner('rival');
          setRaceEndReason('player_stuck');
          setRaceScores((s) => ({ ...s, rival: s.rival + 1 }));
          flashCallout('No valid moves left · AI Won', 'none');
        } else {
          flashCallout('No valid moves left', 'none');
        }
        if (recordsRef.current.soundEnabled) pixelBlastAudio.playGameOver();
      } else {
        persistRecordsIfHigher(res.nextState.score, res.nextState.level, 0);
        if (res.triggeredFrenzy) {
          flashCallout('SUPER FRENZY! +1 Blast', 'frenzy');
          if (recordsRef.current.soundEnabled) pixelBlastAudio.playFrenzy();
        } else if (res.clearedRows.length > 0 && res.clearedCols.length > 0) {
          flashCallout('DOUBLE BLAST! +500', 'double');
          if (recordsRef.current.soundEnabled) pixelBlastAudio.playDoubleBlast();
        } else if (res.callout) {
          flashCallout(`${res.callout} +${res.scoreDelta}`, 'single');
          if (recordsRef.current.soundEnabled) pixelBlastAudio.playClear();
        } else {
          if (recordsRef.current.soundEnabled) pixelBlastAudio.playPlace();
        }
      }
    },
    [flashCallout, persistRecordsIfHigher, spawnBurstParticles]
  );

  // Countdown timer loop (only runs while PLAYING in solo timed mode)
  useEffect(() => {
    if (gameState.phase !== 'PLAYING' || gameState.mode !== 'timed' || opponentMode === 'rival') {
      return;
    }
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setGameState((prev) => {
        if (prev.phase !== 'PLAYING' || prev.mode !== 'timed') return prev;
        const remaining = Math.max(0, prev.timeRemaining - dt);
        if (remaining <= 0) {
          persistRecordsIfHigher(prev.score, prev.level, 0);
          if (recordsRef.current.soundEnabled) pixelBlastAudio.playGameOver();
          return { ...prev, timeRemaining: 0, phase: 'GAME_OVER', noMoveReason: 'time' };
        }
        return { ...prev, timeRemaining: remaining };
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [gameState.phase, gameState.mode, opponentMode, persistRecordsIfHigher]);

  // Race stopwatch loop (only runs while racing AI rival)
  useEffect(() => {
    if (opponentMode !== 'rival' || gameState.phase !== 'PLAYING' || raceWinner) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setRaceElapsedSec((prev) => prev + dt);
    }, 100);
    return () => window.clearInterval(id);
  }, [opponentMode, gameState.phase, raceWinner]);

  // AI Rival move scheduler (pure heuristic engine operating outside React state updaters)
  useEffect(() => {
    if (
      opponentMode !== 'rival' ||
      gameState.phase !== 'PLAYING' ||
      raceWinner ||
      rivalState?.phase !== 'PLAYING'
    ) {
      return;
    }
    const cfg = getRivalDifficultyConfig(rivalDifficulty);
    const id = window.setInterval(() => {
      if (raceWinnerRef.current) return;
      const curPlayer = stateRef.current;
      const curRival = rivalStateRef.current;
      if (!curRival || curPlayer.phase !== 'PLAYING' || curRival.phase !== 'PLAYING') return;

      const decision = chooseRivalMove(curRival, rivalDifficultyRef.current);
      if (decision.action === 'place') {
        const res = placeShapeAndResolve(curRival, decision.row, decision.col);
        if (!res.placed) return;
        rivalStateRef.current = res.nextState;
        setRivalState(res.nextState);
        if (res.levelCleared && !raceWinnerRef.current) {
          raceWinnerRef.current = 'rival';
          setRaceWinner('rival');
          setRaceEndReason('completed');
          setRaceScores((s) => ({ ...s, rival: s.rival + 1 }));
          flashCallout(`AI (${cfg.label}) finished first!`, 'none');
          if (recordsRef.current.soundEnabled) pixelBlastAudio.playGameOver();
        } else if (res.gameOver && !raceWinnerRef.current) {
          raceWinnerRef.current = 'player';
          setRaceWinner('player');
          setRaceEndReason('rival_stuck');
          setRaceScores((s) => ({ ...s, player: s.player + 1 }));
          flashCallout(`AI (${cfg.label}) ran out of moves!`, 'level');
          if (recordsRef.current.soundEnabled) pixelBlastAudio.playLevelUp();
        }
      } else if (decision.action === 'blast') {
        const res = triggerBlastPowerUp(curRival);
        if (!res.used) return;
        rivalStateRef.current = res.nextState;
        setRivalState(res.nextState);
        if (res.levelCleared && !raceWinnerRef.current) {
          raceWinnerRef.current = 'rival';
          setRaceWinner('rival');
          setRaceEndReason('completed');
          setRaceScores((s) => ({ ...s, rival: s.rival + 1 }));
          flashCallout(`AI (${cfg.label}) finished first!`, 'none');
          if (recordsRef.current.soundEnabled) pixelBlastAudio.playGameOver();
        } else if (res.gameOver && !raceWinnerRef.current) {
          raceWinnerRef.current = 'player';
          setRaceWinner('player');
          setRaceEndReason('rival_stuck');
          setRaceScores((s) => ({ ...s, player: s.player + 1 }));
          flashCallout(`AI (${cfg.label}) ran out of moves!`, 'level');
          if (recordsRef.current.soundEnabled) pixelBlastAudio.playLevelUp();
        }
      } else if (curRival.blasts <= 0 && !raceWinnerRef.current) {
        // No valid placements and zero Blasts left: AI loses (GAME_OVER)
        const stuckRival: PixelBlastGameState = {
          ...curRival,
          phase: 'GAME_OVER',
          noMoveReason: 'stuck',
          lastCallout: 'No valid moves left',
          lastClearKind: 'none',
        };
        rivalStateRef.current = stuckRival;
        setRivalState(stuckRival);
        raceWinnerRef.current = 'player';
        setRaceWinner('player');
        setRaceEndReason('rival_stuck');
        setRaceScores((s) => ({ ...s, player: s.player + 1 }));
        flashCallout(`AI (${cfg.label}) ran out of moves!`, 'level');
        if (recordsRef.current.soundEnabled) pixelBlastAudio.playLevelUp();
      }
    }, cfg.moveIntervalMs);
    return () => window.clearInterval(id);
  }, [opponentMode, gameState.phase, raceWinner, rivalState?.phase, rivalDifficulty, flashCallout]);

  // Keyboard controls while Pixel Blast studio is active
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = ev.key.toLowerCase();
      if (key === 'b' && stateRef.current.phase === 'PLAYING') {
        ev.preventDefault();
        handleTriggerBlast();
      } else if (
        key === 'p' &&
        (stateRef.current.phase === 'PLAYING' || stateRef.current.phase === 'PAUSED')
      ) {
        ev.preventDefault();
        handleTogglePause();
      } else if (key === 'r' && stateRef.current.phase !== 'TITLE') {
        ev.preventDefault();
        handleRestart();
      } else if (key === 'm') {
        ev.preventDefault();
        handleToggleSound();
      } else if (key === 'escape') {
        setViewMode((v) => (v === 'full' ? 'standard' : v));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTriggerBlast, handleTogglePause, handleRestart, handleToggleSound]);

  // Main canvas render loop (caches code-rain text layer onto an offscreen canvas refreshed every 120ms for silky performance)
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastDrawTs = 0;
    let elapsed = 0;
    let lastGlyphRefresh = -1;
    let cachedDimsKey = '';
    let rainCanvas: HTMLCanvasElement | null = null;

    if (typeof document !== 'undefined') {
      rainCanvas = document.createElement('canvas');
      rainCanvas.width = 640;
      rainCanvas.height = 640;
    }

    const rebuildRainLayer = (
      rows: number,
      cols: number,
      canvasW: number,
      canvasH: number,
      timeSec: number
    ) => {
      if (!rainCanvas) return;
      if (rainCanvas.width !== canvasW || rainCanvas.height !== canvasH) {
        rainCanvas.width = canvasW;
        rainCanvas.height = canvasH;
      }
      const rctx = rainCanvas.getContext('2d');
      if (!rctx) return;
      const cell = canvasW / cols;
      rctx.fillStyle = 'rgba(7, 8, 12, 0.94)';
      rctx.fillRect(0, 0, canvasW, canvasH);

      const fontSize = Math.max(9, Math.floor(cell * 0.42));
      rctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      rctx.textAlign = 'center';
      rctx.textBaseline = 'middle';
      const glyphs = glyphsRef.current;

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const g = glyphs[r]?.[c];
          if (!g) continue;
          if (Math.random() < 0.08) {
            g.char = ASCII_CHARS[Math.floor(Math.random() * ASCII_CHARS.length)];
          }
          const pulse = 0.24 + 0.2 * Math.sin(timeSec * g.speed * 2 + g.phase);
          rctx.fillStyle = g.color;
          rctx.globalAlpha = pulse;
          rctx.fillText(g.char, c * cell + cell / 2, r * cell + cell / 2 + 0.5);
        }
      }
      rctx.globalAlpha = 1;
    };

    const render = (ts: number) => {
      if (lastDrawTs > 0 && ts - lastDrawTs < 33) {
        rafId = window.requestAnimationFrame(render);
        return;
      }
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      lastDrawTs = ts;
      elapsed += dt;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const st = stateRef.current;
          const rows = st.gridRows || st.board.length || st.gridSize;
          const cols = st.gridCols || st.board[0]?.length || rows;
          const cell = w / cols;
          const palette = VIVID_BLOCK_PALETTE[st.colorIndex % VIVID_BLOCK_PALETTE.length];

          // Base dark backdrop
          ctx.fillStyle = '#08090c';
          ctx.fillRect(0, 0, w, h);

          // Draw mystery image matched to canvas aspect (contain if extreme panorama was clamped)
          const img = loadedImageRef.current;
          if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
            const imgAspect = img.naturalWidth / img.naturalHeight;
            const canvasAspect = w / h;
            if (keepAspectRatioRef.current && clampedFrameRef.current) {
              let dw = w;
              let dh = h;
              let dx = 0;
              let dy = 0;
              if (imgAspect > canvasAspect) {
                dh = w / imgAspect;
                dy = (h - dh) / 2;
              } else {
                dw = h * imgAspect;
                dx = (w - dw) / 2;
              }
              ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, dx, dy, dw, dh);
            } else {
              let sx = 0;
              let sy = 0;
              let sw = img.naturalWidth;
              let sh = img.naturalHeight;
              if (imgAspect > canvasAspect) {
                sw = img.naturalHeight * canvasAspect;
                sx = (img.naturalWidth - sw) / 2;
              } else {
                sh = img.naturalWidth / canvasAspect;
                sy = (img.naturalHeight - sh) / 2;
              }
              ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
            }
          } else {
            const grad = ctx.createLinearGradient(0, 0, w, h);
            grad.addColorStop(0, '#1e293b');
            grad.addColorStop(0.5, '#0f172a');
            grad.addColorStop(1, '#312e81');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, w, h);
          }

          if (st.phase === 'TITLE') {
            // Subtle dim scrim + twinkling starfield inspired by lib/graphics/starfield.rb
            ctx.fillStyle = 'rgba(6, 8, 14, 0.72)';
            ctx.fillRect(0, 0, w, h);
            for (const star of starsRef.current) {
              star.y += star.speed * dt;
              if (star.y > 1) {
                star.y = 0;
                star.x = Math.random();
              }
              ctx.globalAlpha = star.alpha * (0.65 + 0.35 * Math.sin(elapsed * 3 + star.x * 20));
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(star.x * w, star.y * h, star.size, star.size);
            }
            ctx.globalAlpha = 1;
          } else if (st.phase === 'LEVEL_CLEAR') {
            // Show 100% crisp unveiled artwork!
          } else {
            const dimsKey = `${rows}x${cols}x${w}x${h}`;
            if (cachedDimsKey !== dimsKey || lastGlyphRefresh < 0 || ts - lastGlyphRefresh > 120) {
              cachedDimsKey = dimsKey;
              lastGlyphRefresh = ts;
              rebuildRainLayer(rows, cols, w, h, elapsed);
            }

            // Copy cached ASCII code-rain tiles only over hidden cells (0) and draw blocks over (1)
            for (let r = 0; r < rows; r += 1) {
              for (let c = 0; c < cols; c += 1) {
                const val = st.board[r]?.[c] ?? 0;
                const x = c * cell;
                const y = r * cell;
                if (val === 0) {
                  if (rainCanvas) {
                    ctx.drawImage(rainCanvas, x, y, cell, cell, x, y, cell + 0.4, cell + 0.4);
                  } else {
                    ctx.fillStyle = 'rgba(7, 8, 12, 0.94)';
                    ctx.fillRect(x, y, cell + 0.4, cell + 0.4);
                  }
                } else if (val === 1) {
                  drawBeveledBlock(ctx, x, y, cell, palette.outer, palette.inner, 1);
                }
              }
            }

            // Crisp hairline grid over hidden/placed cells
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let c = 0; c <= cols; c += 1) {
              const px = Math.round(c * cell) + 0.5;
              ctx.moveTo(px, 0);
              ctx.lineTo(px, h);
            }
            for (let r = 0; r <= rows; r += 1) {
              const py = Math.round(r * cell) + 0.5;
              ctx.moveTo(0, py);
              ctx.lineTo(w, py);
            }
            ctx.stroke();

            // Live hover ghost preview + highlight lines that will complete!
            const hover = hoverCellRef.current;
            if (hover && st.phase === 'PLAYING') {
              const valid = canPlaceShape(st.board, st.activeShapeId, hover.row, hover.col);
              const shape = getShapeById(st.activeShapeId);

              if (valid) {
                const preview = getPreviewLinesOnPlacement(
                  st.board,
                  st.activeShapeId,
                  hover.row,
                  hover.col
                );
                if (preview.rows.length > 0 || preview.cols.length > 0) {
                  ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
                  for (const r of preview.rows) {
                    ctx.fillRect(0, r * cell, w, cell);
                  }
                  for (const c of preview.cols) {
                    ctx.fillRect(c * cell, 0, cell, h);
                  }
                }
              }

              for (const [dr, dc] of shape.cells) {
                const r = hover.row + dr;
                const c = hover.col + dc;
                if (r < 0 || r >= rows || c < 0 || c >= cols) continue;
                const x = c * cell;
                const y = r * cell;
                if (valid) {
                  drawBeveledBlock(ctx, x, y, cell, palette.outer, palette.inner, 0.52);
                } else {
                  ctx.fillStyle = 'rgba(244, 63, 94, 0.32)';
                  ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
                  ctx.strokeStyle = 'rgba(244, 63, 94, 0.9)';
                  ctx.lineWidth = 2;
                  ctx.strokeRect(x + 2, y + 2, cell - 4, cell - 4);
                }
              }
            }
          }

          // Update & draw explosion particles
          if (particlesRef.current.length > 0) {
            const alive: Particle[] = [];
            for (const p of particlesRef.current) {
              p.life += dt;
              if (p.life < p.maxLife) {
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.vy += 320 * dt;
                const a = 1 - p.life / p.maxLife;
                ctx.globalAlpha = a;
                ctx.fillStyle = p.color;
                ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
                alive.push(p);
              }
            }
            ctx.globalAlpha = 1;
            particlesRef.current = alive;
          }
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const getCellFromPointer = (ev: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const cols = gameState.gridCols;
    const rows = gameState.gridRows;
    const col = Math.floor((x / rect.width) * cols);
    const row = Math.floor((y / rect.height) * rows);
    if (row < 0 || row >= rows || col < 0 || col >= cols) {
      return null;
    }
    return { row, col };
  };

  const handleUploadFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const validFiles = Array.from(files).filter((file) => file.type.startsWith('image/'));
    if (validFiles.length === 0) return;
    const targetDeckId = activeDeckIdRef.current || 'default';
    const baseTime = Date.now();
    const randSuffix = Math.random().toString(36).slice(2, 6);
    const pendingEntries = validFiles.map((file, idx) => {
      const objectUrl = URL.createObjectURL(file);
      const id = `pbcard_${baseTime}_${idx}_${randSuffix}`;
      const item: PixelBlastImageItem = {
        id,
        deckId: targetDeckId,
        title: file.name.replace(/\.[^.]+$/, ''),
        sourceLabel: 'Uploaded Image',
        sourceKind: 'upload',
        url: objectUrl,
        thumbnailUrl: objectUrl,
        filename: file.name,
      };
      return { file, item, objectUrl };
    });

    const newItems = pendingEntries.map((p) => p.item);
    setUploadedItems((prev) => {
      const otherDeckCards = prev.filter((c) => (c.deckId || 'default') !== targetDeckId);
      const sameDeckCards = prev.filter((c) => (c.deckId || 'default') === targetDeckId);
      return [...newItems, ...sameDeckCards.slice(0, 48 - newItems.length), ...otherDeckCards];
    });
    setSelectedImageId(newItems[0].id);
    setDeckTab('curated');
    particlesRef.current = [];
    setCalloutBanner(null);
    setRaceWinner(null);
    raceWinnerRef.current = null;
    setRaceElapsedSec(0);
    const keepPlaying = stateRef.current.phase === 'PLAYING';
    const effMode: PixelBlastMode = opponentModeRef.current === 'rival' ? 'relaxed' : mode;
    setGameState(
      keepPlaying
        ? createInitialGameState(gridSize, effMode)
        : { ...createInitialGameState(gridSize, effMode), phase: 'TITLE' }
    );
    setRivalState(
      keepPlaying && opponentModeRef.current === 'rival'
        ? createInitialGameState(gridSize, 'relaxed')
        : null
    );
    onNotify?.(
      newItems.length === 1
        ? `Loaded "${newItems[0].title}" into ${activeDeckObj?.name || 'Image Deck'}!`
        : `Added ${newItems.length} images to ${activeDeckObj?.name || 'Image Deck'}!`
    );

    // Persist uploaded image binaries to local SQLite scoped to targetDeckId
    void (async () => {
      const preparedEntries: Array<{
        id: string;
        deckId: string;
        file: Blob;
        title: string;
        sourceLabel: string;
        sourceKind: 'upload';
        filename: string;
        width?: number;
        height?: number;
        objectUrl: string;
      }> = [];
      for (const entry of pendingEntries) {
        const prepared = await prepareImageBlobForSqlite(entry.file, entry.item.filename);
        if (!prepared) continue;
        preparedEntries.push({
          id: entry.item.id,
          deckId: targetDeckId,
          file: prepared.blob,
          title: entry.item.title,
          sourceLabel: entry.item.sourceLabel,
          sourceKind: 'upload',
          filename: prepared.filename,
          width: prepared.width,
          height: prepared.height,
          objectUrl: entry.objectUrl,
        });
      }
      if (preparedEntries.length === 0) return;

      const saved = await savePixelBlastCardFilesToSqlite(preparedEntries, targetDeckId);
      if (!saved) return;

      const savedById = new Map(saved.map((c) => [c.id, c]));
      const activeIds = new Set(uploadedItemsRef.current.map((x) => x.id));

      for (const p of preparedEntries) {
        if (!activeIds.has(p.id) && savedById.has(p.id)) {
          void deletePixelBlastCardFromSqlite(p.id);
        }
      }

      setUploadedItems((prev) =>
        prev.map((card) => {
          const hit = savedById.get(card.id);
          if (!hit) return card;
          return {
            ...card,
            deckId: hit.deckId,
            url: hit.url,
            thumbnailUrl: hit.thumbnailUrl,
            ...(typeof hit.width === 'number' ? { width: hit.width } : {}),
            ...(typeof hit.height === 'number' ? { height: hit.height } : {}),
          };
        })
      );

      // Sync final SQLite sort order within targetDeckId in case user reordered while uploading
      const deckOrderedIds = uploadedItemsRef.current
        .filter((x) => (x.deckId || 'default') === targetDeckId)
        .map((x) => x.id);
      if (deckOrderedIds.length > 0) {
        void reorderPixelBlastCardsInSqlite(deckOrderedIds, targetDeckId);
      }

      window.setTimeout(() => {
        for (const p of preparedEntries) {
          URL.revokeObjectURL(p.objectUrl);
        }
      }, 1500);
    })();
  };

  const selectRandomFromFolder = useCallback(
    (files: File[], excludeIdx: number, rootLabel: string) => {
      const nextIdx = pickRandomIndex(files.length, excludeIdx);
      if (nextIdx < 0) return;
      const chosen = files[nextIdx];
      if (!chosen) return;
      if (luckyObjectUrlRef.current) {
        URL.revokeObjectURL(luckyObjectUrlRef.current);
      }
      const objectUrl = URL.createObjectURL(chosen);
      luckyObjectUrlRef.current = objectUrl;
      const subfolder = formatRelativeSubfolderLabel(chosen);
      const item: PixelBlastImageItem = {
        id: `pbcard_lucky_${Date.now()}_${nextIdx}`,
        title: stripImageExtension(chosen.name),
        sourceLabel: subfolder ? `${rootLabel} / ${subfolder}` : rootLabel,
        sourceKind: 'upload',
        url: objectUrl,
        thumbnailUrl: objectUrl,
        filename: chosen.name,
      };
      setActiveFolderIndex(nextIdx);
      setActiveFolderItem(item);
      setSelectedImageId(item.id);
      setDeckTab('curated');
      particlesRef.current = [];
      setCalloutBanner(null);
      setRaceWinner(null);
      raceWinnerRef.current = null;
      setRaceElapsedSec(0);
      const keepPlaying = stateRef.current.phase === 'PLAYING';
      const effMode: PixelBlastMode = opponentModeRef.current === 'rival' ? 'relaxed' : mode;
      setGameState(
        keepPlaying
          ? createInitialGameState(gridSize, effMode)
          : { ...createInitialGameState(gridSize, effMode), phase: 'TITLE' }
      );
      setRivalState(
        keepPlaying && opponentModeRef.current === 'rival'
          ? createInitialGameState(gridSize, 'relaxed')
          : null
      );
      onNotify?.(
        subfolder
          ? `Feeling lucky: "${item.title}" from ${subfolder}`
          : `Feeling lucky: "${item.title}" from ${rootLabel}`
      );
    },
    [gridSize, mode, onNotify]
  );

  const handleFolderSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const imageFiles = filterFolderImageFiles(files);
    if (imageFiles.length === 0) {
      onNotify?.('No supported image files found in that folder or its subfolders.');
      return;
    }
    const rootName = getFolderRootLabel(imageFiles);
    const subfolderCount = getSubfolderCount(imageFiles);
    setFolderFiles(imageFiles);
    setFolderMeta({ rootName, subfolderCount });
    selectRandomFromFolder(imageFiles, -1, rootName);
  };

  const handleClearFolder = () => {
    if (luckyObjectUrlRef.current) {
      URL.revokeObjectURL(luckyObjectUrlRef.current);
      luckyObjectUrlRef.current = null;
    }
    const wasFolderSelected = activeFolderItem && selectedImageId === activeFolderItem.id;
    setFolderFiles([]);
    setFolderMeta(null);
    setActiveFolderIndex(-1);
    setActiveFolderItem(null);
    if (wasFolderSelected) {
      setSelectedImageId(
        uploadedItems[0]?.id ||
          captureItems[0]?.id ||
          trayItems[0]?.id ||
          PIXEL_BLAST_CURATED_IMAGES[0]?.id ||
          ''
      );
    }
    onNotify?.('Cleared selected folder.');
  };

  const handleFeelingLucky = () => {
    if (folderFiles.length > 0 && folderMeta) {
      selectRandomFromFolder(folderFiles, activeFolderIndex, folderMeta.rootName);
      return;
    }
    const pool = allImages.filter((item) => Boolean(item.url));
    if (pool.length === 0) {
      onNotify?.('Your Image Deck is empty. Upload a photo, choose a folder, or stage images from Capture/Tray.');
      return;
    }
    const curIdx = pool.findIndex((item) => item.id === currentImage?.id);
    const nextIdx = pickRandomIndex(pool.length, curIdx);
    const chosen = pool[nextIdx] || pool[0];
    setSelectedImageId(chosen.id);
    particlesRef.current = [];
    setCalloutBanner(null);
    setRaceWinner(null);
    raceWinnerRef.current = null;
    setRaceElapsedSec(0);
    const keepPlaying = stateRef.current.phase === 'PLAYING';
    const effMode: PixelBlastMode = opponentModeRef.current === 'rival' ? 'relaxed' : mode;
    setGameState(
      keepPlaying
        ? createInitialGameState(gridSize, effMode)
        : { ...createInitialGameState(gridSize, effMode), phase: 'TITLE' }
    );
    setRivalState(
      keepPlaying && opponentModeRef.current === 'rival'
        ? createInitialGameState(gridSize, 'relaxed')
        : null
    );
    onNotify?.(`Feeling lucky: "${chosen.title}"!`);
  };

  const handleDownloadCurrent = () => {
    if (!currentImage?.url) return;
    const a = document.createElement('a');
    a.href = currentImage.url;
    a.download = currentImage.filename;
    a.click();
  };

  const handleDeleteDeckCard = useCallback(
    (item: PixelBlastImageItem) => {
      if (activeFolderItem && item.id === activeFolderItem.id) {
        if (luckyObjectUrlRef.current) {
          URL.revokeObjectURL(luckyObjectUrlRef.current);
          luckyObjectUrlRef.current = null;
        }
        setFolderFiles([]);
        setFolderMeta(null);
        setActiveFolderIndex(-1);
        setActiveFolderItem(null);
        if (selectedImageId === item.id) {
          setSelectedImageId(
            activeDeckUploadedItems[0]?.id || captureItems[0]?.id || trayItems[0]?.id || ''
          );
        }
        onNotify?.(`Removed "${item.title}" from the Image Deck.`);
        return;
      }

      if (deckTab === 'curated') {
        const res = removeDeckCard(activeDeckUploadedItems, item.id, selectedImageId, [
          ...(activeFolderItem ? [activeFolderItem] : []),
          ...captureItems,
          ...trayItems,
        ]);
        if (!res.removedItem) return;
        if (res.removedItem.url.startsWith('blob:')) {
          URL.revokeObjectURL(res.removedItem.url);
        }
        setUploadedItems((prev) => prev.filter((card) => card.id !== item.id));
        if (res.nextSelectedId !== selectedImageId) {
          setSelectedImageId(res.nextSelectedId);
        }
        void deletePixelBlastCardFromSqlite(item.id);
        onNotify?.(`Deleted "${res.removedItem.title}" from ${activeDeckObj?.name || 'Image Deck'}.`);
        return;
      }

      const externalList = deckTab === 'capture' ? captureItems : trayItems;
      const fallback =
        deckTab === 'capture'
          ? [...curatedPlusUploaded, ...trayItems]
          : [...curatedPlusUploaded, ...captureItems];
      const res = removeDeckCard(externalList, item.id, selectedImageId, fallback);
      setHiddenExternalIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
      if (deckTab === 'capture') {
        setCaptureOrderIds(res.items.map((x) => x.id));
      } else {
        setTrayOrderIds(res.items.map((x) => x.id));
      }
      if (res.nextSelectedId !== selectedImageId) {
        setSelectedImageId(res.nextSelectedId);
      }
      onNotify?.(`Removed "${item.title}" from ${deckTab === 'capture' ? 'Capture' : 'Tray'} deck.`);
    },
    [
      activeDeckObj,
      activeDeckUploadedItems,
      activeFolderItem,
      captureItems,
      curatedPlusUploaded,
      deckTab,
      onNotify,
      selectedImageId,
      trayItems,
    ]
  );

  const handleMoveDeckCard = useCallback(
    (itemId: string, delta: -1 | 1) => {
      if (activeFolderItem && itemId === activeFolderItem.id) return;
      if (deckTab === 'curated') {
        const res = moveDeckCardByDelta(activeDeckUploadedItems, itemId, delta);
        if (!res.moved) return;
        const otherCards = uploadedItems.filter((c) => (c.deckId || 'default') !== activeDeckId);
        setUploadedItems([...res.items, ...otherCards]);
        void reorderPixelBlastCardsInSqlite(
          res.items.map((x) => x.id),
          activeDeckId
        );
        return;
      }
      if (deckTab === 'capture') {
        const res = moveDeckCardByDelta(captureItems, itemId, delta);
        if (!res.moved) return;
        setCaptureOrderIds(res.items.map((x) => x.id));
        return;
      }
      const res = moveDeckCardByDelta(trayItems, itemId, delta);
      if (!res.moved) return;
      setTrayOrderIds(res.items.map((x) => x.id));
    },
    [
      activeDeckId,
      activeDeckUploadedItems,
      activeFolderItem,
      captureItems,
      deckTab,
      trayItems,
      uploadedItems,
    ]
  );

  const handleDropDeckCard = useCallback(
    (sourceId: string, targetId: string) => {
      if (!sourceId || !targetId || sourceId === targetId) return;
      if (activeFolderItem && (sourceId === activeFolderItem.id || targetId === activeFolderItem.id)) {
        return;
      }
      if (deckTab === 'curated') {
        const res = moveDeckCardToTarget(activeDeckUploadedItems, sourceId, targetId);
        if (!res.moved) return;
        const otherCards = uploadedItems.filter((c) => (c.deckId || 'default') !== activeDeckId);
        setUploadedItems([...res.items, ...otherCards]);
        void reorderPixelBlastCardsInSqlite(
          res.items.map((x) => x.id),
          activeDeckId
        );
        return;
      }
      if (deckTab === 'capture') {
        const res = moveDeckCardToTarget(captureItems, sourceId, targetId);
        if (!res.moved) return;
        setCaptureOrderIds(res.items.map((x) => x.id));
        return;
      }
      const res = moveDeckCardToTarget(trayItems, sourceId, targetId);
      if (!res.moved) return;
      setTrayOrderIds(res.items.map((x) => x.id));
    },
    [
      activeDeckId,
      activeDeckUploadedItems,
      activeFolderItem,
      captureItems,
      deckTab,
      trayItems,
      uploadedItems,
    ]
  );

  const handleSelectDeck = useCallback(
    (nextDeckId: string) => {
      if (!nextDeckId || nextDeckId === activeDeckId) return;
      setActiveDeckId(nextDeckId);
      setDeckTab('curated');
      setDeckActionMode('idle');
      const nextCards = filterCardsForDeck(uploadedItems, nextDeckId);
      const nextSel = pickSelectedImageForDeck(nextCards, '', [...captureItems, ...trayItems]);
      setSelectedImageId(nextSel);
      const deckName = decks.find((d) => d.id === nextDeckId)?.name || 'Image Deck';
      onNotify?.(`Switched to "${deckName}" (${nextCards.length}).`);
    },
    [activeDeckId, captureItems, decks, onNotify, trayItems, uploadedItems]
  );

  const handleCreateDeckSubmit = useCallback(async () => {
    const clean = deckNameDraft.trim();
    if (!clean || deckActionBusy) return;
    setDeckActionBusy(true);
    try {
      const res = await createPixelBlastDeckInSqlite(clean);
      setDecks(res.decks);
      setActiveDeckId(res.deck.id);
      setDeckTab('curated');
      setDeckActionMode('idle');
      setDeckNameDraft('');
      setSelectedImageId(pickSelectedImageForDeck([], '', [...captureItems, ...trayItems]));
      onNotify?.(`Created deck "${res.deck.name}".`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not create deck.');
    } finally {
      setDeckActionBusy(false);
    }
  }, [captureItems, deckActionBusy, deckNameDraft, onNotify, trayItems]);

  const handleRenameDeckSubmit = useCallback(async () => {
    const clean = deckNameDraft.trim();
    if (!clean || !activeDeckObj || deckActionBusy) return;
    setDeckActionBusy(true);
    try {
      const res = await renamePixelBlastDeckInSqlite(activeDeckObj.id, clean);
      if (res.decks.length > 0) setDecks(res.decks);
      setDeckActionMode('idle');
      setDeckNameDraft('');
      onNotify?.(`Renamed deck to "${res.deck.name}".`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not rename deck.');
    } finally {
      setDeckActionBusy(false);
    }
  }, [activeDeckObj, deckActionBusy, deckNameDraft, onNotify]);

  const handleConfirmDeleteDeck = useCallback(async () => {
    if (!activeDeckObj || decks.length <= 1 || deckActionBusy) return;
    const deletedId = activeDeckObj.id;
    const deletedName = activeDeckObj.name;
    setDeckActionBusy(true);
    try {
      const res = await deletePixelBlastDeckInSqlite(deletedId);
      const prevDecks = decks;
      const nextDecks = res.decks;
      const nextDeckId = pickNextDeckAfterDelete(prevDecks, deletedId, nextDecks);
      const remainingCards = uploadedItems.filter((c) => (c.deckId || 'default') !== deletedId);
      uploadedItems
        .filter((c) => (c.deckId || 'default') === deletedId && c.url.startsWith('blob:'))
        .forEach((c) => URL.revokeObjectURL(c.url));
      setDecks(nextDecks);
      setUploadedItems(remainingCards);
      setActiveDeckId(nextDeckId);
      setDeckActionMode('idle');
      const nextCards = filterCardsForDeck(remainingCards, nextDeckId);
      setSelectedImageId(
        pickSelectedImageForDeck(nextCards, selectedImageId, [...captureItems, ...trayItems])
      );
      onNotify?.(`Deleted deck "${deletedName}".`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not delete deck.');
    } finally {
      setDeckActionBusy(false);
    }
  }, [
    activeDeckObj,
    captureItems,
    deckActionBusy,
    decks,
    onNotify,
    selectedImageId,
    trayItems,
    uploadedItems,
  ]);

  const handleMoveCardToDeck = useCallback(
    async (cardId: string, targetDeckId: string) => {
      if (!cardId || !targetDeckId || targetDeckId === activeDeckId) return;
      const card = uploadedItems.find((c) => c.id === cardId);
      if (!card) return;
      const targetDeckName = decks.find((d) => d.id === targetDeckId)?.name || 'Target Deck';

      const remainingInCurrent = activeDeckUploadedItems.filter((c) => c.id !== cardId);
      const movedCard: PixelBlastImageItem = { ...card, deckId: targetDeckId };
      const otherCards = uploadedItems.filter(
        (c) => c.id !== cardId && (c.deckId || 'default') !== activeDeckId
      );
      setUploadedItems([movedCard, ...remainingInCurrent, ...otherCards]);
      if (selectedImageId === cardId) {
        setSelectedImageId(
          pickSelectedImageForDeck(remainingInCurrent, '', [
            ...(activeFolderItem ? [activeFolderItem] : []),
            ...captureItems,
            ...trayItems,
          ])
        );
      }
      onNotify?.(`Moved "${card.title}" to "${targetDeckName}".`);

      const res = await movePixelBlastCardToDeckInSqlite(cardId, targetDeckId);
      if (res) {
        if (res.decks.length > 0) setDecks(res.decks);
        if (res.cards.length > 0) {
          setUploadedItems(
            res.cards.map((c) => ({
              id: c.id,
              deckId: c.deckId,
              title: c.title,
              sourceLabel: c.sourceLabel,
              sourceKind: c.sourceKind,
              url: c.url,
              thumbnailUrl: c.thumbnailUrl,
              filename: c.filename,
              ...(typeof c.width === 'number' ? { width: c.width } : {}),
              ...(typeof c.height === 'number' ? { height: c.height } : {}),
            }))
          );
        }
      }
    },
    [
      activeDeckId,
      activeDeckUploadedItems,
      activeFolderItem,
      captureItems,
      decks,
      onNotify,
      selectedImageId,
      trayItems,
      uploadedItems,
    ]
  );

  const reveal = useMemo(() => computeRevealProgress(gameState.board), [gameState.board]);
  const rivalReveal = useMemo(
    () => (rivalState ? computeRevealProgress(rivalState.board) : { revealed: 0, total: 1, percent: 0 }),
    [rivalState]
  );
  const rivalCfg = getRivalDifficultyConfig(rivalDifficulty);
  const frenzyPct = Math.min(100, Math.round((gameState.frenzyProgress / FRENZY_SCORE_STEP) * 100));
  const timeLow =
    opponentMode === 'solo' &&
    gameState.mode === 'timed' &&
    gameState.phase === 'PLAYING' &&
    gameState.timeRemaining <= 10;
  const isFullView = viewMode === 'full';
  const showRivalCard = opponentMode === 'rival' && rivalState !== null;

  const currentTrack = useMemo(
    () => getMusicTrackById(musicPrefs.trackId),
    [musicPrefs.trackId]
  );

  return (
    <div
      data-testid="pixel-blast-studio"
      data-music-playing={isMusicActive ? 'true' : 'false'}
      data-music-track={musicPrefs.trackId}
      className={
        isFullView
          ? 'fixed inset-0 z-50 bg-[#08090C] flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden'
          : 'space-y-4'
      }
    >
      {/* Standard Studio Header (hidden in immersive Full Size mode to maximize screen space) */}
      {!isFullView && (
        <section className="fv-surface rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <h1 className="font-display text-lg sm:text-xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                Pixel Blast
              </h1>
            </div>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] max-w-2xl">
              Place blocks across the code-rain grid to complete full rows or columns and unveil hidden artwork. Right-click or press <kbd className="font-mono px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[11px]">B</kbd> to spend a Blast power-up.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="pb-view-mode-toggle"
              aria-pressed={isFullView}
              onClick={() => setViewMode('full')}
              title="Open immersive full-screen stage with controls on the side"
              className="h-9 px-3 rounded-xl border border-[var(--fv-border)] hover:border-blue-500/50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Expand className="w-3.5 h-3.5" />
              <span>Full Size</span>
            </button>

            <button
              type="button"
              data-testid="pb-aspect-toggle"
              aria-pressed={keepAspectRatio}
              onClick={handleToggleAspectRatio}
              title="Smartly adjust block grid rows & columns to preserve the image's natural aspect ratio"
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                keepAspectRatio
                  ? 'border-blue-500/50 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                  : 'border-[var(--fv-border)] hover:border-blue-500/50'
              }`}
            >
              {keepAspectRatio ? (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Keep Aspect</span>
                </>
              ) : (
                <>
                  <Square className="w-3.5 h-3.5" />
                  <span>Square Crop</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="pb-music-toggle"
              aria-pressed={musicPrefs.enabled}
              onClick={handleToggleMusic}
              title="Toggle royalty-free arcade music during gameplay"
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                musicPrefs.enabled
                  ? 'border-blue-500/50 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                  : 'border-[var(--fv-border)] hover:border-blue-500/50'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span>{musicPrefs.enabled ? 'Music On' : 'Music Off'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={records.soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-blue-500/50 cursor-pointer whitespace-nowrap"
            >
              {records.soundEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>SFX On</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5" />
                  <span>SFX Off</span>
                </>
              )}
            </button>

            {gameState.phase !== 'TITLE' && (
              <>
                <button
                  type="button"
                  onClick={handleTogglePause}
                  disabled={
                    gameState.phase === 'LEVEL_CLEAR' ||
                    gameState.phase === 'GAME_OVER' ||
                    raceWinner !== null
                  }
                  className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-blue-500/50 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                >
                  {gameState.phase === 'PAUSED' ? (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="pb-open-setup-btn"
                  onClick={handleOpenSetup}
                  title="Choose grid size, Timed, Relaxed, or vs AI Rival"
                  className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-blue-500/50 cursor-pointer whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Mode & AI</span>
                </button>
                <button
                  type="button"
                  data-testid="pb-restart-btn"
                  onClick={handleRestart}
                  title={
                    showSetupOnRestart
                      ? 'Open mode & difficulty screen (R)'
                      : 'Restart game with current mode (R)'
                  }
                  className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-blue-500/50 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restart</span>
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* Main Split: Standard Card Grid OR Immersive Full-Viewport Stage + Side Rail */}
      <div
        className={
          isFullView
            ? 'contents'
            : 'grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start'
        }
      >
        {/* Left / Main: Arcade Canvas Stage */}
        <section
          className={
            isFullView
              ? 'w-full shrink-0 lg:shrink lg:flex-1 min-w-0 lg:min-h-0 flex flex-col bg-[#08090C]'
              : 'fv-surface rounded-2xl p-4 flex flex-col items-center gap-3'
          }
        >
          {/* Compact Top HUD Strip */}
          {isFullView ? (
            <div className="w-full px-4 py-2.5 border-b border-white/10 bg-[#0D0E14] text-zinc-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                <span className="font-display font-bold text-sm text-white inline-flex items-center gap-1.5 mr-1">
                  <Gamepad2 className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Pixel Blast</span>
                </span>
                <span>
                  <span className="text-zinc-400">Score </span>
                  <strong data-testid="pb-score" className="text-white">
                    {gameState.score}
                  </strong>
                </span>
                <span className="text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-400">Top </span>
                  <strong className="text-white">{records.topScore}</strong>
                </span>
                <span className="text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-400">Lv </span>
                  <strong className="text-white">{gameState.level}</strong>
                </span>
                <span className="text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-400">Blasts </span>
                  <strong data-testid="pb-blasts" className="text-amber-400">
                    {gameState.blasts}
                  </strong>
                </span>
                <span className="text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-400">
                    {opponentMode === 'rival' ? 'Race ' : 'Time '}
                  </span>
                  <strong
                    data-testid="pb-time"
                    className={timeLow ? 'text-rose-400' : 'text-white'}
                  >
                    {opponentMode === 'rival'
                      ? formatRaceClock(raceElapsedSec)
                      : gameState.mode === 'relaxed'
                        ? '∞'
                        : `${Math.ceil(gameState.timeRemaining)}s`}
                  </strong>
                </span>
                <span className="text-zinc-700">·</span>
                <span data-testid="pb-grid-dims" className="text-zinc-400">
                  {activeCols}×{activeRows}
                </span>
                <span className="text-zinc-700">·</span>
                <span className="text-blue-400 font-semibold">{reveal.percent}%</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="pb-aspect-toggle"
                  aria-pressed={keepAspectRatio}
                  onClick={handleToggleAspectRatio}
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    keepAspectRatio
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                      : 'border-white/15 text-zinc-300 hover:border-blue-500/50'
                  }`}
                >
                  {keepAspectRatio ? <Maximize2 className="w-3 h-3" /> : <Square className="w-3 h-3" />}
                  <span>{keepAspectRatio ? 'Fit' : '1:1'}</span>
                </button>
                <button
                  type="button"
                  data-testid="pb-music-toggle"
                  aria-pressed={musicPrefs.enabled}
                  onClick={handleToggleMusic}
                  title="Toggle royalty-free arcade music"
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    musicPrefs.enabled
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                      : 'border-white/15 text-zinc-400 hover:border-blue-500/50'
                  }`}
                >
                  <Music className="w-3 h-3" />
                  <span>{musicPrefs.enabled ? 'Music' : 'Muted'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleSound}
                  aria-label={records.soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                  className="h-8 px-2.5 rounded-lg border border-white/15 text-zinc-300 hover:border-blue-500/50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {records.soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
                {gameState.phase !== 'TITLE' && (
                  <>
                    <button
                      type="button"
                      onClick={handleTogglePause}
                      disabled={
                        gameState.phase === 'LEVEL_CLEAR' ||
                        gameState.phase === 'GAME_OVER' ||
                        raceWinner !== null
                      }
                      className="h-8 px-2.5 rounded-lg border border-white/15 text-zinc-200 hover:border-blue-500/50 disabled:opacity-40 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {gameState.phase === 'PAUSED' ? (
                        <Play className="w-3 h-3" />
                      ) : (
                        <Pause className="w-3 h-3" />
                      )}
                      <span>{gameState.phase === 'PAUSED' ? 'Resume' : 'Pause'}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="pb-fullscreen-open-setup-btn"
                      onClick={handleOpenSetup}
                      title="Choose grid size, Timed, Relaxed, or vs AI Rival"
                      className="h-8 px-2.5 rounded-lg border border-white/15 text-zinc-200 hover:border-blue-500/50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>Mode & AI</span>
                    </button>
                    <button
                      type="button"
                      data-testid="pb-fullscreen-restart-btn"
                      onClick={handleRestart}
                      className="h-8 px-2.5 rounded-lg border border-white/15 text-zinc-200 hover:border-blue-500/50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restart</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  data-testid="pb-view-mode-toggle"
                  aria-pressed={true}
                  onClick={() => setViewMode('standard')}
                  title="Exit full-screen mode (Esc)"
                  className="h-8 px-2.5 rounded-lg border border-blue-500/50 bg-blue-600 text-white hover:bg-blue-500 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Minimize2 className="w-3 h-3" />
                  <span>Exit Full</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-[640px] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4 font-mono tabular-nums">
                <span>
                  <span className="text-zinc-500 dark:text-zinc-400">Score </span>
                  <strong data-testid="pb-score" className="text-[#111113] dark:text-white text-sm">
                    {gameState.score}
                  </strong>
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-500 dark:text-zinc-400">Top </span>
                  <strong className="text-[#111113] dark:text-white text-sm">
                    {records.topScore}
                  </strong>
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-500 dark:text-zinc-400">Lv </span>
                  <strong className="text-[#111113] dark:text-white text-sm">
                    {gameState.level}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-3 sm:gap-4 font-mono tabular-nums">
                <span>
                  <span className="text-zinc-500 dark:text-zinc-400">Blasts </span>
                  <strong data-testid="pb-blasts" className="text-amber-600 dark:text-amber-400 text-sm">
                    {gameState.blasts}
                  </strong>
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {opponentMode === 'rival' ? 'Race ' : 'Time '}
                  </span>
                  <strong
                    data-testid="pb-time"
                    className={`text-sm ${
                      timeLow
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-[#111113] dark:text-white'
                    }`}
                  >
                    {opponentMode === 'rival'
                      ? formatRaceClock(raceElapsedSec)
                      : gameState.mode === 'relaxed'
                        ? '∞'
                        : `${Math.ceil(gameState.timeRemaining)}s`}
                  </strong>
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span
                  data-testid="pb-grid-dims"
                  className="text-zinc-500 dark:text-zinc-400"
                >
                  {activeCols}×{activeRows}
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span className="text-blue-600 dark:text-blue-400 font-semibold">
                  {reveal.percent}% revealed
                </span>
              </div>
            </div>
          )}

          {/* Live AI Rival Race Progress Bar */}
          {opponentMode === 'rival' && gameState.phase !== 'TITLE' && (
            <div
              data-testid="pb-race-bar"
              className={
                isFullView
                  ? 'w-full px-4 py-2 bg-[#0D0E14] border-b border-white/10 flex flex-col gap-1 shrink-0'
                  : 'w-full max-w-[640px] rounded-xl border border-[var(--fv-border)] bg-[#F7F7F5] dark:bg-white/[0.03] px-3.5 py-2.5 flex flex-col gap-1.5'
              }
            >
              <div className="flex items-center justify-between gap-3 text-[11px] font-semibold">
                <span className={`inline-flex items-center gap-1.5 ${isFullView ? 'text-blue-400' : 'text-blue-600 dark:text-blue-400'}`}>
                  <User className="w-3.5 h-3.5" />
                  <span>You</span>
                  <span className="font-mono tabular-nums">{reveal.percent}%</span>
                </span>
                <span
                  data-testid="pb-race-clock"
                  className={`font-mono tabular-nums text-xs ${isFullView ? 'text-white' : 'text-[#111113] dark:text-white'}`}
                >
                  {formatRaceClock(raceElapsedSec)} · {raceScores.player}–{raceScores.rival}
                </span>
                <span className={`inline-flex items-center gap-1.5 ${isFullView ? 'text-violet-400' : 'text-violet-600 dark:text-violet-400'}`}>
                  <span data-testid="pb-rival-pct" className="font-mono tabular-nums">
                    {rivalReveal.percent}%
                  </span>
                  <span>AI ({rivalCfg.label})</span>
                  <Bot className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className={`h-1.5 rounded-full overflow-hidden ${isFullView ? 'bg-white/10' : 'bg-black/10 dark:bg-white/10'}`}>
                  <div
                    className="h-full bg-blue-600 transition-[width] duration-200"
                    style={{ width: `${reveal.percent}%` }}
                  />
                </div>
                <div className={`h-1.5 rounded-full overflow-hidden flex justify-end ${isFullView ? 'bg-white/10' : 'bg-black/10 dark:bg-white/10'}`}>
                  <div
                    className="h-full bg-violet-500 transition-[width] duration-200"
                    style={{ width: `${rivalReveal.percent}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Natural Screen-Fitting Stage Wrapper */}
          <div
            ref={isFullView ? fullStageRef : undefined}
            className={
              isFullView
                ? 'w-full flex items-center justify-center p-3 lg:flex-1 lg:min-h-0 lg:overflow-hidden'
                : 'w-full flex flex-col items-center'
            }
          >
            {/* Interactive Aspect-Matched Canvas Container */}
            <div
              style={
                isFullView
                  ? fullStageFit
                    ? { width: `${fullStageFit.w}px`, height: `${fullStageFit.h}px` }
                    : {
                        aspectRatio: `${activeCanvasWidth} / ${activeCanvasHeight}`,
                        maxWidth: '100%',
                        maxHeight: '100%',
                      }
                  : {
                      aspectRatio: `${activeCanvasWidth} / ${activeCanvasHeight}`,
                      maxWidth: `${displayMaxWidth}px`,
                    }
              }
              className={`relative rounded-xl overflow-hidden border bg-[#08090c] select-none shadow-2xl ${
                isFullView
                  ? 'border-white/15 shrink-0'
                  : 'w-full border-[var(--fv-border)] shadow-lg transition-[max-width] duration-200'
              }`}
            >
            <canvas
              ref={canvasRef}
              width={activeCanvasWidth}
              height={activeCanvasHeight}
              data-testid="pb-canvas"
              className={`w-full h-full block touch-none ${
                gameState.phase === 'PLAYING' && !raceWinner ? 'cursor-crosshair' : 'cursor-default'
              }`}
              onMouseMove={(ev) => {
                hoverCellRef.current = getCellFromPointer(ev);
              }}
              onMouseLeave={() => {
                hoverCellRef.current = null;
              }}
              onClick={(ev) => {
                const cell = getCellFromPointer(ev);
                if (cell) handlePlaceAtCell(cell.row, cell.col);
              }}
              onContextMenu={(ev) => {
                ev.preventDefault();
                if (gameState.phase === 'PLAYING' && !raceWinner) {
                  handleTriggerBlast();
                }
              }}
            />

            {/* Floating Callout Toast */}
            {calloutBanner && gameState.phase === 'PLAYING' && !raceWinner && (
              <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-lg bg-[#09090b]/85 border border-white/20 text-white font-display font-bold text-sm tracking-tight shadow-lg">
                {calloutBanner.text}
              </div>
            )}

            {/* TITLE Overlay */}
            {gameState.phase === 'TITLE' && (
              <div
                data-testid="pb-title-overlay"
                className={`absolute inset-0 flex flex-col items-center justify-center text-center ${
                  isCompactLandscapeTitle ? 'p-3 gap-2.5' : 'p-6 gap-4'
                }`}
              >
                <div className="space-y-1">
                  <div
                    className={`font-display font-bold tracking-tight select-none ${
                      isCompactLandscapeTitle ? 'text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl'
                    }`}
                  >
                    <span className="text-rose-400">P</span>
                    <span className="text-amber-300">i</span>
                    <span className="text-fuchsia-400">x</span>
                    <span className="text-emerald-400">e</span>
                    <span className="text-sky-400">l</span>
                    <span className="text-white ml-2">Blast</span>
                  </div>
                  {!isCompactLandscapeTitle && (
                    <p className="text-xs sm:text-sm text-zinc-300 max-w-md mx-auto">
                      Complete rows and columns under the animated code rain to unveil your hidden FrameVault image.
                    </p>
                  )}
                </div>

                {/* Grid Size, Opponent Mode & Difficulty Setup */}
                <div
                  className={`w-full max-w-sm bg-black/78 border border-white/15 rounded-xl ${
                    isCompactLandscapeTitle ? 'p-2.5 space-y-1.5' : 'p-4 space-y-3'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-zinc-400">Grid Size</span>
                      <span
                        data-testid="pb-title-grid-summary"
                        className="font-mono text-zinc-300"
                      >
                        {boardGeometry.cols}×{boardGeometry.rows} blocks
                        {keepAspectRatio ? ' · fit' : ' · 1:1'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {GRID_SIZE_OPTIONS.map((opt) => (
                        <button
                          key={opt.size}
                          type="button"
                          onClick={() => setGridSize(opt.size)}
                          className={`py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            gridSize === opt.size
                              ? 'bg-blue-600 text-white'
                              : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                          }`}
                        >
                          {opt.label}
                          <span className="block text-[10px] font-normal opacity-80">
                            {opt.subtitle}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Solo vs AI Rival Toggle */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-testid="pb-opponent-solo"
                      onClick={() => setOpponentMode('solo')}
                      className={`py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        opponentMode === 'solo'
                          ? 'bg-blue-600 text-white'
                          : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                      }`}
                    >
                      <User className="w-3.5 h-3.5" />
                      <span>Solo</span>
                    </button>
                    <button
                      type="button"
                      data-testid="pb-opponent-rival"
                      onClick={() => setOpponentMode('rival')}
                      className={`py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        opponentMode === 'rival'
                          ? 'bg-violet-600 text-white'
                          : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                      }`}
                    >
                      <Bot className="w-3.5 h-3.5" />
                      <span>vs AI Rival</span>
                    </button>
                  </div>

                  {opponentMode === 'solo' ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setMode('timed')}
                        className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          mode === 'timed'
                            ? 'bg-blue-600 text-white'
                            : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                        }`}
                      >
                        Timed (60s)
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('relaxed')}
                        className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          mode === 'relaxed'
                            ? 'bg-blue-600 text-white'
                            : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                        }`}
                      >
                        Relaxed
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5">
                      {RIVAL_DIFFICULTY_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`pb-rival-diff-${opt.id}`}
                          onClick={() => setRivalDifficulty(opt.id)}
                          className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            rivalDifficulty === opt.id
                              ? 'bg-violet-600 text-white'
                              : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Restart behavior option */}
                  <label className="flex items-center justify-center gap-2 pt-0.5 text-[11px] text-zinc-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      data-testid="pb-setup-on-restart-toggle"
                      checked={showSetupOnRestart}
                      onChange={(e) => handleToggleShowSetupOnRestart(e.target.checked)}
                      className="w-3.5 h-3.5 rounded accent-blue-500 cursor-pointer"
                    />
                    <span>Show this screen on Restart</span>
                  </label>
                </div>

                <button
                  type="button"
                  data-testid="pb-start-btn"
                  onClick={handleStartGame}
                  className={`px-8 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-display font-bold text-sm inline-flex items-center gap-2 cursor-pointer shadow-lg transition-colors ${
                    isCompactLandscapeTitle ? 'h-9' : 'h-11'
                  }`}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{opponentMode === 'rival' ? 'Start Race' : 'Start Game'}</span>
                </button>
              </div>
            )}

            {/* PAUSED Overlay */}
            {gameState.phase === 'PAUSED' && !raceWinner && (
              <div className="absolute inset-0 bg-black/78 flex flex-col items-center justify-center p-6 gap-4 text-center">
                <h2 className="font-display text-2xl font-bold text-white">Paused</h2>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Resume Game
                  </button>
                  <button
                    type="button"
                    onClick={handleRestart}
                    className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
                  >
                    Restart
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenSetup}
                    className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Mode & AI</span>
                  </button>
                </div>
              </div>
            )}

            {/* AI RIVAL RACE RESULT Overlay */}
            {opponentMode === 'rival' && raceWinner !== null && (
              <div
                data-testid="pb-race-result-overlay"
                className="absolute inset-0 bg-black/82 flex flex-col items-center justify-center p-6 text-center gap-4"
              >
                <div className="flex flex-col items-center gap-1.5">
                  {raceWinner === 'player' ? (
                    <Trophy className="w-9 h-9 text-amber-400" />
                  ) : (
                    <Bot className="w-9 h-9 text-violet-400" />
                  )}
                  <p
                    className={`text-xs font-semibold ${
                      raceEndReason === 'player_stuck'
                        ? 'text-rose-400'
                        : raceWinner === 'player'
                          ? 'text-emerald-300'
                          : 'text-violet-300'
                    }`}
                  >
                    {raceEndReason === 'player_stuck'
                      ? `Game Over · No Valid Moves Left · ${formatRaceClock(raceElapsedSec)}`
                      : raceEndReason === 'rival_stuck'
                        ? `AI Ran Out of Moves · ${formatRaceClock(raceElapsedSec)}`
                        : `Race Finished · ${formatRaceClock(raceElapsedSec)}`}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                    {raceEndReason === 'player_stuck'
                      ? `You Lost · AI Won (${rivalCfg.label})`
                      : raceEndReason === 'rival_stuck'
                        ? 'You Won!'
                        : raceWinner === 'player'
                          ? 'You Beat the AI!'
                          : `AI Won (${rivalCfg.label})`}
                  </h2>
                </div>
                <div className="grid grid-cols-3 gap-4 px-5 py-3 rounded-xl bg-white/10 border border-white/15 font-mono tabular-nums text-white">
                  <div>
                    <div className="text-[11px] text-blue-300">You</div>
                    <div className="text-lg font-bold">{reveal.percent}%</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-400">Series</div>
                    <div className="text-lg font-bold">
                      {raceScores.player}–{raceScores.rival}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-violet-300">AI</div>
                    <div className="text-lg font-bold">{rivalReveal.percent}%</div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleStartGame}
                    className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Rematch</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleNextLevel}
                    className="h-10 px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                  >
                    Next Image
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenSetup}
                    className="h-10 px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Mode & AI</span>
                  </button>
                  {raceWinner === 'player' && currentImage && (
                    <button
                      type="button"
                      onClick={() => onSendToImageEditor([toScrapedImage(currentImage)])}
                      className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                    >
                      Send to Editor
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* SOLO LEVEL_CLEAR Overlay */}
            {opponentMode === 'solo' && gameState.phase === 'LEVEL_CLEAR' && (
              <div
                data-testid="pb-level-clear-overlay"
                className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent flex flex-col items-center justify-end p-6 text-center gap-3"
              >
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-emerald-300">
                    Level {gameState.level} Complete · 100% Revealed
                  </p>
                  <h2 className="font-display text-2xl font-bold text-white">
                    {currentImage?.title || 'Mystery Grid'}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleNextLevel}
                    className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Next Level (+3 Blasts)
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenSetup}
                    className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Mode & AI</span>
                  </button>
                  {currentImage && (
                    <>
                      <button
                        type="button"
                        onClick={() => onSendToImageEditor([toScrapedImage(currentImage)])}
                        className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                      >
                        Send to Editor
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadCurrent}
                        className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                      >
                        Download
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* GAME_OVER Overlay */}
            {gameState.phase === 'GAME_OVER' && !raceWinner && (
              <div
                data-testid="pb-game-over-overlay"
                className="absolute inset-0 bg-black/84 flex flex-col items-center justify-center p-6 text-center gap-4"
              >
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-rose-400">
                    {gameState.noMoveReason === 'time'
                      ? 'Time Expired'
                      : 'No Valid Moves Left'}
                  </p>
                  <h2 className="font-display text-3xl font-bold text-white">Game Over</h2>
                </div>
                <div className="grid grid-cols-3 gap-4 px-5 py-3 rounded-xl bg-white/10 border border-white/15 font-mono tabular-nums text-white">
                  <div>
                    <div className="text-[11px] text-zinc-400">Score</div>
                    <div className="text-lg font-bold">{gameState.score}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-400">Top</div>
                    <div className="text-lg font-bold">{records.topScore}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-400">Level</div>
                    <div className="text-lg font-bold">{gameState.level}</div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleStartGame}
                    className="h-10 px-6 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Play Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenSetup}
                    className="h-10 px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Mode & AI</span>
                  </button>
                </div>
              </div>
            )}
          </div>
          </div>

          {imageLoadFailed && (
            <p className={`text-xs text-amber-400 ${isFullView ? 'px-4 pb-2 text-center' : ''}`}>
              Could not load external image pixels for canvas preview (CORS). Uploaded or local folder images work best.
            </p>
          )}
        </section>

        {/* Right Side Rail: Always docked on the side in both Standard and Full Size modes */}
        <aside
          className={
            isFullView
              ? 'w-full lg:w-[320px] xl:w-[340px] shrink-0 lg:h-full lg:overflow-y-auto border-t lg:border-t-0 lg:border-l border-[var(--fv-border)] bg-[#F7F7F5] dark:bg-[#0D0E14] p-3.5 space-y-3.5'
              : 'space-y-5'
          }
        >
          {/* Live AI Rival Board Card */}
          {showRivalCard && rivalState && (
            <section
              data-testid="pb-rival-panel"
              className="fv-surface rounded-2xl p-4 space-y-3 border border-violet-500/25"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold flex items-center gap-1.5 text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap">
                  <Bot className="w-4 h-4 text-violet-500 shrink-0" />
                  <span>AI Rival · {rivalCfg.label}</span>
                </h2>
                <span className="font-mono tabular-nums text-[11px] font-semibold text-violet-600 dark:text-violet-400">
                  {rivalState.phase === 'GAME_OVER'
                    ? 'Game Over'
                    : `${rivalReveal.percent}%`}
                </span>
              </div>

              <RivalBoardCanvas
                rivalState={rivalState}
                imageUrl={currentImage?.url || ''}
                keepAspectRatio={keepAspectRatio}
                clampedFrame={boardGeometry.clamped}
              />

              <div className="grid grid-cols-3 gap-1.5 text-center font-mono tabular-nums text-[11px]">
                <div className="rounded-lg bg-[#F7F7F5] dark:bg-white/[0.04] py-1.5">
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Score</div>
                  <div className="font-bold text-[#111113] dark:text-white">
                    {rivalState.score}
                  </div>
                </div>
                <div className="rounded-lg bg-[#F7F7F5] dark:bg-white/[0.04] py-1.5">
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Blasts</div>
                  <div className="font-bold text-amber-600 dark:text-amber-400">
                    {rivalState.blasts}
                  </div>
                </div>
                <div className="rounded-lg bg-[#F7F7F5] dark:bg-white/[0.04] py-1.5">
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Series</div>
                  <div className="font-bold text-[#111113] dark:text-white">
                    {raceScores.player}–{raceScores.rival}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1">
                {RIVAL_DIFFICULTY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRivalDifficulty(opt.id)}
                    className={`py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                      rivalDifficulty === opt.id
                        ? 'bg-violet-600 text-white'
                        : 'bg-[#EEEEEC] dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 hover:bg-violet-500/15'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Active & Next Pieces + Blast Button */}
          <section className="fv-surface rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-around gap-3">
              <ShapePreviewCanvas
                shapeId={gameState.activeShapeId}
                colorIndex={gameState.colorIndex}
                label="Active Block"
              />
              <ShapePreviewCanvas
                shapeId={gameState.nextShapeId}
                colorIndex={gameState.colorIndex}
                label="Next Up"
              />
            </div>

            {/* Super Frenzy Meter */}
            <div className="space-y-1.5 pt-2 border-t border-[var(--fv-border)]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold inline-flex items-center gap-1.5 text-[#111113] dark:text-[#F4F4F6]">
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  Super Frenzy
                </span>
                <span className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
                  {gameState.frenzyProgress} / {FRENZY_SCORE_STEP}
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#EEEEEC] dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-[width] duration-200"
                  style={{ width: `${frenzyPct}%` }}
                />
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Every 1,000 pts grants +1 Blast and +5s.
              </p>
            </div>

            <button
              type="button"
              data-testid="pb-blast-btn"
              disabled={gameState.phase !== 'PLAYING' || gameState.blasts <= 0}
              onClick={handleTriggerBlast}
              className="w-full h-10 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-[#111113] font-semibold text-xs inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Bomb className="w-4 h-4" />
              <span>Blast Random Row / Col ({gameState.blasts})</span>
            </button>
          </section>

          {/* Royalty-Free Arcade Soundtrack */}
          <section
            data-testid="pb-music-card"
            className="fv-surface rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold flex items-center gap-1.5 text-[#111113] dark:text-[#F4F4F6]">
                  <Music className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Arcade Soundtrack</span>
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {currentTrack.licenseLabel} · {currentTrack.bpm} BPM
                </p>
              </div>
              {gameState.phase !== 'PLAYING' ? (
                <button
                  type="button"
                  data-testid="pb-music-preview-btn"
                  onClick={handleToggleMusicPreview}
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                    isMusicActive
                      ? 'border-blue-500/50 bg-blue-600 text-white'
                      : 'border-[var(--fv-border)] hover:border-blue-500/50 text-[#111113] dark:text-zinc-200'
                  }`}
                >
                  {isMusicActive ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3 fill-current" />
                      <span>Preview</span>
                    </>
                  )}
                </button>
              ) : (
                <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400 font-semibold">
                  {isMusicActive ? 'Playing' : 'Paused'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {PIXEL_BLAST_MUSIC_TRACKS.map((track) => {
                const selected = track.id === musicPrefs.trackId;
                return (
                  <button
                    key={track.id}
                    type="button"
                    data-testid={`pb-track-${track.id}`}
                    onClick={() => handleSelectMusicTrack(track.id)}
                    className={`px-2 py-1.5 rounded-lg text-left transition-colors cursor-pointer border ${
                      selected
                        ? 'border-blue-500 bg-blue-600/12 text-blue-700 dark:text-blue-300'
                        : 'border-[var(--fv-border)] bg-transparent text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40'
                    }`}
                  >
                    <span className="block text-[11px] font-semibold truncate">
                      {track.title}
                    </span>
                    <span className="block text-[10px] font-mono opacity-75">
                      {track.bpm} BPM
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5 pt-0.5">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 shrink-0">
                Vol
              </span>
              <input
                type="range"
                aria-label="Music volume"
                min={0}
                max={100}
                value={Math.round(musicPrefs.volume * 100)}
                onChange={(e) => handleMusicVolumeChange(Number(e.target.value) / 100)}
                className="flex-1 accent-blue-600 cursor-pointer h-1.5"
              />
              <span className="w-8 text-right font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
                {Math.round(musicPrefs.volume * 100)}%
              </span>
            </div>
          </section>

          {/* Image Source Deck */}
          <section className="fv-surface rounded-2xl p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold flex items-center gap-1.5 text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap">
                <Images className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>Image Deck</span>
              </h2>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="pb-folder-btn"
                  title="Pick a folder (scans subfolders too)"
                  onClick={() => folderInputRef.current?.click()}
                  className="h-7 px-2 rounded-lg border border-[var(--fv-border)] text-[11px] font-semibold inline-flex items-center gap-1 hover:border-blue-500/50 cursor-pointer"
                >
                  <FolderOpen className="w-3 h-3" />
                  <span>Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-7 px-2 rounded-lg border border-[var(--fv-border)] text-[11px] font-semibold inline-flex items-center gap-1 hover:border-blue-500/50 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  <span>Upload</span>
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleUploadFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={folderInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFolderSelected(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {/* I'm Feeling Lucky random image selector */}
            <button
              type="button"
              data-testid="pb-lucky-btn"
              onClick={handleFeelingLucky}
              className="w-full h-9 px-3 rounded-xl border border-blue-500/35 bg-blue-600/10 hover:bg-blue-600/20 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Dices className="w-3.5 h-3.5 shrink-0" />
              <span>
                {folderMeta
                  ? "I'm Feeling Lucky (Random from Folder)"
                  : "I'm Feeling Lucky"}
              </span>
            </button>

            {folderMeta && (
              <div
                data-testid="pb-folder-status"
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#EEEEEC] dark:bg-white/[0.05] text-[11px] text-zinc-600 dark:text-zinc-300"
              >
                <span className="truncate">
                  <strong>{folderMeta.rootName}</strong> · {folderFiles.length} photos
                  {folderMeta.subfolderCount > 0
                    ? ` (${folderMeta.subfolderCount} ${
                        folderMeta.subfolderCount === 1 ? 'subfolder' : 'subfolders'
                      })`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={handleClearFolder}
                  aria-label="Clear selected folder"
                  className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Deck Switcher & Manager */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <select
                  data-testid="pb-deck-select"
                  aria-label="Active Image Deck"
                  value={activeDeckObj?.id || activeDeckId}
                  onChange={(e) => handleSelectDeck(e.target.value)}
                  className="h-8 flex-1 min-w-0 rounded-lg border border-[var(--fv-border)] bg-[#F7F7F5] dark:bg-[#09090B] px-2.5 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:border-blue-500 cursor-pointer"
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({deckCardCounts.get(d.id) || 0})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-testid="pb-deck-new-btn"
                  title="Create new deck"
                  aria-label="Create new deck"
                  onClick={() => {
                    if (deckActionMode === 'create') {
                      setDeckActionMode('idle');
                    } else {
                      setDeckNameDraft('');
                      setDeckActionMode('create');
                    }
                  }}
                  className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
                    deckActionMode === 'create'
                      ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-blue-400'
                      : 'border-[var(--fv-border)] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/50'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="pb-deck-rename-btn"
                  title="Rename current deck"
                  aria-label="Rename current deck"
                  onClick={() => {
                    if (deckActionMode === 'rename') {
                      setDeckActionMode('idle');
                    } else {
                      setDeckNameDraft(activeDeckObj?.name || '');
                      setDeckActionMode('rename');
                    }
                  }}
                  className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
                    deckActionMode === 'rename'
                      ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-blue-400'
                      : 'border-[var(--fv-border)] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/50'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="pb-deck-delete-deck-btn"
                  title={
                    decks.length <= 1
                      ? 'Keep at least one deck'
                      : `Delete "${activeDeckObj?.name || 'deck'}"`
                  }
                  aria-label="Delete current deck"
                  disabled={decks.length <= 1}
                  onClick={() =>
                    setDeckActionMode((prev) =>
                      prev === 'confirm-delete' ? 'idle' : 'confirm-delete'
                    )
                  }
                  className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${
                    deckActionMode === 'confirm-delete'
                      ? 'border-rose-500 bg-rose-600/15 text-rose-500'
                      : 'border-[var(--fv-border)] text-zinc-600 dark:text-zinc-300 hover:border-rose-500/50 hover:text-rose-500'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {(deckActionMode === 'create' || deckActionMode === 'rename') && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (deckActionMode === 'create') void handleCreateDeckSubmit();
                    else void handleRenameDeckSubmit();
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    autoFocus
                    maxLength={48}
                    data-testid={
                      deckActionMode === 'create' ? 'pb-deck-name-input' : 'pb-deck-rename-input'
                    }
                    value={deckNameDraft}
                    onChange={(e) => setDeckNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setDeckActionMode('idle');
                        setDeckNameDraft('');
                      }
                    }}
                    placeholder={
                      deckActionMode === 'create' ? 'New deck name...' : 'Rename deck...'
                    }
                    className="h-8 flex-1 min-w-0 rounded-lg border border-blue-500/60 bg-[#F7F7F5] dark:bg-[#09090B] px-2.5 text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid={
                      deckActionMode === 'create'
                        ? 'pb-deck-create-submit'
                        : 'pb-deck-rename-submit'
                    }
                    disabled={!deckNameDraft.trim() || deckActionBusy}
                    className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    {deckActionMode === 'create' ? 'Create' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeckActionMode('idle');
                      setDeckNameDraft('');
                    }}
                    className="h-8 px-2 rounded-lg border border-[var(--fv-border)] text-xs font-medium text-zinc-600 dark:text-zinc-300 cursor-pointer shrink-0"
                  >
                    Cancel
                  </button>
                </form>
              )}

              {deckActionMode === 'confirm-delete' && activeDeckObj && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs">
                  <span className="truncate text-rose-700 dark:text-rose-200 font-medium">
                    Delete &ldquo;{activeDeckObj.name}&rdquo;
                    {(deckCardCounts.get(activeDeckObj.id) || 0) > 0
                      ? ` (${deckCardCounts.get(activeDeckObj.id)} cards)`
                      : ''}
                    ?
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid="pb-deck-delete-confirm"
                      disabled={deckActionBusy}
                      onClick={() => void handleConfirmDeleteDeck()}
                      className="h-6 px-2 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeckActionMode('idle')}
                      className="h-6 px-2 rounded border border-[var(--fv-border)] text-[11px] text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EEEEEC] dark:bg-[#09090B] border border-[var(--fv-border)]">
              {(
                [
                  { id: 'curated', label: `Deck (${curatedPlusUploaded.length})` },
                  { id: 'capture', label: `Capture (${captureItems.length})` },
                  { id: 'tray', label: `Tray (${trayItems.length})` },
                ] as Array<{ id: ImageDeckTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDeckTab(tab.id)}
                  className={`py-1.5 px-1.5 rounded-lg text-[11px] font-semibold cursor-pointer truncate ${
                    deckTab === tab.id
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeDeckItems.length === 0 ? (
              <p
                data-testid="pb-deck-empty"
                className="text-xs text-zinc-500 dark:text-zinc-400 py-5 text-center"
              >
                {deckTab === 'capture'
                  ? 'No extracted images yet. Capture a gallery or upload your own photo.'
                  : deckTab === 'tray'
                    ? 'Your Working Tray is empty. Stage photos from any studio to play with them here.'
                    : 'Your Image Deck is empty. Upload a photo, choose a folder, or send images from Capture or Tray.'}
              </p>
            ) : (
              <div className="space-y-1.5">
                <div
                  role="list"
                  aria-label="Image Deck cards"
                  className="grid grid-cols-4 gap-2 max-h-44 overflow-y-auto pr-0.5"
                >
                  {activeDeckItems.map((item, idx) => {
                    const selected = item.id === currentImage?.id;
                    const isFolderCard = Boolean(activeFolderItem && item.id === activeFolderItem.id);
                    const reorderOffset = deckTab === 'curated' && activeFolderItem ? 1 : 0;
                    const canMoveLeft = !isFolderCard && idx > reorderOffset;
                    const canMoveRight = !isFolderCard && idx < activeDeckItems.length - 1;
                    const isDropTarget = dragOverCardId === item.id && draggedCardId !== item.id;
                    const controlsVisibility = selected
                      ? 'opacity-100'
                      : 'opacity-85 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100';

                    return (
                      <div
                        key={item.id}
                        role="listitem"
                        data-testid={`pb-deck-card-${idx}`}
                        data-card-id={item.id}
                        draggable={!isFolderCard}
                        onDragStart={(e) => {
                          if (isFolderCard) return;
                          setDraggedCardId(item.id);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', item.id);
                        }}
                        onDragOver={(e) => {
                          if (!draggedCardId || isFolderCard || draggedCardId === item.id) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverCardId !== item.id) setDragOverCardId(item.id);
                        }}
                        onDragLeave={() => {
                          if (dragOverCardId === item.id) setDragOverCardId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const sourceId = draggedCardId || e.dataTransfer.getData('text/plain');
                          setDraggedCardId(null);
                          setDragOverCardId(null);
                          if (sourceId && sourceId !== item.id) {
                            handleDropDeckCard(sourceId, item.id);
                          }
                        }}
                        onDragEnd={() => {
                          setDraggedCardId(null);
                          setDragOverCardId(null);
                        }}
                        className={`group relative aspect-square rounded-lg overflow-hidden border-2 transition-all ${
                          isDropTarget
                            ? 'border-sky-400 ring-2 ring-sky-400/40 scale-[1.03]'
                            : selected
                              ? 'border-blue-600 ring-2 ring-blue-600/30'
                              : 'border-transparent hover:border-blue-400/50'
                        } ${draggedCardId === item.id ? 'opacity-50' : ''}`}
                      >
                        <button
                          type="button"
                          aria-label={`Select ${item.title}`}
                          title={item.title}
                          onClick={() => {
                            setSelectedImageId(item.id);
                            particlesRef.current = [];
                            setCalloutBanner(null);
                            setRaceWinner(null);
                            raceWinnerRef.current = null;
                            setRaceElapsedSec(0);
                            const keepPlaying = stateRef.current.phase === 'PLAYING';
                            const effMode: PixelBlastMode =
                              opponentModeRef.current === 'rival' ? 'relaxed' : mode;
                            setGameState(
                              keepPlaying
                                ? createInitialGameState(gridSize, effMode)
                                : { ...createInitialGameState(gridSize, effMode), phase: 'TITLE' }
                            );
                            setRivalState(
                              keepPlaying && opponentModeRef.current === 'rival'
                                ? createInitialGameState(gridSize, 'relaxed')
                                : null
                            );
                            onNotify?.(`Mystery image set to "${item.title}".`);
                          }}
                          className="w-full h-full block cursor-pointer"
                        >
                          <img
                            src={item.thumbnailUrl || item.url}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover pointer-events-none"
                          />
                        </button>

                        {/* Delete Card Button */}
                        <button
                          type="button"
                          aria-label={`Delete ${item.title}`}
                          title={`Remove ${item.title}`}
                          data-testid={`pb-deck-delete-${idx}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteDeckCard(item);
                          }}
                          className={`absolute top-1 right-1 w-5 h-5 rounded-md bg-black/80 hover:bg-rose-600 text-white flex items-center justify-center shadow-sm transition-opacity cursor-pointer ${controlsVisibility}`}
                        >
                          <X className="w-3 h-3" />
                        </button>

                        {/* Reorder Controls (Move Earlier / Later) */}
                        {!isFolderCard && activeDeckItems.length - reorderOffset > 1 && (
                          <div
                            className={`absolute inset-x-0 bottom-0 h-5 bg-black/80 flex items-center justify-between px-0.5 transition-opacity ${controlsVisibility}`}
                          >
                            <button
                              type="button"
                              aria-label={`Move ${item.title} earlier`}
                              title="Move left"
                              data-testid={`pb-deck-left-${idx}`}
                              disabled={!canMoveLeft}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMoveDeckCard(item.id, -1);
                              }}
                              className="w-5 h-4 rounded flex items-center justify-center text-white hover:bg-white/20 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                            >
                              <ChevronLeft className="w-3 h-3" />
                            </button>
                            <span className="text-[9px] font-mono text-zinc-300 select-none">
                              {idx + 1}
                            </span>
                            <button
                              type="button"
                              aria-label={`Move ${item.title} later`}
                              title="Move right"
                              data-testid={`pb-deck-right-${idx}`}
                              disabled={!canMoveRight}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMoveDeckCard(item.id, 1);
                              }}
                              className="w-5 h-4 rounded flex items-center justify-center text-white hover:bg-white/20 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                            >
                              <ChevronRight className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {activeDeckItems.length > 1 && (
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                    Drag cards or use arrows to reorder · × to delete
                  </p>
                )}
              </div>
            )}

            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center justify-between gap-2 pt-1">
              <span className="truncate font-medium text-[#111113] dark:text-zinc-200">
                {currentImage ? currentImage.title : 'No image selected'}
              </span>
              <span className="shrink-0 font-mono tabular-nums">
                {records.totalImagesRevealed} cleared
              </span>
            </div>

            {canMoveCurrentCardToOtherDeck && currentImage && (
              <div className="flex items-center gap-2 pt-0.5">
                <label
                  htmlFor="pb-card-move-deck-select"
                  className="text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0"
                >
                  Move card:
                </label>
                <select
                  id="pb-card-move-deck-select"
                  data-testid="pb-card-move-deck"
                  value=""
                  onChange={(e) => {
                    const targetId = e.target.value;
                    if (targetId) {
                      void handleMoveCardToDeck(currentImage.id, targetId);
                    }
                  }}
                  className="h-7 flex-1 min-w-0 rounded-lg border border-[var(--fv-border)] bg-[#F7F7F5] dark:bg-[#09090B] px-2 text-[11px] font-medium text-[#111113] dark:text-zinc-200 focus:outline-none focus:border-blue-500 cursor-pointer"
                >
                  <option value="">Move to another deck...</option>
                  {decks
                    .filter((d) => d.id !== activeDeckId)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({deckCardCounts.get(d.id) || 0})
                      </option>
                    ))}
                </select>
              </div>
            )}
          </section>

          {/* Send to FrameVault Studios */}
          <section className="fv-surface rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-sm font-bold flex items-center gap-2 text-[#111113] dark:text-[#F4F4F6]">
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Send Current Image To
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!currentImage}
                onClick={() => currentImage && onSendToImageEditor([toScrapedImage(currentImage)])}
                className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:border-blue-500/50 disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>Photo Editor</span>
              </button>
              <button
                type="button"
                disabled={!currentImage}
                onClick={() => currentImage && onSendToImageGen(toScrapedImage(currentImage))}
                className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:border-blue-500/50 disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                <span>AI Gen &amp; Edit</span>
              </button>
              <button
                type="button"
                disabled={!currentImage}
                onClick={() => currentImage && onSendToGifMaker([toScrapedImage(currentImage)])}
                className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:border-blue-500/50 disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
              >
                <Film className="w-3.5 h-3.5 shrink-0" />
                <span>GIF Maker</span>
              </button>
              <button
                type="button"
                disabled={!currentImage}
                onClick={() =>
                  currentImage &&
                  onStageInTray(
                    [toScrapedImage(currentImage)],
                    `Staged "${currentImage.title}" in Working Tray.`
                  )
                }
                className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:border-blue-500/50 disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Add to Tray</span>
              </button>
            </div>
            <button
              type="button"
              disabled={!currentImage}
              onClick={handleDownloadCurrent}
              className="w-full h-9 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:border-blue-500/50 disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Download Artwork</span>
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
};
