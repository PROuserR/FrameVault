/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Pure client-side binary + text metadata parser for AI-generated images.
 * Supports PNG (tEXt, iTXt, zTXt), JPEG EXIF UserComment/ImageDescription,
 * WebP EXIF chunks, and formats from AUTOMATIC1111/Forge/Fooocus, ComfyUI,
 * SwarmUI, NovelAI, InvokeAI, and generic embedded parameters.
 */

export type AiMetadataSource =
  | 'a1111'
  | 'comfyui'
  | 'swarmui'
  | 'novelai'
  | 'invokeai'
  | 'generic'
  | 'none';

export interface ParsedAiImageMetadata {
  hasAiMetadata: boolean;
  source: AiMetadataSource;
  sourceLabel: string;
  filename: string;
  prompt?: string;
  negativePrompt?: string;
  model?: string;
  steps?: number;
  cfgScale?: number;
  sampler?: string;
  scheduler?: string;
  seed?: number;
  width?: number;
  height?: number;
  denoisingStrength?: number;
  clipSkip?: number;
  loras: Array<{ name: string; weight?: string }>;
  comfyPromptJson?: string;
  comfyWorkflowJson?: string;
  rawText?: string;
  summaryLine: string;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let out = '';
  const end = Math.min(bytes.length, start + len);
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function decodeLatin1(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

async function inflateZlibBytes(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(format);
      const copy = new Uint8Array(compressed.byteLength);
      copy.set(compressed);
      const stream = new Blob([copy.buffer]).stream().pipeThrough(ds);
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch {
      // try next compression wrapper
    }
  }
  return null;
}

export interface PngParsedChunks {
  width?: number;
  height?: number;
  texts: Record<string, string>;
}

export async function parsePngChunksFromBytes(bytes: Uint8Array): Promise<PngParsedChunks | null> {
  if (bytes.length < 8) return null;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const texts: Record<string, string> = {};
  let width: number | undefined;
  let height: number | undefined;
  let offset = 8;

  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const type = readAscii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > bytes.length) break;

    if (type === 'IHDR' && length >= 8) {
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
    } else if (type === 'tEXt' && length > 0) {
      const chunk = bytes.subarray(dataStart, dataEnd);
      const sep = chunk.indexOf(0);
      if (sep > 0) {
        const key = decodeLatin1(chunk.subarray(0, sep));
        const val = decodeUtf8(chunk.subarray(sep + 1));
        texts[key] = val;
      }
    } else if (type === 'zTXt' && length > 2) {
      const chunk = bytes.subarray(dataStart, dataEnd);
      const sep = chunk.indexOf(0);
      if (sep > 0 && sep + 2 <= chunk.length) {
        const key = decodeLatin1(chunk.subarray(0, sep));
        const compressionMethod = chunk[sep + 1];
        if (compressionMethod === 0) {
          const inflated = await inflateZlibBytes(chunk.subarray(sep + 2));
          if (inflated) {
            texts[key] = decodeUtf8(inflated);
          }
        }
      }
    } else if (type === 'iTXt' && length > 4) {
      const chunk = bytes.subarray(dataStart, dataEnd);
      const keyEnd = chunk.indexOf(0);
      if (keyEnd > 0 && keyEnd + 3 <= chunk.length) {
        const key = decodeLatin1(chunk.subarray(0, keyEnd));
        const compFlag = chunk[keyEnd + 1];
        const compMethod = chunk[keyEnd + 2];
        const langEnd = chunk.indexOf(0, keyEnd + 3);
        const transEnd = langEnd >= 0 ? chunk.indexOf(0, langEnd + 1) : -1;
        if (transEnd >= 0) {
          const textBytes = chunk.subarray(transEnd + 1);
          if (compFlag === 1 && compMethod === 0) {
            const inflated = await inflateZlibBytes(textBytes);
            if (inflated) {
              texts[key] = decodeUtf8(inflated);
            }
          } else {
            texts[key] = decodeUtf8(textBytes);
          }
        }
      }
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4; // skip CRC
  }

  return { width, height, texts };
}

