'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import dynamic from 'next/dynamic';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import type { GalleryTagCount } from '@/utils/gallery/galleryMetadataStore';
import type { BulkRenamePlan } from '@/utils/gallery/galleryToolsLogic';
import type { ReadyGalleryDownload } from '@/components/gallery/GalleryReadyDownloadBanner';
import type { FaceScanResult, ScrapedImage } from '@/utils/scraper/scraperLogic';
import { FolderLightboxModal } from '@/components/gallery/FolderLightboxModal';
import type { GalleryToolsTab } from '@/components/gallery/GalleryToolsModal';
import { toScrapedImages } from '@/utils/gallery/folderGalleryHelpers';

const GalleryToolsModal = dynamic(
  () => import('@/components/gallery/GalleryToolsModal').then((m) => m.GalleryToolsModal),
  { ssr: false }
);
const GalleryCompareModal = dynamic(
  () => import('@/components/gallery/GalleryCompareModal').then((m) => m.GalleryCompareModal),
  { ssr: false }
);
const ContactSheetModal = dynamic(
  () => import('@/components/gallery/ContactSheetModal').then((m) => m.ContactSheetModal),
  { ssr: false }
);

interface FolderGalleryModalsProps {
  items: FolderGalleryItem[];
  visibleItems: FolderGalleryItem[];
  actionTargets: FolderGalleryItem[];
  compareTargets: FolderGalleryItem[];
  activeLightboxItem: FolderGalleryItem | null;
  selectedIds: Set<string>;
  availableTags: GalleryTagCount[];
  faceScanMap: Record<string, FaceScanResult>;
  downloadingItemId: string | null;
  readyDownload: ReadyGalleryDownload | null;
  toolsModalTab: GalleryToolsTab | null;
  isCompareOpen: boolean;
  isContactSheetOpen: boolean;
  onCloseLightbox: () => void;
  onSelectLightboxItem: (next: FolderGalleryItem) => void;
  onToggleSelect: (id: string) => void;
  onToggleStar: (id: string) => void;
  onSetRating: (id: string, rating: number) => void;
  onSetTags: (id: string, tags: string[]) => void;
  onRotateItem: (id: string) => void;
  onDownloadItem: (item: FolderGalleryItem) => void;
  onMediaMetadata: (id: string, dims: { width: number; height: number }) => void;
  onFindSimilar: (item: FolderGalleryItem) => void;
  onCloseToolsModal: () => void;
  onCloseCompareModal: () => void;
  onOpenCompareWithIds: (ids: Set<string>) => void;
  onCloseContactSheetModal: () => void;
  onSetSelectedIds: (ids: Set<string>, summary?: string) => void;
  onApplyBulkRename: (plan: BulkRenamePlan) => void;
  onExportRenamedZip: (plan: BulkRenamePlan) => void;
  onNotify?: (msg: string) => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onSendToPixelBlast?: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
  onStageInTray?: (images: ScrapedImage[]) => void;
}

export const FolderGalleryModals: React.FC<FolderGalleryModalsProps> = ({
  items,
  visibleItems,
  actionTargets,
  compareTargets,
  activeLightboxItem,
  selectedIds,
  availableTags,
  faceScanMap,
  downloadingItemId,
  readyDownload,
  toolsModalTab,
  isCompareOpen,
  isContactSheetOpen,
  onCloseLightbox,
  onSelectLightboxItem,
  onToggleSelect,
  onToggleStar,
  onSetRating,
  onSetTags,
  onRotateItem,
  onDownloadItem,
  onMediaMetadata,
  onFindSimilar,
  onCloseToolsModal,
  onCloseCompareModal,
  onOpenCompareWithIds,
  onCloseContactSheetModal,
  onSetSelectedIds,
  onApplyBulkRename,
  onExportRenamedZip,
  onNotify,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onSendToPixelBlast,
  onStageInTray,
}) => {
  return (
    <>
      <FolderLightboxModal
        item={activeLightboxItem}
        items={visibleItems}
        selectedIds={selectedIds}
        faceScan={activeLightboxItem ? faceScanMap[activeLightboxItem.id] : undefined}
        onClose={onCloseLightbox}
        onSelectItem={onSelectLightboxItem}
        onToggleSelect={onToggleSelect}
        onToggleStar={onToggleStar}
        onSetRating={onSetRating}
        onSetTags={onSetTags}
        availableTags={availableTags}
        onRotateItem={onRotateItem}
        onDownloadItem={onDownloadItem}
        isDownloadingItem={
          activeLightboxItem ? downloadingItemId === activeLightboxItem.id : false
        }
        readyDownload={readyDownload}
        onMediaMetadata={onMediaMetadata}
        onSendToImageEditor={
          onSendToImageEditor ? (it) => onSendToImageEditor(toScrapedImages([it])) : undefined
        }
        onSendToGifMaker={
          onSendToGifMaker ? (it) => onSendToGifMaker(toScrapedImages([it])) : undefined
        }
        onSendToHumanClassifier={
          onSendToHumanClassifier
            ? (it) => onSendToHumanClassifier(toScrapedImages([it]))
            : undefined
        }
        onSendToGemmaCaptioner={
          onSendToGemmaCaptioner
            ? (it) => onSendToGemmaCaptioner(toScrapedImages([it]))
            : undefined
        }
        onSendToImageGen={
          onSendToImageGen ? (it) => onSendToImageGen(toScrapedImages([it])[0]) : undefined
        }
        onSendToPixelBlast={
          onSendToPixelBlast
            ? (it) => onSendToPixelBlast(toScrapedImages([it])[0], 'Local Gallery')
            : undefined
        }
        onStageInTray={
          onStageInTray ? (it) => onStageInTray(toScrapedImages([it])) : undefined
        }
        onFindSimilar={onFindSimilar}
      />

      {toolsModalTab !== null && (
        <GalleryToolsModal
          isOpen={true}
          initialTab={toolsModalTab}
          allItems={items}
          targetItems={actionTargets.length > 0 ? actionTargets : items}
          selectedCount={selectedIds.size}
          onClose={onCloseToolsModal}
          onSelectIds={(ids, summary) => onSetSelectedIds(ids, summary)}
          onCompareIds={onOpenCompareWithIds}
          onApplyRename={onApplyBulkRename}
          onExportRenamedZip={onExportRenamedZip}
          onNotify={onNotify}
        />
      )}

      {isCompareOpen && (
        <GalleryCompareModal
          isOpen={true}
          items={compareTargets}
          onClose={onCloseCompareModal}
        />
      )}

      {isContactSheetOpen && (
        <ContactSheetModal
          isOpen={true}
          items={compareTargets}
          defaultTitle="Local Gallery Contact Sheet"
          onClose={onCloseContactSheetModal}
          onNotify={onNotify}
        />
      )}
    </>
  );
};
