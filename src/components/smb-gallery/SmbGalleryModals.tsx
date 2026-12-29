'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import dynamic from 'next/dynamic';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { BulkRenamePlan } from '@/utils/gallery/galleryToolsLogic';
import type { GalleryToolsTab } from '@/components/gallery/GalleryToolsModal';
import type { ReadyGalleryDownload } from '@/components/gallery/GalleryReadyDownloadBanner';
import { FolderLightboxModal } from '@/components/gallery/FolderLightboxModal';
import { toSmbScrapedImages } from '@/components/smb-gallery/SmbGalleryToolbar';
import type { GalleryTagCount } from '@/utils/gallery/galleryMetadataStore';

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

export interface SmbGalleryModalsProps {
  activeLightboxItem: FolderGalleryItem | null;
  visibleItems: FolderGalleryItem[];
  items: FolderGalleryItem[];
  actionTargets: FolderGalleryItem[];
  compareTargets: FolderGalleryItem[];
  selectedIds: Set<string>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setLightboxItemId: React.Dispatch<React.SetStateAction<string | null>>;
  handleToggleSelect: (id: string, event?: React.MouseEvent) => void;
  handleToggleStar: (id: string) => void;
  handleSetRating: (id: string, rating: number) => void;
  handleSetTags: (id: string, tags: string[]) => void;
  availableTags: GalleryTagCount[];
  handleRotateItem: (id: string) => void;
  handleCardDownload: (item: FolderGalleryItem) => void;
  downloadingItemId: string | null;
  readyDownload: ReadyGalleryDownload | null;
  handleMediaMetadata: (id: string, meta: any) => void;
  share: string;
  toolsModalTab: GalleryToolsTab | null;
  setToolsModalTab: React.Dispatch<React.SetStateAction<GalleryToolsTab | null>>;
  isCompareOpen: boolean;
  setIsCompareOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isContactSheetOpen: boolean;
  setIsContactSheetOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleApplyBulkRename: (plan: BulkRenamePlan) => void;
  handleExportSelectionZip: (plan?: BulkRenamePlan) => Promise<void>;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onSendToPixelBlast?: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
  onStageInTray?: (images: ScrapedImage[]) => void;
  onNotify?: (msg: string) => void;
}

export const SmbGalleryModals: React.FC<SmbGalleryModalsProps> = ({
  activeLightboxItem,
  visibleItems,
  items,
  actionTargets,
  compareTargets,
  selectedIds,
  setSelectedIds,
  setLightboxItemId,
  handleToggleSelect,
  handleToggleStar,
  handleSetRating,
  handleSetTags,
  availableTags,
  handleRotateItem,
  handleCardDownload,
  downloadingItemId,
  readyDownload,
  handleMediaMetadata,
  share,
  toolsModalTab,
  setToolsModalTab,
  isCompareOpen,
  setIsCompareOpen,
  isContactSheetOpen,
  setIsContactSheetOpen,
  handleApplyBulkRename,
  handleExportSelectionZip,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onSendToPixelBlast,
  onStageInTray,
  onNotify,
}) => {
  return (
    <>
      {activeLightboxItem && (
        <FolderLightboxModal
          item={activeLightboxItem}
          items={visibleItems}
          selectedIds={selectedIds}
          onClose={() => setLightboxItemId(null)}
          onSelectItem={(next) => setLightboxItemId(next.id)}
          onToggleSelect={(id) => handleToggleSelect(id)}
          onToggleStar={handleToggleStar}
          onSetRating={handleSetRating}
          onSetTags={handleSetTags}
          availableTags={availableTags}
          onRotateItem={handleRotateItem}
          onDownloadItem={handleCardDownload}
          isDownloadingItem={downloadingItemId === activeLightboxItem.id}
          readyDownload={readyDownload}
          onMediaMetadata={handleMediaMetadata}
          onSendToImageEditor={
            onSendToImageEditor
              ? (it) => onSendToImageEditor(toSmbScrapedImages([it], share))
              : undefined
          }
          onSendToGifMaker={
            onSendToGifMaker
              ? (it) => onSendToGifMaker(toSmbScrapedImages([it], share))
              : undefined
          }
          onSendToHumanClassifier={
            onSendToHumanClassifier
              ? (it) => onSendToHumanClassifier(toSmbScrapedImages([it], share))
              : undefined
          }
          onSendToGemmaCaptioner={
            onSendToGemmaCaptioner
              ? (it) => onSendToGemmaCaptioner(toSmbScrapedImages([it], share))
              : undefined
          }
          onSendToImageGen={
            onSendToImageGen
              ? (it) => onSendToImageGen(toSmbScrapedImages([it], share)[0])
              : undefined
          }
          onSendToPixelBlast={
            onSendToPixelBlast
              ? (it) => onSendToPixelBlast(toSmbScrapedImages([it], share)[0], 'SMB Gallery')
              : undefined
          }
          onStageInTray={
            onStageInTray ? (it) => onStageInTray(toSmbScrapedImages([it], share)) : undefined
          }
        />
      )}

      {toolsModalTab !== null && (
        <GalleryToolsModal
          isOpen={true}
          initialTab={toolsModalTab}
          allItems={items}
          targetItems={actionTargets.length > 0 ? actionTargets : items}
          selectedCount={selectedIds.size}
          scope="smb"
          onClose={() => setToolsModalTab(null)}
          onSelectIds={(ids, summary) => {
            setSelectedIds(ids);
            onNotify?.(summary);
          }}
          onCompareIds={(ids) => {
            setSelectedIds(ids);
            setIsCompareOpen(true);
          }}
          onApplyRename={handleApplyBulkRename}
          onExportRenamedZip={(plan) => void handleExportSelectionZip(plan)}
          onNotify={onNotify}
        />
      )}

      {isCompareOpen && (
        <GalleryCompareModal
          isOpen={true}
          items={compareTargets}
          onClose={() => setIsCompareOpen(false)}
        />
      )}

      {isContactSheetOpen && (
        <ContactSheetModal
          isOpen={true}
          items={compareTargets}
          defaultTitle={share || 'SMB Contact Sheet'}
          onClose={() => setIsContactSheetOpen(false)}
          onNotify={onNotify}
        />
      )}
    </>
  );
};
