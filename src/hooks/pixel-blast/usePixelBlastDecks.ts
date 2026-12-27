'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  createPixelBlastDeckInSqlite,
  deletePixelBlastCardFromSqlite,
  deletePixelBlastDeckInSqlite,
  movePixelBlastCardToDeckInSqlite,
  renamePixelBlastDeckInSqlite,
  reorderPixelBlastCardsInSqlite,
  savePixelBlastCardFilesToSqlite,
  savePixelBlastUrlCardToSqlite,
  type SqlitePixelBlastCardMeta as PixelBlastCardRecord,
  type PixelBlastDeck,
} from '@/utils/core/workspaceSqliteClient';
import type { PixelBlastSessionSnapshot } from '@/utils/core/workspacePersistenceLogic';
import {
  fromScrapedImage,
  prepareImageBlobForSqlite,
  type ImageDeckTab,
} from '@/utils/pixel-blast/pixelBlastStudioHelpers';
import type { PixelBlastIncomingImage } from '@/components/pixel-blast/PixelBlastStudio';

interface UsePixelBlastDecksParams {
  extractedImages: ScrapedImage[];
  trayImages: ScrapedImage[];
  onResetBoardForImage: (opts?: { preservePlaying?: boolean }) => void;
  onLaunchIncomingImage: (mapped: PixelBlastImageItem) => void;
  onNotify?: (message: string) => void;
}

