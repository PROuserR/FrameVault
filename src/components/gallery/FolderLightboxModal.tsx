'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  X,
  Download,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Star,
  Play,
  Pause,
  Info,
  EyeOff,
  FolderOpen,
  Gamepad2,
  SlidersHorizontal,
  Film,
  Users,
  Sparkles,
  ImagePlus,
  Layers,
  Check,
  Music,
  Tag,
  Plus,
  Loader2,
  ScanSearch,
} from 'lucide-react';
import {
  FolderGalleryItem,
  clampLightboxZoom,
  clampPanOffset,
  classifyLightboxSwipeGesture,
  computePullDismissVisuals,
  computeSteppedZoom,
  formatGalleryDate,
  formatMediaDuration,
  formatMegapixels,
  getGalleryMediaKind,
  isLightboxTapGesture,
} from '@/utils/gallery/folderGalleryLogic';
import {
  loadPlayerPreferences,
  savePlayerPreferences,
} from '@/utils/media/mediaPlayerState';
import { LightboxMediaPlayer } from '@/components/media-player/LightboxMediaPlayer';
import { VideoPosterThumb } from '@/components/media-player/VideoPosterThumb';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import {
  normalizeGalleryTags,
  parseTagInput,
  type GalleryTagCount,
} from '@/utils/gallery/galleryMetadataStore';
import type { FaceScanResult } from '@/utils/scraper/scraperLogic';

type LightboxMatte = 'obsidian' | 'slate' | 'paper';

interface FolderLightboxModalProps {
  item: FolderGalleryItem | null;
  items: FolderGalleryItem[];
  selectedIds?: Set<string>;
  faceScan?: FaceScanResult;
  onClose: () => void;
  onSelectItem: (item: FolderGalleryItem) => void;
  onToggleSelect?: (id: string) => void;
  onToggleStar: (id: string) => void;
  onSetRating?: (id: string, rating: number) => void;
  onSetTags?: (id: string, tags: string[]) => void;
  availableTags?: GalleryTagCount[];
  onRotateItem: (id: string) => void;
  onSendToImageEditor?: (item: FolderGalleryItem) => void;
  onSendToGifMaker?: (item: FolderGalleryItem) => void;
  onSendToHumanClassifier?: (item: FolderGalleryItem) => void;
  onSendToGemmaCaptioner?: (item: FolderGalleryItem) => void;
  onSendToImageGen?: (item: FolderGalleryItem) => void;
  onSendToPixelBlast?: (item: FolderGalleryItem) => void;
  onStageInTray?: (item: FolderGalleryItem) => void;
  onFindSimilar?: (item: FolderGalleryItem) => void;
  onDownloadItem?: (item: FolderGalleryItem) => void;
  isDownloadingItem?: boolean;
  readyDownload?: { url: string; filename: string; itemId?: string } | null;
  onMediaMetadata?: (id: string, meta: { durationSec: number; width: number; height: number }) => void;
}

