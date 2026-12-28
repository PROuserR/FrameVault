import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROMPT_SCRIPT_TEMPLATES,
  compilePromptScriptToWorkflow,
  parsePromptScript,
  sanitizeSavedPromptScripts,
} from './promptScriptLogic';
import { buildWorkflowStepRequestParams } from './aiWorkflowPlanner';
import { DEFAULT_IMAGE_GEN_SETTINGS, buildComfyPromptPayload } from './localImageGenConfig';

describe('promptScriptLogic', () => {
  it('splits prompts strictly on one or more empty lines (including CRLF and whitespace lines)', () => {
    const parsed = parsePromptScript(
      [
        'Cyberpunk ramen stall in Tokyo rain',
        'neon reflections on wet asphalt',
        '',
        'Sunlit Scandinavian living room',
        '   ',
        '',
        'Macro dew on emerald fern leaf',
      ].join('\r\n')
    );

    assert.equal(parsed.steps.length, 3);
    assert.equal(parsed.totalImages, 3);
    assert.equal(
      parsed.steps[0].rawPrompt,
      'Cyberpunk ramen stall in Tokyo rain\nneon reflections on wet asphalt'
    );
    assert.equal(parsed.steps[0].lineNumber, 1);
    assert.equal(parsed.steps[1].rawPrompt, 'Sunlit Scandinavian living room');
    assert.equal(parsed.steps[1].lineNumber, 4);
    assert.equal(parsed.steps[2].rawPrompt, 'Macro dew on emerald fern leaf');
    assert.equal(parsed.steps[2].lineNumber, 7);
  });

  it('preserves #, //, @directives, ---, bullets, numbers, and pipe syntax literally without stripping', () => {
    const parsed = parsePromptScript(`# Not a comment
@label Wide City | neon skyline @ratio 16:9 @count 3 @seed 99

// Also not a comment
---

1. Portrait of @maya in red coat | neg: none
- vintage 35mm look`);

    assert.equal(parsed.steps.length, 3);
    assert.equal(
      parsed.steps[0].rawPrompt,
      '# Not a comment\n@label Wide City | neon skyline @ratio 16:9 @count 3 @seed 99'
    );
    assert.equal(parsed.steps[1].rawPrompt, '// Also not a comment\n---');
    assert.equal(
      parsed.steps[2].rawPrompt,
      '1. Portrait of @maya in red coat | neg: none\n- vintage 35mm look'
    );
    // Uses UI default aspect ratio & operation rather than parsing inline text
    assert.equal(parsed.steps[0].aspectRatio, '3:4');
    assert.equal(parsed.steps[0].operation, 'generate');
  });

  it('applies UI prefix, suffix, negative prompt, aspect ratio, and operation cleanly', () => {
    const parsed = parsePromptScript(
      `standing on a misty pier\n\nreading inside a warm cafe`,
      {
        prefix: 'woman in charcoal trench coat',
        suffix: '35mm film grain',
        negativePrompt: 'blurry, watermark',
        aspectRatio: '16:9',
        operation: 'edit',
      }
    );

    assert.equal(parsed.steps.length, 2);
    assert.equal(
      parsed.steps[0].prompt,
      'woman in charcoal trench coat, standing on a misty pier, 35mm film grain'
    );
    assert.equal(parsed.steps[0].negativePrompt, 'blurry, watermark');
    assert.equal(parsed.steps[0].aspectRatio, '16:9');
    assert.equal(parsed.steps[0].operation, 'edit');
  });

  it('ships starter templates without comments or inline directives', () => {
    for (const tpl of PROMPT_SCRIPT_TEMPLATES) {
      assert.doesNotMatch(tpl.script, /(^|\s)(#|\/\/|---|@(label|ratio|count|seed|edit|gen|prefix|suffix|neg))/i);
      const parsed = parsePromptScript(tpl.script);
      assert.ok(parsed.steps.length >= 4, `Template ${tpl.id} should contain >= 4 prompts`);
    }
  });

  it('compiles cleanly for sequential ComfyUI payloads and preserves done outputs on recompile', () => {
    const parsed = parsePromptScript(
      `dramatic portrait #studio @warm\nclose-up lighting\n\nmisty coastal cliff at blue hour`,
      { aspectRatio: '4:3', negativePrompt: 'lowres, bad hands' }
    );
    const compiled = compilePromptScriptToWorkflow(parsed, 'prompt-only');
    assert.equal(compiled.items.length, 2);
    assert.equal(compiled.items[0].aspectRatio, '4:3');

    const comfySettings = {
      ...DEFAULT_IMAGE_GEN_SETTINGS,
      backend: 'comfyui' as const,
      model: 'sd_xl_base_1.0.safetensors',
      comfyPipeline: 'checkpoint' as const,
    };

    const req0 = buildWorkflowStepRequestParams({
      item: compiled.items[0],
      consistencyMode: 'prompt-only',
      settings: comfySettings,
      steps: 24,
      cfgScale: 6.5,
      sampler: 'euler',
      denoisingStrength: 0.7,
      baseSeed: 1000,
    });
    const req1 = buildWorkflowStepRequestParams({
      item: compiled.items[1],
      consistencyMode: 'prompt-only',
      settings: comfySettings,
      steps: 24,
      cfgScale: 6.5,
      sampler: 'euler',
      denoisingStrength: 0.7,
      baseSeed: 1000,
    });

    const p0 = buildComfyPromptPayload({
      params: req0,
      model: comfySettings.model,
      comfyPipeline: 'checkpoint',
    });
    const p1 = buildComfyPromptPayload({
      params: req1,
      model: comfySettings.model,
      comfyPipeline: 'checkpoint',
    });

    assert.equal(p0.resolvedSeed, 1000);
    assert.equal(p1.resolvedSeed, 1001);
    assert.ok(
      JSON.stringify(p0.prompt).includes('dramatic portrait #studio @warm\\nclose-up lighting')
    );
    assert.ok(JSON.stringify(p1.prompt).includes('misty coastal cliff at blue hour'));

    const prevWithDone = compiled.items.map((it, idx) =>
      idx === 0
        ? {
            ...it,
            status: 'done' as const,
            outputArtifact: {
              id: 'art-1',
              dataUrl: 'data:image/png;base64,AA==',
              prompt: it.prompt,
              negativePrompt: it.negativePrompt,
              seed: 1000,
              width: it.width,
              height: it.height,
              steps: 24,
              cfgScale: 6.5,
              sampler: 'euler',
              backend: 'comfyui' as const,
              model: comfySettings.model,
              mode: 'txt2img' as const,
              durationMs: 1200,
              createdAt: 1,
            },
          }
        : it
    );
    const recompiled = compilePromptScriptToWorkflow(parsed, 'prompt-only', prevWithDone);
    assert.equal(recompiled.items[0].status, 'done');
    assert.equal(recompiled.items[1].status, 'pending');
  });

  it('injects each prompt cleanly into a custom ComfyUI workflow JSON without mutating it', () => {
    const template = JSON.stringify({
      '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'model.safetensors' } },
      '2': { class_type: 'CLIPTextEncode', inputs: { text: 'old pos', clip: ['1', 1] } },
      '3': { class_type: 'CLIPTextEncode', inputs: { text: 'old neg', clip: ['1', 1] } },
      '4': { class_type: 'EmptyLatentImage', inputs: { width: 512, height: 512, batch_size: 1 } },
      '5': {
        class_type: 'KSampler',
        inputs: {
          seed: 1,
          steps: 20,
          cfg: 7,
          sampler_name: 'euler',
          scheduler: 'normal',
          denoise: 1,
          model: ['1', 0],
          positive: ['2', 0],
          negative: ['3', 0],
          latent_image: ['4', 0],
        },
      },
      '6': { class_type: 'SaveImage', inputs: { images: ['5', 0], filename_prefix: 'out' } },
    });

    const parsed = parsePromptScript('first prompt @raw\n\nsecond prompt #tag', {
      aspectRatio: '1:1',
    });
    const compiled = compilePromptScriptToWorkflow(parsed, 'prompt-only');

    const req0 = buildWorkflowStepRequestParams({
      item: compiled.items[0],
      consistencyMode: 'prompt-only',
      settings: { ...DEFAULT_IMAGE_GEN_SETTINGS, backend: 'comfyui', comfyWorkflowTemplate: template },
      steps: 20,
      cfgScale: 7,
      sampler: 'euler',
      denoisingStrength: 0.7,
      baseSeed: -1,
    });
    const req1 = buildWorkflowStepRequestParams({
      item: compiled.items[1],
      consistencyMode: 'prompt-only',
      settings: { ...DEFAULT_IMAGE_GEN_SETTINGS, backend: 'comfyui', comfyWorkflowTemplate: template },
      steps: 20,
      cfgScale: 7,
      sampler: 'euler',
      denoisingStrength: 0.7,
      baseSeed: -1,
    });

    const out0 = buildComfyPromptPayload({
      params: req0,
      model: 'model.safetensors',
      customWorkflowTemplate: template,
      comfyPipeline: 'custom-json',
    });
    const out1 = buildComfyPromptPayload({
      params: req1,
      model: 'model.safetensors',
      customWorkflowTemplate: template,
      comfyPipeline: 'custom-json',
    });

    assert.equal((out0.prompt['2'] as any).inputs.text, 'first prompt @raw');
    assert.equal((out1.prompt['2'] as any).inputs.text, 'second prompt #tag');
    assert.equal(JSON.parse(template)['2'].inputs.text, 'old pos');
  });

  it('caps total prompts at 100 and reports a warning', () => {
    const blocks = Array.from({ length: 105 }, (_, i) => `Prompt number ${i + 1}`).join('\n\n');
    const parsed = parsePromptScript(blocks);
    assert.equal(parsed.totalImages, 100);
    assert.equal(parsed.steps.length, 100);
    assert.equal(parsed.truncatedCount, 5);
    assert.ok(parsed.warnings.length > 0);
  });

  it('sanitizes saved prompt scripts safely', () => {
    const cleaned = sanitizeSavedPromptScripts([
      {
        id: 's1',
        name: 'Demo',
        script: 'one\n\ntwo',
        aspectRatio: '16:9',
        consistencyMode: 'invalid',
      },
      { id: 's1', name: 'Dup', script: 'ignored' },
      { id: '', name: 'No ID', script: 'ignored' },
    ]);
    assert.equal(cleaned.length, 1);
    assert.equal(cleaned[0].aspectRatio, '16:9');
    assert.equal(cleaned[0].consistencyMode, 'prompt-only');
  });
});