export function usePixelBlastDecks({
  extractedImages,
  trayImages,
  onResetBoardForImage,
  onLaunchIncomingImage,
  onNotify,
}: UsePixelBlastDecksParams) {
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

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const luckyObjectUrlRef = useRef<string | null>(null);
  const lastIncomingNonceRef = useRef<number>(0);
  const uploadedItemsRef = useRef<PixelBlastImageItem[]>(uploadedItems);
  uploadedItemsRef.current = uploadedItems;
  const activeDeckIdRef = useRef<string>(activeDeckId);
  activeDeckIdRef.current = activeDeckId;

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

  const hydrateFromSqlite = useCallback(
    (
      restoredDecks: PixelBlastDeck[],
      restoredCardsRaw: PixelBlastCardRecord[],
      snap: PixelBlastSessionSnapshot | null,
      hasSessionSettings: boolean
    ) => {
      const restoredCards: PixelBlastImageItem[] = restoredCardsRaw.map((c) => ({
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
      }));

      if (lastIncomingNonceRef.current !== 0) {
        // Preserve saved decks and cards non-destructively without disturbing an active incoming game
        setDecks(restoredDecks);
        if (restoredCards.length > 0) {
          setUploadedItems((prev) => {
            const seenIds = new Set(prev.map((c) => c.id));
            const extras = restoredCards.filter((c) => !seenIds.has(c.id));
            return extras.length > 0 ? [...prev, ...extras] : prev;
          });
        }
        return;
      }

      if (!hasSessionSettings) {
        const resolvedDeckId = resolveActiveDeckId(restoredDecks, 'default');
        setDecks(restoredDecks);
        setActiveDeckId(resolvedDeckId);
        if (restoredCards.length > 0) {
          setUploadedItems(restoredCards);
          const activeDeckCards = filterCardsForDeck(restoredCards, resolvedDeckId);
          setSelectedImageId((activeDeckCards[0] || restoredCards[0]).id);
        }
        return;
      }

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
      } else if (activeDeckCards[0]) {
        setSelectedImageId(activeDeckCards[0].id);
      } else if (restoredCards[0]) {
        setSelectedImageId(restoredCards[0].id);
      }
    },
    [extractedImages, trayImages]
  );

  const acceptIncomingImage = useCallback(
    (incomingImage: PixelBlastIncomingImage) => {
      if (incomingImage.nonce === lastIncomingNonceRef.current) return;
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
      onLaunchIncomingImage(mapped);
      onNotify?.(`Started Pixel Blast with "${mapped.title}"!`);

      const rawUrl = mapped.url;
      void (async () => {
        let saved: Awaited<ReturnType<typeof savePixelBlastCardFilesToSqlite>> = null;
        if (
          rawUrl.startsWith('blob:') ||
          rawUrl.startsWith('/api/smb/') ||
          rawUrl.startsWith('data:')
        ) {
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
        if (
          !saved &&
          (rawUrl.startsWith('http://') ||
            rawUrl.startsWith('https://') ||
            rawUrl.startsWith('data:'))
        ) {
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
    },
    [onLaunchIncomingImage, onNotify]
  );

  const handleUploadFiles = useCallback(
    (files: FileList | null) => {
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
      onResetBoardForImage({ preservePlaying: true });
      onNotify?.(
        newItems.length === 1
          ? `Loaded "${newItems[0].title}" into ${activeDeckObj?.name || 'Image Deck'}!`
          : `Added ${newItems.length} images to ${activeDeckObj?.name || 'Image Deck'}!`
      );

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
    },
    [activeDeckObj?.name, onNotify, onResetBoardForImage]
  );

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
      onResetBoardForImage({ preservePlaying: true });
      onNotify?.(
        subfolder
          ? `Feeling lucky: "${item.title}" from ${subfolder}`
          : `Feeling lucky: "${item.title}" from ${rootLabel}`
      );
    },
    [onNotify, onResetBoardForImage]
  );

  const handleFolderSelected = useCallback(
    (files: FileList | null) => {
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
    },
    [onNotify, selectRandomFromFolder]
  );

  const handleClearFolder = useCallback(() => {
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
  }, [activeFolderItem, captureItems, onNotify, selectedImageId, trayItems, uploadedItems]);

  const handleFeelingLucky = useCallback(() => {
    if (folderFiles.length > 0 && folderMeta) {
      selectRandomFromFolder(folderFiles, activeFolderIndex, folderMeta.rootName);
      return;
    }
    const pool = allImages.filter((item) => Boolean(item.url));
    if (pool.length === 0) {
      onNotify?.(
        'Your Image Deck is empty. Upload a photo, choose a folder, or stage images from Capture/Tray.'
      );
      return;
    }
    const curIdx = pool.findIndex((item) => item.id === currentImage?.id);
    const nextIdx = pickRandomIndex(pool.length, curIdx);
    const chosen = pool[nextIdx] || pool[0];
    setSelectedImageId(chosen.id);
    onResetBoardForImage({ preservePlaying: true });
    onNotify?.(`Feeling lucky: "${chosen.title}"!`);
  }, [
    activeFolderIndex,
    allImages,
    currentImage?.id,
    folderFiles,
    folderMeta,
    onNotify,
    onResetBoardForImage,
    selectRandomFromFolder,
  ]);

  const handleSelectCard = useCallback(
    (item: PixelBlastImageItem) => {
      setSelectedImageId(item.id);
      onResetBoardForImage({ preservePlaying: true });
      onNotify?.(`Mystery image set to "${item.title}".`);
    },
    [onNotify, onResetBoardForImage]
  );

  const advanceToNextImage = useCallback((): PixelBlastImageItem | null => {
    const pool = activeDeckItems.length > 0 ? activeDeckItems : allImages;
    const idx = pool.findIndex((item) => item.id === currentImage?.id);
    const nextImg = pool.length > 0 ? pool[(idx + 1) % pool.length] : null;
    if (nextImg) setSelectedImageId(nextImg.id);
    return nextImg;
  }, [activeDeckItems, allImages, currentImage?.id]);

  const handleDownloadCurrent = useCallback(() => {
    if (!currentImage?.url) return;
    const a = document.createElement('a');
    a.href = currentImage.url;
    a.download = currentImage.filename;
    a.click();
  }, [currentImage]);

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
        onNotify?.(
          `Deleted "${res.removedItem.title}" from ${activeDeckObj?.name || 'Image Deck'}.`
        );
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
      onNotify?.(
        `Removed "${item.title}" from ${deckTab === 'capture' ? 'Capture' : 'Tray'} deck.`
      );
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
      if (
        activeFolderItem &&
        (sourceId === activeFolderItem.id || targetId === activeFolderItem.id)
      ) {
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

  return {
    deckTab,
    setDeckTab,
    decks,
    activeDeckId,
    deckActionMode,
    setDeckActionMode,
    deckNameDraft,
    setDeckNameDraft,
    deckActionBusy,
    hiddenExternalIds,
    captureOrderIds,
    trayOrderIds,
    draggedCardId,
    setDraggedCardId,
    dragOverCardId,
    setDragOverCardId,
    folderFiles,
    folderMeta,
    activeFolderItem,
    selectedImageId,
    fileInputRef,
    folderInputRef,
    lastIncomingNonceRef,
    captureItems,
    trayItems,
    activeDeckUploadedItems,
    deckCardCounts,
    activeDeckObj,
    curatedPlusUploaded,
    activeDeckItems,
    allImages,
    currentImage,
    canMoveCurrentCardToOtherDeck,
    hydrateFromSqlite,
    acceptIncomingImage,
    handleUploadFiles,
    handleFolderSelected,
    handleClearFolder,
    handleFeelingLucky,
    handleSelectCard,
    advanceToNextImage,
    handleDownloadCurrent,
    handleDeleteDeckCard,
    handleMoveDeckCard,
    handleDropDeckCard,
    handleSelectDeck,
    handleCreateDeckSubmit,
    handleRenameDeckSubmit,
    handleConfirmDeleteDeck,
    handleMoveCardToDeck,
  };
}
