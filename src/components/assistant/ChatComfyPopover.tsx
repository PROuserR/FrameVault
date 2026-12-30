'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { CheckCircle2, Loader2, RefreshCw, X } from 'lucide-react';
import {
  type DiscoveredImageGenModel,
  type ImageGenEndpointSettings,
} from '@/utils/image-gen/localImageGenConfig';
import { useAiSettingsStore } from '@/stores/useAiSettingsStore';
import { discoverImageGenModels } from '@/utils/image-gen/localImageGenClient';
import {
  CHAT_ASPECT_RATIO_OPTIONS,
  getComfyChatModeLabel,
} from '@/utils/assistant/chatImageGenLogic';
import type { PromptAspectRatio } from '@/utils/image-gen/promptArchitectLogic';

interface ChatComfyPopoverProps {
  settings: ImageGenEndpointSettings;
  aspectRatio: PromptAspectRatio;
  onAspectRatioChange: (ratio: PromptAspectRatio) => void;
  onSettingsChange: (next: ImageGenEndpointSettings) => void;
  onClose: () => void;
}

export const ChatComfyPopover: React.FC<ChatComfyPopoverProps> = ({
  settings,
  aspectRatio,
  onAspectRatioChange,
  onSettingsChange,
  onClose,
}) => {
  const [urlDraft, setUrlDraft] = useState(settings.baseUrl);
  const [isProbing, setIsProbing] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [models, setModels] = useState<DiscoveredImageGenModel[]>([]);
  const [probeOk, setProbeOk] = useState(false);

  const persistComfy = (patch: Partial<ImageGenEndpointSettings>) => {
    const next: ImageGenEndpointSettings = {
      ...settings,
      ...patch,
      backend: 'comfyui',
    };
    const saved = useAiSettingsStore.getState().setImageGenSettings(next);
    onSettingsChange(saved);
  };

  const handleProbe = async () => {
    const cleanUrl = urlDraft.trim().replace(/\/+$/, '');
    if (!cleanUrl) return;
    setIsProbing(true);
    setProbeError(null);
    setProbeOk(false);
    try {
      const target: ImageGenEndpointSettings = {
        ...settings,
        backend: 'comfyui',
        baseUrl: cleanUrl,
      };
      const res = await discoverImageGenModels(target);
      if (!res.ok) {
        setProbeError(res.error || 'Could not reach ComfyUI.');
        return;
      }
      setModels(res.models || []);
      setProbeOk(true);
      const nextModel =
        target.model && (res.models || []).some((m) => m.id === target.model)
          ? target.model
          : res.models?.[0]?.id || target.model;
      persistComfy({ baseUrl: cleanUrl, model: nextModel });
    } catch (err: any) {
      setProbeError(err?.message || 'Could not reach ComfyUI.');
    } finally {
      setIsProbing(false);
    }
  };

  return (
    <div
      data-testid="chat-comfy-popover"
      className="rounded-xl border border-[#E2E2DF] dark:border-white/[0.12] bg-[#F6F6F4] dark:bg-[#16161C] p-3 space-y-2.5 shadow-lg"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-[#111113] dark:text-white leading-tight">
            ComfyUI Image Settings
          </div>
          <div className="text-[10px] font-mono text-[#64646D] dark:text-[#8E909C] truncate">
            {getComfyChatModeLabel(settings)}
          </div>
        </div>
        <button
          type="button"
          aria-label="Close ComfyUI settings"
          onClick={onClose}
          className="p-1 rounded-md text-[#8E909C] hover:text-[#111113] dark:hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Server URL + Test */}
      <div className="flex items-center gap-1.5">
        <input
          type="url"
          aria-label="ComfyUI server URL"
          value={urlDraft}
          onChange={(e) => setUrlDraft(e.target.value)}
          onBlur={() => {
            const clean = urlDraft.trim().replace(/\/+$/, '');
            if (clean && clean !== settings.baseUrl) {
              persistComfy({ baseUrl: clean });
            }
          }}
          placeholder="http://127.0.0.1:8188"
          className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-white dark:bg-[#0D0D10] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-600"
        />
        <button
          type="button"
          disabled={isProbing || !urlDraft.trim()}
          onClick={() => void handleProbe()}
          className="h-8 px-2.5 rounded-lg bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-[10.5px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
        >
          {isProbing ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <RefreshCw className="w-3 h-3" />
          )}
          <span>Connect</span>
        </button>
      </div>

      {probeError && (
        <div className="text-[10.5px] text-red-600 dark:text-red-400 leading-snug">
          {probeError}
        </div>
      )}
      {probeOk && (
        <div className="flex items-center gap-1 text-[10.5px] text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>Connected ({models.length} models found)</span>
        </div>
      )}

      {/* Model selector when loaded */}
      {models.length > 0 && (
        <select
          aria-label="ComfyUI model"
          value={settings.model}
          onChange={(e) => persistComfy({ model: e.target.value })}
          className="w-full h-8 px-2 rounded-lg bg-white dark:bg-[#0D0D10] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[10.5px] text-[#111113] dark:text-white"
        >
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label || m.id}
            </option>
          ))}
        </select>
      )}

      {/* Default Aspect Ratio */}
      <div className="space-y-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64646D] dark:text-[#8E909C]">
          Default Aspect Ratio
        </span>
        <div className="grid grid-cols-5 gap-1">
          {CHAT_ASPECT_RATIO_OPTIONS.map((opt) => {
            const active = aspectRatio === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onAspectRatioChange(opt.value)}
                className={`h-7 rounded-md border font-mono text-[10px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#0D0D10] text-[#52525B] dark:text-slate-300 hover:border-blue-500/45'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-[10px] text-[#64646D] dark:text-[#8E909C] leading-snug">
        Type <span className="font-mono text-[#111113] dark:text-zinc-200">/image prompt</span>, toggle Image mode, or ask naturally. Custom workflow JSON saved in AI Image Gen is reused automatically.
      </p>
    </div>
  );
};
