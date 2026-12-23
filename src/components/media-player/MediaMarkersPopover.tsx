'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  Repeat,
  Trash2,
  X,
  Film,
} from 'lucide-react';
import { formatMediaDuration } from '@/utils/gallery/folderGalleryLogic';
import type { MediaMarker } from '@/utils/media/mediaPlayerState';

interface MediaMarkersPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  kind: 'video' | 'audio';
  currentTime: number;
  loopA: number | null;
  loopB: number | null;
  markers: MediaMarker[];
  onAddBookmark: (label: string) => void;
  onSaveClipMarker: (label: string) => void;
  onJumpToMarker: (marker: MediaMarker) => void;
  onLoadClipLoop: (marker: MediaMarker) => void;
  onOpenClipInGif?: (marker: MediaMarker) => void;
  onDeleteMarker: (markerId: string) => void;
}

export const MediaMarkersPopover: React.FC<MediaMarkersPopoverProps> = ({
  isOpen,
  onClose,
  kind,
  currentTime,
  loopA,
  loopB,
  markers,
  onAddBookmark,
  onSaveClipMarker,
  onJumpToMarker,
  onLoadClipLoop,
  onOpenClipInGif,
  onDeleteMarker,
}) => {
  const [label, setLabel] = useState<string>('');
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const hasValidLoop = loopA !== null && loopB !== null && loopB > loopA + 0.1;

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-markers-trigger="true"]')) return;
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCreateBookmark = () => {
    onAddBookmark(label);
    setLabel('');
  };

  const handleCreateClip = () => {
    onSaveClipMarker(label);
    setLabel('');
  };

  return (
    <div
      ref={popoverRef}
      role="region"
      aria-label="Bookmarks and clip markers"
      data-testid="media-markers-popover"
      data-lightbox-chrome="true"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      className="absolute right-0 bottom-full mb-2.5 w-[min(344px,calc(100vw-24px))] max-h-[min(380px,62vh)] flex flex-col rounded-2xl bg-[#111116]/[0.97] border border-white/[0.14] backdrop-blur-xl shadow-2xl overflow-hidden z-50 text-zinc-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/[0.08] bg-white/[0.02]">
        <div className="flex items-center gap-2 min-w-0">
          <Bookmark className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="text-xs font-semibold text-white truncate">
            Bookmarks &amp; Clips
          </span>
          {markers.length > 0 && (
            <span className="text-[10px] font-mono tabular-nums text-zinc-400">
              {markers.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close bookmarks"
          className="w-7 h-7 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Add Controls */}
      <div className="p-2.5 border-b border-white/[0.08] space-y-2">
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleCreateBookmark();
            }
          }}
          maxLength={48}
          placeholder="Optional note (e.g. Chorus, Best shot)..."
          aria-label="Marker label"
          data-testid="marker-label-input"
          className="w-full h-8 px-2.5 rounded-lg bg-white/[0.05] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-sky-400/70"
        />

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="add-bookmark-btn"
            onClick={handleCreateBookmark}
            className="flex-1 h-8 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-sky-200 text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
            <span>Mark {formatMediaDuration(currentTime)}</span>
          </button>

          {hasValidLoop && (
            <button
              type="button"
              data-testid="save-ab-clip-btn"
              onClick={handleCreateClip}
              className="flex-1 h-8 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-200 text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Repeat className="w-3.5 h-3.5 shrink-0" />
              <span>Save A-B Clip</span>
            </button>
          )}
        </div>
      </div>

      {/* Saved List */}
      <div className="p-2 overflow-y-auto space-y-1.5">
        {markers.length === 0 ? (
          <p className="py-5 px-3 text-center text-[11px] text-zinc-400 leading-relaxed">
            Press <kbd className="px-1 py-0.5 rounded bg-white/[0.08] font-mono text-zinc-200">B</kbd> anytime to bookmark a moment
            {kind === 'video'
              ? ', or set an A-B Loop in Settings to save a clip range for this file.'
              : ' for this audio track.'}
          </p>
        ) : (
          markers.map((marker) => {
            const isClip = marker.kind === 'clip' && typeof marker.endSec === 'number';
            return (
              <div
                key={marker.id}
                data-testid={`media-marker-item-${marker.kind}`}
                className="flex items-center gap-2 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/[0.07] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onJumpToMarker(marker)}
                  className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                  title={`Jump to ${formatMediaDuration(marker.timeSec)}`}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isClip ? 'bg-emerald-400' : 'bg-sky-400'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-zinc-100 truncate">
                      {marker.label}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-zinc-400">
                      {formatMediaDuration(marker.timeSec)}
                      {isClip && marker.endSec !== undefined
                        ? ` → ${formatMediaDuration(marker.endSec)}`
                        : ''}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {isClip && (
                    <button
                      type="button"
                      onClick={() => onLoadClipLoop(marker)}
                      title="Load into A-B Loop"
                      aria-label={`Loop ${marker.label}`}
                      className="h-7 px-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-200 text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Repeat className="w-3 h-3" />
                      <span>Loop</span>
                    </button>
                  )}

                  {isClip && kind === 'video' && onOpenClipInGif && (
                    <button
                      type="button"
                      onClick={() => onOpenClipInGif(marker)}
                      title="Export saved clip as GIF"
                      aria-label={`Export ${marker.label} as GIF`}
                      className="h-7 px-2 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/30 text-blue-200 text-[10px] font-mono font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Film className="w-3 h-3" />
                      <span>GIF</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onDeleteMarker(marker.id)}
                    aria-label={`Delete ${marker.label}`}
                    title="Delete marker"
                    className="w-7 h-7 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
