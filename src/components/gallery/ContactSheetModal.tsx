'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Grid3X3, Loader2, X } from 'lucide-react';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import {
  CONTACT_SHEET_PALETTES,
  DEFAULT_CONTACT_SHEET_CONFIG,
  computeContactSheetLayout,
  computeContainDrawRect,
  truncateCanvasLabel,
  type ContactSheetConfig,
  type ContactSheetFormat,
  type ContactSheetTheme,
} from '@/utils/gallery/galleryCompareLogic';
import {
  sanitizeDownloadFilename,
  triggerBrowserFileDownload,
} from '@/utils/smb/smbDownloadLogic';
import { releaseCanvasBackingStore } from '@/utils/media/mediaMemoryManager';

interface ContactSheetModalProps {
  isOpen: boolean;
  items: FolderGalleryItem[];
  defaultTitle?: string;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Browser-local Canvas contact sheet generator and exporter.
 * Renders a crisp printable/shareable proof grid with live preview and zero server uploads.
 */
export const ContactSheetModal: React.FC<ContactSheetModalProps> = ({
  isOpen,
  items,
  defaultTitle = 'FrameVault Contact Sheet',
  onClose,
  onNotify,
}) => {
  const [config, setConfig] = useState<ContactSheetConfig>({
    ...DEFAULT_CONTACT_SHEET_CONFIG,
    title: defaultTitle,
  });
  const [isRendering, setIsRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const sheetItems = useMemo(
    () => items.filter((it) => !it.mediaKind || it.mediaKind === 'image').slice(0, 64),
    [items]
  );

  const layout = useMemo(
    () => computeContactSheetLayout(sheetItems.length, config),
    [sheetItems.length, config]
  );

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!isOpen) {
      releaseCanvasBackingStore(canvas);
      return;
    }
    if (sheetItems.length === 0) return;
    let cancelled = false;

    const drawSheet = async () => {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      setIsRendering(true);
      setRenderError(null);
      try {
        const previewScale = Math.min(1, 1400 / Math.max(1, layout.canvasWidth));
        canvas.width = Math.max(1, Math.round(layout.canvasWidth * previewScale));
        canvas.height = Math.max(1, Math.round(layout.canvasHeight * previewScale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D context unavailable.');

        ctx.save();
        ctx.scale(previewScale, previewScale);
        const palette = CONTACT_SHEET_PALETTES[config.theme];

        ctx.fillStyle = palette.background;
        ctx.fillRect(0, 0, layout.canvasWidth, layout.canvasHeight);

        if (layout.headerHeight > 0) {
          ctx.fillStyle = palette.titleText;
          ctx.font = '700 24px system-ui, -apple-system, sans-serif';
          ctx.textBaseline = 'top';
          ctx.fillText(config.title.trim() || 'Contact Sheet', config.padding, config.padding);

          const metaLine =
            config.subtitle.trim() ||
            `${sheetItems.length} image(s) · ${layout.columns}×${layout.rows}`;
          ctx.fillStyle = palette.mutedText;
          ctx.font = '500 13px ui-monospace, SFMono-Regular, monospace';
          ctx.fillText(metaLine, config.padding, config.padding + 32);
        }

        const loaded = await Promise.all(
          sheetItems.map((it) => loadHtmlImage(it.thumbnailUrl || it.previewUrl))
        );
        if (cancelled) return;

        for (let i = 0; i < sheetItems.length; i++) {
          const item = sheetItems[i];
          const cell = layout.cells[i];
          const img = loaded[i];

          ctx.fillStyle = palette.cardBg;
          ctx.strokeStyle = palette.border;
          ctx.lineWidth = 1;
          ctx.fillRect(cell.x, cell.y, cell.width, cell.height);
          ctx.strokeRect(cell.x + 0.5, cell.y + 0.5, cell.width - 1, cell.height - 1);

          if (img) {
            const rect = computeContainDrawRect(
              img.naturalWidth || item.width,
              img.naturalHeight || item.height,
              cell.x + 8,
              cell.y + 8,
              cell.width - 16,
              cell.imageBoxHeight - 16
            );
            ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height);
          } else {
            ctx.fillStyle = palette.mutedText;
            ctx.font = '500 12px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Preview unavailable', cell.x + cell.width / 2, cell.y + cell.imageBoxHeight / 2);
            ctx.textAlign = 'left';
          }

          let textY = cell.y + cell.imageBoxHeight + 6;
          if (config.showFilenames) {
            ctx.fillStyle = palette.bodyText;
            ctx.font = '600 12px system-ui, -apple-system, sans-serif';
            const stars =
              config.showRatings && (item.rating || 0) > 0 ? ` ${'★'.repeat(item.rating || 0)}` : '';
            ctx.fillText(
              truncateCanvasLabel(`${item.filename}${stars}`, 34),
              cell.x + 10,
              textY
            );
            textY += 18;
          }
          if (config.showMetadata) {
            ctx.fillStyle = palette.mutedText;
            ctx.font = '500 11px ui-monospace, SFMono-Regular, monospace';
            const dims = item.width && item.height ? `${item.width}×${item.height}` : '—';
            const size = item.sizeBytes ? formatBytesCompact(item.sizeBytes) : '';
            ctx.fillText(
              size ? `${dims} · ${size}` : dims,
              cell.x + 10,
              textY
            );
          }
        }

        ctx.restore();
      } catch (err) {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : 'Could not render contact sheet.');
        }
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    };

