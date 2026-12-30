'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import {
  VIVID_BLOCK_PALETTE,
  type PixelBlastGameState,
} from '@/utils/pixel-blast/pixelBlastLogic';
import { releaseCanvasBackingStore } from '@/utils/media/mediaMemoryManager';

interface RivalBoardCanvasProps {
  rivalState: PixelBlastGameState;
  imageUrl: string;
  keepAspectRatio: boolean;
  clampedFrame: boolean;
}

export const RivalBoardCanvas: React.FC<RivalBoardCanvasProps> = ({
  rivalState,
  imageUrl,
  keepAspectRatio,
  clampedFrame,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const rows = rivalState.gridRows || rivalState.board.length || rivalState.gridSize;
  const cols = rivalState.gridCols || rivalState.board[0]?.length || rows;
  const cellPx = Math.max(8, Math.floor(280 / Math.max(rows, cols)));
  const canvasW = cols * cellPx;
  const canvasH = rows * cellPx;

  useEffect(() => {
    imgRef.current = null;
    if (!imageUrl) {
      draw();
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      imgRef.current = img;
      // Trigger redraw once image loads
      const canvas = canvasRef.current;
      if (!canvas) return;
      draw();
    };
    img.src = imageUrl;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl]);

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cell = w / cols;
    const palette = VIVID_BLOCK_PALETTE[(rivalState.colorIndex + 2) % VIVID_BLOCK_PALETTE.length];

    ctx.fillStyle = '#08090c';
    ctx.fillRect(0, 0, w, h);

    const img = imgRef.current;
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const imgAspect = img.naturalWidth / img.naturalHeight;
      const canvasAspect = w / h;
      if (keepAspectRatio && clampedFrame) {
        let dw = w;
        let dh = h;
        let dx = 0;
        let dy = 0;
        if (imgAspect > canvasAspect) {
          dh = w / imgAspect;
          dy = (h - dh) / 2;
        } else {
          dw = h * imgAspect;
          dx = (w - dw) / 2;
        }
        ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, dx, dy, dw, dh);
      } else {
        let sx = 0;
        let sy = 0;
        let sw = img.naturalWidth;
        let sh = img.naturalHeight;
        if (imgAspect > canvasAspect) {
          sw = img.naturalHeight * canvasAspect;
          sx = (img.naturalWidth - sw) / 2;
        } else {
          sh = img.naturalWidth / canvasAspect;
          sy = (img.naturalHeight - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
      }
    }

    if (rivalState.phase === 'LEVEL_CLEAR') return;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const val = rivalState.board[r]?.[c] ?? 0;
        const x = c * cell;
        const y = r * cell;
        if (val === 0) {
          ctx.fillStyle = 'rgba(10, 11, 18, 0.92)';
          ctx.fillRect(x, y, cell + 0.4, cell + 0.4);
        } else if (val === 1) {
          ctx.fillStyle = '#09090b';
          ctx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
          const stroke = Math.max(1, Math.floor(cell * 0.14));
          ctx.strokeStyle = palette.outer;
          ctx.lineWidth = stroke;
          ctx.strokeRect(
            x + stroke * 0.7,
            y + stroke * 0.7,
            cell - stroke * 1.4,
            cell - stroke * 1.4
          );
          const pad = Math.max(2, Math.floor(cell * 0.25));
          if (cell - pad * 2 > 1) {
            ctx.fillStyle = palette.inner;
            ctx.fillRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2);
          }
        }
      }
    }

    // Subtle crisp grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let c = 0; c <= cols; c += 1) {
      const px = Math.round(c * cell) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
    }
    for (let r = 0; r <= rows; r += 1) {
      const py = Math.round(r * cell) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
    }
    ctx.stroke();
  };

  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rivalState, rows, cols, canvasW, canvasH, keepAspectRatio, clampedFrame]);

  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      imgRef.current = null;
      releaseCanvasBackingStore(canvas);
    };
  }, []);

  return (
    <div
      style={{
        aspectRatio: `${canvasW} / ${canvasH}`,
        maxWidth: `${Math.min(280, Math.round(210 * (canvasW / canvasH)))}px`,
      }}
      className="w-full mx-auto rounded-xl overflow-hidden border border-[var(--fv-border)] bg-[#08090c] shadow-sm"
    >
      <canvas
        ref={canvasRef}
        width={canvasW}
        height={canvasH}
        data-testid="pb-rival-canvas"
        className="w-full h-full block"
      />
    </div>
  );
};
