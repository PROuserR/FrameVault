'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { FolderHeart, Plus, Trash2, X } from 'lucide-react';
import type { VirtualAlbum } from '@/utils/core/workspaceSqliteClient';
import { VIRTUAL_ALBUM_COLORS } from '@/utils/gallery/galleryCompareLogic';

interface VirtualAlbumsBarProps {
  albums: VirtualAlbum[];
  activeAlbumId: string | null;
  selectedItemCount: number;
  onSelectAlbum: (albumId: string | null) => void;
  onCreateAlbum: (input: { name: string; color: string }) => Promise<void>;
  onDeleteAlbum: (albumId: string) => Promise<void>;
  onAddSelectionToAlbum: (albumId: string) => Promise<void>;
}

/**
 * Compact SQLite-backed Virtual Albums bar for cross-folder collections
 * across both Local Folder and Online SMB galleries.
 */
export const VirtualAlbumsBar: React.FC<VirtualAlbumsBarProps> = ({
  albums,
  activeAlbumId,
  selectedItemCount,
  onSelectAlbum,
  onCreateAlbum,
  onDeleteAlbum,
  onAddSelectionToAlbum,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>(VIRTUAL_ALBUM_COLORS[0]);
  const [isBusy, setIsBusy] = useState(false);

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean || isBusy) return;
    setIsBusy(true);
    try {
      await onCreateAlbum({ name: clean, color: newColor });
      setNewName('');
      setIsCreating(false);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      data-testid="virtual-albums-bar"
      className="px-3.5 py-2 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] bg-[#F6F6F4]/50 dark:bg-white/[0.015] flex flex-wrap items-center gap-1.5 text-xs"
    >
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mr-1">
        <FolderHeart className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
        <span>Albums</span>
      </span>

      <button
        type="button"
        onClick={() => onSelectAlbum(null)}
        aria-pressed={activeAlbumId === null}
        className={`px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
          activeAlbumId === null
            ? 'bg-[#111113] dark:bg-white text-white dark:text-[#111113] border-transparent'
            : 'bg-white dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.1] text-zinc-700 dark:text-zinc-300 hover:border-blue-500/60'
        }`}
      >
        All Items
      </button>

      {albums.map((album) => {
        const active = activeAlbumId === album.id;
        return (
          <div key={album.id} className="inline-flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onSelectAlbum(active ? null : album.id)}
              aria-pressed={active}
              data-testid={`album-chip-${album.id}`}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                active
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'bg-white dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.1] text-[#111113] dark:text-zinc-200 hover:border-blue-500/60'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: active ? '#FFFFFF' : album.color }}
              />
              <span className="truncate max-w-[130px]">{album.name}</span>
              <span className={`font-mono tabular-nums ${active ? 'text-blue-100' : 'text-zinc-400'}`}>
                {album.itemCount}
              </span>
            </button>

            {selectedItemCount > 0 && (
              <button
                type="button"
                onClick={() => void onAddSelectionToAlbum(album.id)}
                title={`Add ${selectedItemCount} selected item(s) to ${album.name}`}
                aria-label={`Add selected to ${album.name}`}
                className="px-1.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white text-[10px] font-bold cursor-pointer transition-colors"
              >
                +
              </button>
            )}

            {active && (
              <button
                type="button"
                onClick={() => void onDeleteAlbum(album.id)}
                title={`Delete album ${album.name}`}
                aria-label={`Delete album ${album.name}`}
                className="p-1 rounded-lg text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        );
      })}

      {isCreating ? (
        <form onSubmit={(e) => void handleSubmitCreate(e)} className="inline-flex flex-wrap items-center gap-1.5 ml-1">
          <input
            type="text"
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Album name…"
            aria-label="New virtual album name"
            className="h-7 px-2 rounded-lg bg-white dark:bg-[#09090B] border border-blue-500 text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none w-36"
          />
          <div className="inline-flex items-center gap-1">
            {VIRTUAL_ALBUM_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Album color ${hex}`}
                onClick={() => setNewColor(hex)}
                className={`w-4 h-4 rounded-full cursor-pointer border ${
                  newColor === hex ? 'border-[#111113] dark:border-white scale-110' : 'border-transparent'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <button
            type="submit"
            disabled={!newName.trim() || isBusy}
            className="h-7 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-[11px] font-semibold cursor-pointer"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              setIsCreating(false);
              setNewName('');
            }}
            aria-label="Cancel new album"
            className="p-1 text-zinc-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setIsCreating(true)}
          data-testid="create-virtual-album-btn"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-dashed border-[#C7C7C2] dark:border-white/[0.16] text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer transition-colors"
        >
          <Plus className="w-3 h-3" />
          <span>New Album</span>
        </button>
      )}
    </div>
  );
};
