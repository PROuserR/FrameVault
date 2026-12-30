'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PixelBlastImageItem } from '@/utils/pixel-blast/pixelBlastAssets';
import { releaseCanvasBackingStore } from '@/utils/media/mediaMemoryManager';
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
  chooseRivalMove,
  formatRaceClock,
  getRivalDifficultyConfig,
  type RivalDifficulty,
} from '@/utils/pixel-blast/pixelBlastRivalLogic';
import {
  FRENZY_SCORE_STEP,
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
  fetchPixelBlastDecksAndCardsFromSqlite,
  fetchWorkspaceStateFromSqlite,
  saveWorkspaceSettingToSqlite,
  type SqlitePixelBlastCardMeta as PixelBlastCardRecord,
  type PixelBlastDeck,
} from '@/utils/core/workspaceSqliteClient';
import {
  SQLITE_KV_KEYS,
  sanitizePixelBlastSessionSnapshot,
  type PixelBlastSessionSnapshot,
} from '@/utils/core/workspacePersistenceLogic';
import {
  ASCII_CHARS,
  CODE_COLORS,
  drawBeveledBlock,
  type CodeGlyph,
  type Particle,
  type PixelBlastOpponentMode,
  type PixelBlastViewMode,
  type RaceEndReason,
  type Star,
} from '@/utils/pixel-blast/pixelBlastStudioHelpers';

interface UsePixelBlastEngineParams {
  currentImage: PixelBlastImageItem | null;
  activeDeckId: string;
  activeDeckUploadedItems: PixelBlastImageItem[];
  hiddenExternalIds: string[];
  captureOrderIds: string[];
  trayOrderIds: string[];
  selectedImageId: string;
  lastIncomingNonceRef: React.MutableRefObject<number>;
  onHydrateDecks: (
    restoredDecks: PixelBlastDeck[],
    restoredCards: PixelBlastCardRecord[],
    snap: PixelBlastSessionSnapshot | null,
    hasSessionSettings: boolean
  ) => void;
  onAdvanceToNextImage: () => PixelBlastImageItem | null;
  onNotify?: (message: string) => void;
}

export function usePixelBlastEngine({
  currentImage,
  activeDeckId,
  activeDeckUploadedItems,
  hiddenExternalIds,
  captureOrderIds,
  trayOrderIds,
  selectedImageId,
  lastIncomingNonceRef,
  onHydrateDecks,
  onAdvanceToNextImage,
  onNotify,
}: UsePixelBlastEngineParams) {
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
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const [calloutBanner, setCalloutBanner] = useState<{
    text: string;
    kind: PixelBlastGameState['lastClearKind'];
    id: number;
  } | null>(null);
  const [fullStageSize, setFullStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullStageRef = useRef<HTMLDivElement | null>(null);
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
  const showSetupOnRestartRef = useRef<boolean>(showSetupOnRestart);
  const onHydrateDecksRef = useRef(onHydrateDecks);
  onHydrateDecksRef.current = onHydrateDecks;

  stateRef.current = gameState;
  rivalStateRef.current = rivalState;
  opponentModeRef.current = opponentMode;
  rivalDifficultyRef.current = rivalDifficulty;
  raceWinnerRef.current = raceWinner;
  raceElapsedSecRef.current = raceElapsedSec;
  recordsRef.current = records;
  keepAspectRatioRef.current = keepAspectRatio;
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

        const restoredCards =
          deckBundle && Array.isArray(deckBundle.cards) ? deckBundle.cards : [];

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

          if (lastIncomingNonceRef.current === 0 && snap) {
            setGridSize(snap.gridSize);
            setKeepAspectRatio(snap.keepAspectRatio);
            setOpponentMode(snap.opponentMode);
            setRivalDifficulty(snap.rivalDifficulty);
            setMode(snap.mode);
            if (snap.gameState) {
              setGameState(snap.gameState);
            }
            if (snap.rivalState) {
              setRivalState(snap.rivalState);
            }
            setRaceElapsedSec(snap.raceElapsedSec);
            setRaceScores(snap.raceScores);
          }

          onHydrateDecksRef.current(restoredDecks, restoredCards, snap, true);
        } else {
          onHydrateDecksRef.current(restoredDecks, restoredCards, null, false);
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
  }, [lastIncomingNonceRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      loadedImageRef.current = null;
      releaseCanvasBackingStore(canvas);
    };
  }, []);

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

  const resetBoardForImage = useCallback(
    (opts?: { preservePlaying?: boolean }) => {
      particlesRef.current = [];
      setCalloutBanner(null);
      setRaceWinner(null);
      setRaceEndReason(null);
      raceWinnerRef.current = null;
      setRaceElapsedSec(0);
      const keepPlaying = opts?.preservePlaying ? stateRef.current.phase === 'PLAYING' : false;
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
    },
    [gridSize, mode]
  );

  const launchIncomingImageGame = useCallback(
    (mapped: PixelBlastImageItem) => {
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
    },
    [gridSize, mode]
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
    const nextImg = onAdvanceToNextImage();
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
  }, [flashCallout, gridSize, keepAspectRatio, onAdvanceToNextImage, persistRecordsIfHigher]);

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

  // AI Rival move scheduler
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

  // Main canvas render loop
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

          ctx.fillStyle = '#08090c';
          ctx.fillRect(0, 0, w, h);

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
            // Show 100% crisp unveiled artwork
          } else {
            const dimsKey = `${rows}x${cols}x${w}x${h}`;
            if (cachedDimsKey !== dimsKey || lastGlyphRefresh < 0 || ts - lastGlyphRefresh > 120) {
              cachedDimsKey = dimsKey;
              lastGlyphRefresh = ts;
              rebuildRainLayer(rows, cols, w, h, elapsed);
            }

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

  const getCellFromPointer = useCallback(
    (ev: React.MouseEvent<HTMLCanvasElement>) => {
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
    },
    [gameState.gridCols, gameState.gridRows]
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
  const currentTrack = useMemo(() => getMusicTrackById(musicPrefs.trackId), [musicPrefs.trackId]);

  return {
    gridSize,
    setGridSize,
    keepAspectRatio,
    viewMode,
    setViewMode,
    opponentMode,
    setOpponentMode,
    rivalDifficulty,
    setRivalDifficulty,
    showSetupOnRestart,
    rivalState,
    raceElapsedSec,
    raceWinner,
    raceEndReason,
    raceScores,
    mode,
    setMode,
    records,
    musicPrefs,
    gameState,
    imageLoadFailed,
    calloutBanner,
    canvasRef,
    fullStageRef,
    hoverCellRef,
    boardGeometry,
    activeRows,
    activeCols,
    activeCanvasWidth,
    activeCanvasHeight,
    displayMaxWidth,
    fullStageFit,
    isCompactLandscapeTitle,
    isMusicActive,
    reveal,
    rivalReveal,
    rivalCfg,
    frenzyPct,
    timeLow,
    isFullView,
    showRivalCard,
    currentTrack,
    resetBoardForImage,
    launchIncomingImageGame,
    handleStartGame,
    handleOpenSetup,
    handleRestart,
    handleToggleShowSetupOnRestart,
    handleToggleAspectRatio,
    handleTogglePause,
    handleToggleSound,
    handleToggleMusic,
    handleSelectMusicTrack,
    handleMusicVolumeChange,
    handleToggleMusicPreview,
    handleTriggerBlast,
    handleNextLevel,
    handlePlaceAtCell,
    getCellFromPointer,
  };
}