function decodeUtf16Bytes(bytes: Uint8Array, littleEndian: boolean): string {
  const len = Math.floor(bytes.length / 2);
  let out = '';
  for (let i = 0; i < len; i++) {
    const lo = bytes[i * 2];
    const hi = bytes[i * 2 + 1];
    const code = littleEndian ? lo | (hi << 8) : (lo << 8) | hi;
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

function decodeExifUserComment(bytes: Uint8Array, tiffLittleEndian: boolean): string {
  if (bytes.length >= 8) {
    const prefix = readAscii(bytes, 0, 8);
    if (prefix.startsWith('UNICODE')) {
      const body = bytes.subarray(8);
      // Heuristic: if every odd byte is 0 and even bytes have ASCII, it's UTF-16LE
      let leNulls = 0;
      let beNulls = 0;
      const sample = Math.min(body.length - (body.length % 2), 64);
      for (let i = 0; i < sample; i += 2) {
        if (body[i] === 0 && body[i + 1] !== 0) beNulls++;
        if (body[i + 1] === 0 && body[i] !== 0) leNulls++;
      }
      const isLe = leNulls === beNulls ? tiffLittleEndian : leNulls > beNulls;
      return decodeUtf16Bytes(body, isLe).trim();
    }
    if (prefix.startsWith('ASCII')) {
      return decodeUtf8(bytes.subarray(8)).replace(/\0+$/g, '').trim();
    }
  }
  return decodeUtf8(bytes).replace(/\0+$/g, '').trim();
}

export interface ExifParsedResult {
  userComment?: string;
  imageDescription?: string;
  software?: string;
}

export function parseTiffExifBytes(tiffBytes: Uint8Array): ExifParsedResult {
  if (tiffBytes.length < 8) return {};
  const byteOrder = readAscii(tiffBytes, 0, 2);
  if (byteOrder !== 'II' && byteOrder !== 'MM') return {};
  const le = byteOrder === 'II';
  const view = new DataView(tiffBytes.buffer, tiffBytes.byteOffset, tiffBytes.byteLength);
  if (view.getUint16(2, le) !== 42) return {};

  const result: ExifParsedResult = {};
  const readIfd = (ifdOffset: number, depth = 0) => {
    if (depth > 3 || ifdOffset <= 0 || ifdOffset + 2 > tiffBytes.length) return;
    const count = view.getUint16(ifdOffset, le);
    for (let i = 0; i < count; i++) {
      const entryOffset = ifdOffset + 2 + i * 12;
      if (entryOffset + 12 > tiffBytes.length) break;
      const tag = view.getUint16(entryOffset, le);
      const type = view.getUint16(entryOffset + 2, le);
      const numValues = view.getUint32(entryOffset + 4, le);
      const typeSize = type === 1 || type === 2 || type === 7 ? 1 : type === 3 ? 2 : type === 4 ? 4 : 1;
      const totalBytes = numValues * typeSize;

      let valueSlice: Uint8Array;
      if (totalBytes <= 4) {
        valueSlice = tiffBytes.subarray(entryOffset + 8, entryOffset + 8 + totalBytes);
      } else {
        const ptr = view.getUint32(entryOffset + 8, le);
        if (ptr + totalBytes > tiffBytes.length) continue;
        valueSlice = tiffBytes.subarray(ptr, ptr + totalBytes);
      }

      if (tag === 0x8769) {
        // ExifIFDPointer
        const subOffset = view.getUint32(entryOffset + 8, le);
        readIfd(subOffset, depth + 1);
      } else if (tag === 0x9286) {
        result.userComment = decodeExifUserComment(valueSlice, le);
      } else if (tag === 0x010e) {
        result.imageDescription = decodeUtf8(valueSlice).replace(/\0+$/g, '').trim();
      } else if (tag === 0x0131) {
        result.software = decodeUtf8(valueSlice).replace(/\0+$/g, '').trim();
      }
    }
  };

  const ifd0Offset = view.getUint32(4, le);
  readIfd(ifd0Offset, 0);
  return result;
}

export interface JpegWebpInspection {
  width?: number;
  height?: number;
  exif: ExifParsedResult;
  xmpDescription?: string;
}

export function parseJpegMetadata(bytes: Uint8Array): JpegWebpInspection | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  let width: number | undefined;
  let height: number | undefined;
  let exif: ExifParsedResult = {};
  let xmpDescription: string | undefined;

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segLen = view.getUint16(offset + 2, false);
    const segStart = offset + 4;
    const segEnd = offset + 2 + segLen;
    if (segLen < 2 || segEnd > bytes.length) break;

    if (marker === 0xe1) {
      if (segLen > 8 && readAscii(bytes, segStart, 6) === 'Exif\0\0') {
        exif = parseTiffExifBytes(bytes.subarray(segStart + 6, segEnd));
      } else if (segLen > 31 && readAscii(bytes, segStart, 29) === 'http://ns.adobe.com/xap/1.0/\0') {
        const xmp = decodeUtf8(bytes.subarray(segStart + 29, segEnd));
        const descMatch = xmp.match(/<dc:description>[\s\S]*?<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/i);
        if (descMatch?.[1]) {
          xmpDescription = descMatch[1]
            .replace(/&quot;/g, '"')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .trim();
        }
      }
    } else if (
      (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) &&
      segEnd - segStart >= 5
    ) {
      height = view.getUint16(segStart + 1, false);
      width = view.getUint16(segStart + 3, false);
    }

    offset = segEnd;
  }

  return { width, height, exif, xmpDescription };
}

