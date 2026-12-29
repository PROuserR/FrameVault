'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Copy,
  Crop,
  Download,
  ImagePlus,
  Italic,
  Layers,
  Loader2,
  Trash2,
  Type,
  Wand2,
} from 'lucide-react';
import {
  BRUSH_PALETTE_SWATCHES,
  EDITOR_FONT_OPTIONS,
  EDITOR_STICKER_CATALOG,
  EditorDocumentState,
  EditorElement,
  EditorFontFamily,
  EditorStickerId,
  EditorToolMode,
  clampNum,
  moveElementOrder,
  rotateAngleBy,
} from '@/utils/editor/imageEditorLogic';
import { drawVectorSticker } from '@/utils/editor/canvasEditorRenderer';
import { OutputFormat } from '@/utils/editor/imageTransformLogic';

export interface EditorQueueItem {
  id: string;
  filename: string;
  previewUrl: string;
  objectUrlToRevoke?: string;
  width: number;
  height: number;
  sizeBytes: number;
}

interface StickerThumbnailProps {
  stickerId: EditorStickerId;
  color: string;
  accentColor: string;
}

const StickerThumbnail: React.FC<StickerThumbnailProps> = ({
  stickerId,
  color,
  accentColor,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const size = 44;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    drawVectorSticker(ctx, stickerId, size * 0.78, color, accentColor);
    ctx.restore();
  }, [stickerId, color, accentColor]);

  return <canvas ref={canvasRef} width={44} height={44} className="w-8 h-8 pointer-events-none" />;
};

export interface ImageEditorInspectorProps {
  embedded: boolean;
  unifiedToolHint?: 'rotate' | 'paint' | 'text' | 'stickers';
  toolMode: EditorToolMode;
  setToolMode: React.Dispatch<React.SetStateAction<EditorToolMode>>;
  currentDoc: EditorDocumentState;
  commitDoc: (updater: (prev: EditorDocumentState) => EditorDocumentState) => void;
  selectedElement: EditorElement | null;
  selectedElementId: string | null;
  setSelectedElementId: React.Dispatch<React.SetStateAction<string | null>>;
  updateSelectedElement: (updater: (el: EditorElement) => EditorElement) => void;
  brushColor: string;
  setBrushColor: React.Dispatch<React.SetStateAction<string>>;
  brushSizePx: number;
  setBrushSizePx: React.Dispatch<React.SetStateAction<number>>;
  brushOpacity: number;
  setBrushOpacity: React.Dispatch<React.SetStateAction<number>>;
  textTextareaRef: React.RefObject<HTMLTextAreaElement | null>;
  overlayInputRef: React.RefObject<HTMLInputElement | null>;
  handleAddTextLayer: (x: number, y: number) => void;
  handleAddSticker: (stickerId: EditorStickerId) => void;
  items: EditorQueueItem[];
  handleInsertQueueItemInside: (item: EditorQueueItem) => Promise<void> | void;
  exportFormat: OutputFormat;
  setExportFormat: React.Dispatch<React.SetStateAction<OutputFormat>>;
  exportQuality: number;
  setExportQuality: React.Dispatch<React.SetStateAction<number>>;
  isExporting: boolean;
  handleDownloadEdited: () => Promise<void> | void;
  onSendToCropResize?: (targets: never[]) => void;
  onSendToFilterStudio?: (targets: never[]) => void;
  onStageInTray?: (targets: never[]) => void;
  hasCropHandoff: boolean;
  hasFilterHandoff: boolean;
  hasTrayHandoff: boolean;
  handleSendCurrentToPipeline: (target: 'crop' | 'filters' | 'tray') => Promise<void> | void;
}

