'use client';

import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Dices,
  Download,
  Film,
  FolderOpen,
  ImagePlus,
  Images,
  Pencil,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { PixelBlastImageItem } from '@/utils/pixel-blast/pixelBlastAssets';
import type { PixelBlastDeck } from '@/utils/core/workspaceSqliteClient';
import {
  toScrapedImage,
  type ImageDeckTab,
} from '@/utils/pixel-blast/pixelBlastStudioHelpers';

interface PixelBlastImageDeckCardProps {
  deckTab: ImageDeckTab;
  onSetDeckTab: (tab: ImageDeckTab) => void;
  decks: PixelBlastDeck[];
  activeDeckId: string;
  activeDeckObj: PixelBlastDeck | null;
  deckCardCounts: Map<string, number>;
  deckActionMode: 'idle' | 'create' | 'rename' | 'confirm-delete';
  onSetDeckActionMode: React.Dispatch<
    React.SetStateAction<'idle' | 'create' | 'rename' | 'confirm-delete'>
  >;
  deckNameDraft: string;
  onSetDeckNameDraft: (name: string) => void;
  deckActionBusy: boolean;
  draggedCardId: string | null;
  onSetDraggedCardId: (id: string | null) => void;
  dragOverCardId: string | null;
  onSetDragOverCardId: (id: string | null) => void;
  folderFilesCount: number;
  folderMeta: { rootName: string; subfolderCount: number } | null;
  activeFolderItem: PixelBlastImageItem | null;
  curatedPlusUploadedCount: number;
  captureCount: number;
  trayCount: number;
  activeDeckItems: PixelBlastImageItem[];
  currentImage: PixelBlastImageItem | null;
  canMoveCurrentCardToOtherDeck: boolean;
  totalImagesRevealed: number;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  folderInputRef: React.RefObject<HTMLInputElement | null>;
  onUploadFiles: (files: FileList | null) => void;
  onFolderSelected: (files: FileList | null) => void;
  onClearFolder: () => void;
  onFeelingLucky: () => void;
  onSelectDeck: (deckId: string) => void;
  onCreateDeckSubmit: () => Promise<void>;
  onRenameDeckSubmit: () => Promise<void>;
  onConfirmDeleteDeck: () => Promise<void>;
  onMoveCardToDeck: (cardId: string, targetDeckId: string) => Promise<void>;
  onSelectCard: (item: PixelBlastImageItem) => void;
  onDeleteDeckCard: (item: PixelBlastImageItem) => void;
  onMoveDeckCard: (itemId: string, delta: -1 | 1) => void;
  onDropDeckCard: (sourceId: string, targetId: string) => void;
  onDownloadCurrent: () => void;
  onSendToImageEditor: (targets: ScrapedImage[]) => void;
  onSendToImageGen: (target: ScrapedImage) => void;
  onSendToGifMaker: (targets: ScrapedImage[]) => void;
  onStageInTray: (targets: ScrapedImage[], customNotice?: string) => void;
}

