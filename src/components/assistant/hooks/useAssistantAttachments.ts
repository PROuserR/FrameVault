'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import { resolveSeededPreviewUrl } from '@/utils/gallery/folderGalleryLogic';
import type { GemmaImageAttachment } from '@/utils/assistant/gemmaCaptionLogic';
import { ensureImageDataUrlInBrowser } from '@/utils/assistant/customLlmClient';
import { encodeFileToCompactJpeg } from '@/components/assistant/assistantChatUtils';

interface UseAssistantAttachmentsOptions {
  seededImages: ScrapedImage[];
  onClearSeeded?: () => void;
  seededChatPrompt: { id: string; text: string; imageDataUrl?: string } | null;
  onClearSeededChatPrompt?: () => void;
  setInput: (value: string) => void;
  setErrorMsg: (msg: string | null) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onNotify?: (message: string) => void;
}

export function useAssistantAttachments({
  seededImages,
  onClearSeeded,
  seededChatPrompt,
  onClearSeededChatPrompt,
  setInput,
  setErrorMsg,
  inputRef,
  onNotify,
}: UseAssistantAttachmentsOptions) {
  const [attachments, setAttachments] = useState<GemmaImageAttachment[]>([]);

  const onClearSeededRef = useRef(onClearSeeded);
  useEffect(() => {
    onClearSeededRef.current = onClearSeeded;
  }, [onClearSeeded]);

  const onClearSeededChatPromptRef = useRef(onClearSeededChatPrompt);
  useEffect(() => {
    onClearSeededChatPromptRef.current = onClearSeededChatPrompt;
  }, [onClearSeededChatPrompt]);

  useEffect(() => {
    if (!seededChatPrompt) return;
    const seedText = seededChatPrompt.text.trim();
    const nextPrompt = seedText
      ? seededChatPrompt.imageDataUrl
        ? `Transform this reference image and write a rich AI Image Gen prompt expanding on: "${seedText}"`
        : `Write a vivid, art-directed image generation prompt expanding on: "${seedText}"`
      : seededChatPrompt.imageDataUrl
        ? 'Inspect this reference image and write a detailed Prompt, Negative prompt, and style ideas for AI Image Gen.'
        : 'Write a creative, detailed image generation prompt with matching FrameVault style presets.';

    setInput(nextPrompt);
    if (seededChatPrompt.imageDataUrl) {
      const refDataUrl = seededChatPrompt.imageDataUrl;
      setAttachments((prev) => {
        if (prev.some((item) => item.dataUrl === refDataUrl)) return prev;
        return [
          ...prev,
          {
            id: `seed-chat-${seededChatPrompt.id}`,
            filename: 'reference-image.jpg',
            dataUrl: refDataUrl,
          },
        ].slice(0, 6);
      });
    }
    setErrorMsg(null);
    onClearSeededChatPromptRef.current?.();
    const timer = setTimeout(() => inputRef.current?.focus(), 80);
    return () => clearTimeout(timer);
  }, [seededChatPrompt, setInput, setErrorMsg, inputRef]);

  useEffect(() => {
    if (!seededImages || seededImages.length === 0) return;
    let cancelled = false;

    void (async () => {
      const loaded: GemmaImageAttachment[] = [];
      for (const img of seededImages.slice(0, 4)) {
        const rawUrl = img.fullUrl || img.thumbnailUrl || '';
        const resolved = resolveSeededPreviewUrl(rawUrl, img.galleryUrl);
        if (!resolved) continue;
        try {
          const dataUrl = await ensureImageDataUrlInBrowser(resolved, 640);
          loaded.push({
            id: `att-${img.id}-${Math.random().toString(36).slice(2, 6)}`,
            filename: img.filename || 'image.jpg',
            dataUrl,
          });
        } catch {
          // ignore unreadable seeded preview
        }
      }
      if (cancelled) return;
      if (loaded.length > 0) {
        setAttachments((prev) => [...prev, ...loaded].slice(0, 6));
        setErrorMsg(null);
      }
      onClearSeededRef.current?.();
    })();

    return () => {
      cancelled = true;
    };
  }, [seededImages, setErrorMsg]);

  const handleAttachFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (arr.length === 0) return;
    const added: GemmaImageAttachment[] = [];
    for (const file of arr.slice(0, 4)) {
      try {
        const dataUrl = await encodeFileToCompactJpeg(file, 640);
        added.push({
          id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          filename: file.name,
          dataUrl,
        });
      } catch {
        // skip invalid image
      }
    }
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added].slice(0, 6));
      setErrorMsg(null);
    }
  };

  const handlePasteFromClipboard = async () => {
    if (!navigator.clipboard?.read) {
      onNotify?.('Press Ctrl+V (or Cmd+V) inside the message box to paste an image.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          files.push(new File([blob], 'pasted-image.png', { type: imgType }));
        }
      }
      if (files.length > 0) {
        await handleAttachFiles(files);
      } else {
        setErrorMsg('No image found in clipboard.');
      }
    } catch {
      onNotify?.('Press Ctrl+V (or Cmd+V) inside the message box to paste an image.');
    }
  };

  return {
    attachments,
    setAttachments,
    handleAttachFiles,
    handlePasteFromClipboard,
  };
}
