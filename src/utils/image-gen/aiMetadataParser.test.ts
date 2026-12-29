import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import {
  formatMetadataForClipboard,
  parseAiImageMetadata,
} from '@/utils/image-gen/aiMetadataParser';

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  return out;
}

function buildSyntheticPng(opts: {
  width: number;
  height: number;
  chunks: Array<{ kind: 'tEXt' | 'zTXt' | 'iTXt'; key: string; value: string }>;
}): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, opts.width, false);
  ihdrView.setUint32(4, opts.height, false);
  ihdrData[8] = 8;
  ihdrData[9] = 6;

  const builtChunks: Uint8Array[] = [sig, makePngChunk('IHDR', ihdrData)];
  const enc = new TextEncoder();

  for (const ch of opts.chunks) {
    const keyBytes = enc.encode(ch.key);
    const valBytes = enc.encode(ch.value);
    if (ch.kind === 'tEXt') {
      const buf = new Uint8Array(keyBytes.length + 1 + valBytes.length);
      buf.set(keyBytes, 0);
      buf[keyBytes.length] = 0;
      buf.set(valBytes, keyBytes.length + 1);
      builtChunks.push(makePngChunk('tEXt', buf));
    } else if (ch.kind === 'zTXt') {
      const deflated = new Uint8Array(deflateSync(Buffer.from(valBytes)));
      const buf = new Uint8Array(keyBytes.length + 2 + deflated.length);
      buf.set(keyBytes, 0);
      buf[keyBytes.length] = 0;
      buf[keyBytes.length + 1] = 0;
      buf.set(deflated, keyBytes.length + 2);
      builtChunks.push(makePngChunk('zTXt', buf));
    } else {
      const buf = new Uint8Array(keyBytes.length + 5 + valBytes.length);
      buf.set(keyBytes, 0);
      buf[keyBytes.length] = 0;
      buf[keyBytes.length + 1] = 0; // uncompressed
      buf[keyBytes.length + 2] = 0;
      buf[keyBytes.length + 3] = 0; // empty lang
      buf[keyBytes.length + 4] = 0; // empty translated keyword
      buf.set(valBytes, keyBytes.length + 5);
      builtChunks.push(makePngChunk('iTXt', buf));
    }
  }

  builtChunks.push(makePngChunk('IEND', new Uint8Array(0)));
  const totalLen = builtChunks.reduce((acc, b) => acc + b.length, 0);
  const full = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of builtChunks) {
    full.set(part, pos);
    pos += part.length;
  }
  return full;
}

function buildSyntheticJpegWithExifUserComment(commentText: string): Uint8Array {
  const utf16Bytes = new Uint8Array(commentText.length * 2);
  for (let i = 0; i < commentText.length; i++) {
    const code = commentText.charCodeAt(i);
    utf16Bytes[i * 2] = code & 0xff;
    utf16Bytes[i * 2 + 1] = (code >> 8) & 0xff;
  }
  const userCommentPayload = new Uint8Array(8 + utf16Bytes.length);
  userCommentPayload.set(Buffer.from('UNICODE\0', 'ascii'), 0);
  userCommentPayload.set(utf16Bytes, 8);

  // Build tiny Little-Endian TIFF with IFD0 -> ExifIFD(0x8769) -> UserComment(0x9286)
  const ifd0Size = 2 + 12 + 4; // 1 entry
  const exifIfdOffset = 8 + ifd0Size;
  const exifIfdSize = 2 + 12 + 4; // 1 entry
  const commentDataOffset = exifIfdOffset + exifIfdSize;
  const tiff = new Uint8Array(commentDataOffset + userCommentPayload.length);
  const tv = new DataView(tiff.buffer);

  tiff[0] = 0x49; // 'I'
  tiff[1] = 0x49; // 'I'
  tv.setUint16(2, 42, true);
  tv.setUint32(4, 8, true); // IFD0 starts at 8

  // IFD0: 1 entry (0x8769 LONG count=1 pointer=exifIfdOffset)
  tv.setUint16(8, 1, true);
  tv.setUint16(10, 0x8769, true);
  tv.setUint16(12, 4, true);
  tv.setUint32(14, 1, true);
  tv.setUint32(18, exifIfdOffset, true);

  // ExifIFD: 1 entry (0x9286 UNDEFINED count=len pointer=commentDataOffset)
  tv.setUint16(exifIfdOffset, 1, true);
  tv.setUint16(exifIfdOffset + 2, 0x9286, true);
  tv.setUint16(exifIfdOffset + 4, 7, true);
  tv.setUint32(exifIfdOffset + 6, userCommentPayload.length, true);
  tv.setUint32(exifIfdOffset + 10, commentDataOffset, true);

  tiff.set(userCommentPayload, commentDataOffset);

  const app1Header = Buffer.from('Exif\0\0', 'ascii');
  const app1BodyLen = 2 + app1Header.length + tiff.length;

  // JPEG: SOI (FF D8) + APP1 (FF E1) + EOI (FF D9)
  const jpeg = new Uint8Array(2 + 2 + app1BodyLen + 2);
  const jv = new DataView(jpeg.buffer);
  jpeg[0] = 0xff;
  jpeg[1] = 0xd8;
  jpeg[2] = 0xff;
  jpeg[3] = 0xe1;
  jv.setUint16(4, app1BodyLen, false);
  jpeg.set(app1Header, 6);
  jpeg.set(tiff, 6 + app1Header.length);
  jpeg[jpeg.length - 2] = 0xff;
  jpeg[jpeg.length - 1] = 0xd9;
  return jpeg;
}