export function parseWebpMetadata(bytes: Uint8Array): JpegWebpInspection | null {
  if (bytes.length < 16) return null;
  if (readAscii(bytes, 0, 4) !== 'RIFF' || readAscii(bytes, 8, 4) !== 'WEBP') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let width: number | undefined;
  let height: number | undefined;
  let exif: ExifParsedResult = {};

  while (offset + 8 <= bytes.length) {
    const fourcc = readAscii(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > bytes.length) break;

    if (fourcc === 'EXIF') {
      const exifPayload =
        size > 6 && readAscii(bytes, dataStart, 6) === 'Exif\0\0'
          ? bytes.subarray(dataStart + 6, dataEnd)
          : bytes.subarray(dataStart, dataEnd);
      exif = parseTiffExifBytes(exifPayload);
    } else if (fourcc === 'VP8X' && size >= 10) {
      const wMinus1 =
        bytes[dataStart + 4] | (bytes[dataStart + 5] << 8) | (bytes[dataStart + 6] << 16);
      const hMinus1 =
        bytes[dataStart + 7] | (bytes[dataStart + 8] << 8) | (bytes[dataStart + 9] << 16);
      width = wMinus1 + 1;
      height = hMinus1 + 1;
    }

    offset = dataEnd + (size % 2);
  }

  return { width, height, exif };
}

function extractLorasFromPrompt(prompt: string): Array<{ name: string; weight?: string }> {
  const seen = new Set<string>();
  const results: Array<{ name: string; weight?: string }> = [];
  const regex = /<lora:([^:>]+)(?::([^>]+))?>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(prompt)) !== null) {
    const name = match[1]?.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    results.push({ name, weight: match[2]?.trim() });
  }
  return results;
}

function parseKeyValuePairsLine(line: string): Record<string, string> {
  const map: Record<string, string> = {};
  // Split commas outside quotes or braces
  const parts: string[] = [];
  let cur = '';
  let inQuotes = false;
  let braceDepth = 0;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      cur += ch;
    } else if (!inQuotes && (ch === '{' || ch === '[')) {
      braceDepth++;
      cur += ch;
    } else if (!inQuotes && (ch === '}' || ch === ']')) {
      braceDepth = Math.max(0, braceDepth - 1);
      cur += ch;
    } else if (!inQuotes && braceDepth === 0 && ch === ',') {
      parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());

  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = part.slice(0, colonIdx).trim();
    const value = part.slice(colonIdx + 1).trim().replace(/^"|"$/g, '');
    if (key) map[key] = value;
  }

  return map;
}