export const ImageEditorInspector: React.FC<ImageEditorInspectorProps> = ({
  embedded,
  unifiedToolHint,
  toolMode,
  setToolMode,
  currentDoc,
  commitDoc,
  selectedElement,
  selectedElementId,
  setSelectedElementId,
  updateSelectedElement,
  brushColor,
  setBrushColor,
  brushSizePx,
  setBrushSizePx,
  brushOpacity,
  setBrushOpacity,
  textTextareaRef,
  overlayInputRef,
  handleAddTextLayer,
  handleAddSticker,
  items,
  handleInsertQueueItemInside,
  exportFormat,
  setExportFormat,
  exportQuality,
  setExportQuality,
  isExporting,
  handleDownloadEdited,
  hasCropHandoff,
  hasFilterHandoff,
  hasTrayHandoff,
  handleSendCurrentToPipeline,
}) => {
  return (
    <aside className="lg:col-span-4 space-y-4">
      {/* Rotation & Transform Controls */}
      {(!embedded || (unifiedToolHint ? unifiedToolHint === 'rotate' : toolMode === 'select')) && (
        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
              Rotate &amp; Orientation
            </h2>
            <span className="font-mono text-xs tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
              {currentDoc.transform.rotationDeg}°
            </span>
          </div>

          <div>
            <label htmlFor="editor-angle-slider" className="sr-only">
              Rotation Angle
            </label>
            <input
              id="editor-angle-slider"
              type="range"
              min={-180}
              max={180}
              step={1}
              value={currentDoc.transform.rotationDeg}
              onChange={(e) => {
                const nextAngle = Number(e.target.value);
                commitDoc((doc) => ({
                  ...doc,
                  transform: { ...doc.transform, rotationDeg: nextAngle },
                }));
              }}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-0.5">
              <span>-180°</span>
              <button
                type="button"
                onClick={() =>
                  commitDoc((doc) => ({
                    ...doc,
                    transform: { ...doc.transform, rotationDeg: 0 },
                  }))
                }
                className="hover:text-blue-500 cursor-pointer"
              >
                0° Reset
              </button>
              <span>+180°</span>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() =>
                commitDoc((doc) => ({
                  ...doc,
                  transform: {
                    ...doc.transform,
                    rotationDeg: rotateAngleBy(doc.transform.rotationDeg, -90),
                  },
                }))
              }
              className="py-1.5 px-2 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-zinc-200 hover:border-blue-500/40 cursor-pointer"
            >
              -90°
            </button>
            <button
              type="button"
              onClick={() =>
                commitDoc((doc) => ({
                  ...doc,
                  transform: {
                    ...doc.transform,
                    rotationDeg: rotateAngleBy(doc.transform.rotationDeg, 90),
                  },
                }))
              }
              className="py-1.5 px-2 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-zinc-200 hover:border-blue-500/40 cursor-pointer"
            >
              +90°
            </button>
            <button
              type="button"
              onClick={() =>
                commitDoc((doc) => ({
                  ...doc,
                  transform: { ...doc.transform, flipH: !doc.transform.flipH },
                }))
              }
              className={`py-1.5 px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                currentDoc.transform.flipH
                  ? 'bg-blue-600/12 border-blue-500 text-blue-600 dark:text-blue-400'
                  : 'bg-[#EEEEEC] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-zinc-200'
              }`}
            >
              Flip H
            </button>
            <button
              type="button"
              onClick={() =>
                commitDoc((doc) => ({
                  ...doc,
                  transform: { ...doc.transform, flipV: !doc.transform.flipV },
                }))
              }
              className={`py-1.5 px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                currentDoc.transform.flipV
                  ? 'bg-blue-600/12 border-blue-500 text-blue-600 dark:text-blue-400'
                  : 'bg-[#EEEEEC] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-zinc-200'
              }`}
            >
              Flip V
            </button>
          </div>

          {/* Canvas Backdrop Fill for tilted edges */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Canvas Fill
            </span>
            <div className="flex items-center gap-1.5">
              {[
                { id: 'transparent', label: 'None', swatch: 'repeating-conic-gradient(#64748b 0% 25%, #334155 0% 50%) 50% / 8px 8px' },
                { id: '#0B0D12', label: 'Darkroom', swatch: '#0B0D12' },
                { id: '#FFFFFF', label: 'White', swatch: '#FFFFFF' },
                { id: '#F5F2EB', label: 'Cream', swatch: '#F5F2EB' },
              ].map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  title={bg.label}
                  aria-label={`Canvas fill ${bg.label}`}
                  onClick={() =>
                    commitDoc((doc) => ({
                      ...doc,
                      transform: { ...doc.transform, backdrop: bg.id },
                    }))
                  }
                  style={{ background: bg.swatch }}
                  className={`w-5 h-5 rounded-md border cursor-pointer ${
                    currentDoc.transform.backdrop === bg.id
                      ? 'border-blue-500 ring-2 ring-blue-500/40'
                      : 'border-slate-300 dark:border-white/20'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Paint Brush & Eraser Controls */}
      {(toolMode === 'brush' || toolMode === 'eraser') && (
        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
              {toolMode === 'eraser' ? 'Paint Eraser' : 'Paint Brush'}
            </h2>
            {currentDoc.strokes.length > 0 && (
              <button
                type="button"
                onClick={() => commitDoc((doc) => ({ ...doc, strokes: [] }))}
                className="text-[11px] font-medium text-red-500 hover:underline cursor-pointer"
              >
                Clear Paint ({currentDoc.strokes.length})
              </button>
            )}
          </div>

          {toolMode === 'brush' && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Color
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {BRUSH_PALETTE_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    aria-label={`Brush color ${swatch}`}
                    onClick={() => setBrushColor(swatch)}
                    style={{ backgroundColor: swatch }}
                    className={`w-6 h-6 rounded-full border cursor-pointer ${
                      brushColor.toLowerCase() === swatch.toLowerCase()
                        ? 'border-blue-500 ring-2 ring-blue-500/40 scale-110'
                        : 'border-slate-300 dark:border-white/25'
                    }`}
                  />
                ))}
                <label
                  title="Custom Color"
                  className="w-6 h-6 rounded-full border border-[#E2E2DF] dark:border-white/20 overflow-hidden cursor-pointer flex items-center justify-center bg-gradient-to-tr from-red-500 via-green-400 to-blue-500"
                >
                  <input
                    type="color"
                    aria-label="Custom brush color"
                    value={brushColor}
                    onChange={(e) => setBrushColor(e.target.value)}
                    className="opacity-0 w-full h-full cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}

          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <label htmlFor="brush-size-slider" className="text-slate-600 dark:text-slate-300 font-medium">
                Stroke Size
              </label>
              <span className="font-mono tabular-nums text-slate-500">{brushSizePx} px</span>
            </div>
            <input
              id="brush-size-slider"
              type="range"
              min={2}
              max={64}
              value={brushSizePx}
              onChange={(e) => setBrushSizePx(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>

          {toolMode === 'brush' && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <label htmlFor="brush-opacity-slider" className="text-slate-600 dark:text-slate-300 font-medium">
                  Opacity
                </label>
                <span className="font-mono tabular-nums text-slate-500">{brushOpacity}%</span>
              </div>
              <input
                id="brush-opacity-slider"
                type="range"
                min={10}
                max={100}
                value={brushOpacity}
                onChange={(e) => setBrushOpacity(Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>
          )}
        </div>
      )}

      {/* Text Layer Controls */}
      {(toolMode === 'text' ||
        unifiedToolHint === 'text' ||
        selectedElement?.kind === 'text') && (
        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
              Text Layer
            </h2>
            <button
              type="button"
              onClick={() => handleAddTextLayer(0.5, 0.5)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Type className="w-3 h-3" />
              <span>+ Add Text</span>
            </button>
          </div>

          {selectedElement?.kind === 'text' ? (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="editor-text-content"
                  className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                >
                  Caption Text
                </label>
                <textarea
                  id="editor-text-content"
                  ref={textTextareaRef}
                  rows={2}
                  value={selectedElement.text}
                  onChange={(e) =>
                    updateSelectedElement((el) =>
                      el.kind === 'text' ? { ...el, text: e.target.value } : el
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="editor-text-font"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Typeface
                  </label>
                  <select
                    id="editor-text-font"
                    value={selectedElement.fontFamily}
                    onChange={(e) =>
                      updateSelectedElement((el) =>
                        el.kind === 'text'
                          ? { ...el, fontFamily: e.target.value as EditorFontFamily }
                          : el
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
                  >
                    {EDITOR_FONT_OPTIONS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col justify-end">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Toggle Bold"
                      aria-pressed={selectedElement.bold}
                      onClick={() =>
                        updateSelectedElement((el) =>
                          el.kind === 'text' ? { ...el, bold: !el.bold } : el
                        )
                      }
                      className={`flex-1 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                        selectedElement.bold
                          ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                          : 'border-[#E2E2DF] dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Toggle Italic"
                      aria-pressed={selectedElement.italic}
                      onClick={() =>
                        updateSelectedElement((el) =>
                          el.kind === 'text' ? { ...el, italic: !el.italic } : el
                        )
                      }
                      className={`flex-1 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                        selectedElement.italic
                          ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                          : 'border-[#E2E2DF] dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Italic className="w-3.5 h-3.5" />
                    </button>
                    {(
                      [
                        { id: 'left', icon: AlignLeft },
                        { id: 'center', icon: AlignCenter },
                        { id: 'right', icon: AlignRight },
                      ] as const
                    ).map((al) => {
                      const Icon = al.icon;
                      return (
                        <button
                          key={al.id}
                          type="button"
                          aria-label={`Align ${al.id}`}
                          onClick={() =>
                            updateSelectedElement((el) =>
                              el.kind === 'text' ? { ...el, align: al.id } : el
                            )
                          }
                          className={`flex-1 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                            selectedElement.align === al.id
                              ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                              : 'border-[#E2E2DF] dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>Fill</span>
                  <input
                    type="color"
                    value={selectedElement.color}
                    onChange={(e) =>
                      updateSelectedElement((el) =>
                        el.kind === 'text' ? { ...el, color: e.target.value } : el
                      )
                    }
                    className="w-full h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-transparent cursor-pointer"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>Outline</span>
                  <input
                    type="color"
                    value={selectedElement.strokeColor}
                    onChange={(e) =>
                      updateSelectedElement((el) =>
                        el.kind === 'text' ? { ...el, strokeColor: e.target.value } : el
                      )
                    }
                    className="w-full h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-transparent cursor-pointer"
                  />
                </label>
                <div className="flex flex-col justify-between gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>Badge Box</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedElement((el) =>
                        el.kind === 'text'
                          ? {
                              ...el,
                              backgroundColor: el.backgroundColor ? null : 'rgba(15, 20, 31, 0.78)',
                            }
                          : el
                      )
                    }
                    className={`h-8 rounded-lg border text-xs font-semibold cursor-pointer ${
                      selectedElement.backgroundColor
                        ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                        : 'border-[#E2E2DF] dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {selectedElement.backgroundColor ? 'On' : 'Off'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Font Size</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(selectedElement.fontSizeRatio * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={28}
                    value={Math.round(selectedElement.fontSizeRatio * 100)}
                    onChange={(e) =>
                      updateSelectedElement((el) =>
                        el.kind === 'text'
                          ? { ...el, fontSizeRatio: Number(e.target.value) / 100 }
                          : el
                      )
                    }
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Outline Width</span>
                    <span className="font-mono tabular-nums">{selectedElement.strokeWidth}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    value={selectedElement.strokeWidth}
                    onChange={(e) =>
                      updateSelectedElement((el) =>
                        el.kind === 'text'
                          ? { ...el, strokeWidth: Number(e.target.value) }
                          : el
                      )
                    }
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click anywhere on the canvas or press <span className="font-semibold">+ Add Text</span> to create a movable, rotatable caption layer.
            </p>
          )}
        </div>
      )}

      {/* Stickers & Embedded Image Picker */}
      {(toolMode === 'sticker' ||
        unifiedToolHint === 'stickers' ||
        (!embedded && toolMode === 'select')) && (
        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
              Stickers &amp; Insert Images
            </h2>
            <button
              type="button"
              onClick={() => overlayInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Insert Image</span>
            </button>
          </div>

          {/* Crisp Vector Sticker Grid */}
          <div className="grid grid-cols-4 gap-1.5">
            {EDITOR_STICKER_CATALOG.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleAddSticker(item.id)}
                title={`Add ${item.label} sticker`}
                aria-label={`Add ${item.label} sticker`}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/50 hover:bg-blue-600/5 transition-colors cursor-pointer"
              >
                <StickerThumbnail
                  stickerId={item.id}
                  color={item.defaultColor}
                  accentColor={item.defaultAccent}
                />
                <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-full">
                  {item.label}
                </span>
              </button>
            ))}
          </div>

          {/* Quick Embed Another Queue Photo Inside */}
          {items.length > 1 && (
            <div className="pt-2 border-t border-[#E2E2DF] dark:border-white/[0.08] space-y-1.5">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Insert Queue Photo Inside Canvas
              </span>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {items.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => void handleInsertQueueItemInside(q)}
                    title={`Insert ${q.filename} inside`}
                    className="w-10 h-10 rounded-lg overflow-hidden border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500 shrink-0 cursor-pointer"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={q.previewUrl}
                      alt={q.filename}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Selected Sticker / Embedded Image Properties + Common Layer Actions */}
      {selectedElement && (
        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
              {selectedElement.kind === 'text'
                ? 'Selected Text Layer'
                : selectedElement.kind === 'sticker'
                  ? `Sticker · ${selectedElement.label}`
                  : `Image · ${selectedElement.filename}`}
            </h2>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                title="Bring Forward"
                aria-label="Bring layer forward"
                onClick={() =>
                  commitDoc((doc) => ({
                    ...doc,
                    elements: moveElementOrder(doc.elements, selectedElement.id, 'forward'),
                  }))
                }
                className="w-7 h-7 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Send Backward"
                aria-label="Send layer backward"
                onClick={() =>
                  commitDoc((doc) => ({
                    ...doc,
                    elements: moveElementOrder(doc.elements, selectedElement.id, 'backward'),
                  }))
                }
                className="w-7 h-7 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Duplicate Layer"
                aria-label="Duplicate selected layer"
                onClick={() => {
                  const dupId = `${selectedElement.kind}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
                  const clone = {
                    ...selectedElement,
                    id: dupId,
                    x: clampNum(selectedElement.x + 0.04, 0.05, 0.95),
                    y: clampNum(selectedElement.y + 0.04, 0.05, 0.95),
                  };
                  commitDoc((doc) => ({ ...doc, elements: [...doc.elements, clone] }));
                  setSelectedElementId(dupId);
                }}
                className="w-7 h-7 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Delete Layer"
                aria-label="Delete selected layer"
                onClick={() => {
                  commitDoc((doc) => ({
                    ...doc,
                    elements: doc.elements.filter((el) => el.id !== selectedElement.id),
                  }));
                  setSelectedElementId(null);
                }}
                className="w-7 h-7 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] flex items-center justify-center text-red-500 hover:bg-red-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {selectedElement.kind === 'sticker' && (
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                <span>Primary Color</span>
                <input
                  type="color"
                  value={selectedElement.color}
                  onChange={(e) =>
                    updateSelectedElement((el) =>
                      el.kind === 'sticker' ? { ...el, color: e.target.value } : el
                    )
                  }
                  className="w-full h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-transparent cursor-pointer"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                <span>Accent Color</span>
                <input
                  type="color"
                  value={selectedElement.accentColor}
                  onChange={(e) =>
                    updateSelectedElement((el) =>
                      el.kind === 'sticker' ? { ...el, accentColor: e.target.value } : el
                    )
                  }
                  className="w-full h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-transparent cursor-pointer"
                />
              </label>
            </div>
          )}

          {selectedElement.kind !== 'text' && (
            <div>
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>Size</span>
                <span className="font-mono tabular-nums">
                  {Math.round(
                    (selectedElement.kind === 'sticker'
                      ? selectedElement.sizeRatio
                      : selectedElement.widthRatio) * 100
                  )}
                  %
                </span>
              </div>
              <input
                type="range"
                min={6}
                max={85}
                value={Math.round(
                  (selectedElement.kind === 'sticker'
                    ? selectedElement.sizeRatio
                    : selectedElement.widthRatio) * 100
                )}
                onChange={(e) => {
                  const ratio = Number(e.target.value) / 100;
                  updateSelectedElement((el) =>
                    el.kind === 'sticker'
                      ? { ...el, sizeRatio: ratio }
                      : el.kind === 'image'
                        ? { ...el, widthRatio: ratio }
                        : el
                  );
                }}
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>
          )}

          {selectedElement.kind === 'image' && (
            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>Corner Radius</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(selectedElement.borderRadiusRatio * 200)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  value={Math.round(selectedElement.borderRadiusRatio * 100)}
                  onChange={(e) =>
                    updateSelectedElement((el) =>
                      el.kind === 'image'
                        ? { ...el, borderRadiusRatio: Number(e.target.value) / 100 }
                        : el
                    )
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  updateSelectedElement((el) =>
                    el.kind === 'image' ? { ...el, flipX: !el.flipX } : el
                  )
                }
                className={`h-8 rounded-lg border text-xs font-semibold cursor-pointer ${
                  selectedElement.flipX
                    ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                    : 'border-[#E2E2DF] dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                }`}
              >
                Flip Image
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>Layer Angle</span>
                <span className="font-mono tabular-nums">
                  {Math.round(selectedElement.rotationDeg)}°
                </span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                value={Math.round(selectedElement.rotationDeg)}
                onChange={(e) =>
                  updateSelectedElement((el) => ({
                    ...el,
                    rotationDeg: Number(e.target.value),
                  }))
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>Opacity</span>
                <span className="font-mono tabular-nums">
                  {Math.round(selectedElement.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round(selectedElement.opacity * 100)}
                onChange={(e) =>
                  updateSelectedElement((el) => ({
                    ...el,
                    opacity: Number(e.target.value) / 100,
                  }))
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}

      {/* Active Elements Layer Stack */}
      {currentDoc.elements.length > 0 && (
        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Layers ({currentDoc.elements.length})
            </h2>
          </div>
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {[...currentDoc.elements].reverse().map((el) => {
              const isSel = el.id === selectedElementId;
              return (
                <button
                  key={el.id}
                  type="button"
                  onClick={() => {
                    setSelectedElementId(el.id);
                    setToolMode('select');
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                    isSel
                      ? 'bg-blue-600/12 border border-blue-500/40 text-blue-600 dark:text-blue-400 font-semibold'
                      : 'bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-700 dark:text-zinc-300 hover:bg-[#E2E2DF] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <span className="truncate">
                    {el.kind === 'text'
                      ? `Text: ${el.text || '(empty)'}`
                      : el.kind === 'sticker'
                        ? `Sticker: ${el.label}`
                        : `Image: ${el.filename}`}
                  </span>
                  <span className="font-mono text-[10px] opacity-65 shrink-0">
                    {Math.round(el.rotationDeg)}°
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Export & Studio Handoff Card */}
      <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
        <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
          Export Edited Photo
        </h2>

        <div className="grid grid-cols-3 gap-1.5">
          {(['png', 'jpeg', 'webp'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setExportFormat(fmt)}
              className={`py-1.5 rounded-lg text-xs font-mono font-semibold uppercase border cursor-pointer ${
                exportFormat === fmt
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-[#EEEEEC] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300'
              }`}
            >
              {fmt}
            </button>
          ))}
        </div>

        {exportFormat !== 'png' && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-zinc-500">
              <span>Quality</span>
              <span className="font-mono tabular-nums">{exportQuality}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={100}
              value={exportQuality}
              onChange={(e) => setExportQuality(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleDownloadEdited()}
          disabled={isExporting}
          className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
        >
          {isExporting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>
            {isExporting ? 'Rendering...' : `Download ${exportFormat.toUpperCase()}`}
          </span>
        </button>

        {(hasCropHandoff || hasFilterHandoff || hasTrayHandoff) && (
          <div className="grid grid-cols-2 gap-2">
            {hasCropHandoff && (
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleSendCurrentToPipeline('crop')}
                className="py-2 px-2.5 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Crop className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Apply &amp; Crop</span>
              </button>
            )}
            {hasFilterHandoff && (
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleSendCurrentToPipeline('filters')}
                className="py-2 px-2.5 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Apply &amp; Filter</span>
              </button>
            )}
            {hasTrayHandoff && (
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleSendCurrentToPipeline('tray')}
                className={`${
                  hasCropHandoff && hasFilterHandoff ? 'col-span-2 ' : ''
                }py-2 px-2.5 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50`}
              >
                <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>+ Stage in Tray</span>
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