test('parses AUTOMATIC1111 / Forge PNG tEXt parameters with LoRAs and settings', async () => {
  const paramStr = [
    'editorial fashion portrait, sunlit atrium <lora:film_grain:0.75>',
    'Negative prompt: blurry, deformed, watermark',
    'Steps: 28, Sampler: DPM++ 2M, Schedule type: Karras, CFG scale: 6.5, Seed: 987654321, Size: 896x1200, Model: epicrealismXL_v5, Denoising strength: 0.42, Clip skip: 2',
  ].join('\n');

  const png = buildSyntheticPng({
    width: 896,
    height: 1200,
    chunks: [{ kind: 'tEXt', key: 'parameters', value: paramStr }],
  });

  const parsed = await parseAiImageMetadata(png, 'atelier_portrait.png');
  assert.equal(parsed.hasAiMetadata, true);
  assert.equal(parsed.source, 'a1111');
  assert.equal(parsed.prompt, 'editorial fashion portrait, sunlit atrium <lora:film_grain:0.75>');
  assert.equal(parsed.negativePrompt, 'blurry, deformed, watermark');
  assert.equal(parsed.steps, 28);
  assert.equal(parsed.sampler, 'DPM++ 2M');
  assert.equal(parsed.scheduler, 'Karras');
  assert.equal(parsed.cfgScale, 6.5);
  assert.equal(parsed.seed, 987654321);
  assert.equal(parsed.width, 896);
  assert.equal(parsed.height, 1200);
  assert.equal(parsed.model, 'epicrealismXL_v5');
  assert.equal(parsed.denoisingStrength, 0.42);
  assert.equal(parsed.clipSkip, 2);
  assert.deepEqual(parsed.loras, [{ name: 'film_grain', weight: '0.75' }]);

  const clipboardText = formatMetadataForClipboard(parsed);
  assert.match(clipboardText, /Steps: 28/);
  assert.match(clipboardText, /Seed: 987654321/);
});

test('parses ComfyUI PNG graph nodes resolving FluxGuidance, KSampler, UNETLoader, and LoraLoader', async () => {
  const comfyGraph = {
    '1': { class_type: 'UNETLoader', inputs: { unet_name: 'flux/flux1-dev.safetensors' } },
    '2': {
      class_type: 'LoraLoader',
      inputs: { lora_name: 'editorial/lighting_v2.safetensors', strength_model: 0.85 },
    },
    '3': { class_type: 'CLIPTextEncode', inputs: { text: 'minimalist limestone courtyard, golden hour shadows' } },
    '4': { class_type: 'CLIPTextEncode', inputs: { text: 'oversaturated, harsh neon' } },
    '5': { class_type: 'FluxGuidance', inputs: { conditioning: ['3', 0], guidance: 3.5 } },
    '6': { class_type: 'EmptySD3LatentImage', inputs: { width: 1024, height: 1536, batch_size: 1 } },
    '7': {
      class_type: 'KSampler',
      inputs: {
        seed: 424242,
        steps: 24,
        sampler_name: 'euler',
        scheduler: 'simple',
        denoise: 1,
        positive: ['5', 0],
        negative: ['4', 0],
      },
    },
  };

  const png = buildSyntheticPng({
    width: 1024,
    height: 1536,
    chunks: [
      { kind: 'tEXt', key: 'prompt', value: JSON.stringify(comfyGraph) },
      { kind: 'iTXt', key: 'workflow', value: JSON.stringify({ nodes: [{ id: 1, type: 'KSampler' }] }) },
    ],
  });

  const parsed = await parseAiImageMetadata(png, 'comfy_courtyard.png');
  assert.equal(parsed.hasAiMetadata, true);
  assert.equal(parsed.source, 'comfyui');
  assert.equal(parsed.prompt, 'minimalist limestone courtyard, golden hour shadows');
  assert.equal(parsed.negativePrompt, 'oversaturated, harsh neon');
  assert.equal(parsed.steps, 24);
  assert.equal(parsed.cfgScale, 3.5);
  assert.equal(parsed.sampler, 'euler');
  assert.equal(parsed.scheduler, 'simple');
  assert.equal(parsed.seed, 424242);
  assert.equal(parsed.width, 1024);
  assert.equal(parsed.height, 1536);
  assert.equal(parsed.model, 'flux1-dev.safetensors');
  assert.deepEqual(parsed.loras, [{ name: 'lighting_v2.safetensors', weight: '0.85' }]);
  assert.ok(parsed.comfyPromptJson);
  assert.ok(parsed.comfyWorkflowJson);
});