    void drawSheet();
    return () => {
      cancelled = true;
    };
  }, [isOpen, sheetItems, config, layout]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    return () => {
      releaseCanvasBackingStore(canvas);
    };
  }, []);

  if (!isOpen) return null;

  const handleExport = () => {
    const canvas = previewCanvasRef.current;
    if (!canvas || sheetItems.length === 0) return;
    const mime = config.format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const ext = config.format === 'jpeg' ? 'jpg' : 'png';
    const baseName = sanitizeDownloadFilename(
      `${(config.title || 'contact_sheet').replace(/\s+/g, '_').toLowerCase()}.${ext}`,
      `contact_sheet.${ext}`
    );
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setRenderError('Export failed: cross-origin image blocked canvas readback.');
          return;
        }
        const url = URL.createObjectURL(blob);
        triggerBrowserFileDownload(url, baseName);
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        onNotify?.(`Exported contact sheet ${baseName} (${sheetItems.length} images).`);
      },
      mime,
      config.format === 'jpeg' ? 0.92 : undefined
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export Contact Sheet"
      data-testid="contact-sheet-modal"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] flex flex-col fv-surface border border-[#E2E2DF] dark:border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-4 py-3 border-b border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Grid3X3 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
              Contact Sheet Builder ({sheetItems.length} images)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contact sheet builder"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-500 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 overflow-auto grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] divide-y lg:divide-y-0 lg:divide-x divide-[#E2E2DF] dark:divide-white/[0.08]">
          {/* Controls */}
          <div className="p-4 space-y-3 text-xs">
            <div className="space-y-1">
              <label htmlFor="cs-title" className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Header Title
              </label>
              <input
                id="cs-title"
                type="text"
                value={config.title}
                onChange={(e) => setConfig((p) => ({ ...p, title: e.target.value }))}
                className="w-full h-8.5 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-[#111113] dark:text-[#F4F4F6]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="font-semibold text-[#111113] dark:text-[#F4F4F6] block">Columns</span>
                <select
                  value={config.columns}
                  onChange={(e) => setConfig((p) => ({ ...p, columns: Number(e.target.value) }))}
                  className="w-full h-8.5 px-2 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
                >
                  {[2, 3, 4, 5, 6].map((c) => (
                    <option key={c} value={c}>{c} columns</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#111113] dark:text-[#F4F4F6] block">Format</span>
                <select
                  value={config.format}
                  onChange={(e) => setConfig((p) => ({ ...p, format: e.target.value as ContactSheetFormat }))}
                  className="w-full h-8.5 px-2 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
                >
                  <option value="png">PNG (Sharp)</option>
                  <option value="jpeg">JPEG (Compact)</option>
                </select>
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="font-semibold text-[#111113] dark:text-[#F4F4F6] block">Sheet Theme</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'darkroom', label: 'Dark' },
                    { id: 'paper', label: 'Paper' },
                    { id: 'white', label: 'White' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setConfig((p) => ({ ...p, theme: t.id as ContactSheetTheme }))}
                    className={`h-8 rounded-lg border font-medium cursor-pointer ${
                      config.theme === t.id
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.1] text-[#111113] dark:text-zinc-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </label>

            <div className="space-y-1.5 pt-1 text-[#111113] dark:text-zinc-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showFilenames}
                  onChange={(e) => setConfig((p) => ({ ...p, showFilenames: e.target.checked }))}
                  className="accent-blue-600"
                />
                <span>Show filenames</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showMetadata}
                  onChange={(e) => setConfig((p) => ({ ...p, showMetadata: e.target.checked }))}
                  className="accent-blue-600"
                />
                <span>Show dimensions & size</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showRatings}
                  onChange={(e) => setConfig((p) => ({ ...p, showRatings: e.target.checked }))}
                  className="accent-blue-600"
                />
                <span>Show star ratings</span>
              </label>
            </div>

            {renderError && (
              <p className="text-rose-600 dark:text-rose-400 text-[11px] font-medium">
                {renderError}
              </p>
            )}
          </div>

          {/* Live Preview */}
          <div className="p-4 bg-[#EEEEEC] dark:bg-[#09090B] flex flex-col items-center justify-center min-h-[280px] relative">
            {sheetItems.length === 0 ? (
              <p className="text-xs text-zinc-500">Select at least one image to build a contact sheet.</p>
            ) : (
              <>
                {isRendering && (
                  <div className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-[#18181D]/90 border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] font-medium text-blue-600 dark:text-blue-400">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Rendering…</span>
                  </div>
                )}
                <canvas
                  ref={previewCanvasRef}
                  data-testid="contact-sheet-canvas"
                  className="max-w-full max-h-[60vh] rounded-lg shadow-xl border border-[#E2E2DF] dark:border-white/[0.1]"
                />
              </>
            )}
          </div>
        </div>

        <footer className="px-4 py-3 border-t border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0 bg-[#F6F6F4]/60 dark:bg-white/[0.015]">
          <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
            {layout.columns}×{layout.rows} grid · {layout.canvasWidth}×{layout.canvasHeight}px
          </span>
          <button
            type="button"
            disabled={sheetItems.length === 0 || isRendering}
            onClick={handleExport}
            data-testid="contact-sheet-export-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export {config.format.toUpperCase()}</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