export function parseA1111ParametersString(
  rawInput: string,
  filename: string,
  fallbackDims?: { width?: number; height?: number }
): ParsedAiImageMetadata | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  // Check SwarmUI JSON embedded directly inside parameters
  if (raw.startsWith('{') && raw.includes('sui_image_params')) {
    try {
      const parsed = JSON.parse(raw) as {
        sui_image_params?: Record<string, unknown>;
      };
      if (parsed.sui_image_params) {
        const p = parsed.sui_image_params;
        const prompt = typeof p.prompt === 'string' ? p.prompt.trim() : undefined;
        const negativePrompt =
          typeof p.negativeprompt === 'string' ? p.negativeprompt.trim() : undefined;
        const model = typeof p.model === 'string' ? p.model.trim() : undefined;
        const steps = typeof p.steps === 'number' ? p.steps : undefined;
        const cfgScale = typeof p.cfgscale === 'number' ? p.cfgscale : undefined;
        const seed = typeof p.seed === 'number' ? p.seed : undefined;
        const width = typeof p.width === 'number' ? p.width : fallbackDims?.width;
        const height = typeof p.height === 'number' ? p.height : fallbackDims?.height;
        const sampler = typeof p.sampler === 'string' ? p.sampler.trim() : undefined;
        const scheduler = typeof p.scheduler === 'string' ? p.scheduler.trim() : undefined;
        return {
          hasAiMetadata: true,
          source: 'swarmui',
          sourceLabel: 'SwarmUI',
          filename,
          prompt,
          negativePrompt,
          model,
          steps,
          cfgScale,
          sampler,
          scheduler,
          seed,
          width,
          height,
          loras: extractLorasFromPrompt(prompt || ''),
          rawText: raw,
          summaryLine: buildSummaryLine({ width, height, steps, cfgScale, seed, sampler, model }),
        };
      }
    } catch {
      // fall through
    }
  }

  const lines = raw.split(/\r?\n/);
  // Locate the bottom Steps: line
  let paramsLineIdx = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/\bSteps:\s*\d+/i.test(lines[i]) || /\bSampler:\s*/i.test(lines[i]) || /\bSeed:\s*-?\d+/i.test(lines[i])) {
      paramsLineIdx = i;
      break;
    }
  }

  if (paramsLineIdx === -1) return null;

  const headBlock = lines.slice(0, paramsLineIdx).join('\n');
  const paramsBlock = lines.slice(paramsLineIdx).join(', ');
  const kv = parseKeyValuePairsLine(paramsBlock);

  const negMarker = /\bNegative prompt:\s*/i;
  let prompt = '';
  let negativePrompt = '';
  const negMatch = headBlock.match(negMarker);
  if (negMatch && negMatch.index !== undefined) {
    prompt = headBlock.slice(0, negMatch.index).trim();
    negativePrompt = headBlock.slice(negMatch.index + negMatch[0].length).trim();
  } else {
    prompt = headBlock.trim();
  }

  const parseNum = (val?: string): number | undefined => {
    if (!val) return undefined;
    const n = Number(val);
    return Number.isFinite(n) ? n : undefined;
  };

  let width = fallbackDims?.width;
  let height = fallbackDims?.height;
  const sizeStr = kv['Size'] || kv['size'];
  if (sizeStr) {
    const dimMatch = sizeStr.match(/^(\d+)\s*[x×]\s*(\d+)$/i);
    if (dimMatch) {
      width = Number(dimMatch[1]);
      height = Number(dimMatch[2]);
    }
  }

  const steps = parseNum(kv['Steps'] || kv['steps']);
  const cfgScale = parseNum(kv['CFG scale'] || kv['CFG Scale'] || kv['CFG'] || kv['cfg']);
  const seed = parseNum(kv['Seed'] || kv['seed']);
  const sampler = kv['Sampler'] || kv['sampler'] || undefined;
  const scheduler = kv['Schedule type'] || kv['Scheduler'] || kv['scheduler'] || undefined;
  const model = kv['Model'] || kv['model'] || undefined;
  const denoisingStrength = parseNum(kv['Denoising strength'] || kv['Denoising'] || kv['denoise']);
  const clipSkip = parseNum(kv['Clip skip'] || kv['Clip Skip']);

  const version = kv['Version'] || '';
  const sourceLabel = /forge/i.test(version)
    ? 'SD WebUI Forge'
    : /fooocus/i.test(version)
      ? 'Fooocus'
      : 'AUTOMATIC1111 / SD WebUI';

  return {
    hasAiMetadata: true,
    source: 'a1111',
    sourceLabel,
    filename,
    prompt: prompt || undefined,
    negativePrompt: negativePrompt || undefined,
    model,
    steps,
    cfgScale,
    sampler,
    scheduler,
    seed,
    width,
    height,
    denoisingStrength,
    clipSkip,
    loras: extractLorasFromPrompt(prompt),
    rawText: raw,
    summaryLine: buildSummaryLine({ width, height, steps, cfgScale, seed, sampler, model }),
  };
}

type ComfyNodeMap = Record<string, { class_type?: string; inputs?: Record<string, unknown> }>;