export const FolderLightboxModal: React.FC<FolderLightboxModalProps> = ({
  item,
  items,
  selectedIds,
  faceScan,
  onClose,
  onSelectItem,
  onToggleSelect,
  onToggleStar,
  onSetRating,
  onSetTags,
  availableTags,
  onRotateItem,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onSendToPixelBlast,
  onStageInTray,
  onFindSimilar,
  onDownloadItem,
  isDownloadingItem = false,
  readyDownload = null,
  onMediaMetadata,
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [swipeOffset, setSwipeOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isSwiping, setIsSwiping] = useState<boolean>(false);
  const [showInfo, setShowInfo] = useState<boolean>(false);
  const [isUiHidden, setIsUiHidden] = useState<boolean>(false);
  const [showHiddenHint, setShowHiddenHint] = useState<boolean>(false);
  const [isSlideshow, setIsSlideshow] = useState<boolean>(false);
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(true);
  const [matte, setMatte] = useState<LightboxMatte>('obsidian');
  const [tagDraft, setTagDraft] = useState<string>('');
  useEffect(() => {
    setAutoPlayNext(loadPlayerPreferences().autoPlayNext);
  }, []);
  useEffect(() => {
    setTagDraft('');
  }, [item?.id]);
  const [stageBounds, setStageBounds] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const activeThumbRef = useRef<HTMLButtonElement | null>(null);
  const activeMobileThumbRef = useRef<HTMLButtonElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const tapStartRef = useRef<{ x: number; y: number; timeMs: number } | null>(null);
  const tapToggleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playerFullscreenActiveRef = useRef<boolean>(false);
  const playerFullscreenExitedAtRef = useRef<number>(0);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeStartRef = useRef<{
    x: number;
    y: number;
    timeMs: number;
    axis: 'none' | 'x' | 'y';
    pointerId: number;
  } | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const didPinchRef = useRef<boolean>(false);
  const historyPushedRef = useRef<boolean>(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const requestClose = useCallback(() => {
    if (typeof window !== 'undefined' && historyPushedRef.current) {
      historyPushedRef.current = false;
      window.history.back();
    }
    onCloseRef.current();
  }, []);

  // Close without calling history.back() when immediately navigating to another studio/tab,
  // preventing the asynchronous popstate event from reverting the new URL/tab state.
  const closeForNavigation = useCallback(() => {
    historyPushedRef.current = false;
    onCloseRef.current();
  }, []);

  // Support Android/iOS hardware & browser back gesture to close the lightbox cleanly
  const isOpen = Boolean(item);
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    if (!historyPushedRef.current) {
      window.history.pushState({ fvLightbox: true }, '');
      historyPushedRef.current = true;
    }
    const handlePopState = () => {
      if (historyPushedRef.current) {
        historyPushedRef.current = false;
        onCloseRef.current();
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isOpen]);

  // Lock background page scroll while lightbox is open
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const toggleUiHidden = () => {
    setIsUiHidden((prev) => {
      const next = !prev;
      if (hintTimerRef.current) {
        clearTimeout(hintTimerRef.current);
        hintTimerRef.current = null;
      }
      if (next) {
        setShowHiddenHint(true);
        hintTimerRef.current = setTimeout(() => {
          setShowHiddenHint(false);
          hintTimerRef.current = null;
        }, 1800);
      } else {
        setShowHiddenHint(false);
      }
      return next;
    });
  };

  const activeItemId = item?.id ?? null;

  // Reset transient state when lightbox closes so reopening always starts clean
  useEffect(() => {
    if (!isOpen) {
      setIsUiHidden(false);
      setShowHiddenHint(false);
      setShowInfo(false);
      setSwipeOffset({ x: 0, y: 0 });
      setIsSwiping(false);
      setIsSlideshow(false);
      activePointersRef.current.clear();
      pinchStartRef.current = null;
      swipeStartRef.current = null;
      if (tapToggleTimerRef.current) {
        clearTimeout(tapToggleTimerRef.current);
        tapToggleTimerRef.current = null;
      }
      if (hintTimerRef.current) {
        clearTimeout(hintTimerRef.current);
        hintTimerRef.current = null;
      }
      if (typeof window !== 'undefined' && historyPushedRef.current) {
        historyPushedRef.current = false;
      }
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (tapToggleTimerRef.current) clearTimeout(tapToggleTimerRef.current);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, []);

  const currentIndex = item ? items.findIndex((i) => i.id === item.id) : -1;
  const activeKind = item ? getGalleryMediaKind(item) : 'image';
  const isMediaPlayback = activeKind === 'video' || activeKind === 'audio';

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateBounds = () => {
      const style = window.getComputedStyle(el);
      const padX =
        parseFloat(style.paddingLeft || '0') + parseFloat(style.paddingRight || '0');
      const padY =
        parseFloat(style.paddingTop || '0') + parseFloat(style.paddingBottom || '0');
      setStageBounds({
        w: Math.max(0, el.clientWidth - padX),
        h: Math.max(0, el.clientHeight - padY),
      });
    };
    updateBounds();
    const ro = new ResizeObserver(updateBounds);
    ro.observe(el);
    return () => ro.disconnect();
  }, [item?.id, showInfo, isUiHidden]);

  const navigateBy = (delta: number) => {
    if (!item || items.length === 0) return;
    const idx = items.findIndex((i) => i.id === item.id);
    if (idx === -1) return;
    const nextIdx = (idx + delta + items.length) % items.length;
    onSelectItem(items[nextIdx]);
  };

  const [trackedItemId, setTrackedItemId] = useState<string | null>(activeItemId);
  if (trackedItemId !== activeItemId) {
    setTrackedItemId(activeItemId);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSwipeOffset({ x: 0, y: 0 });
    setIsSwiping(false);
  }

  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Scroll active filmstrip thumb into view and preload neighbors when active item ID changes
  useEffect(() => {
    if (!activeItemId) return;
    activeThumbRef.current?.scrollIntoView({
      behavior: 'auto',
      block: 'nearest',
      inline: 'center',
    });
    activeMobileThumbRef.current?.scrollIntoView({
      behavior: 'auto',
      block: 'nearest',
      inline: 'center',
    });
    const list = itemsRef.current;
    if (list.length <= 1 || typeof Image === 'undefined') return;
    const idx = list.findIndex((i) => i.id === activeItemId);
    if (idx === -1) return;
    const neighborIndices = [
      (idx + 1) % list.length,
      (idx - 1 + list.length) % list.length,
    ];
    for (const ni of neighborIndices) {
      if (ni === idx) continue;
      const target = list[ni];
      if (target?.previewUrl && getGalleryMediaKind(target) === 'image') {
        const preloader = new Image();
        preloader.decoding = 'async';
        preloader.src = target.previewUrl;
      }
    }
  }, [activeItemId]);

  // Slideshow timer (3 seconds per slide, skipped while viewing video/audio so media finishes naturally)
  useEffect(() => {
    if (!isSlideshow || !item || items.length <= 1 || isMediaPlayback) return;
    const timer = setInterval(() => {
      const idx = items.findIndex((i) => i.id === item.id);
      if (idx !== -1) {
        onSelectItem(items[(idx + 1) % items.length]);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [isSlideshow, item, items, onSelectItem, isMediaPlayback]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'Escape') {
        if (
          playerFullscreenActiveRef.current ||
          Date.now() - playerFullscreenExitedAtRef.current < 400
        ) {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        if (showInfo) {
          setShowInfo(false);
        } else if (isUiHidden) {
          setIsUiHidden(false);
          setShowHiddenHint(false);
        } else {
          requestClose();
        }
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        toggleUiHidden();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsSlideshow(false);
        navigateBy(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsSlideshow(false);
        navigateBy(-1);
      } else if (e.key === '+' || e.key === '=') {
        if (isMediaPlayback) return;
        e.preventDefault();
        setZoom((z) => computeSteppedZoom(z, 'in'));
      } else if (e.key === '-' || e.key === '_') {
        if (isMediaPlayback) return;
        e.preventDefault();
        setZoom((z) => {
          const next = computeSteppedZoom(z, 'out');
          if (next <= 1) setPan({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        if (isMediaPlayback) return;
        e.preventDefault();
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else if (e.key === '1') {
        if (isMediaPlayback) return;
        e.preventDefault();
        setZoom(1.5);
      } else if (e.key === '2') {
        if (isMediaPlayback) return;
        e.preventDefault();
        setZoom(2);
      } else if (e.key === ' ') {
        if (isMediaPlayback) return;
        e.preventDefault();
        setIsSlideshow((s) => !s);
      } else if (e.key.toLowerCase() === 'r') {
        if (activeKind === 'audio') return;
        e.preventDefault();
        onRotateItem(item.id);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        onToggleStar(item.id);
      } else if (e.key.toLowerCase() === 's' && onToggleSelect) {
        e.preventDefault();
        onToggleSelect(item.id);
      } else if (e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setShowInfo((s) => !s);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !isOpen || isMediaPlayback) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      setZoom((prev) => {
        const next = clampLightboxZoom(prev * factor);
        if (next <= 1.01) setPan({ x: 0, y: 0 });
        return next;
      });
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [isOpen, isMediaPlayback]);

  const getPinchDistance = (map: Map<number, { x: number; y: number }>) => {
    const pts = Array.from(map.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const hitControl = (e.target as HTMLElement | null)?.closest(
      'button, a, input, select, textarea, [data-lightbox-chrome="true"]'
    );
    if (hitControl) {
      tapStartRef.current = null;
      return;
    }

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch-to-zoom mode (images only)
    if (activePointersRef.current.size === 2 && !isMediaPlayback) {
      didPinchRef.current = true;
      tapStartRef.current = null;
      swipeStartRef.current = null;
      dragStartRef.current = null;
      setIsDragging(false);
      setIsSwiping(false);
      setSwipeOffset({ x: 0, y: 0 });
      pinchStartRef.current = {
        dist: Math.max(10, getPinchDistance(activePointersRef.current)),
        zoom,
      };
      return;
    }

    if (activePointersRef.current.size === 1) {
      didPinchRef.current = false;
      tapStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        timeMs: performance.now(),
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }

      if (zoom > 1.01) {
        setIsDragging(true);
        dragStartRef.current = {
          x: e.clientX,
          y: e.clientY,
          panX: pan.x,
          panY: pan.y,
        };
        swipeStartRef.current = null;
      } else {
        swipeStartRef.current = {
          x: e.clientX,
          y: e.clientY,
          timeMs: performance.now(),
          axis: 'none',
          pointerId: e.pointerId,
        };
        setIsSwiping(true);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Live pinch-to-zoom
    if (pinchStartRef.current && activePointersRef.current.size >= 2) {
      const curDist = getPinchDistance(activePointersRef.current);
      if (curDist > 10) {
        const nextZoom = clampLightboxZoom(
          pinchStartRef.current.zoom * (curDist / pinchStartRef.current.dist)
        );
        setZoom(nextZoom);
        if (nextZoom <= 1.01) setPan({ x: 0, y: 0 });
      }
      return;
    }

    // Live pan when zoomed
    if (isDragging && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      const rect = stageRef.current?.getBoundingClientRect();
      setPan(
        clampPanOffset(
          dragStartRef.current.panX + dx,
          dragStartRef.current.panY + dy,
          zoom,
          rect?.width || 1000,
          rect?.height || 700
        )
      );
      return;
    }

    // Live swipe left/right or pull-down to dismiss at 1x zoom
    const s = swipeStartRef.current;
    if (s && s.pointerId === e.pointerId) {
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (s.axis === 'none' && Math.hypot(dx, dy) > 10) {
        if (Math.abs(dx) > Math.abs(dy) * 1.1 && items.length > 1) {
          s.axis = 'x';
        } else if (dy > 0 && dy > Math.abs(dx) * 1.1) {
          s.axis = 'y';
        }
      }
      if (s.axis === 'x') {
        setSwipeOffset({ x: dx * 0.92, y: 0 });
      } else if (s.axis === 'y') {
        setSwipeOffset({ x: dx * 0.14, y: Math.max(0, dy) });
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (pinchStartRef.current) {
      if (activePointersRef.current.size < 2) {
        pinchStartRef.current = null;
      }
      tapStartRef.current = null;
      return;
    }

    if (didPinchRef.current) {
      if (activePointersRef.current.size === 0) {
        didPinchRef.current = false;
      }
      return;
    }

    const startTap = tapStartRef.current;
    tapStartRef.current = null;
    const endTime = performance.now();

    if (isDragging) {
      setIsDragging(false);
      dragStartRef.current = null;
      if (isLightboxTapGesture(startTap, { x: e.clientX, y: e.clientY, timeMs: endTime })) {
        if (tapToggleTimerRef.current) clearTimeout(tapToggleTimerRef.current);
        tapToggleTimerRef.current = setTimeout(() => {
          tapToggleTimerRef.current = null;
          toggleUiHidden();
        }, 220);
      }
      return;
    }

    const s = swipeStartRef.current;
    swipeStartRef.current = null;
    setIsSwiping(false);
    setSwipeOffset({ x: 0, y: 0 });

    if (s && s.pointerId === e.pointerId) {
      const swipeAction = classifyLightboxSwipeGesture(
        s,
        { x: e.clientX, y: e.clientY, timeMs: endTime },
        { allowHorizontal: items.length > 1 }
      );
      if (swipeAction === 'next') {
        setIsSlideshow(false);
        navigateBy(1);
        return;
      }
      if (swipeAction === 'prev') {
        setIsSlideshow(false);
        navigateBy(-1);
        return;
      }
      if (swipeAction === 'dismiss') {
        requestClose();
        return;
      }
    }

    const targetEl = e.target as HTMLElement | null;
    const insideMediaGestureSurface =
      isMediaPlayback && Boolean(targetEl?.closest('[data-media-gesture-surface="true"]'));

    if (!insideMediaGestureSurface && isLightboxTapGesture(startTap, { x: e.clientX, y: e.clientY, timeMs: endTime })) {
      if (tapToggleTimerRef.current) {
        clearTimeout(tapToggleTimerRef.current);
      }
      // Short delay lets double-click/double-tap zoom cancel the single-tap UI toggle cleanly
      tapToggleTimerRef.current = setTimeout(() => {
        tapToggleTimerRef.current = null;
        toggleUiHidden();
      }, 220);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) pinchStartRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    tapStartRef.current = null;
    swipeStartRef.current = null;
    dragStartRef.current = null;
    setIsDragging(false);
    setIsSwiping(false);
    setSwipeOffset({ x: 0, y: 0 });
  };

  const handleDoubleClick = () => {
    if (tapToggleTimerRef.current) {
      clearTimeout(tapToggleTimerRef.current);
      tapToggleTimerRef.current = null;
    }
    if (isMediaPlayback) return;
    if (zoom > 1.05) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } else {
      setZoom(2);
    }
  };

  const pullVisuals = computePullDismissVisuals(swipeOffset.y);
  const effectiveScale = zoom * pullVisuals.scale;
  const effectiveTx = pan.x + swipeOffset.x;
  const effectiveTy = pan.y + swipeOffset.y;

  const currentRating = Math.max(0, Math.min(5, Math.round(item?.rating || 0)));
  const currentTags = Array.isArray(item?.tags) ? item!.tags : [];
  const suggestedTags = (availableTags || [])
    .map((entry) => entry.tag)
    .filter((tag) => !currentTags.includes(tag))
    .slice(0, 8);

  const handleAddTagsFromDraft = () => {
    if (!item || !onSetTags) return;
    const incoming = parseTagInput(tagDraft);
    if (incoming.length === 0) return;
    onSetTags(item.id, normalizeGalleryTags([...currentTags, ...incoming]));
    setTagDraft('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    if (!item || !onSetTags) return;
    onSetTags(
      item.id,
      currentTags.filter((t) => t !== tagToRemove)
    );
  };

  const inspectorBody = item ? (
    <>
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="text-[11px] font-semibold tracking-wide text-zinc-400">
            File Details
          </div>
          <button
            type="button"
            onClick={() => setShowInfo(false)}
            aria-label="Close image details"
            className="sm:hidden p-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(onSetRating || onSetTags) && (
          <div className="mb-4 pb-3 border-b border-white/[0.08] space-y-3">
            {onSetRating && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-semibold text-zinc-400">Rating</span>
                  {currentRating > 0 && (
                    <button
                      type="button"
                      onClick={() => onSetRating(item.id, 0)}
                      className="text-[10px] font-medium text-zinc-400 hover:text-white cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1" role="group" aria-label="Star rating">
                  {[1, 2, 3, 4, 5].map((starValue) => {
                    const active = starValue <= currentRating;
                    return (
                      <button
                        key={starValue}
                        type="button"
                        onClick={() =>
                          onSetRating(item.id, currentRating === starValue ? 0 : starValue)
                        }
                        aria-label={`Rate ${starValue} star${starValue === 1 ? '' : 's'}`}
                        aria-pressed={currentRating === starValue}
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-500/15 border-amber-400/50 text-amber-400'
                            : 'bg-white/[0.04] border-white/[0.08] text-zinc-500 hover:text-amber-300 hover:border-amber-400/40'
                        }`}
                      >
                        <Star className={`w-4 h-4 ${active ? 'fill-amber-400' : ''}`} />
                      </button>
                    );
                  })}
                  <span className="ml-1.5 text-[11px] font-mono tabular-nums text-zinc-400">
                    {currentRating > 0 ? `${currentRating}/5` : 'Unrated'}
                  </span>
                </div>
              </div>
            )}

            {onSetTags && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                  <Tag className="w-3 h-3" />
                  <span>Tags</span>
                </div>
                {currentTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {currentTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/20 border border-blue-400/35 text-[11px] font-medium text-blue-200"
                      >
                        <span>#{tag}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(tag)}
                          aria-label={`Remove tag ${tag}`}
                          className="text-blue-200/80 hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddTagsFromDraft();
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    placeholder="Add tag (comma-separated)"
                    aria-label="Add custom tags"
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#09090B] border border-white/[0.12] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    aria-label="Add tags"
                    disabled={!tagDraft.trim()}
                    className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </form>
                {suggestedTags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {suggestedTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          onSetTags(item.id, normalizeGalleryTags([...currentTags, tag]))
                        }
                        className="px-2 py-0.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[10px] font-medium text-zinc-300 cursor-pointer"
                      >
                        + #{tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        <dl className="space-y-2.5 text-xs">
          <div className="flex justify-between gap-3 py-1.5 border-b border-white/[0.06]">
            <dt className="text-zinc-400">Type</dt>
            <dd className="font-semibold text-white capitalize">
              {activeKind === 'image' ? 'Photo' : activeKind}
            </dd>
          </div>
          {activeKind !== 'audio' && (
            <div className="flex justify-between gap-3 py-1.5 border-b border-white/[0.06]">
              <dt className="text-zinc-400">Dimensions</dt>
              <dd className="font-mono tabular-nums text-white font-semibold">
                {item.width > 0 && item.height > 0
                  ? `${item.width} × ${item.height} px`
                  : '—'}
              </dd>
            </div>
          )}
          {isMediaPlayback && (
            <div className="flex justify-between gap-3 py-1.5 border-b border-white/[0.06]">
              <dt className="text-zinc-400">Duration</dt>
              <dd className="font-mono tabular-nums text-white font-semibold">
                {item.durationSec && item.durationSec > 0
                  ? formatMediaDuration(item.durationSec)
                  : '—'}
              </dd>
            </div>
          )}
          {activeKind === 'image' && (
            <div className="flex justify-between gap-3 py-1.5 border-b border-white/[0.06]">
              <dt className="text-zinc-400">Megapixels</dt>
              <dd className="font-mono tabular-nums text-white font-semibold">
                {formatMegapixels(item.width, item.height)}
              </dd>
            </div>
          )}
          <div className="flex justify-between gap-3 py-1.5 border-b border-white/[0.06]">
            <dt className="text-zinc-400">Format</dt>
            <dd className="font-mono text-white font-semibold">{item.format}</dd>
          </div>
          <div className="flex justify-between gap-3 py-1.5 border-b border-white/[0.06]">
            <dt className="text-zinc-400">File Size</dt>
            <dd className="font-mono tabular-nums text-white font-semibold">
              {item.sizeBytes > 0 ? formatBytesCompact(item.sizeBytes) : 'Sample asset'}
            </dd>
          </div>
          <div className="flex justify-between gap-3 py-1.5 border-b border-white/[0.06]">
            <dt className="text-zinc-400">Modified</dt>
            <dd className="font-mono tabular-nums text-white">
              {formatGalleryDate(item.lastModified)}
            </dd>
          </div>
          {faceScan && !faceScan.error && (
            <div className="flex justify-between gap-3 py-1.5 border-b border-white/[0.06]">
              <dt className="text-zinc-400">AI Subject</dt>
              <dd
                className={`font-semibold text-right ${
                  faceScan.hasHumanFace ? 'text-emerald-400' : 'text-zinc-300'
                }`}
              >
                {faceScan.hasHumanFace
                  ? `Person (${faceScan.faceCount || 1})${
                      faceScan.subjectSummary ? ` · ${faceScan.subjectSummary}` : ''
                    }`
                  : faceScan.subjectSummary || 'No face detected'}
              </dd>
            </div>
          )}
          <div className="py-1.5">
            <dt className="text-zinc-400 mb-1 flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Relative Path</span>
            </dt>
            <dd className="font-mono text-[11px] text-zinc-200 bg-[#09090B] border border-white/[0.08] rounded-lg px-2.5 py-2 break-all">
              {item.relativePath}
            </dd>
          </div>
        </dl>
      </div>

      {!isMediaPlayback &&
        (onSendToImageEditor ||
          onSendToGifMaker ||
          onSendToHumanClassifier ||
          onSendToGemmaCaptioner ||
          onSendToImageGen ||
          onSendToPixelBlast ||
          onFindSimilar ||
          onStageInTray) && (
        <div className="pt-2 border-t border-white/[0.08] space-y-2">
          <div className="text-[11px] font-semibold tracking-wide text-slate-400">
            Send Photo to Studio
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {onFindSimilar && (
              <button
                type="button"
                data-testid="folder-lightbox-find-similar"
                onClick={() => {
                  closeForNavigation();
                  onFindSimilar(item);
                }}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg bg-blue-600/25 hover:bg-blue-600/40 border border-blue-400/45 text-xs font-semibold text-blue-100 cursor-pointer"
              >
                <ScanSearch className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                <span>Find Similar Images</span>
              </button>
            )}
            {onStageInTray && (
              <button
                type="button"
                onClick={() => onStageInTray(item)}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-slate-200 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>+ Tray</span>
              </button>
            )}
            {onSendToImageEditor && (
              <button
                type="button"
                onClick={() => {
                  closeForNavigation();
                  onSendToImageEditor(item);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-slate-200 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>Edit Photo</span>
              </button>
            )}
            {onSendToGifMaker && (
              <button
                type="button"
                onClick={() => {
                  closeForNavigation();
                  onSendToGifMaker(item);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-slate-200 cursor-pointer"
              >
                <Film className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>GIF89a</span>
              </button>
            )}
            {onSendToHumanClassifier && (
              <button
                type="button"
                onClick={() => {
                  closeForNavigation();
                  onSendToHumanClassifier(item);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-slate-200 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>Face Sort</span>
              </button>
            )}
            {onSendToGemmaCaptioner && (
              <button
                type="button"
                onClick={() => {
                  closeForNavigation();
                  onSendToGemmaCaptioner(item);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-slate-200 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>AI Assistant</span>
              </button>
            )}
            {onSendToImageGen && (
              <button
                type="button"
                onClick={() => {
                  closeForNavigation();
                  onSendToImageGen(item);
                }}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/40 text-xs font-semibold text-blue-200 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>Send to AI Edit</span>
              </button>
            )}
            {onSendToPixelBlast && (
              <button
                type="button"
                data-testid="folder-lightbox-send-pixelblast"
                onClick={() => {
                  closeForNavigation();
                  onSendToPixelBlast(item);
                }}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-slate-100 cursor-pointer"
              >
                <Gamepad2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>Play in Pixel Blast</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="pt-2 border-t border-white/[0.08] text-[11px] text-slate-400 space-y-1 font-mono">
        <div>Swipe ← / → · Previous / Next</div>
        <div>Swipe ↓ · Close viewer</div>
        <div>Click / Tap · Hide / Show UI</div>
        {isMediaPlayback ? (
          <div>Space / K · Play · J / L · ±10s · M · Mute</div>
        ) : (
          <>
            <div>Pinch / Wheel · Zoom 25%–600%</div>
            <div>H · UI · S · Select · R · Rotate · F · Star</div>
          </>
        )}
      </div>
    </>
  ) : null;

  const modalContent = (
    <AnimatePresence>
      {item && (
        <motion.div
          key="folder-lightbox-dialog"
          role="dialog"
          aria-modal="true"
          aria-label={`${
            activeKind === 'video'
              ? 'Video player'
              : activeKind === 'audio'
                ? 'Audio player'
                : 'Image viewer'
          }: ${item.filename}`}
          data-ui-hidden={isUiHidden ? 'true' : 'false'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          style={{
            backgroundColor:
              matte === 'paper'
                ? `rgba(236, 236, 232, ${pullVisuals.backdropOpacity})`
                : matte === 'slate'
                  ? `rgba(32, 32, 38, ${pullVisuals.backdropOpacity})`
                  : `rgba(9, 9, 11, ${Math.min(0.98, pullVisuals.backdropOpacity)})`,
          }}
          className="fixed inset-0 z-50 backdrop-blur-md flex flex-col text-[#F4F4F6] select-none overflow-hidden"
        >
          {/* Top Bar (Mobile-safe: dedicated left Back button, horizontal safe-area insets, & compact short-landscape chrome) */}
          <header
            data-lightbox-chrome="true"
            aria-hidden={isUiHidden}
            className={`absolute top-0 inset-x-0 z-20 min-h-14 short-landscape:min-h-11 pt-[env(safe-area-inset-top)] pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] sm:px-6 border-b border-white/[0.08] flex items-center justify-between gap-2 sm:gap-4 shrink-0 bg-[#0D0D10]/90 backdrop-blur-md transition-[opacity,transform] duration-200 ${
              isUiHidden
                ? 'opacity-0 -translate-y-2 pointer-events-none'
                : 'opacity-100 translate-y-0'
            }`}
          >
            <div className="min-w-0 flex items-center gap-2 sm:gap-3 flex-1">
              {/* Mobile Back button (always pinned left with >=40px thumb target) */}
              <button
                type="button"
                onClick={requestClose}
                aria-label="Back to gallery"
                className="sm:hidden w-10 h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <div className="min-w-0 flex flex-col sm:flex-row sm:items-center sm:gap-3">
                <h2 className="font-display text-sm sm:text-base font-bold truncate text-white leading-tight">
                  {item.filename}
                </h2>
                <span className="sm:hidden text-[11px] font-mono tabular-nums text-zinc-400 leading-tight">
                  {currentIndex + 1} / {items.length}
                  {activeKind === 'audio'
                    ? ` · ${item.format}`
                    : item.width > 0 && item.height > 0
                      ? ` · ${item.width}×${item.height}`
                      : ` · ${item.format}`}
                </span>
                <span className="hidden md:inline text-xs font-mono tabular-nums text-zinc-400 truncate">
                  {item.subfolder}
                  {activeKind === 'audio'
                    ? ` · ${item.format}${item.durationSec ? ` · ${formatMediaDuration(item.durationSec)}` : ''}`
                    : activeKind === 'video'
                      ? ` · ${item.format}${
                          item.width > 0 ? ` · ${item.width}×${item.height}` : ''
                        }${item.durationSec ? ` · ${formatMediaDuration(item.durationSec)}` : ''}`
                      : ` · ${item.width}×${item.height} px · ${formatMegapixels(item.width, item.height)}`}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <span className="hidden sm:inline text-xs font-mono tabular-nums text-slate-400 mr-1">
                {currentIndex + 1} / {items.length}
              </span>

              {onToggleSelect && (
                <button
                  type="button"
                  onClick={() => onToggleSelect(item.id)}
                  aria-label={
                    selectedIds?.has(item.id)
                      ? 'Deselect current photo'
                      : 'Select current photo'
                  }
                  aria-pressed={Boolean(selectedIds?.has(item.id))}
                  title="Toggle batch selection (S)"
                  className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    selectedIds?.has(item.id)
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-white/[0.06] border-white/[0.08] text-slate-200 hover:text-white hover:bg-white/[0.12]'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{selectedIds?.has(item.id) ? 'Selected' : 'Select'}</span>
                </button>
              )}

              {!isMediaPlayback && onStageInTray && (
                <button
                  type="button"
                  onClick={() => onStageInTray(item)}
                  aria-label="Stage current image in Working Tray"
                  title="Add to Working Tray"
                  className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-slate-200 hover:text-white hover:bg-white/[0.12] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-blue-400" />
                  <span>+ Tray</span>
                </button>
              )}

              {!isMediaPlayback && onSendToImageEditor && (
                <button
                  type="button"
                  onClick={() => {
                    closeForNavigation();
                    onSendToImageEditor(item);
                  }}
                  aria-label="Edit photo in Photo Editor"
                  title="Open Photo Editor (Crop, Filters, Rotate, Paint, Text & Stickers)"
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Edit Photo</span>
                </button>
              )}

              {!isMediaPlayback && onSendToGemmaCaptioner && (
                <button
                  type="button"
                  onClick={() => {
                    closeForNavigation();
                    onSendToGemmaCaptioner(item);
                  }}
                  aria-label="Ask AI Assistant about this image"
                  title="Analyze with AI Assistant"
                  className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-slate-200 hover:text-white hover:bg-white/[0.12] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                  <span>AI Assistant</span>
                </button>
              )}

              {!isMediaPlayback && onSendToImageGen && (
                <button
                  type="button"
                  onClick={() => {
                    closeForNavigation();
                    onSendToImageGen(item);
                  }}
                  aria-label="Send to AI Edit in AI Image Gen"
                  title="Send to AI Edit"
                  className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-slate-200 hover:text-white hover:bg-white/[0.12] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-blue-400" />
                  <span>AI Edit</span>
                </button>
              )}

              {!isMediaPlayback && onSendToPixelBlast && (
                <button
                  type="button"
                  onClick={() => {
                    closeForNavigation();
                    onSendToPixelBlast(item);
                  }}
                  aria-label="Play this image in Pixel Blast"
                  title="Play in Pixel Blast"
                  className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-slate-200 hover:text-white hover:bg-white/[0.12] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Gamepad2 className="w-3.5 h-3.5 text-blue-400" />
                  <span>Pixel Blast</span>
                </button>
              )}

              {onDownloadItem && (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isDownloadingItem}
                    onClick={() => onDownloadItem(item)}
                    aria-label={`Download ${item.filename}`}
                    title={`Download ${item.filename} to device`}
                    className="w-9 h-9 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-slate-200 hover:text-white hover:bg-white/[0.12] disabled:opacity-65 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {isDownloadingItem ? (
                      <Loader2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 animate-spin text-blue-400" />
                    ) : (
                      <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-blue-400" />
                    )}
                    <span className="hidden md:inline">{isDownloadingItem ? 'Saving…' : 'Download'}</span>
                  </button>
                  {readyDownload && readyDownload.itemId === item.id && (
                    <a
                      href={readyDownload.url}
                      download={readyDownload.filename}
                      data-testid="lightbox-ready-download-link"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </a>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => onToggleStar(item.id)}
                aria-label={item.starred ? 'Remove from favorites' : 'Add to favorites'}
                aria-pressed={item.starred}
                className={`w-9 h-9 sm:w-auto sm:h-auto sm:p-2 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                  item.starred
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                    : 'bg-white/[0.05] border-white/[0.08] text-slate-300 hover:text-white'
                }`}
              >
                <Star className={`w-4 h-4 ${item.starred ? 'fill-amber-300' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => setShowInfo((s) => !s)}
                aria-label="Toggle image metadata inspector"
                aria-pressed={showInfo}
                title="Image details (I)"
                className={`hidden sm:flex p-2 rounded-lg border items-center justify-center transition-colors cursor-pointer ${
                  showInfo
                    ? 'bg-blue-600 border-blue-500 text-white'
                    : 'bg-white/[0.05] border-white/[0.08] text-slate-300 hover:text-white'
                }`}
              >
                <Info className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleUiHidden}
                aria-label="Hide viewer UI"
                title="Hide UI (H or click/tap image)"
                className="w-9 h-9 sm:w-auto sm:h-auto sm:p-2 rounded-lg bg-white/[0.05] border border-white/[0.08] text-slate-300 hover:text-white hover:bg-white/[0.1] flex items-center justify-center transition-colors cursor-pointer"
              >
                <EyeOff className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={requestClose}
                aria-label="Close gallery lightbox"
                className="w-9 h-9 sm:w-auto sm:h-auto sm:p-2 rounded-lg bg-white/[0.08] sm:bg-white/[0.05] border border-white/[0.12] sm:border-white/[0.08] text-white sm:text-slate-300 hover:text-white hover:bg-white/[0.15] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Center Darkroom Canvas + Desktop Right Info Inspector */}
          <div className="flex-1 flex min-h-0 overflow-hidden relative">
            <div
              ref={stageRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onDoubleClick={handleDoubleClick}
              data-testid="lightbox-stage"
              className={`relative flex-1 min-w-0 min-h-0 flex items-center justify-center overflow-hidden transition-[padding] duration-200 touch-none ${
                isUiHidden
                  ? 'p-0'
                  : isMediaPlayback
                    ? items.length > 1
                      ? 'pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:px-6 pt-14 sm:pt-[4.25rem] short-landscape:pt-12 pb-[calc(7.5rem+env(safe-area-inset-bottom))] sm:pb-24 short-landscape:pb-[max(0.5rem,env(safe-area-inset-bottom))]'
                      : 'pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:px-6 pt-14 sm:pt-[4.25rem] short-landscape:pt-12 pb-[calc(4.25rem+env(safe-area-inset-bottom))] sm:pb-6 short-landscape:pb-[max(0.5rem,env(safe-area-inset-bottom))]'
                    : items.length > 1
                      ? 'pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:px-6 pt-16 sm:pt-[4.5rem] pb-36 sm:pb-[9.5rem]'
                      : 'pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:px-6 pt-16 sm:pt-[4.5rem] pb-20'
              } ${
                !isMediaPlayback && zoom > 1.01
                  ? isDragging
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : 'cursor-pointer'
              }`}
            >
              {isMediaPlayback ? (
                <LightboxMediaPlayer
                  item={item}
                  kind={activeKind === 'audio' ? 'audio' : 'video'}
                  isUiHidden={isUiHidden}
                  hasMultipleItems={items.length > 1}
                  autoPlayNext={autoPlayNext}
                  onToggleAutoPlayNext={() =>
                    setAutoPlayNext((v) => {
                      const next = !v;
                      savePlayerPreferences({ autoPlayNext: next });
                      return next;
                    })
                  }
                  onEndedNext={() => navigateBy(1)}
                  onPrevItem={() => navigateBy(-1)}
                  onNextItem={() => navigateBy(1)}
                  onFullscreenChange={(isFs) => {
                    if (playerFullscreenActiveRef.current && !isFs) {
                      playerFullscreenExitedAtRef.current = Date.now();
                    }
                    playerFullscreenActiveRef.current = isFs;
                  }}
                  onToggleUiHidden={toggleUiHidden}
                  onMetadata={(meta) => onMediaMetadata?.(item.id, meta)}
                  stageBounds={stageBounds}
                  isSwiping={isSwiping}
                  transformStyle={{
                    transform: `translate3d(${swipeOffset.x}px, ${swipeOffset.y}px, 0) scale(${pullVisuals.scale})`,
                  }}
                />
              ) : (
                <div className="w-full h-full min-w-0 min-h-0 flex items-center justify-center pointer-events-none">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {(() => {
                    const isQuarterTurn = Math.abs(item.rotationDeg) % 180 !== 0;
                    const hasBounds = stageBounds.w > 0 && stageBounds.h > 0;
                    return (
                      <img
                        src={item.previewUrl}
                        alt={item.filename}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        style={{
                          transform: `translate3d(${effectiveTx}px, ${effectiveTy}px, 0) scale(${effectiveScale}) rotate(${item.rotationDeg}deg)`,
                          ...(hasBounds
                            ? {
                                maxWidth: isQuarterTurn ? stageBounds.h : stageBounds.w,
                                maxHeight: isQuarterTurn ? stageBounds.w : stageBounds.h,
                              }
                            : {}),
                        }}
                        className={`${
                          hasBounds ? '' : 'max-w-full max-h-full '
                        }w-auto h-auto object-contain rounded shadow-2xl pointer-events-none`}
                      />
                    );
                  })()}
                </div>
              )}

              {/* Desktop Prev / Next Overlay Navigation (mobile uses touch swipe gestures) */}
              {items.length > 1 && (
                <>
                  <button
                    type="button"
                    data-lightbox-chrome="true"
                    aria-hidden={isUiHidden}
                    tabIndex={isUiHidden ? -1 : 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsSlideshow(false);
                      navigateBy(-1);
                    }}
                    aria-label="Previous image"
                    className={`hidden sm:flex absolute left-5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#111114]/85 hover:bg-[#27272F] border border-white/[0.12] text-white items-center justify-center backdrop-blur-md transition-[opacity,transform,background-color] duration-200 cursor-pointer ${
                      isUiHidden
                        ? 'opacity-0 pointer-events-none scale-95'
                        : 'opacity-100 scale-100'
                    }`}
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    data-lightbox-chrome="true"
                    aria-hidden={isUiHidden}
                    tabIndex={isUiHidden ? -1 : 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsSlideshow(false);
                      navigateBy(1);
                    }}
                    aria-label="Next image"
                    className={`hidden sm:flex absolute right-5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#111114]/85 hover:bg-[#27272F] border border-white/[0.12] text-white items-center justify-center backdrop-blur-md transition-[opacity,transform,background-color] duration-200 cursor-pointer ${
                      isUiHidden
                        ? 'opacity-0 pointer-events-none scale-95'
                        : 'opacity-100 scale-100'
                    }`}
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}

              {/* Transient subtle hint when UI is hidden */}
              <AnimatePresence>
                {isUiHidden && showHiddenHint && (
                  <motion.div
                    key="lightbox-hidden-hint"
                    data-testid="lightbox-ui-hidden-hint"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.18 }}
                    className="absolute bottom-8 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-[#111114]/80 border border-white/[0.12] text-xs font-medium text-zinc-200 backdrop-blur-md pointer-events-none shadow-lg whitespace-nowrap"
                  >
                    UI hidden · Tap image to show
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Desktop Bottom Floating Zoom & Viewer Controls (Photos only) */}
              {!isMediaPlayback && (
              <div
                data-lightbox-chrome="true"
                aria-hidden={isUiHidden}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                className={`hidden sm:flex absolute ${
                  items.length > 1 ? 'bottom-24' : 'bottom-4'
                } inset-x-0 z-20 justify-center px-4 pointer-events-none transition-[opacity,transform] duration-200 ${
                  isUiHidden ? 'opacity-0 translate-y-2' : 'opacity-100 translate-y-0'
                }`}
              >
                <div
                  className={`${
                    isUiHidden ? 'pointer-events-none' : 'pointer-events-auto'
                  } inline-flex flex-wrap items-center justify-center gap-1 bg-[#111114]/92 backdrop-blur-md border border-white/[0.1] rounded-xl px-2 py-1.5 shadow-xl`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setZoom((z) => {
                        const next = computeSteppedZoom(z, 'out');
                        if (next <= 1.01) setPan({ x: 0, y: 0 });
                        return next;
                      })
                    }
                    aria-label="Zoom out"
                    title="Zoom out (-)"
                    className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>

                  <span
                    data-testid="lightbox-zoom-readout"
                    className="min-w-[46px] text-center text-xs font-mono tabular-nums text-slate-200"
                  >
                    {Math.round(zoom * 100)}%
                  </span>

                  <button
                    type="button"
                    onClick={() => setZoom((z) => computeSteppedZoom(z, 'in'))}
                    aria-label="Zoom in"
                    title="Zoom in (+)"
                    className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>

                  <div className="h-4 w-px bg-white/15 mx-1" />

                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }}
                    aria-label="Fit image to screen"
                    title="Fit to screen (0)"
                    className={`px-2 py-1 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                      Math.abs(zoom - 1) < 0.05
                        ? 'bg-white/15 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    Fit
                  </button>

                  <button
                    type="button"
                    onClick={() => setZoom(1.5)}
                    aria-label="Zoom to 150 percent"
                    title="150% inspection (1)"
                    className={`px-2 py-1 rounded-lg text-xs font-mono tabular-nums font-medium cursor-pointer whitespace-nowrap transition-colors ${
                      Math.abs(zoom - 1.5) < 0.05
                        ? 'bg-white/15 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    150%
                  </button>

                  <button
                    type="button"
                    onClick={() => setZoom(2)}
                    aria-label="Zoom to 200 percent"
                    title="200% detail (2)"
                    className={`px-2 py-1 rounded-lg text-xs font-mono tabular-nums font-medium cursor-pointer whitespace-nowrap transition-colors ${
                      Math.abs(zoom - 2) < 0.05
                        ? 'bg-white/15 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    200%
                  </button>

                  <button
                    type="button"
                    onClick={() => onRotateItem(item.id)}
                    aria-label="Rotate image 90 degrees"
                    title="Rotate 90° (R)"
                    className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>

                  <div className="h-4 w-px bg-white/15 mx-1" />

                  <div
                    role="group"
                    aria-label="Viewer backdrop matte"
                    className="inline-flex items-center gap-1 px-1"
                  >
                    {(
                      [
                        { id: 'obsidian', label: 'Obsidian matte', swatch: 'bg-[#09090B]' },
                        { id: 'slate', label: 'Neutral gray matte', swatch: 'bg-[#2C2C34]' },
                        { id: 'paper', label: 'Daylight paper matte', swatch: 'bg-[#ECECE8]' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMatte(m.id)}
                        aria-label={m.label}
                        aria-pressed={matte === m.id}
                        title={m.label}
                        className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${m.swatch} ${
                          matte === m.id
                            ? 'border-blue-500 ring-2 ring-blue-500/40 scale-110'
                            : 'border-white/30 hover:scale-105'
                        }`}
                      />
                    ))}
                  </div>

                  {items.length > 1 && (
                    <>
                      <div className="h-4 w-px bg-white/15 mx-1" />
                      <button
                        type="button"
                        onClick={() => setIsSlideshow((s) => !s)}
                        aria-label={isSlideshow ? 'Pause slideshow' : 'Play slideshow'}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          isSlideshow
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-200 hover:bg-white/[0.08]'
                        }`}
                      >
                        {isSlideshow ? (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            <span>Slideshow</span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                </div>
              </div>
              )}
            </div>

            {/* Desktop Collapsible Right Metadata Sidebar */}
            <AnimatePresence initial={false}>
              {showInfo && !isUiHidden && (
                <motion.aside
                  key="folder-lightbox-info-desktop"
                  data-lightbox-chrome="true"
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  aria-label="Image details inspector"
                  className={`hidden sm:block w-80 bg-[#111114] border-l border-white/[0.08] px-5 pt-[4.5rem] ${
                    items.length > 1 ? 'pb-24' : 'pb-6'
                  } overflow-y-auto space-y-5 shrink-0 z-10`}
                >
                  {inspectorBody}
                </motion.aside>
              )}
            </AnimatePresence>
          </div>

          {/* Mobile Metadata Bottom Sheet */}
          <AnimatePresence>
            {showInfo && !isUiHidden && (
              <>
                <motion.div
                  key="lightbox-sheet-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setShowInfo(false)}
                  className="sm:hidden fixed inset-0 z-30 bg-black/55"
                />
                <motion.aside
                  key="folder-lightbox-info-mobile"
                  data-lightbox-chrome="true"
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  aria-label="Image details sheet"
                  className="sm:hidden fixed bottom-0 inset-x-0 z-40 max-h-[75vh] rounded-t-2xl bg-[#111114] border-t border-white/[0.12] px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] overflow-y-auto space-y-5 shadow-2xl"
                >
                  <div className="w-10 h-1 rounded-full bg-white/25 mx-auto mb-1" />
                  {inspectorBody}
                </motion.aside>
              </>
            )}
          </AnimatePresence>

          {/* Desktop Bottom Thumbnail Filmstrip (hidden on short-landscape media playback so video fills viewport) */}
          {items.length > 1 && (
            <div
              data-lightbox-chrome="true"
              aria-hidden={isUiHidden}
              className={`hidden sm:flex ${
                isMediaPlayback ? 'short-landscape:hidden' : ''
              } absolute bottom-0 inset-x-0 z-20 h-20 px-4 border-t border-white/[0.08] bg-[#0D0D10]/95 backdrop-blur-md items-center gap-2 overflow-x-auto shrink-0 transition-[opacity,transform] duration-200 ${
                isUiHidden
                  ? 'opacity-0 translate-y-2 pointer-events-none'
                  : 'opacity-100 translate-y-0'
              }`}
            >
              {items.map((thumb) => {
                const active = thumb.id === item.id;
                const thumbSelected = Boolean(selectedIds?.has(thumb.id));
                const thumbKind = getGalleryMediaKind(thumb);
                return (
                  <button
                    key={thumb.id}
                    ref={active ? activeThumbRef : undefined}
                    type="button"
                    onClick={() => {
                      setIsSlideshow(false);
                      onSelectItem(thumb);
                    }}
                    aria-label={`View ${thumb.filename}`}
                    className={`relative w-14 h-14 rounded-lg overflow-hidden shrink-0 border-2 transition-[border-color,opacity,transform] cursor-pointer flex items-center justify-center bg-[#18181D] ${
                      active
                        ? 'border-blue-500 scale-105 opacity-100'
                        : thumbSelected
                          ? 'border-blue-500/60 opacity-85 hover:opacity-100'
                          : 'border-transparent opacity-55 hover:opacity-90'
                    }`}
                  >
                    {thumbKind === 'video' ? (
                      <VideoPosterThumb
                        previewUrl={thumb.previewUrl}
                        thumbnailUrl={thumb.thumbnailUrl}
                        filename={thumb.filename}
                        rotationDeg={thumb.rotationDeg}
                        fallbackLabel={thumb.format}
                      />
                    ) : thumbKind === 'audio' ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-zinc-200 bg-gradient-to-br from-[#1C2230] to-[#111116]">
                        <Music className="w-4 h-4 text-emerald-400" />
                        <span className="text-[9px] font-mono uppercase">{thumb.format}</span>
                      </div>
                    ) : (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={thumb.thumbnailUrl || thumb.previewUrl}
                        alt={thumb.filename}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    )}
                    {thumbKind === 'video' && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center"
                      >
                        <Play className="w-2.5 h-2.5 fill-white ml-0.5" />
                      </span>
                    )}
                    {thumbSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1 left-1 w-3.5 h-3.5 rounded bg-blue-600 text-white flex items-center justify-center"
                      >
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Mobile Native Gallery Bottom Dock (Thumb Strip + Thumb-Friendly Action Row) */}
          <div
            data-lightbox-chrome="true"
            aria-hidden={isUiHidden}
            className={`sm:hidden absolute bottom-0 inset-x-0 z-20 border-t border-white/[0.08] bg-[#0D0D10]/94 backdrop-blur-md pb-[env(safe-area-inset-bottom)] transition-[opacity,transform] duration-200 ${
              isUiHidden
                ? 'opacity-0 translate-y-2 pointer-events-none'
                : 'opacity-100 translate-y-0'
            }`}
          >
            {items.length > 1 && (
              <div className="h-14 px-3 border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto">
                {items.map((thumb) => {
                  const active = thumb.id === item.id;
                  const thumbKind = getGalleryMediaKind(thumb);
                  return (
                    <button
                      key={`m-${thumb.id}`}
                      ref={active ? activeMobileThumbRef : undefined}
                      type="button"
                      onClick={() => {
                        setIsSlideshow(false);
                        onSelectItem(thumb);
                      }}
                      aria-label={`Jump to ${thumb.filename}`}
                      className={`relative h-10 rounded overflow-hidden shrink-0 border transition-[border-color,opacity,transform] cursor-pointer flex items-center justify-center bg-[#18181D] ${
                        active
                          ? 'w-12 border-blue-500 ring-1 ring-blue-500/60 opacity-100'
                          : 'w-9 border-transparent opacity-55'
                      }`}
                    >
                      {thumbKind === 'video' ? (
                        <VideoPosterThumb
                          previewUrl={thumb.previewUrl}
                          thumbnailUrl={thumb.thumbnailUrl}
                          filename={thumb.filename}
                          rotationDeg={thumb.rotationDeg}
                        />
                      ) : thumbKind === 'audio' ? (
                        <Music className="w-4 h-4 text-emerald-400" />
                      ) : (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={thumb.thumbnailUrl || thumb.previewUrl}
                          alt={thumb.filename}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      )}
                      {thumbKind === 'video' && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-black/75 text-white flex items-center justify-center"
                        >
                          <Play className="w-2 h-2 fill-white ml-px" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-flow-col auto-cols-fr items-center px-1 py-1">
              {onToggleSelect && (
                <button
                  type="button"
                  onClick={() => onToggleSelect(item.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-xl text-[10px] font-medium cursor-pointer ${
                    selectedIds?.has(item.id)
                      ? 'text-blue-400'
                      : 'text-zinc-300 active:bg-white/[0.08]'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  <span>{selectedIds?.has(item.id) ? 'Selected' : 'Select'}</span>
                </button>
              )}

              {!isMediaPlayback && onSendToImageEditor && (
                <button
                  type="button"
                  onClick={() => {
                    closeForNavigation();
                    onSendToImageEditor(item);
                  }}
                  className="flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-xl text-[10px] font-medium text-zinc-300 active:bg-white/[0.08] cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Edit</span>
                </button>
              )}

              {activeKind !== 'audio' && (
                <button
                  type="button"
                  onClick={() => onRotateItem(item.id)}
                  className="flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-xl text-[10px] font-medium text-zinc-300 active:bg-white/[0.08] cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>Rotate</span>
                </button>
              )}

              {!isMediaPlayback && items.length > 1 && (
                <button
                  type="button"
                  onClick={() => setIsSlideshow((s) => !s)}
                  className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-xl text-[10px] font-medium cursor-pointer ${
                    isSlideshow
                      ? 'text-blue-400'
                      : 'text-zinc-300 active:bg-white/[0.08]'
                  }`}
                >
                  {isSlideshow ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isSlideshow ? 'Pause' : 'Play'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowInfo((s) => !s)}
                aria-label="Image details"
                aria-pressed={showInfo}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-xl text-[10px] font-medium cursor-pointer ${
                  showInfo
                    ? 'text-blue-400'
                    : 'text-zinc-300 active:bg-white/[0.08]'
                }`}
              >
                <Info className="w-4 h-4" />
                <span>Info</span>
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') {
    return modalContent;
  }

  return createPortal(modalContent, document.body);
};
