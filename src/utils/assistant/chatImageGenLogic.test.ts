import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChatImageArtifactPreview,
  buildChatImageRequestParams,
  getComfyChatModeLabel,
  parseChatImageCommand,
  resolveComfyChatSettings,
  stripSlashImagePrefix,
} from './chatImageGenLogic';
import {
  DEFAULT_COMFYUI_BASE_URL,
  DEFAULT_IMAGE_GEN_SETTINGS,
  buildComfyPromptPayload,
} from '@/utils/image-gen/localImageGenConfig';

describe('chatImageGenLogic', () => {
  it('resolves ComfyUI settings safely without leaking incompatible backend URLs', () => {
    const fromA1111 = resolveComfyChatSettings({
      ...DEFAULT_IMAGE_GEN_SETTINGS,
      backend: 'a1111',
      baseUrl: 'http://127.0.0.1:7860',
      model: 'v1-5.safetensors',
    });
    assert.equal(fromA1111.backend, 'comfyui');
    assert.equal(fromA1111.baseUrl, DEFAULT_COMFYUI_BASE_URL);
    assert.equal(fromA1111.model, '');

    const fromComfy = resolveComfyChatSettings({
      ...DEFAULT_IMAGE_GEN_SETTINGS,
      backend: 'comfyui',
      baseUrl: 'http://192.168.1.50:8188/',
      model: 'sd_xl_base_1.0.safetensors',
      comfyWorkflowTemplate: '{"1":{"class_type":"CheckpointLoaderSimple"}}',
    });
    assert.equal(fromComfy.backend, 'comfyui');
    assert.equal(fromComfy.baseUrl, 'http://192.168.1.50:8188');
    assert.equal(fromComfy.model, 'sd_xl_base_1.0.safetensors');
    assert.equal(getComfyChatModeLabel(fromComfy), 'Custom JSON');
  });

  it('parses slash commands, natural-language image gen, edits, and regenerations', () => {
    assert.deepEqual(stripSlashImagePrefix('/image misty mountain cabin'), {
      matched: true,
      body: 'misty mountain cabin',
    });

    const slashCmd = parseChatImageCommand('/img 16:9 neon ramen street in rain', {
      defaultAspectRatio: '1:1',
    });
    assert.ok(slashCmd);
    assert.equal(slashCmd.kind, 'generate');
    assert.equal(slashCmd.aspectRatio, '16:9');
    assert.equal(slashCmd.mode, 'txt2img');

    const nlCmd = parseChatImageCommand(
      'Show me a cinematic wide wallpaper of a glass greenhouse at sunrise and open it in Photo Editor',
      { defaultAspectRatio: '1:1' }
    );
    assert.ok(nlCmd);
    assert.equal(nlCmd.kind, 'generate');
    assert.equal(nlCmd.aspectRatio, '16:9');
    assert.equal(nlCmd.followUp, 'editor');
    assert.ok(nlCmd.styleIds.includes('anamorphic-noir'));

    const editFollowUp = parseChatImageCommand('Make it warmer with golden sunset light', {
      hasPreviousGeneratedImage: true,
      lastGeneratedPrompt: 'glass greenhouse at sunrise',
      lastGeneratedAspectRatio: '16:9',
    });
    assert.ok(editFollowUp);
    assert.equal(editFollowUp.kind, 'edit');
    assert.equal(editFollowUp.useReference, 'last-generated');
    assert.equal(editFollowUp.aspectRatio, '16:9');
    assert.equal(editFollowUp.mode, 'img2img');
    assert.match(editFollowUp.prompt, /glass greenhouse at sunrise/i);
    assert.match(editFollowUp.prompt, /golden sunset light/i);

    const regen = parseChatImageCommand('regenerate in 9:16', {
      hasPreviousGeneratedImage: true,
      lastGeneratedPrompt: 'glass greenhouse at sunrise',
      lastGeneratedAspectRatio: '16:9',
    });
    assert.ok(regen);
    assert.equal(regen.kind, 'regenerate');
    assert.equal(regen.aspectRatio, '9:16');
  });

  it('does not hijack questions, prompt-writing requests, or multi-image workflows', () => {
    assert.equal(parseChatImageCommand('How do I generate an image?', {}), null);
    assert.equal(
      parseChatImageCommand('Write a vivid image prompt for a red cabin', {}),
      null
    );
    assert.equal(
      parseChatImageCommand('Generate 6 photos of ceramic coffee mugs', {}),
      null
    );
  });

  it('treats any message as ComfyUI image generation when forceImageMode is active', () => {
    const cmd = parseChatImageCommand('minimalist brass desk lamp on dark walnut', {
      forceImageMode: true,
      defaultAspectRatio: '3:4',
    });
    assert.ok(cmd);
    assert.equal(cmd.kind, 'generate');
    assert.equal(cmd.aspectRatio, '3:4');
    assert.equal(cmd.mode, 'txt2img');

    const editCmd = parseChatImageCommand('turn this into watercolor', {
      forceImageMode: true,
      hasAttachment: true,
      defaultAspectRatio: '1:1',
    });
    assert.ok(editCmd);
    assert.equal(editCmd.kind, 'edit');
    assert.equal(editCmd.useReference, 'attachment');
    assert.equal(editCmd.mode, 'img2img');
  });

  it('builds valid ComfyUI prompt payloads and handoff artifact previews', () => {
    const comfySettings = resolveComfyChatSettings({
      ...DEFAULT_IMAGE_GEN_SETTINGS,
      backend: 'comfyui',
      model: 'sd_xl_base_1.0.safetensors',
      comfyPipeline: 'checkpoint',
    });
    const cmd = parseChatImageCommand('/image editorial portrait of a watchmaker', {
      defaultAspectRatio: '3:4',
    })!;
    const built = buildChatImageRequestParams(cmd, comfySettings);
    assert.equal(built.width, 896);
    assert.equal(built.height, 1152);
    assert.equal(built.reqParams.mode, 'txt2img');

    const payload = buildComfyPromptPayload({
      params: built.reqParams,
      model: comfySettings.model,
      comfyPipeline: 'checkpoint',
    });
    assert.ok(payload.resolvedSeed > 0);
    assert.ok(JSON.stringify(payload.prompt).includes('watchmaker'));

    const preview = buildChatImageArtifactPreview({
      id: 'chat-img-1',
      prompt: built.composedPrompt,
      rawPrompt: cmd.prompt,
      negativePrompt: built.composedNegative,
      aspectRatio: '3:4',
      width: built.width,
      height: built.height,
      mode: 'txt2img',
      status: 'done',
      progress: 1,
      statusText: '',
      dataUrl: 'data:image/png;base64,AA==',
      seed: payload.resolvedSeed,
      model: comfySettings.model,
      durationMs: 2400,
    });
    assert.ok(preview);
    assert.equal(preview.width, 896);
    assert.equal(preview.height, 1152);
  });
});