function resolveComfyLinkedText(
  graph: ComfyNodeMap,
  ref: unknown,
  visited = new Set<string>()
): string[] {
  if (typeof ref === 'string') {
    return ref.trim() ? [ref.trim()] : [];
  }
  if (!Array.isArray(ref) || ref.length === 0) return [];
  const nodeId = String(ref[0]);
  if (visited.has(nodeId)) return [];
  visited.add(nodeId);

  const node = graph[nodeId];
  if (!node || !node.inputs) return [];
  const inputs = node.inputs;

  // Common prompt text encodings
  for (const key of ['text', 'prompt', 'text_g', 'text_l', 'positive', 'value', 'string']) {
    const val = inputs[key];
    if (typeof val === 'string' && val.trim()) {
      return [val.trim()];
    }
    if (Array.isArray(val)) {
      const nested = resolveComfyLinkedText(graph, val, visited);
      if (nested.length > 0) return nested;
    }
  }

  // Combiners / Guidance wrappers
  const collected: string[] = [];
  for (const key of ['conditioning', 'conditioning_1', 'conditioning_2', 'conditioning_to', 'conditioning_from']) {
    if (inputs[key] !== undefined) {
      collected.push(...resolveComfyLinkedText(graph, inputs[key], visited));
    }
  }
  return collected;
}

function findComfyGuidance(
  graph: ComfyNodeMap,
  ref: unknown,
  visited = new Set<string>()
): number | undefined {
  if (!Array.isArray(ref) || ref.length === 0) return undefined;
  const nodeId = String(ref[0]);
  if (visited.has(nodeId)) return undefined;
  visited.add(nodeId);
  const node = graph[nodeId];
  if (!node || !node.inputs) return undefined;
  if (node.class_type === 'FluxGuidance' && typeof node.inputs.guidance === 'number') {
    return node.inputs.guidance;
  }
  if (node.inputs.conditioning !== undefined) {
    return findComfyGuidance(graph, node.inputs.conditioning, visited);
  }
  return undefined;
}

