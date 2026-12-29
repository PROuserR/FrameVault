'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Sparkles,
  ImagePlus,
  FolderOpen,
  Send,
  Trash2,
  Copy,
  Check,
  Download,
  FileArchive,
  Loader2,
  AlertCircle,
  Square,
  Cpu,
  X,
  FolderInput,
  Wand2,
  Cloud,
  Settings2,
} from 'lucide-react';
import {
  CAPTION_STYLES,
  CaptionedImageResult,
  CaptionStyle,
  GemmaChatTurn,
  GemmaImageAttachment,
  buildCaptionsCsv,
  buildCaptionsJson,
  buildCaptionsMarkdown,
} from '@/utils/assistant/gemmaCaptionLogic';
import { triggerBlobDownload, triggerTextDownload } from '@/utils/scraper/downloader';
import { ScrapedImage } from '@/utils/scraper/scraperLogic';
import { resolveSeededPreviewUrl } from '@/utils/gallery/folderGalleryLogic';
import {
  CUSTOM_LLM_SETTINGS_EVENT,
  CustomLlmSettings,
  DEFAULT_CUSTOM_LLM_SETTINGS,
  getActiveEngineDisplayName,
  isOnlineLlmProvider,
  loadCustomLlmSettings,
  saveCustomLlmSettings,
  usesCustomEndpointLlm,
} from '@/utils/assistant/customLlmConfig';
import {
  captionSingleImageWithCustomLlm,
  ensureImageDataUrlInBrowser,
  fetchOnlineGeminiVisionStatus,
  runCustomLlmChatTurn,
} from '@/utils/assistant/customLlmClient';
import { LlmProviderPanel } from '@/components/assistant/LlmProviderPanel';
import {
  SQLITE_KV_KEYS,
  sanitizeAssistantSessionSnapshot,
} from '@/utils/core/workspacePersistenceLogic';
import {
  deleteWorkspaceSettingsFromSqlite,
  fetchWorkspaceStateFromSqlite,
  getCachedSqliteSetting,
  saveWorkspaceSettingToSqlite,
  uploadStudioAssetsToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import { ChatGeneratedImageCard } from '@/components/assistant/ChatGeneratedImageCard';
import { ChatComfyPopover } from '@/components/assistant/ChatComfyPopover';
import { useComfyChatImageGenerator } from '@/hooks/useComfyChatImageGenerator';
import {
  CHAT_ASPECT_RATIO_OPTIONS,
  getComfyChatModeLabel,
  parseChatImageCommand,
  stripSlashImagePrefix,
  type ChatGeneratedImageItem,
  type ChatImageCommand,
} from '@/utils/assistant/chatImageGenLogic';
import { extractAssistantTaskPlanFromText } from '@/utils/assistant/assistantTaskRunner';
import {
  consumeNdjsonStream,
  encodeUrlOrFileToCompactJpeg,
} from '@/components/assistant/gemmaChatHelpers';
import {
  GemmaChatPanel,
  type GemmaDisplayChatTurn,
} from '@/components/assistant/GemmaChatPanel';
import { GemmaCaptionPanel } from '@/components/assistant/GemmaCaptionPanel';

interface GemmaStudioProps {
  seededScrapedImages?: ScrapedImage[];
  seededSourceUrl?: string;
  onClearSeeded?: () => void;
  onNotify?: (message: string) => void;
}

type StudioSubMode = 'chat' | 'caption';
type CaptionSourceMode = 'select' | 'directory';

interface LocalCaptionInputItem {
  id: string;
  filename: string;
  relativePath: string;
  previewUrl: string;
  objectUrlToRevoke?: string;
  dataUrl?: string;
  remoteUrl?: string;
  referer?: string;
  sizeBytes: number;
}

interface GemmaStatusSnapshot {
  status: 'ready' | 'starting' | 'stopped' | 'missing_assets';
  modelName: string;
  lastError?: string;
}

const SAMPLE_HUMAN_FILES = [
  'random_001.jpg',
  'random_002.jpg',
  'random_003.jpg',
  'random_004.jpg',
  'random_005.jpg',
  'random_006.jpg',
];



export const GemmaStudio: React.FC<GemmaStudioProps> = ({
  seededScrapedImages = [],
  seededSourceUrl = '',
  onClearSeeded,
  onNotify,
}) => {
  const [subMode, setSubMode] = useState<StudioSubMode>('chat');
  const [runtimeStatus, setRuntimeStatus] = useState<GemmaStatusSnapshot | null>(null);
  const [onlineConfigured, setOnlineConfigured] = useState<boolean | null>(null);
  const [isWarming, setIsWarming] = useState<boolean>(false);
  const [llmSettings, setLlmSettings] = useState<CustomLlmSettings>(
    DEFAULT_CUSTOM_LLM_SETTINGS
  );

  // --- Multimodal Chat State ---
  const [chatMessages, setChatMessages] = useState<GemmaDisplayChatTurn[]>([]);
  const [chatInput, setChatInput] = useState<string>('');
  const [chatAttachments, setChatAttachments] = useState<GemmaImageAttachment[]>([]);
  const [isChatStreaming, setIsChatStreaming] = useState<boolean>(false);
  const [streamingAssistantText, setStreamingAssistantText] = useState<string>('');
  const [chatStatusText, setChatStatusText] = useState<string>('');
  const [chatError, setChatError] = useState<string | null>(null);
  const [isChatDragging, setIsChatDragging] = useState<boolean>(false);
  const [imageModeEnabled, setImageModeEnabled] = useState<boolean>(false);
  const [showComfyPopover, setShowComfyPopover] = useState<boolean>(false);

  const {
    comfySettings,
    setComfySettings,
    aspectRatio: comfyAspectRatio,
    setAspectRatio: setComfyAspectRatio,
    cancelItem: cancelComfyItem,
    startGeneration: startComfyGeneration,
  } = useComfyChatImageGenerator();

  // --- Batch Auto-Captioner State ---
  const [captionSourceMode, setCaptionSourceMode] = useState<CaptionSourceMode>('select');
  const [selectedCaptionItems, setSelectedCaptionItems] = useState<LocalCaptionInputItem[]>([]);
  const [dirPathInput, setDirPathInput] = useState<string>('');
  const [dirRecursive, setDirRecursive] = useState<boolean>(true);
  const [writeSidecars, setWriteSidecars] = useState<boolean>(false);
  const [scannedDirRoot, setScannedDirRoot] = useState<string>('');
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>('detailed');
  const [customCaptionFocus, setCustomCaptionFocus] = useState<string>('');
  const [captionResults, setCaptionResults] = useState<CaptionedImageResult[]>([]);
  const [previewUrlById, setPreviewUrlById] = useState<Record<string, string>>({});
  const [isCaptioning, setIsCaptioning] = useState<boolean>(false);
  const [captionProgress, setCaptionProgress] = useState<{
    done: number;
    total: number;
    label: string;
  }>({ done: 0, total: 0, label: '' });
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [isCaptionDragging, setIsCaptionDragging] = useState<boolean>(false);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const chatFileInputRef = useRef<HTMLInputElement | null>(null);
  const captionFileInputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const captionAbortRef = useRef<AbortController | null>(null);
  const revokableUrlsRef = useRef<string[]>([]);
  const onClearSeededRef = useRef(onClearSeeded);
  onClearSeededRef.current = onClearSeeded;
  const hasHydratedSessionRef = useRef<boolean>(false);
  const userTouchedSessionRef = useRef<boolean>(false);
  const skipNextSessionSaveRef = useRef<boolean>(false);

  const refreshRuntimeStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/ai/gemma/status', { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json();
      setRuntimeStatus({
        status: data.status || 'stopped',
        modelName: data.modelName || 'Gemma 4 E2B (Open-Source Local)',
        lastError: data.lastError,
      });
    } catch {
      // ignore transient status poll failures
    }
  }, []);

  useEffect(() => {
    setLlmSettings(loadCustomLlmSettings());
    const handleSync = (e: Event) => {
      const customEvent = e as CustomEvent<CustomLlmSettings>;
      if (customEvent.detail) {
        setLlmSettings(customEvent.detail);
      }
    };
    window.addEventListener(CUSTOM_LLM_SETTINGS_EVENT, handleSync);
    return () => window.removeEventListener(CUSTOM_LLM_SETTINGS_EVENT, handleSync);
  }, []);

  const handleUpdateLlmSettings = useCallback((next: CustomLlmSettings) => {
    const saved = saveCustomLlmSettings(next);
    setLlmSettings(saved);
  }, []);

  useEffect(() => {
    refreshRuntimeStatus();
  }, [refreshRuntimeStatus]);

  useEffect(() => {
    if (!isOnlineLlmProvider(llmSettings.provider)) return;
    let cancelled = false;
    void fetchOnlineGeminiVisionStatus().then((status) => {
      if (!cancelled) {
        setOnlineConfigured(status.configured);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [llmSettings.provider]);

  useEffect(() => {
    return () => {
      for (const url of revokableUrlsRef.current) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }
      revokableUrlsRef.current = [];
    };
  }, []);

  // Hydrate previous AI Assistant chat & auto-captioner session from SQLite
  useEffect(() => {
    const applySnapshot = (raw: unknown) => {
      const snap = sanitizeAssistantSessionSnapshot(raw);
      if (!snap) return false;
      skipNextSessionSaveRef.current = true;
      setSubMode(snap.subMode);
      setChatInput(snap.chatInput);
      setChatMessages(snap.chatMessages);
      setCaptionSourceMode(snap.captionSourceMode);
      setCaptionStyle(snap.captionStyle);
      setCustomCaptionFocus(snap.customCaptionFocus);
      setDirPathInput(snap.dirPathInput);
      setScannedDirRoot(snap.scannedDirRoot);
      setDirRecursive(snap.dirRecursive);
      setWriteSidecars(snap.writeSidecars);
      if (snap.selectedCaptionItems.length > 0) {
        setSelectedCaptionItems(snap.selectedCaptionItems);
        const urls: Record<string, string> = {};
        snap.selectedCaptionItems.forEach((it) => {
          urls[it.id] = it.previewUrl;
        });
        setPreviewUrlById(urls);
      }
      if (snap.captionResults.length > 0) {
        setCaptionResults(snap.captionResults);
      }
      return true;
    };

    const cached = getCachedSqliteSetting(SQLITE_KV_KEYS.assistantSession);
    if (cached && (!seededScrapedImages || seededScrapedImages.length === 0) && !userTouchedSessionRef.current) {
      applySnapshot(cached);
      hasHydratedSessionRef.current = true;
      return;
    }

    let cancelled = false;
    void fetchWorkspaceStateFromSqlite()
      .then((ws) => {
        if (cancelled) return;
        if (
          ws?.settings?.[SQLITE_KV_KEYS.assistantSession] &&
          (!seededScrapedImages || seededScrapedImages.length === 0) &&
          !userTouchedSessionRef.current
        ) {
          applySnapshot(ws.settings[SQLITE_KV_KEYS.assistantSession]);
        }
        hasHydratedSessionRef.current = true;
      })
      .catch(() => {
        if (!cancelled) hasHydratedSessionRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-save AI Assistant chat & auto-captioner session to SQLite
  useEffect(() => {
    if (!hasHydratedSessionRef.current) return;
    if (skipNextSessionSaveRef.current) {
      skipNextSessionSaveRef.current = false;
      return;
    }
    const snap = sanitizeAssistantSessionSnapshot({
      subMode,
      chatInput,
      chatMessages: chatMessages.map(({ role, text, images }) => ({
        role,
        text,
        ...(images ? { images } : {}),
      })),
      captionSourceMode,
      selectedCaptionItems: selectedCaptionItems.map((it) => ({
        id: it.id,
        filename: it.filename,
        relativePath: it.relativePath,
        previewUrl: previewUrlById[it.id] || it.previewUrl,
        remoteUrl: it.remoteUrl,
        referer: it.referer,
        sizeBytes: it.sizeBytes,
      })),
      captionResults,
      captionStyle,
      customCaptionFocus,
      dirPathInput,
      scannedDirRoot,
      dirRecursive,
      writeSidecars,
      savedAt: Date.now(),
    });
    if (!snap) return;
    saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.assistantSession, snap, 220, 800);
  }, [
    subMode,
    chatInput,
    chatMessages,
    captionSourceMode,
    selectedCaptionItems,
    previewUrlById,
    captionResults,
    captionStyle,
    customCaptionFocus,
    dirPathInput,
    scannedDirRoot,
    dirRecursive,
    writeSidecars,
  ]);

  // Accept scraped gallery handoff into Auto-Captioner
  useEffect(() => {
    if (!seededScrapedImages || seededScrapedImages.length === 0) return;
    userTouchedSessionRef.current = true;
    const mapped: LocalCaptionInputItem[] = seededScrapedImages.slice(0, 100).map((img, idx) => ({
      id: `seed_${idx + 1}_${img.id}`,
      filename: img.filename || `scraped_${idx + 1}.jpg`,
      relativePath: img.filename || `scraped_${idx + 1}.jpg`,
      previewUrl: resolveSeededPreviewUrl(img.fullUrl, seededSourceUrl || ''),
      remoteUrl: img.fullUrl,
      referer: seededSourceUrl,
      sizeBytes: 0,
    }));
    setSelectedCaptionItems(mapped);
    setCaptionResults([]);
    setCaptionError(null);
    setCaptionSourceMode('select');
    setSubMode('caption');
    const urls: Record<string, string> = {};
    mapped.forEach((m) => {
      urls[m.id] = m.previewUrl;
    });
    setPreviewUrlById(urls);
    onNotify?.(`Loaded ${mapped.length} gallery images into Gemma 4 Auto-Captioner.`);
    onClearSeededRef.current?.();
  }, [seededScrapedImages, seededSourceUrl, onNotify]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, streamingAssistantText]);

  const handleWarmModel = async () => {
    setIsWarming(true);
    setChatError(null);
    setCaptionError(null);
    try {
      const resp = await fetch('/api/ai/gemma/status', { method: 'POST' });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to warm local Gemma 4 runtime.');
      }
      setRuntimeStatus({
        status: data.status || 'ready',
        modelName: data.modelName || 'Gemma 4 E2B (Open-Source Local)',
      });
      onNotify?.('Local Gemma 4 E2B multimodal engine is loaded and ready.');
    } catch (err: any) {
      const msg = err?.message || 'Unable to warm Gemma 4 runtime.';
      setChatError(msg);
      setCaptionError(msg);
    } finally {
      setIsWarming(false);
    }
  };

  // --- Chat Attachment Helpers ---
  const addChatFiles = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArray.length === 0) return;

    const remainingSlots = Math.max(0, 6 - chatAttachments.length);
    const chosen = fileArray.slice(0, remainingSlots);
    const encoded: GemmaImageAttachment[] = [];

    for (let i = 0; i < chosen.length; i++) {
      const f = chosen[i];
      try {
        const dataUrl = await encodeUrlOrFileToCompactJpeg(f, 640);
        encoded.push({
          id: `att_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          filename: f.name,
          dataUrl,
        });
      } catch {
        // skip unreadable file
      }
    }

    if (encoded.length > 0) {
      setChatAttachments((prev) => [...prev, ...encoded].slice(0, 6));
      setChatError(null);
    }
  };

  const handleAttachSamplePairToChat = async () => {
    try {
      const samples = ['random_001.jpg', 'random_002.jpg'];
      const loaded: GemmaImageAttachment[] = [];
      for (let i = 0; i < samples.length; i++) {
        const name = samples[i];
        const dataUrl = await encodeUrlOrFileToCompactJpeg(`/samples/humans/${name}`, 640);
        loaded.push({
          id: `sample_chat_${Date.now()}_${i}`,
          filename: name,
          dataUrl,
        });
      }
      setChatAttachments((prev) => [...prev, ...loaded].slice(0, 6));
      if (!chatInput.trim()) {
        setChatInput('Describe both attached photos and compare what the people are wearing.');
      }
    } catch (err: any) {
      setChatError(err?.message || 'Could not load sample images.');
    }
  };

  const lastGeneratedImage = useMemo(() => {
    for (let i = chatMessages.length - 1; i >= 0; i--) {
      const list = chatMessages[i].generatedImages;
      if (!list) continue;
      for (let j = list.length - 1; j >= 0; j--) {
        if (list[j].status === 'done' && list[j].dataUrl) return list[j];
      }
    }
    return null;
  }, [chatMessages]);

  const updateGeneratedImageOnTurn = useCallback(
    (turnId: string, itemId: string, patch: Partial<ChatGeneratedImageItem>) => {
      setChatMessages((prev) =>
        prev.map((m) => {
          if (m.id !== turnId) return m;
          const existing = m.generatedImages || [];
          const found = existing.some((it) => it.id === itemId);
          const next = found
            ? existing.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
            : [...existing, patch as ChatGeneratedImageItem];
          return { ...m, generatedImages: next };
        })
      );
    },
    []
  );

  const runStudioComfyImage = useCallback(
    (turnId: string, itemId: string, command: ChatImageCommand, referenceDataUrl?: string) => {
      void startComfyGeneration({
        itemId,
        command,
        referenceDataUrl,
        onUpdate: (patch) => updateGeneratedImageOnTurn(turnId, itemId, patch),
      });
    },
    [startComfyGeneration, updateGeneratedImageOnTurn]
  );

  const handleSendChat = async (overridePrompt?: string) => {
    const promptText = (overridePrompt ?? chatInput).trim();
    if (isChatStreaming || (!promptText && chatAttachments.length === 0)) return;

    const outgoingImages = [...chatAttachments];
    const userTurn: GemmaDisplayChatTurn = {
      id: `g-u-${Date.now()}`,
      role: 'user',
      text:
        promptText ||
        (outgoingImages.length === 1
          ? 'Describe this image.'
          : `Describe and compare these ${outgoingImages.length} images.`),
      images: outgoingImages.length > 0 ? outgoingImages : undefined,
    };

    const llmHistory: GemmaChatTurn[] = chatMessages.map(({ role, text, images }) => ({
      role,
      text,
      ...(images ? { images } : {}),
    }));

    const nextHistory = [...chatMessages, userTurn];
    setChatMessages(nextHistory);
    if (overridePrompt === undefined) setChatInput('');
    setChatAttachments([]);
    setChatError(null);
    setStreamingAssistantText('');

    const slashCmd = stripSlashImagePrefix(userTurn.text);
    const imageCmd =
      slashCmd.matched || imageModeEnabled
        ? parseChatImageCommand(userTurn.text, {
            forceImageMode: imageModeEnabled,
            hasAttachment: outgoingImages.length > 0,
            hasPreviousGeneratedImage: Boolean(lastGeneratedImage),
            lastGeneratedPrompt: lastGeneratedImage?.rawPrompt || lastGeneratedImage?.prompt,
            lastGeneratedAspectRatio: lastGeneratedImage?.aspectRatio,
            defaultAspectRatio: comfyAspectRatio,
          })
        : parseChatImageCommand(userTurn.text, {
            forceImageMode: false,
            hasAttachment: outgoingImages.length > 0,
            hasPreviousGeneratedImage: Boolean(lastGeneratedImage),
            lastGeneratedPrompt: lastGeneratedImage?.rawPrompt || lastGeneratedImage?.prompt,
            lastGeneratedAspectRatio: lastGeneratedImage?.aspectRatio,
            defaultAspectRatio: comfyAspectRatio,
          });

    if (imageCmd) {
      const turnId = `g-a-${Date.now()}`;
      const itemId = `studio-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const refDataUrl =
        imageCmd.useReference === 'attachment'
          ? outgoingImages[0]?.dataUrl
          : imageCmd.useReference === 'last-generated'
            ? lastGeneratedImage?.dataUrl
            : undefined;
      const leadText =
        imageCmd.kind === 'edit'
          ? `Editing via **ComfyUI** (${imageCmd.aspectRatio}) — *${imageCmd.prompt.slice(0, 120)}${imageCmd.prompt.length > 120 ? '…' : ''}*`
          : imageCmd.kind === 'regenerate'
            ? `Generating a new variation via **ComfyUI** (${imageCmd.aspectRatio}):`
            : `Generating via **ComfyUI** (${imageCmd.aspectRatio}) — *${imageCmd.prompt.slice(0, 120)}${imageCmd.prompt.length > 120 ? '…' : ''}*`;

      setChatMessages((prev) => [
        ...prev,
        {
          id: turnId,
          role: 'assistant',
          text: leadText,
          generatedImages: [],
        },
      ]);
      runStudioComfyImage(turnId, itemId, imageCmd, refDataUrl);
      return;
    }

    setChatStatusText(
      llmSettings.provider === 'builtin'
        ? 'Starting Gemma 4 E2B...'
        : `Connecting to ${getActiveEngineDisplayName(llmSettings)}...`
    );
    setIsChatStreaming(true);

    const controller = new AbortController();
    chatAbortRef.current = controller;

    let assembledReply = '';

    try {
      if (isOnlineLlmProvider(llmSettings.provider)) {
        const resp = await fetch('/api/ai/gemini/vision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'chat',
            model: llmSettings.model,
            history: llmHistory,
            userText: userTurn.text,
            userImages: outgoingImages,
            systemPrompt: llmSettings.systemPrompt,
          }),
          signal: controller.signal,
        });

        if (!resp.ok) {
          const errPayload = await resp.json().catch(() => ({}));
          throw new Error(errPayload.error || `HTTP ${resp.status}`);
        }

        await consumeNdjsonStream(resp, (ev) => {
          if (ev.type === 'status' && typeof ev.message === 'string') {
            setChatStatusText(ev.message);
          } else if (ev.type === 'delta' && typeof ev.text === 'string') {
            setChatStatusText('');
            assembledReply += ev.text;
            setStreamingAssistantText(assembledReply);
          } else if (ev.type === 'done') {
            const finalReply =
              typeof ev.reply === 'string' && ev.reply.trim() ? ev.reply : assembledReply;
            assembledReply = finalReply;
          } else if (ev.type === 'error') {
            throw new Error(ev.error || 'Online Gemini Vision request failed');
          }
        });
      } else if (usesCustomEndpointLlm(llmSettings.provider)) {
        const result = await runCustomLlmChatTurn(llmSettings, {
          history: llmHistory,
          userText: userTurn.text,
          userImages: outgoingImages,
          signal: controller.signal,
          onDelta: (delta) => {
            setChatStatusText('');
            assembledReply += delta;
            setStreamingAssistantText(assembledReply);
          },
        });
        if (result.reply.trim()) {
          assembledReply = result.reply;
        }
      } else {
        const resp = await fetch('/api/ai/gemma/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            history: llmHistory,
            userText: userTurn.text,
            userImages: outgoingImages,
          }),
          signal: controller.signal,
        });

        if (!resp.ok) {
          const errPayload = await resp.json().catch(() => ({}));
          throw new Error(errPayload.error || `HTTP ${resp.status}`);
        }

        await consumeNdjsonStream(resp, (ev) => {
          if (ev.type === 'status' && typeof ev.message === 'string') {
            setChatStatusText(ev.message);
          } else if (ev.type === 'delta' && typeof ev.text === 'string') {
            setChatStatusText('');
            assembledReply += ev.text;
            setStreamingAssistantText(assembledReply);
          } else if (ev.type === 'done') {
            const finalReply =
              typeof ev.reply === 'string' && ev.reply.trim() ? ev.reply : assembledReply;
            assembledReply = finalReply;
          } else if (ev.type === 'error') {
            throw new Error(ev.error || 'Chat generation failed');
          }
        });
      }

      if (assembledReply.trim()) {
        const parsedPlan = extractAssistantTaskPlanFromText(assembledReply.trim());
        const turnId = `g-a-${Date.now()}`;
        const genActs = parsedPlan.actions.filter((a) => a.type === 'generate_image');
        setChatMessages((prev) => [
          ...prev,
          {
            id: turnId,
            role: 'assistant',
            text: parsedPlan.cleanText || assembledReply.trim(),
            ...(genActs.length > 0 ? { generatedImages: [] } : {}),
          },
        ]);
        for (const genAct of genActs) {
          if (genAct.type !== 'generate_image') continue;
          const itemId = `studio-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const useRef = genAct.mode === 'img2img' && Boolean(outgoingImages[0]?.dataUrl);
          runStudioComfyImage(
            turnId,
            itemId,
            {
              kind: useRef ? 'edit' : 'generate',
              prompt: genAct.prompt,
              negativePrompt: genAct.negativePrompt,
              aspectRatio: genAct.aspectRatio || comfyAspectRatio,
              styleIds: genAct.styleIds || [],
              intensity: genAct.intensity || 'balanced',
              mode: useRef ? 'img2img' : 'txt2img',
              useReference: useRef ? 'attachment' : 'none',
              followUp: genAct.followUp || 'stay',
            },
            useRef ? outgoingImages[0]?.dataUrl : undefined
          );
        }
      }
      if (llmSettings.provider === 'builtin') {
        refreshRuntimeStatus();
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        if (assembledReply.trim()) {
          setChatMessages((prev) => [
            ...prev,
            { role: 'assistant', text: `${assembledReply.trim()} [stopped]` },
          ]);
        }
      } else {
        setChatError(err?.message || 'Failed to generate reply.');
      }
    } finally {
      chatAbortRef.current = null;
      setIsChatStreaming(false);
      setStreamingAssistantText('');
      setChatStatusText('');
    }
  };

  // --- Batch Auto-Captioner Helpers ---
  const addCaptionFiles = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArray.length === 0) return;

    const newItems: LocalCaptionInputItem[] = [];
    const previewPatch: Record<string, string> = {};
    const uploadEntries: Array<{ id: string; file: Blob; filename: string; relativePath: string }> = [];

    for (let i = 0; i < Math.min(120, fileArray.length); i++) {
      const f = fileArray[i];
      const objectUrl = URL.createObjectURL(f);
      revokableUrlsRef.current.push(objectUrl);
      const id = `cap_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
      let dataUrl = '';
      try {
        dataUrl = await encodeUrlOrFileToCompactJpeg(f, 640);
      } catch {
        continue;
      }
      const relativePath = (f as any).webkitRelativePath || f.name;
      newItems.push({
        id,
        filename: f.name,
        relativePath,
        previewUrl: objectUrl,
        objectUrlToRevoke: objectUrl,
        dataUrl,
        sizeBytes: f.size,
      });
      previewPatch[id] = objectUrl;
      uploadEntries.push({ id, file: f, filename: f.name, relativePath });
    }

    if (newItems.length > 0) {
      userTouchedSessionRef.current = true;
      setSelectedCaptionItems((prev) => [...prev, ...newItems].slice(0, 120));
      setPreviewUrlById((prev) => ({ ...prev, ...previewPatch }));
      setCaptionError(null);

      void uploadStudioAssetsToSqlite('classifier', uploadEntries, false).then((saved) => {
        if (!saved || saved.length === 0) return;
        const urlMap = new Map(saved.map((entry) => [entry.id, entry.url]));
        setSelectedCaptionItems((prev) =>
          prev.map((it) => {
            const durable = urlMap.get(it.id);
            return durable ? { ...it, previewUrl: durable } : it;
          })
        );
        setPreviewUrlById((prev) => {
          const next = { ...prev };
          for (const [id, durable] of urlMap.entries()) {
            next[id] = durable;
          }
          return next;
        });
      });
    }
  };

  const handleLoadSampleBatchForCaption = async () => {
    setCaptionError(null);
    const items: LocalCaptionInputItem[] = [];
    const previews: Record<string, string> = {};
    for (let i = 0; i < SAMPLE_HUMAN_FILES.length; i++) {
      const filename = SAMPLE_HUMAN_FILES[i];
      const url = `/samples/humans/${filename}`;
      try {
        const dataUrl = await encodeUrlOrFileToCompactJpeg(url, 640);
        const id = `sample_cap_${i + 1}`;
        items.push({
          id,
          filename,
          relativePath: filename,
          previewUrl: url,
          dataUrl,
          sizeBytes: 0,
        });
        previews[id] = url;
      } catch {
        // skip
      }
    }
    setSelectedCaptionItems(items);
    setPreviewUrlById(previews);
    setCaptionResults([]);
    setCaptionSourceMode('select');
    onNotify?.(`Loaded ${items.length} sample portraits ready for auto-captioning.`);
  };

  const handleRunSelectedCaptions = async () => {
    if (selectedCaptionItems.length === 0 || isCaptioning) return;
    setIsCaptioning(true);
    setCaptionError(null);
    setCaptionResults([]);
    setCaptionProgress({
      done: 0,
      total: selectedCaptionItems.length,
      label:
        llmSettings.provider === 'builtin'
          ? 'Initializing local Gemma 4 E2B...'
          : `Connecting to ${getActiveEngineDisplayName(llmSettings)}...`,
    });

    const controller = new AbortController();
    captionAbortRef.current = controller;

    try {
      if (isOnlineLlmProvider(llmSettings.provider)) {
        const preparedImages = await Promise.all(
          selectedCaptionItems.map(async (item) => {
            let dataUrl = item.dataUrl || '';
            if (!dataUrl && (!item.remoteUrl || !item.remoteUrl.startsWith('http'))) {
              try {
                dataUrl = await ensureImageDataUrlInBrowser(item.previewUrl, 768);
              } catch {
                dataUrl = '';
              }
            }
            return {
              id: item.id,
              filename: item.filename,
              relativePath: item.relativePath,
              dataUrl: dataUrl || undefined,
              remoteUrl: item.remoteUrl,
              referer: item.referer,
            };
          })
        );

        const resp = await fetch('/api/ai/gemini/vision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'caption',
            model: llmSettings.model,
            images: preparedImages,
            style: captionStyle,
            customPrompt: customCaptionFocus.trim(),
          }),
          signal: controller.signal,
        });

        if (!resp.ok) {
          const errPayload = await resp.json().catch(() => ({}));
          throw new Error(errPayload.error || `HTTP ${resp.status}`);
        }

        await consumeNdjsonStream(resp, (ev) => {
          if (ev.type === 'status' && typeof ev.message === 'string') {
            setCaptionProgress((prev) => ({ ...prev, label: ev.message }));
          } else if (ev.type === 'progress') {
            setCaptionProgress({
              done: Math.max(0, (ev.current || 1) - 1),
              total: ev.total || selectedCaptionItems.length,
              label: `Captioning ${ev.filename || ''} (${ev.current}/${ev.total})...`,
            });
          } else if (ev.type === 'item' && ev.result) {
            setCaptionResults((prev) => [...prev, ev.result as CaptionedImageResult]);
            setCaptionProgress((prev) => ({
              ...prev,
              done: prev.done + 1,
            }));
          } else if (ev.type === 'done') {
            onNotify?.(
              `Auto-captioned ${(ev.results || []).filter((r: any) => !r.error).length} image(s) with ${getActiveEngineDisplayName(llmSettings)}.`
            );
          } else if (ev.type === 'error') {
            throw new Error(ev.error || 'Online auto-captioning failed');
          }
        });
        return;
      }

      if (usesCustomEndpointLlm(llmSettings.provider)) {
        const completedResults: CaptionedImageResult[] = [];
        for (let i = 0; i < selectedCaptionItems.length; i++) {
          if (controller.signal.aborted) break;
          const item = selectedCaptionItems[i];
          setCaptionProgress({
            done: i,
            total: selectedCaptionItems.length,
            label: `Captioning ${item.filename} (${i + 1}/${selectedCaptionItems.length})...`,
          });

          let dataUrl = item.dataUrl || '';
          if (!dataUrl) {
            try {
              dataUrl = await ensureImageDataUrlInBrowser(
                item.remoteUrl || item.previewUrl,
                512
              );
            } catch (imgErr: any) {
              const errRes: CaptionedImageResult = {
                id: item.id,
                filename: item.filename,
                relativePath: item.relativePath,
                style: captionStyle,
                caption: '',
                detailedDescription: '',
                subjects: [],
                tags: [],
                setting: '',
                durationMs: 0,
                error: imgErr?.message || 'Unable to decode image for vision model',
              };
              completedResults.push(errRes);
              setCaptionResults([...completedResults]);
              continue;
            }
          }

          const captioned = await captionSingleImageWithCustomLlm(llmSettings, {
            id: item.id,
            filename: item.filename,
            relativePath: item.relativePath,
            dataUrl,
            style: captionStyle,
            customPrompt: customCaptionFocus.trim() || undefined,
            signal: controller.signal,
          });
          completedResults.push(captioned);
          setCaptionResults([...completedResults]);
          setCaptionProgress({
            done: i + 1,
            total: selectedCaptionItems.length,
            label: `Captioned ${i + 1}/${selectedCaptionItems.length}`,
          });
        }
        const okCount = completedResults.filter((r) => !r.error).length;
        onNotify?.(
          `Auto-captioned ${okCount} image(s) with ${getActiveEngineDisplayName(llmSettings)}.`
        );
        return;
      }

      const resp = await fetch('/api/ai/gemma/caption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: selectedCaptionItems.map((item) => ({
            id: item.id,
            filename: item.filename,
            relativePath: item.relativePath,
            dataUrl: item.dataUrl,
            remoteUrl: item.remoteUrl,
            referer: item.referer,
          })),
          style: captionStyle,
          customPrompt: customCaptionFocus.trim(),
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errPayload = await resp.json().catch(() => ({}));
        throw new Error(errPayload.error || `HTTP ${resp.status}`);
      }

      await consumeNdjsonStream(resp, (ev) => {
        if (ev.type === 'status' && typeof ev.message === 'string') {
          setCaptionProgress((prev) => ({ ...prev, label: ev.message }));
        } else if (ev.type === 'progress') {
          setCaptionProgress({
            done: Math.max(0, (ev.current || 1) - 1),
            total: ev.total || selectedCaptionItems.length,
            label: `Captioning ${ev.filename || ''} (${ev.current}/${ev.total})...`,
          });
        } else if (ev.type === 'item' && ev.result) {
          setCaptionResults((prev) => [...prev, ev.result as CaptionedImageResult]);
          setCaptionProgress((prev) => ({
            ...prev,
            done: prev.done + 1,
          }));
        } else if (ev.type === 'done') {
          onNotify?.(
            `Auto-captioned ${(ev.results || []).filter((r: any) => !r.error).length} image(s) with Gemma 4.`
          );
        } else if (ev.type === 'error') {
          throw new Error(ev.error || 'Auto-captioning failed');
        }
      });

      refreshRuntimeStatus();
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setCaptionError(err?.message || 'Batch auto-captioning failed.');
      }
    } finally {
      captionAbortRef.current = null;
      setIsCaptioning(false);
    }
  };

  const handleRunDirectoryCaptions = async () => {
    const cleanDir = dirPathInput.trim();
    if (!cleanDir || isCaptioning) return;
    setIsCaptioning(true);
    setCaptionError(null);
    setCaptionResults([]);
    setScannedDirRoot('');
    setCaptionProgress({ done: 0, total: 0, label: `Scanning ${cleanDir}...` });

    const controller = new AbortController();
    captionAbortRef.current = controller;

    try {
      if (isOnlineLlmProvider(llmSettings.provider) || usesCustomEndpointLlm(llmSettings.provider)) {
        const scanResp = await fetch('/api/crop-resize/scan-dir', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            directoryPath: cleanDir,
            recursive: dirRecursive,
          }),
          signal: controller.signal,
        });
        const scanData = await scanResp.json().catch(() => ({}));
        if (!scanResp.ok) {
          throw new Error(scanData.error || `HTTP ${scanResp.status} scanning directory`);
        }

        const resolvedRoot = scanData.resolvedRoot || cleanDir;
        const scannedImages: Array<{ relativePath: string; filename: string }> = Array.isArray(
          scanData.images
        )
          ? scanData.images.slice(0, 120)
          : [];
        if (scannedImages.length === 0) {
          throw new Error(`No supported images found inside ${resolvedRoot}.`);
        }

        setScannedDirRoot(resolvedRoot);
        const urlMap: Record<string, string> = {};
        scannedImages.forEach((img, idx) => {
          urlMap[`disk_${idx + 1}`] =
            `/api/crop-resize/local-preview?root=${encodeURIComponent(resolvedRoot)}&file=${encodeURIComponent(img.relativePath)}`;
        });
        setPreviewUrlById(urlMap);

        if (isOnlineLlmProvider(llmSettings.provider)) {
          const completedResults: CaptionedImageResult[] = [];
          const CHUNK_SIZE = 8;
          for (let start = 0; start < scannedImages.length; start += CHUNK_SIZE) {
            if (controller.signal.aborted) break;
            const slice = scannedImages.slice(start, start + CHUNK_SIZE);
            setCaptionProgress({
              done: start,
              total: scannedImages.length,
              label: `Preparing images ${start + 1}-${start + slice.length} of ${scannedImages.length}...`,
            });

            const batchPayload = await Promise.all(
              slice.map(async (img, offset) => {
                const idx = start + offset;
                const id = `disk_${idx + 1}`;
                const dataUrl = await ensureImageDataUrlInBrowser(urlMap[id], 768);
                return {
                  id,
                  filename: img.filename,
                  relativePath: img.relativePath,
                  dataUrl,
                };
              })
            );

            const resp = await fetch('/api/ai/gemini/vision', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'caption',
                model: llmSettings.model,
                images: batchPayload,
                style: captionStyle,
                customPrompt: customCaptionFocus.trim(),
              }),
              signal: controller.signal,
            });

            if (!resp.ok) {
              const errPayload = await resp.json().catch(() => ({}));
              throw new Error(errPayload.error || `HTTP ${resp.status}`);
            }

            await consumeNdjsonStream(resp, (ev) => {
              if (ev.type === 'item' && ev.result) {
                completedResults.push(ev.result as CaptionedImageResult);
                setCaptionResults([...completedResults]);
                setCaptionProgress({
                  done: completedResults.length,
                  total: scannedImages.length,
                  label: `Captioned ${(ev.result as CaptionedImageResult).filename} (${completedResults.length}/${scannedImages.length})...`,
                });
              } else if (ev.type === 'error') {
                throw new Error(ev.error || 'Online directory captioning failed');
              }
            });
          }

          const okCount = completedResults.filter((r) => !r.error).length;
          onNotify?.(
            `Captioned ${okCount} directory images via ${getActiveEngineDisplayName(llmSettings)}.`
          );
          return;
        }

        const completedResults: CaptionedImageResult[] = [];
        for (let i = 0; i < scannedImages.length; i++) {
          if (controller.signal.aborted) break;
          const img = scannedImages[i];
          const id = `disk_${i + 1}`;
          setCaptionProgress({
            done: i,
            total: scannedImages.length,
            label: `Captioning ${img.relativePath} (${i + 1}/${scannedImages.length})...`,
          });

          const dataUrl = await ensureImageDataUrlInBrowser(urlMap[id], 512);
          const captioned = await captionSingleImageWithCustomLlm(llmSettings, {
            id,
            filename: img.filename,
            relativePath: img.relativePath,
            dataUrl,
            style: captionStyle,
            customPrompt: customCaptionFocus.trim() || undefined,
            signal: controller.signal,
          });
          completedResults.push(captioned);
          setCaptionResults([...completedResults]);
          setCaptionProgress({
            done: i + 1,
            total: scannedImages.length,
            label: `Captioned ${i + 1}/${scannedImages.length}`,
          });
        }

        const okCount = completedResults.filter((r) => !r.error).length;
        onNotify?.(
          `Captioned ${okCount} directory images via ${getActiveEngineDisplayName(llmSettings)}.`
        );
        return;
      }

      const resp = await fetch('/api/ai/gemma/disk-caption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceDir: cleanDir,
          recursive: dirRecursive,
          limit: 120,
          style: captionStyle,
          customPrompt: customCaptionFocus.trim(),
          writeSidecars,
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errPayload = await resp.json().catch(() => ({}));
        throw new Error(errPayload.error || `HTTP ${resp.status}`);
      }

      let currentRoot = cleanDir;

      await consumeNdjsonStream(resp, (ev) => {
        if (ev.type === 'scanned') {
          currentRoot = ev.resolvedSourceDir || cleanDir;
          setScannedDirRoot(currentRoot);
          const urlMap: Record<string, string> = {};
          for (const item of ev.images || []) {
            urlMap[item.id] =
              `/api/crop-resize/local-preview?root=${encodeURIComponent(currentRoot)}&file=${encodeURIComponent(item.relativePath)}`;
          }
          setPreviewUrlById(urlMap);
          setCaptionProgress({
            done: 0,
            total: ev.total || 0,
            label: `Found ${ev.total} image(s) in ${currentRoot}. Warming Gemma 4...`,
          });
        } else if (ev.type === 'status' && typeof ev.message === 'string') {
          setCaptionProgress((prev) => ({ ...prev, label: ev.message }));
        } else if (ev.type === 'progress') {
          setCaptionProgress((prev) => ({
            ...prev,
            total: ev.total || prev.total,
            label: `Captioning ${ev.filename || ''} (${ev.current}/${ev.total})...`,
          }));
        } else if (ev.type === 'item' && ev.result) {
          setCaptionResults((prev) => [...prev, ev.result as CaptionedImageResult]);
          setCaptionProgress((prev) => ({
            ...prev,
            done: prev.done + 1,
          }));
        } else if (ev.type === 'done') {
          const okCount = (ev.results || []).filter((r: any) => !r.error).length;
          const sidecarNote =
            ev.sidecarsWritten > 0 ? ` · Wrote ${ev.sidecarsWritten} .txt sidecars` : '';
          onNotify?.(`Captioned ${okCount} directory images${sidecarNote}.`);
        } else if (ev.type === 'error') {
          throw new Error(ev.error || 'Directory captioning failed');
        }
      });

      refreshRuntimeStatus();
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setCaptionError(err?.message || 'Directory auto-captioning failed.');
      }
    } finally {
      captionAbortRef.current = null;
      setIsCaptioning(false);
    }
  };

  const handleCopyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleUpdateResultText = (
    id: string,
    field: 'caption' | 'detailedDescription',
    value: string
  ) => {
    setCaptionResults((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleExportZip = async () => {
    if (captionResults.length === 0 || isExportingZip) return;
    setIsExportingZip(true);
    try {
      const resp = await fetch('/api/ai/gemma/export-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: captionResults,
          style: captionStyle,
          sourceLabel:
            captionSourceMode === 'directory'
              ? scannedDirRoot || dirPathInput
              : `${selectedCaptionItems.length} selected images`,
        }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to package captions ZIP.');
      }
      const blob = await resp.blob();
      triggerBlobDownload(blob, `gemma4_captions_${Date.now()}.zip`);
      onNotify?.('Downloaded captions ZIP (JSON + CSV + Markdown + sidecar .txt files).');
    } catch (err: any) {
      setCaptionError(err?.message || 'ZIP export failed.');
    } finally {
      setIsExportingZip(false);
    }
  };

  const successfulCaptionCount = useMemo(
    () => captionResults.filter((r) => !r.error).length,
    [captionResults]
  );

  const isOnlineProvider = isOnlineLlmProvider(llmSettings.provider);
  const isCustomProvider = llmSettings.provider !== 'builtin';
  const activeEngineLabel = getActiveEngineDisplayName(llmSettings);

  const statusTone = isOnlineProvider
    ? onlineConfigured === false
      ? 'bg-amber-500'
      : 'bg-emerald-500'
    : isCustomProvider
      ? 'bg-emerald-500'
      : runtimeStatus?.status === 'ready'
        ? 'bg-emerald-500'
        : runtimeStatus?.status === 'starting' || isWarming
          ? 'bg-amber-500 animate-pulse'
          : runtimeStatus?.status === 'missing_assets'
            ? 'bg-rose-500'
            : 'bg-zinc-400';

  const statusText = isOnlineProvider
    ? onlineConfigured === false
      ? 'API key needed in Settings > Secrets'
      : 'Online Cloud API · Ready'
    : isCustomProvider
      ? `${llmSettings.baseUrl}`
      : runtimeStatus?.status === 'ready'
        ? 'Ready (Loaded in Memory)'
        : runtimeStatus?.status === 'starting' || isWarming
          ? 'Loading Gemma 4 Model...'
          : runtimeStatus?.status === 'missing_assets'
            ? 'Model Weights Missing'
            : 'Standby (Auto-starts on first prompt)';

  return (
    <div className="space-y-6">
      {/* Top Studio Header & Sub-Mode Switcher */}
      <section className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl p-5 sm:p-6 transition-colors">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span className={`inline-block w-2 h-2 rounded-full ${statusTone}`} />
              {isOnlineProvider && (
                <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              )}
              <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                {isCustomProvider
                  ? activeEngineLabel
                  : runtimeStatus?.modelName || 'Gemma 4 E2B (Open-Source Local)'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-xs">{statusText}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
              AI Chatbot &amp; Auto-Captioner
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-3xl">
              Chat with built-in Gemma 4, Online Gemini Vision, or your own Ollama / OpenAI-compatible LLM URL for multi-image vision, batch captioning, CSV/JSON/Markdown exports, and .txt sidecars.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              role="tablist"
              aria-label="AI Chatbot Studio Mode"
              className="inline-flex p-0.5 bg-[#EEEEEC] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl"
            >
              <button
                type="button"
                role="tab"
                aria-selected={subMode === 'chat'}
                onClick={() => setSubMode('chat')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  subMode === 'chat'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-zinc-200'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Multi-Image Chat</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={subMode === 'caption'}
                onClick={() => setSubMode('caption')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  subMode === 'caption'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-zinc-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Batch Auto-Captioner</span>
              </button>
            </div>

            {!isCustomProvider && runtimeStatus?.status !== 'ready' && (
              <button
                type="button"
                onClick={handleWarmModel}
                disabled={isWarming}
                className="flex items-center gap-1.5 px-3 py-2 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500 text-zinc-800 dark:text-zinc-200 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {isWarming ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                ) : (
                  <Cpu className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                )}
                <span>{isWarming ? 'Warming Model...' : 'Warm Model'}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* LLM Backend / Ollama Local Offline Provider Switcher */}
      <LlmProviderPanel
        settings={llmSettings}
        onChange={handleUpdateLlmSettings}
        onNotify={onNotify}
      />

      {/* ==================== MODE 1: MULTI-IMAGE CHAT ==================== */}
      {subMode === 'chat' && (
        <GemmaChatPanel
          isCustomProvider={isCustomProvider}
          activeEngineLabel={activeEngineLabel}
          chatMessages={chatMessages}
          chatInput={chatInput}
          setChatInput={setChatInput}
          chatAttachments={chatAttachments}
          setChatAttachments={setChatAttachments}
          isChatStreaming={isChatStreaming}
          streamingAssistantText={streamingAssistantText}
          chatStatusText={chatStatusText}
          chatError={chatError}
          isChatDragging={isChatDragging}
          setIsChatDragging={setIsChatDragging}
          chatScrollRef={chatScrollRef}
          chatFileInputRef={chatFileInputRef}
          chatAbortRef={chatAbortRef}
          showComfyPopover={showComfyPopover}
          setShowComfyPopover={setShowComfyPopover}
          comfySettings={comfySettings}
          setComfySettings={setComfySettings}
          comfyAspectRatio={comfyAspectRatio}
          setComfyAspectRatio={setComfyAspectRatio}
          imageModeEnabled={imageModeEnabled}
          setImageModeEnabled={setImageModeEnabled}
          onClearChat={() => {
            userTouchedSessionRef.current = true;
            if (isChatStreaming) chatAbortRef.current?.abort();
            setChatMessages([]);
            setStreamingAssistantText('');
            setChatError(null);
            if (
              selectedCaptionItems.length === 0 &&
              captionResults.length === 0 &&
              !dirPathInput.trim() &&
              !chatInput.trim()
            ) {
              deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.assistantSession]);
            }
          }}
          onAttachSamplePair={handleAttachSamplePairToChat}
          onAddChatFiles={addChatFiles}
          onSendChat={handleSendChat}
          onRunStudioComfyImage={runStudioComfyImage}
          onCancelComfyItem={cancelComfyItem}
          onSwitchToCaptionMode={() => setSubMode('caption')}
        />
      )}

      {subMode === 'caption' && (
        <GemmaCaptionPanel
          activeEngineLabel={activeEngineLabel}
          captionSourceMode={captionSourceMode}
          setCaptionSourceMode={setCaptionSourceMode}
          selectedCaptionItems={selectedCaptionItems}
          captionFileInputRef={captionFileInputRef}
          isCaptionDragging={isCaptionDragging}
          setIsCaptionDragging={setIsCaptionDragging}
          dirPathInput={dirPathInput}
          setDirPathInput={setDirPathInput}
          dirRecursive={dirRecursive}
          setDirRecursive={setDirRecursive}
          writeSidecars={writeSidecars}
          setWriteSidecars={setWriteSidecars}
          captionStyle={captionStyle}
          setCaptionStyle={setCaptionStyle}
          customCaptionFocus={customCaptionFocus}
          setCustomCaptionFocus={setCustomCaptionFocus}
          isCaptioning={isCaptioning}
          captionAbortRef={captionAbortRef}
          captionError={captionError}
          captionProgress={captionProgress}
          captionResults={captionResults}
          successfulCaptionCount={successfulCaptionCount}
          scannedDirRoot={scannedDirRoot}
          previewUrlById={previewUrlById}
          copiedId={copiedId}
          isExportingZip={isExportingZip}
          onAddCaptionFiles={addCaptionFiles}
          onClearCaptionQueue={() => {
            userTouchedSessionRef.current = true;
            setSelectedCaptionItems([]);
            setCaptionResults([]);
            if (chatMessages.length === 0 && !chatInput.trim() && !dirPathInput.trim()) {
              deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.assistantSession]);
            }
          }}
          onLoadSampleBatch={handleLoadSampleBatchForCaption}
          onRunDirectoryCaptions={handleRunDirectoryCaptions}
          onRunSelectedCaptions={handleRunSelectedCaptions}
          onExportZip={handleExportZip}
          onCopyText={handleCopyText}
          onUpdateResultText={handleUpdateResultText}
        />
      )}
    </div>
  );
};
