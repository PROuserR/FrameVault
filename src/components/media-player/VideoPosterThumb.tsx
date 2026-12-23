'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import { useVideoPosterPreview } from '@/utils/media/videoPreviewCache';

interface VideoPosterThumbProps {
  previewUrl: string;
  thumbnailUrl?: string;
  filename: string;
  rotationDeg?: number;
  className?: string;
  iconClassName?: string;
  fallbackLabel?: string;
}

/**
 * Lazily extracts and renders a cached poster frame thumbnail for video items
 * in list rows and lightbox filmstrips, falling back gracefully to a film icon.
 */
export const VideoPosterThumb: React.FC<VideoPosterThumbProps> = ({
  previewUrl,
  thumbnailUrl,
  filename,
  rotationDeg = 0,
  className = 'w-full h-full object-cover',
  iconClassName = 'w-4 h-4 text-blue-400',
  fallbackLabel,
}) => {
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const [isVisible, setIsVisible] = useState<boolean>(false);
  const [imgError, setImgError] = useState<boolean>(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '180px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { entry } = useVideoPosterPreview(previewUrl, thumbnailUrl, isVisible);
  const resolvedSrc = thumbnailUrl || entry?.thumbnailUrl || '';

  useEffect(() => {
    setImgError(false);
  }, [resolvedSrc]);

  if (resolvedSrc && !imgError) {
    return (
      <span ref={containerRef} className="w-full h-full block overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={resolvedSrc}
          alt={filename}
          draggable={false}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setImgError(true)}
          style={rotationDeg ? { transform: `rotate(${rotationDeg}deg)` } : undefined}
          className={className}
        />
      </span>
    );
  }

  return (
    <span
      ref={containerRef}
      className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-zinc-200 bg-gradient-to-br from-[#23232D] to-[#111116]"
    >
      <Film className={iconClassName} />
      {fallbackLabel && <span className="text-[9px] font-mono uppercase">{fallbackLabel}</span>}
    </span>
  );
};