export function parseComfyUiMetadata(
  promptJsonStr: string | undefined,
  workflowJsonStr: string | undefined,
  filename: string,
  fallbackDims?: { width?: number; height?: number }
): ParsedAiImageMetadata | null {
  let prompt = '';
  let negativePrompt = '';
  let steps: number | undefined;
  let cfgScale: number | undefined;
  let sampler: string | undefined;
  let scheduler: string | undefined;
  let seed: number | undefined;
  let denoisingStrength: number | undefined;
  let width = fallbackDims?.width;
  let height = fallbackDims?.height;
  let model: string | undefined;
  const loras: Array<{ name: string; weight?: string }> = [];

  if (promptJsonStr) {
    try {
      const graph = JSON.parse(promptJsonStr) as ComfyNodeMap;
      const entries = Object.entries(graph);

      // Samplers
      const samplerEntry = entries.find(([, node]) =>
        /KSampler|SamplerCustom/i.test(node?.class_type || '')
      );
      if (samplerEntry?.[1]?.inputs) {
        const inp = samplerEntry[1].inputs;
        if (typeof inp.steps === 'number') steps = inp.steps;
        if (typeof inp.cfg === 'number') cfgScale = inp.cfg;
        if (typeof inp.sampler_name === 'string') sampler = inp.sampler_name;
        if (typeof inp.scheduler === 'string') scheduler = inp.scheduler;
        if (typeof inp.seed === 'number') seed = inp.seed;
        else if (typeof inp.noise_seed === 'number') seed = inp.noise_seed;
        if (typeof inp.denoise === 'number') denoisingStrength = inp.denoise;

        if (inp.positive !== undefined) {
          prompt = resolveComfyLinkedText(graph, inp.positive).join(', ');
          if (cfgScale === undefined) {
            cfgScale = findComfyGuidance(graph, inp.positive);
          }
        }
        if (inp.negative !== undefined) {
          negativePrompt = resolveComfyLinkedText(graph, inp.negative).join(', ');
        }
      }

      // Fallback CLIPTextEncode scanning if no KSampler link was resolved
      if (!prompt) {
        const clipNodes = entries.filter(([, node]) =>
          /CLIPTextEncode|TextEncodeQwen/i.test(node?.class_type || '')
        );
        for (const [, node] of clipNodes) {
          const textVal =
            typeof node.inputs?.text === 'string'
              ? node.inputs.text.trim()
              : typeof node.inputs?.prompt === 'string'
                ? node.inputs.prompt.trim()
                : '';
          if (!textVal) continue;
          if (!prompt) prompt = textVal;
          else if (!negativePrompt) negativePrompt = textVal;
        }
      }

      // Dimensions from Latent nodes
      for (const [, node] of entries) {
        if (/Empty.*LatentImage|LatentUpscale/i.test(node?.class_type || '') && node.inputs) {
          if (typeof node.inputs.width === 'number' && node.inputs.width >= 64) {
            width = node.inputs.width;
          }
          if (typeof node.inputs.height === 'number' && node.inputs.height >= 64) {
            height = node.inputs.height;
          }
        }
      }

      // Model & LoRAs
      for (const [, node] of entries) {
        const ct = node?.class_type || '';
        const inp = node?.inputs || {};
        if (/CheckpointLoader|UNETLoader|UnetLoaderGGUF|DiffusionModelLoader/i.test(ct)) {
          const candidate =
            typeof inp.ckpt_name === 'string'
              ? inp.ckpt_name
              : typeof inp.unet_name === 'string'
                ? inp.unet_name
                : typeof inp.model_name === 'string'
                  ? inp.model_name
                  : undefined;
          if (candidate && !model) {
            model = candidate.split(/[/\\]/).pop() || candidate;
          }
        } else if (/LoraLoader/i.test(ct) && typeof inp.lora_name === 'string') {
          const cleanName = inp.lora_name.split(/[/\\]/).pop() || inp.lora_name;
          const strength =
            typeof inp.strength_model === 'number' ? String(inp.strength_model) : undefined;
          if (!loras.some((l) => l.name === cleanName)) {
            loras.push({ name: cleanName, weight: strength });
          }
        }
      }
    } catch {
      // fall through to workflow check
    }
  }

  // Fallback: inspect UI workflow nodes if prompt graph wasn't present
  if (!prompt && workflowJsonStr) {
    try {
      const wf = JSON.parse(workflowJsonStr) as {
        nodes?: Array<{ type?: string; widgets_values?: unknown[] }>;
      };
      if (Array.isArray(wf.nodes)) {
        for (const node of wf.nodes) {
          if (/CLIPTextEncode/i.test(node.type || '') && Array.isArray(node.widgets_values)) {
            const first = node.widgets_values[0];
            if (typeof first === 'string' && first.trim()) {
              if (!prompt) prompt = first.trim();
              else if (!negativePrompt) negativePrompt = first.trim();
            }
          }
        }
      }
    } catch {
      // ignore invalid workflow JSON
    }
  }

  if (!promptJsonStr && !workflowJsonStr) return null;

  return {
    hasAiMetadata: true,
    source: 'comfyui',
    sourceLabel: 'ComfyUI Workflow',
    filename,
    prompt: prompt || undefined,
    negativePrompt: negativePrompt || undefined,
    model,
    steps,
    cfgScale,
    sampler,
    scheduler,
    seed,
    width,
    height,
    denoisingStrength,
    loras,
    comfyPromptJson: promptJsonStr,
    comfyWorkflowJson: workflowJsonStr,
    rawText: promptJsonStr || workflowJsonStr,
    summaryLine: buildSummaryLine({ width, height, steps, cfgScale, seed, sampler, model }),
  };
}