test('decompresses PNG zTXt NovelAI metadata and parses SwarmUI JSON', async () => {
  const naiPng = buildSyntheticPng({
    width: 832,
    height: 1216,
    chunks: [
      { kind: 'tEXt', key: 'Software', value: 'NovelAI' },
      {
        kind: 'zTXt',
        key: 'Comment',
        value: JSON.stringify({
          prompt: 'masterpiece, watercolor botanical greenhouse',
          uc: 'lowres, bad anatomy',
          steps: 28,
          scale: 5.5,
          seed: 777111,
          sampler: 'k_euler_ancestral',
          width: 832,
          height: 1216,
        }),
      },
    ],
  });

  const parsedNai = await parseAiImageMetadata(naiPng, 'greenhouse.png');
  assert.equal(parsedNai.source, 'novelai');
  assert.equal(parsedNai.prompt, 'masterpiece, watercolor botanical greenhouse');
  assert.equal(parsedNai.negativePrompt, 'lowres, bad anatomy');
  assert.equal(parsedNai.seed, 777111);

  const swarmPng = buildSyntheticPng({
    width: 1024,
    height: 1024,
    chunks: [
      {
        kind: 'tEXt',
        key: 'parameters',
        value: JSON.stringify({
          sui_image_params: {
            prompt: 'brutalist gallery interior',
            negativeprompt: 'noise',
            model: 'flux-schnell',
            steps: 4,
            cfgscale: 1,
            seed: 55,
            width: 1024,
            height: 1024,
            sampler: 'euler',
            scheduler: 'simple',
          },
        }),
      },
    ],
  });

  const parsedSwarm = await parseAiImageMetadata(swarmPng, 'swarm.png');
  assert.equal(parsedSwarm.source, 'swarmui');
  assert.equal(parsedSwarm.model, 'flux-schnell');
  assert.equal(parsedSwarm.steps, 4);
  assert.equal(parsedSwarm.seed, 55);
});

test('parses JPEG EXIF UserComment UNICODE UTF-16LE A1111 parameters', async () => {
  const comment = [
    'moody alpine fog at sunrise, Leica M11',
    'Negative prompt: cartoon, oversaturated',
    'Steps: 20, Sampler: Euler a, CFG scale: 7, Seed: 314159, Size: 1344x768',
  ].join('\n');

  const jpg = buildSyntheticJpegWithExifUserComment(comment);
  const parsed = await parseAiImageMetadata(jpg, 'alpine_fog.jpg');
  assert.equal(parsed.hasAiMetadata, true);
  assert.equal(parsed.source, 'a1111');
  assert.equal(parsed.prompt, 'moody alpine fog at sunrise, Leica M11');
  assert.equal(parsed.negativePrompt, 'cartoon, oversaturated');
  assert.equal(parsed.steps, 20);
  assert.equal(parsed.seed, 314159);
  assert.equal(parsed.width, 1344);
  assert.equal(parsed.height, 768);
});

test('returns clean non-AI fallback when PNG has no prompt or generation chunks', async () => {
  const plainPng = buildSyntheticPng({
    width: 640,
    height: 480,
    chunks: [],
  });
  const parsed = await parseAiImageMetadata(plainPng, 'plain.png');
  assert.equal(parsed.hasAiMetadata, false);
  assert.equal(parsed.source, 'none');
  assert.equal(parsed.width, 640);
  assert.equal(parsed.height, 480);
});