export const PixelBlastImageDeckCard: React.FC<PixelBlastImageDeckCardProps> = ({
  deckTab,
  onSetDeckTab,
  decks,
  activeDeckId,
  activeDeckObj,
  deckCardCounts,
  deckActionMode,
  onSetDeckActionMode,
  deckNameDraft,
  onSetDeckNameDraft,
  deckActionBusy,
  draggedCardId,
  onSetDraggedCardId,
  dragOverCardId,
  onSetDragOverCardId,
  folderFilesCount,
  folderMeta,
  activeFolderItem,
  curatedPlusUploadedCount,
  captureCount,
  trayCount,
  activeDeckItems,
  currentImage,
  canMoveCurrentCardToOtherDeck,
  totalImagesRevealed,
  fileInputRef,
  folderInputRef,
  onUploadFiles,
  onFolderSelected,
  onClearFolder,
  onFeelingLucky,
  onSelectDeck,
  onCreateDeckSubmit,
  onRenameDeckSubmit,
  onConfirmDeleteDeck,
  onMoveCardToDeck,
  onSelectCard,
  onDeleteDeckCard,
  onMoveDeckCard,
  onDropDeckCard,
  onDownloadCurrent,
  onSendToImageEditor,
  onSendToImageGen,
  onSendToGifMaker,
  onStageInTray,
}) => {
  return (
    <>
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
              onUploadFiles(e.target.files);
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
              onFolderSelected(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        <button
          type="button"
          data-testid="pb-lucky-btn"
          onClick={onFeelingLucky}
          className="w-full h-9 px-3 rounded-xl border border-blue-500/35 bg-blue-600/10 hover:bg-blue-600/20 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <Dices className="w-3.5 h-3.5 shrink-0" />
          <span>
            {folderMeta ? "I'm Feeling Lucky (Random from Folder)" : "I'm Feeling Lucky"}
          </span>
        </button>

        {folderMeta && (
          <div
            data-testid="pb-folder-status"
            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#EEEEEC] dark:bg-white/[0.05] text-[11px] text-zinc-600 dark:text-zinc-300"
          >
            <span className="truncate">
              <strong>{folderMeta.rootName}</strong> · {folderFilesCount} photos
              {folderMeta.subfolderCount > 0
                ? ` (${folderMeta.subfolderCount} ${
                    folderMeta.subfolderCount === 1 ? 'subfolder' : 'subfolders'
                  })`
                : ''}
            </span>
            <button
              type="button"
              onClick={onClearFolder}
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
              onChange={(e) => onSelectDeck(e.target.value)}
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
                  onSetDeckActionMode('idle');
                } else {
                  onSetDeckNameDraft('');
                  onSetDeckActionMode('create');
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
                  onSetDeckActionMode('idle');
                } else {
                  onSetDeckNameDraft(activeDeckObj?.name || '');
                  onSetDeckActionMode('rename');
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
                onSetDeckActionMode((prev) =>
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
                if (deckActionMode === 'create') void onCreateDeckSubmit();
                else void onRenameDeckSubmit();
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
                onChange={(e) => onSetDeckNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    onSetDeckActionMode('idle');
                    onSetDeckNameDraft('');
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
                  onSetDeckActionMode('idle');
                  onSetDeckNameDraft('');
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
                  onClick={() => void onConfirmDeleteDeck()}
                  className="h-6 px-2 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => onSetDeckActionMode('idle')}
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
              { id: 'curated', label: `Deck (${curatedPlusUploadedCount})` },
              { id: 'capture', label: `Capture (${captureCount})` },
              { id: 'tray', label: `Tray (${trayCount})` },
            ] as Array<{ id: ImageDeckTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSetDeckTab(tab.id)}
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
                      onSetDraggedCardId(item.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', item.id);
                    }}
                    onDragOver={(e) => {
                      if (!draggedCardId || isFolderCard || draggedCardId === item.id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverCardId !== item.id) onSetDragOverCardId(item.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverCardId === item.id) onSetDragOverCardId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const sourceId = draggedCardId || e.dataTransfer.getData('text/plain');
                      onSetDraggedCardId(null);
                      onSetDragOverCardId(null);
                      if (sourceId && sourceId !== item.id) {
                        onDropDeckCard(sourceId, item.id);
                      }
                    }}
                    onDragEnd={() => {
                      onSetDraggedCardId(null);
                      onSetDragOverCardId(null);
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
                      onClick={() => onSelectCard(item)}
                      className="w-full h-full block cursor-pointer"
                    >
                      <img
                        src={item.thumbnailUrl || item.url}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover pointer-events-none"
                      />
                    </button>

                    <button
                      type="button"
                      aria-label={`Delete ${item.title}`}
                      title={`Remove ${item.title}`}
                      data-testid={`pb-deck-delete-${idx}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteDeckCard(item);
                      }}
                      className={`absolute top-1 right-1 w-5 h-5 rounded-md bg-black/80 hover:bg-rose-600 text-white flex items-center justify-center shadow-sm transition-opacity cursor-pointer ${controlsVisibility}`}
                    >
                      <X className="w-3 h-3" />
                    </button>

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
                            onMoveDeckCard(item.id, -1);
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
                            onMoveDeckCard(item.id, 1);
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
            {totalImagesRevealed} cleared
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
                  void onMoveCardToDeck(currentImage.id, targetId);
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
          onClick={onDownloadCurrent}
          className="w-full h-9 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:border-blue-500/50 disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Download Artwork</span>
        </button>
      </section>
    </>
  );
};
