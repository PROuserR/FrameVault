'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  ChevronUp,
  Film,
  Gamepad2,
  ImagePlus,
  Layers,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

interface WorkingTrayBarProps {
  items?: ScrapedImage[];
  onRemoveItem?: (id: string) => void;
  onClearAll?: () => void;
  onSendToEditor: (items: ScrapedImage[]) => void;
  onSendToGif: (items: ScrapedImage[]) => void;
  onSendToClassifier: (items: ScrapedImage[]) => void;
  onSendToVision: (items: ScrapedImage[]) => void;
  onSendToImageGen?: (items: ScrapedImage[]) => void;
  onSendToPixelBlast?: (items: ScrapedImage[]) => void;
}

export const WorkingTrayBar: React.FC<WorkingTrayBarProps> = ({
  items: itemsProp,
  onRemoveItem: onRemoveItemProp,
  onClearAll: onClearAllProp,
  onSendToEditor,
  onSendToGif,
  onSendToClassifier,
  onSendToVision,
  onSendToImageGen,
  onSendToPixelBlast,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const storeItems = useWorkspaceStore((s) => s.trayImages);
  const storeRemoveItem = useWorkspaceStore((s) => s.removeTrayItem);
  const storeClearTray = useWorkspaceStore((s) => s.clearTray);

  const items = itemsProp ?? storeItems;
  const onRemoveItem = onRemoveItemProp ?? storeRemoveItem;
  const onClearAll = onClearAllProp ?? storeClearTray;

  return (
    <AnimatePresence initial={false}>
      {items.length > 0 && (
        <motion.section
          key="working-tray-bar"
          initial={{ opacity: 0, y: -8, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.99 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Cross-Studio Working Tray"
          className="fv-glass rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3 space-y-2.5"
        >
          <div className="flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-2">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <Layers className="w-4 h-4 text-[#2F6BFF] dark:text-[#5B85FF] shrink-0" />
                <div className="flex items-center gap-2 min-w-0 text-xs sm:text-sm">
                  <span className="font-display font-bold text-[#111113] dark:text-white">
                    Working Tray
                  </span>
                  <span aria-hidden="true" className="text-[#8E909C]">·</span>
                  <span className="font-mono text-xs tabular-nums text-[#64646D] dark:text-[#989AA6]">
                    {items.length} staged
                  </span>
                </div>
              </div>

              <div className="flex md:hidden items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsExpanded((prev) => !prev)}
                  aria-label={isExpanded ? 'Collapse Working Tray' : 'Expand Working Tray'}
                  className="w-9 h-9 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] flex items-center justify-center text-[#64646D] hover:text-[#111113] dark:text-[#989AA6] dark:hover:text-white cursor-pointer"
                >
                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onClearAll}
                  aria-label="Clear Working Tray"
                  className="w-9 h-9 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] flex items-center justify-center text-[#64646D] hover:text-red-500 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="fv-mobile-rail flex flex-nowrap md:flex-wrap items-center gap-1.5 pb-0.5 md:pb-0">
              <button
                type="button"
                onClick={() => onSendToEditor(items)}
                className="inline-flex items-center gap-1 min-h-[36px] md:min-h-0 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] bg-white/75 dark:bg-[#18181D] hover:border-[#3B6CFF]/45 text-xs font-semibold text-[#111113] dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SlidersHorizontal className="w-3 h-3 text-[#2F6BFF] dark:text-[#5B85FF]" />
                <span>Edit Photo</span>
              </button>
              <button
                type="button"
                onClick={() => onSendToGif(items)}
                className="inline-flex items-center gap-1 min-h-[36px] md:min-h-0 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] bg-white/75 dark:bg-[#18181D] hover:border-[#3B6CFF]/45 text-xs font-semibold text-[#111113] dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Film className="w-3 h-3 text-[#2F6BFF] dark:text-[#5B85FF]" />
                <span>GIF89a</span>
              </button>
              <button
                type="button"
                onClick={() => onSendToClassifier(items)}
                className="inline-flex items-center gap-1 min-h-[36px] md:min-h-0 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] bg-white/75 dark:bg-[#18181D] hover:border-[#3B6CFF]/45 text-xs font-semibold text-[#111113] dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Users className="w-3 h-3 text-[#2F6BFF] dark:text-[#5B85FF]" />
                <span>Face Sort</span>
              </button>
              <button
                type="button"
                onClick={() => onSendToVision(items)}
                className="inline-flex items-center gap-1 min-h-[36px] md:min-h-0 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] bg-white/75 dark:bg-[#18181D] hover:border-[#3B6CFF]/45 text-xs font-semibold text-[#111113] dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3 h-3 text-[#2F6BFF] dark:text-[#5B85FF]" />
                <span>AI Assistant</span>
              </button>
              {onSendToImageGen && (
                <button
                  type="button"
                  onClick={() => onSendToImageGen(items)}
                  title="Send staged tray images to AI Edit (single or Batch Queue)"
                  className="inline-flex items-center gap-1 min-h-[36px] md:min-h-0 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] bg-white/75 dark:bg-[#18181D] hover:border-[#3B6CFF]/45 text-xs font-semibold text-[#111113] dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ImagePlus className="w-3 h-3 text-[#2F6BFF] dark:text-[#5B85FF]" />
                  <span>{items.length > 1 ? 'Batch AI Edit' : 'AI Edit'}</span>
                </button>
              )}
              {onSendToPixelBlast && (
                <button
                  type="button"
                  data-testid="tray-send-pixelblast"
                  onClick={() => onSendToPixelBlast(items)}
                  title="Play Pixel Blast with the first staged image"
                  className="inline-flex items-center gap-1 min-h-[36px] md:min-h-0 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] bg-white/75 dark:bg-[#18181D] hover:border-[#3B6CFF]/45 text-xs font-semibold text-[#111113] dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Gamepad2 className="w-3 h-3 text-[#2F6BFF] dark:text-[#5B85FF]" />
                  <span>Pixel Blast</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                aria-label={isExpanded ? 'Collapse Working Tray' : 'Expand Working Tray'}
                className="hidden md:flex w-7 h-7 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] items-center justify-center text-[#64646D] hover:text-[#111113] dark:text-[#989AA6] dark:hover:text-white cursor-pointer"
              >
                {isExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onClearAll}
                aria-label="Clear Working Tray"
                className="hidden md:flex w-7 h-7 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] items-center justify-center text-[#64646D] hover:text-red-500 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {isExpanded && (
              <motion.div
                key="tray-thumbs"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="fv-mobile-rail flex items-center gap-2 pb-0.5 pt-0.5"
              >
                <AnimatePresence initial={false} mode="popLayout">
                  {items.map((item) => (
                    <motion.div
                      layout
                      key={item.id}
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.82 }}
                      whileHover={{ y: -2 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="relative group w-14 h-14 md:w-13 md:h-13 rounded-lg overflow-hidden border border-[#E2E2DF] dark:border-white/[0.1] bg-[#09090B] shrink-0"
                      title={item.filename || item.altText || 'Staged asset'}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.thumbnailUrl || item.fullUrl}
                        alt={item.filename || item.altText || 'Tray asset'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        aria-label={`Remove ${item.filename || 'item'} from tray`}
                        className="absolute top-0.5 right-0.5 w-5 h-5 md:w-4 md:h-4 rounded-full bg-black/80 text-white flex items-center justify-center opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                      >
                        <X className="w-3 h-3 md:w-2.5 md:h-2.5" />
                      </button>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>
      )}
    </AnimatePresence>
  );
};