function parseNovelAiMetadata(
  texts: Record<string, string>,
  filename: string,
  fallbackDims?: { width?: number; height?: number }
): ParsedAiImageMetadata | null {
  if (texts['Software'] !== 'NovelAI' && !texts['Comment']?.includes('"uc"')) {
    return null;
  }
  let commentData: Record<string, unknown> = {};
  if (texts['Comment']) {
    try {
      commentData = JSON.parse(texts['Comment']) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  const prompt =
    (typeof commentData.prompt === 'string' && commentData.prompt.trim()) ||
    texts['Description']?.trim() ||
    undefined;
  const negativePrompt =
    typeof commentData.uc === 'string' ? commentData.uc.trim() : undefined;
  const steps = typeof commentData.steps === 'number' ? commentData.steps : undefined;
  const cfgScale = typeof commentData.scale === 'number' ? commentData.scale : undefined;
  const seed = typeof commentData.seed === 'number' ? commentData.seed : undefined;
  const sampler = typeof commentData.sampler === 'string' ? commentData.sampler : undefined;
  const width =
    typeof commentData.width === 'number' ? commentData.width : fallbackDims?.width;
  const height =
    typeof commentData.height === 'number' ? commentData.height : fallbackDims?.height;

  if (!prompt && steps === undefined && seed === undefined) return null;

  return {
    hasAiMetadata: true,
    source: 'novelai',
    sourceLabel: 'NovelAI',
    filename,
    prompt,
    negativePrompt,
    steps,
    cfgScale,
    sampler,
    seed,
    width,
    height,
    loras: [],
    rawText: texts['Comment'] || texts['Description'],
    summaryLine: buildSummaryLine({ width, height, steps, cfgScale, seed, sampler }),
  };
}

function parseInvokeAiMetadata(
  texts: Record<string, string>,
  filename: string,
  fallbackDims?: { width?: number; height?: number }
): ParsedAiImageMetadata | null {
  const rawJson = texts['invokeai_metadata'] || texts['sd-metadata'];
  if (!rawJson) return null;
  try {
    const data = JSON.parse(rawJson) as Record<string, unknown>;
    const imgObj =
      data.image && typeof data.image === 'object'
        ? (data.image as Record<string, unknown>)
        : data;
    const prompt =
      typeof imgObj.positive_prompt === 'string'
        ? imgObj.positive_prompt.trim()
        : Array.isArray(imgObj.prompt) && typeof (imgObj.prompt[0] as Record<string, unknown>)?.prompt === 'string'
          ? String((imgObj.prompt[0] as Record<string, unknown>).prompt).trim()
          : undefined;
    const negativePrompt =
      typeof imgObj.negative_prompt === 'string' ? imgObj.negative_prompt.trim() : undefined;
    const steps = typeof imgObj.steps === 'number' ? imgObj.steps : undefined;
    const cfgScale = typeof imgObj.cfg_scale === 'number' ? imgObj.cfg_scale : undefined;
    const seed = typeof imgObj.seed === 'number' ? imgObj.seed : undefined;
    const sampler =
      typeof imgObj.scheduler === 'string'
        ? imgObj.scheduler
        : typeof imgObj.sampler === 'string'
          ? imgObj.sampler
          : undefined;
    const modelObj = imgObj.model as Record<string, unknown> | undefined;
    const model =
      typeof modelObj?.model_name === 'string'
        ? modelObj.model_name
        : typeof imgObj.model === 'string'
          ? imgObj.model
          : undefined;
    const width = typeof imgObj.width === 'number' ? imgObj.width : fallbackDims?.width;
    const height = typeof imgObj.height === 'number' ? imgObj.height : fallbackDims?.height;

    return {
      hasAiMetadata: true,
      source: 'invokeai',
      sourceLabel: 'InvokeAI',
      filename,
      prompt,
      negativePrompt,
      model,
      steps,
      cfgScale,
      sampler,
      seed,
      width,
      height,
      loras: [],
      rawText: rawJson,
      summaryLine: buildSummaryLine({ width, height, steps, cfgScale, seed, sampler, model }),
    };
  } catch {
    return null;
  }
}

function buildSummaryLine(opts: {
  width?: number;
  height?: number;
  steps?: number;
  cfgScale?: number;
  seed?: number;
  sampler?: string;
  model?: string;
}): string {
  const parts: string[] = [];
  if (opts.width && opts.height) parts.push(`${opts.width}×${opts.height}`);
  if (opts.steps !== undefined) parts.push(`${opts.steps} steps`);
  if (opts.cfgScale !== undefined) parts.push(`CFG ${opts.cfgScale}`);
  if (opts.sampler) parts.push(opts.sampler);
  if (opts.seed !== undefined) parts.push(`Seed ${opts.seed}`);
  if (opts.model) parts.push(opts.model);
  return parts.join(' · ') || 'Embedded AI parameters';
}

export function formatMetadataForClipboard(meta: ParsedAiImageMetadata): string {
  const lines: string[] = [];
  if (meta.prompt) lines.push(meta.prompt);
  if (meta.negativePrompt) lines.push(`Negative prompt: ${meta.negativePrompt}`);

  const paramParts: string[] = [];
  if (meta.steps !== undefined) paramParts.push(`Steps: ${meta.steps}`);
  if (meta.sampler) paramParts.push(`Sampler: ${meta.sampler}`);
  if (meta.scheduler) paramParts.push(`Schedule type: ${meta.scheduler}`);
  if (meta.cfgScale !== undefined) paramParts.push(`CFG scale: ${meta.cfgScale}`);
  if (meta.seed !== undefined) paramParts.push(`Seed: ${meta.seed}`);
  if (meta.width && meta.height) paramParts.push(`Size: ${meta.width}x${meta.height}`);
  if (meta.model) paramParts.push(`Model: ${meta.model}`);
  if (meta.denoisingStrength !== undefined) {
    paramParts.push(`Denoising strength: ${meta.denoisingStrength}`);
  }
  if (meta.clipSkip !== undefined) paramParts.push(`Clip skip: ${meta.clipSkip}`);

  if (paramParts.length > 0) lines.push(paramParts.join(', '));
  return lines.join('\n') || meta.rawText || '';
}

export async function parseAiImageMetadata(
  bytes: Uint8Array,
  filename = 'image.png'
): Promise<ParsedAiImageMetadata> {
  let width: number | undefined;
  let height: number | undefined;

  const png = await parsePngChunksFromBytes(bytes);
  if (png) {
    width = png.width;
    height = png.height;

    const { texts } = png;
    if (texts['parameters']) {
      const parsedA1111 = parseA1111ParametersString(texts['parameters'], filename, {
        width,
        height,
      });
      if (parsedA1111) return parsedA1111;
    }

    if (texts['prompt'] || texts['workflow']) {
      const parsedComfy = parseComfyUiMetadata(texts['prompt'], texts['workflow'], filename, {
        width,
        height,
      });
      if (parsedComfy) return parsedComfy;
    }

    const invoke = parseInvokeAiMetadata(texts, filename, { width, height });
    if (invoke) return invoke;

    const novelAi = parseNovelAiMetadata(texts, filename, { width, height });
    if (novelAi) return novelAi;

    // Generic fallback text chunks (Description / Comment)
    const fallbackPrompt =
      texts['Description']?.trim() ||
      texts['Comment']?.trim() ||
      texts['UserComment']?.trim();
    if (fallbackPrompt) {
      return {
        hasAiMetadata: true,
        source: 'generic',
        sourceLabel: 'Embedded Text Chunk',
        filename,
        prompt: fallbackPrompt,
        width,
        height,
        loras: extractLorasFromPrompt(fallbackPrompt),
        rawText: JSON.stringify(texts, null, 2),
        summaryLine: buildSummaryLine({ width, height }),
      };
    }
  } else {
    const jpgOrWebp = parseJpegMetadata(bytes) || parseWebpMetadata(bytes);
    if (jpgOrWebp) {
      width = jpgOrWebp.width;
      height = jpgOrWebp.height;
      const candidates = [
        jpgOrWebp.exif.userComment,
        jpgOrWebp.exif.imageDescription,
        jpgOrWebp.xmpDescription,
      ].filter((c): c is string => Boolean(c && c.trim()));

      for (const candidate of candidates) {
        if (candidate.startsWith('{')) {
          const asComfy = parseComfyUiMetadata(candidate, undefined, filename, { width, height });
          if (asComfy && (asComfy.prompt || asComfy.seed !== undefined || asComfy.steps !== undefined)) {
            return asComfy;
          }
        }
        const asA1111 = parseA1111ParametersString(candidate, filename, { width, height });
        if (asA1111) return asA1111;
      }

      if (candidates.length > 0) {
        return {
          hasAiMetadata: true,
          source: 'generic',
          sourceLabel: 'EXIF / XMP Description',
          filename,
          prompt: candidates[0],
          width,
          height,
          loras: extractLorasFromPrompt(candidates[0]),
          rawText: candidates.join('\n\n'),
          summaryLine: buildSummaryLine({ width, height }),
        };
      }
    }
  }

  return {
    hasAiMetadata: false,
    source: 'none',
    sourceLabel: 'No AI Metadata Found',
    filename,
    width,
    height,
    loras: [],
    summaryLine:
      width && height
        ? `${width}×${height} · No prompt or generation metadata embedded`
        : 'No prompt or generation metadata embedded',
  };
}
