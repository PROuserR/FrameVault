/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Custom ComfyUI JSON workflow inspection, UI control injection, error formatting, and localStorage preset persistence.
 */

import type { ImageGenRequestParams } from '@/utils/image-gen/localImageGenConfig';
import {
  COMFY_CAPS_CACHE_KEY,
  DEFAULT_COMFY_AUTO_BIND,
  SAVED_COMFY_WORKFLOWS_KEY,
  type ComfyAutoBindOptions,
  type ComfyBoundNodeRef,
  type ComfyServerCapabilities,
  type ComfyWorkflowAnalysis,
  type SavedComfyWorkflowPreset,
} from './comfyTypesAndPresets';
import {
  matchComfyOption,
  pickBestClipForPipeline,
  pickBestVaeForPipeline,
  resolveComfyModelAndLoader,
  resolveValidComfyOption,
} from './comfyCapabilities';
import {
  buildComfyModelLoaderNode,
  clampDimForPipeline,
} from './comfyGraphBuilder';

function getLinkedNodeId(linkVal: unknown): string | null {
  if (Array.isArray(linkVal) && linkVal.length >= 1) {
    const id = String(linkVal[0] ?? '').trim();
    return id || null;
  }
  return null;
}

const PROMPT_TEXT_FIELDS = ['prompt', 'text', 'text_g', 'text_l', 't5xxl', 'clip_l', 'string'];

function detectPromptField(inputs: Record<string, unknown>): string | null {
  for (const candidate of PROMPT_TEXT_FIELDS) {
    if (typeof inputs[candidate] === 'string') {
      return candidate;
    }
  }
  return null;
}

const PASSTHROUGH_CONDITIONING_FIELDS = [
  'conditioning',
  'conditioning_1',
  'conditioning_to',
  'positive',
];

function traceConditioningTextNodes(
  graph: Record<string, any>,
  startNodeId: string | null,
  visited = new Set<string>()
): string[] {
  if (!startNodeId || visited.has(startNodeId)) return [];
  visited.add(startNodeId);
  const node = graph[startNodeId];
  if (!node || typeof node !== 'object') return [];

  const classType = String(node.class_type || '');
  const inputs = node.inputs && typeof node.inputs === 'object' ? node.inputs : {};

  if (
    /TextEncode|CLIPTextEncode|Prompt|String/i.test(classType) &&
    detectPromptField(inputs) !== null
  ) {
    return [startNodeId];
  }

  const found: string[] = [];
  for (const field of PASSTHROUGH_CONDITIONING_FIELDS) {
    const upstreamId = getLinkedNodeId(inputs[field]);
    if (upstreamId) {
      found.push(...traceConditioningTextNodes(graph, upstreamId, visited));
    }
  }
  return found;
}

function extractApiPromptRoot(parsed: unknown): {
  format: 'api' | 'ui-graph' | 'invalid';
  root?: Record<string, any>;
  wrapperKey?: boolean;
  error?: string;
} {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      format: 'invalid',
      error: 'Workflow JSON must be a JSON object exported via ComfyUI "Save (API Format)".',
    };
  }

  const obj = parsed as Record<string, any>;
  if (Array.isArray(obj.nodes) && Array.isArray(obj.links)) {
    return {
      format: 'ui-graph',
      error:
        'This file is a ComfyUI UI layout workflow (nodes/links). In ComfyUI, enable Dev Mode and click "Save (API Format)" or "Export (API)" so FrameVault can execute and auto-bind it.',
    };
  }

  const hasPromptWrapper =
    'prompt' in obj &&
    typeof obj.prompt === 'object' &&
    obj.prompt !== null &&
    !Array.isArray(obj.prompt);
  const root = hasPromptWrapper ? (obj.prompt as Record<string, any>) : obj;

  const entries = Object.entries(root);
  if (entries.length === 0) {
    return { format: 'invalid', error: 'Workflow JSON object is empty.' };
  }

  const looksLikeApiGraph = entries.some(
    ([, v]) => v && typeof v === 'object' && typeof (v as any).class_type === 'string'
  );
  if (!looksLikeApiGraph) {
    return {
      format: 'invalid',
      error: 'No ComfyUI API nodes with class_type were found in this JSON.',
    };
  }

  return { format: 'api', root, wrapperKey: hasPromptWrapper };
}

export function inspectComfyWorkflow(rawJson: string): ComfyWorkflowAnalysis {
  const trimmed = (rawJson || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      format: 'invalid',
      error: 'Workflow JSON is empty.',
      nodeCount: 0,
      hasPlaceholders: false,
      positiveNodes: [],
      negativeNodes: [],
      loadImageNodes: [],
      samplerNodes: [],
      latentNodes: [],
      modelNodes: [],
      seedNodes: [],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      valid: false,
      format: 'invalid',
      error: 'Invalid JSON syntax.',
      nodeCount: 0,
      hasPlaceholders: false,
      positiveNodes: [],
      negativeNodes: [],
      loadImageNodes: [],
      samplerNodes: [],
      latentNodes: [],
      modelNodes: [],
      seedNodes: [],
    };
  }

  const extracted = extractApiPromptRoot(parsed);
  if (extracted.format !== 'api' || !extracted.root) {
    return {
      valid: false,
      format: extracted.format,
      error: extracted.error,
      nodeCount: 0,
      hasPlaceholders: false,
      positiveNodes: [],
      negativeNodes: [],
      loadImageNodes: [],
      samplerNodes: [],
      latentNodes: [],
      modelNodes: [],
      seedNodes: [],
    };
  }

  const graph = extracted.root;
  const hasPlaceholders = /\{\{\s*[a-zA-Z0-9_]+\s*\}\}/.test(trimmed);

  const positiveIds = new Set<string>();
  const negativeIds = new Set<string>();
  const loadImageNodes: ComfyBoundNodeRef[] = [];
  const samplerNodes: ComfyBoundNodeRef[] = [];
  const latentNodes: ComfyBoundNodeRef[] = [];
  const modelNodes: ComfyBoundNodeRef[] = [];
  const seedNodes: ComfyBoundNodeRef[] = [];

  for (const [nodeId, rawNode] of Object.entries(graph)) {
    if (!rawNode || typeof rawNode !== 'object') continue;
    const classType = String(rawNode.class_type || '');
    const inputs = rawNode.inputs && typeof rawNode.inputs === 'object' ? rawNode.inputs : {};
    const title = typeof rawNode._meta?.title === 'string' ? rawNode._meta.title : undefined;

    if (
      classType === 'KSampler' ||
      classType === 'KSamplerAdvanced' ||
      classType === 'SamplerCustom' ||
      classType === 'SamplerCustomAdvanced' ||
      classType === 'CFGGuider'
    ) {
      if (classType !== 'CFGGuider') {
        samplerNodes.push({ nodeId, classType, field: 'sampler', title });
      }
      if ('seed' in inputs || 'noise_seed' in inputs) {
        seedNodes.push({
          nodeId,
          classType,
          field: 'noise_seed' in inputs ? 'noise_seed' : 'seed',
          title,
        });
      }

      const posId = getLinkedNodeId(inputs.positive);
      const negId = getLinkedNodeId(inputs.negative);
      for (const id of traceConditioningTextNodes(graph, posId)) {
        positiveIds.add(id);
      }
      for (const id of traceConditioningTextNodes(graph, negId)) {
        negativeIds.add(id);
      }
    }

    if (classType === 'RandomNoise' && 'noise_seed' in inputs) {
      seedNodes.push({ nodeId, classType, field: 'noise_seed', title });
    }

    if (classType === 'LoadImage' || classType === 'LoadImageMask') {
      loadImageNodes.push({ nodeId, classType, field: 'image', title });
    }

    if (
      /Empty.*LatentImage/i.test(classType) ||
      classType === 'EmptyLatentImage' ||
      classType === 'EmptySD3LatentImage' ||
      classType === 'EmptyQwenImageLayeredLatentImage'
    ) {
      latentNodes.push({ nodeId, classType, field: 'width/height', title });
    }

    if (classType === 'CheckpointLoaderSimple' && 'ckpt_name' in inputs) {
      modelNodes.push({ nodeId, classType, field: 'ckpt_name', title });
    } else if (
      (classType === 'UNETLoader' || classType === 'UnetLoaderGGUF') &&
      'unet_name' in inputs
    ) {
      modelNodes.push({ nodeId, classType, field: 'unet_name', title });
    } else if (classType === 'DiffusionModelLoader' && 'model_name' in inputs) {
      modelNodes.push({ nodeId, classType, field: 'model_name', title });
    }
  }

  // Fallback heuristic for positive/negative text encoders if not traced from a KSampler
  if (positiveIds.size === 0 && negativeIds.size === 0) {
    for (const [nodeId, rawNode] of Object.entries(graph)) {
      if (!rawNode || typeof rawNode !== 'object') continue;
      const classType = String(rawNode.class_type || '');
      const inputs = rawNode.inputs && typeof rawNode.inputs === 'object' ? rawNode.inputs : {};
      const title = String(rawNode._meta?.title || '').toLowerCase();
      const field = detectPromptField(inputs);
      if (!field) continue;
      if (/TextEncode|CLIPTextEncode|Prompt/i.test(classType)) {
        if (title.includes('neg')) {
          negativeIds.add(nodeId);
        } else {
          positiveIds.add(nodeId);
        }
      }
    }
  }

  const toTextRefs = (ids: Set<string>): ComfyBoundNodeRef[] => {
    const refs: ComfyBoundNodeRef[] = [];
    for (const id of ids) {
      const n = graph[id];
      if (!n || typeof n !== 'object') continue;
      const inputs = n.inputs && typeof n.inputs === 'object' ? n.inputs : {};
      const field = detectPromptField(inputs);
      if (!field) continue;
      refs.push({
        nodeId: id,
        classType: String(n.class_type || ''),
        field,
        title: typeof n._meta?.title === 'string' ? n._meta.title : undefined,
      });
    }
    return refs;
  };

  return {
    valid: true,
    format: 'api',
    nodeCount: Object.keys(graph).length,
    hasPlaceholders,
    positiveNodes: toTextRefs(positiveIds),
    negativeNodes: toTextRefs(negativeIds),
    loadImageNodes,
    samplerNodes,
    latentNodes,
    modelNodes,
    seedNodes,
  };
}

function replaceComfyTokensDeep(
  value: unknown,
  tokens: Record<string, string | number>
): unknown {
  if (typeof value === 'string') {
    const exactMatch = value.match(/^\{\{\s*([a-zA-Z0-9_]+)\s*\}\}$/);
    if (exactMatch && exactMatch[1] in tokens) {
      return tokens[exactMatch[1]];
    }
    return value.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) => {
      if (key in tokens) return String(tokens[key]);
      return full;
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceComfyTokensDeep(item, tokens));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = replaceComfyTokensDeep(v, tokens);
    }
    return out;
  }
  return value;
}

export function injectUiControlsIntoComfyGraph(options: {
  rawJson: string;
  params: ImageGenRequestParams;
  model: string;
  resolvedSeed: number;
  uploadedInitFilename?: string;
  uploadedMaskFilename?: string;
  uploadedExtraFilenames?: string[];
  bindOptions?: Partial<ComfyAutoBindOptions>;
  capabilities?: Partial<ComfyServerCapabilities> | null;
  clientId?: string;
}): {
  prompt: Record<string, unknown>;
  client_id: string;
  resolvedSeed: number;
  analysis: ComfyWorkflowAnalysis;
} {
  const analysis = inspectComfyWorkflow(options.rawJson);
  if (!analysis.valid) {
    throw new Error(analysis.error || 'Custom ComfyUI Workflow JSON is invalid.');
  }

  const parsed = JSON.parse(options.rawJson.trim());
  const extracted = extractApiPromptRoot(parsed);
  if (!extracted.root) {
    throw new Error('Custom ComfyUI Workflow JSON is invalid.');
  }

  const bind: ComfyAutoBindOptions = {
    ...DEFAULT_COMFY_AUTO_BIND,
    ...(options.bindOptions || {}),
  };

  const caps = options.capabilities;
  const width = clampDimForPipeline(options.params.width);
  const height = clampDimForPipeline(options.params.height);
  const steps = Math.max(1, Math.round(options.params.steps || 24));
  const cfg = Number(options.params.cfgScale ?? 7);
  const batchSize = Math.max(1, Math.min(4, Math.round(options.params.batchCount || 1)));
  const rawSampler = options.params.sampler || 'euler';
  const sampler =
    resolveValidComfyOption(rawSampler, caps?.samplers, [(s) => s === 'euler']) || rawSampler;
  const requestedScheduler = options.params.scheduler?.trim();
  const scheduler = requestedScheduler
    ? resolveValidComfyOption(requestedScheduler, caps?.schedulers, [
        (s) => s === 'simple',
        (s) => s === 'normal',
      ]) || requestedScheduler
    : resolveValidComfyOption('simple', caps?.schedulers, [(s) => s === 'normal']) || 'normal';
  const denoise =
    options.params.mode === 'img2img'
      ? Math.max(0.01, Math.min(1, Number(options.params.denoisingStrength ?? 0.65)))
      : 1.0;

  const extraFiles = (options.uploadedExtraFilenames || [])
    .map((f) => String(f || '').trim())
    .filter(Boolean);

  const tokens: Record<string, string | number> = {
    prompt: options.params.prompt,
    negative_prompt: options.params.negativePrompt,
    width,
    height,
    steps,
    cfg,
    seed: options.resolvedSeed,
    batch_size: batchSize,
    sampler,
    scheduler,
    model: options.model.trim(),
    denoise,
    init_image: options.uploadedInitFilename || '',
    mask_image: options.uploadedMaskFilename || '',
    ref_image_2: extraFiles[0] || '',
    ref_image_3: extraFiles[1] || '',
    ref_image_4: extraFiles[2] || '',
  };

  // First run placeholder replacement if the user intentionally wrote {{...}} tokens
  const hydrated = replaceComfyTokensDeep(extracted.root, tokens) as Record<string, any>;

  // Then automatically inject UI controls into standard nodes (skipping if original had explicit placeholders)
  if (!analysis.hasPlaceholders) {
    if (bind.bindPrompts) {
      for (const ref of analysis.positiveNodes) {
        const node = hydrated[ref.nodeId];
        if (!node?.inputs) continue;
        if (ref.classType === 'CLIPTextEncodeFlux') {
          if ('clip_l' in node.inputs) node.inputs.clip_l = options.params.prompt;
          if ('t5xxl' in node.inputs) node.inputs.t5xxl = options.params.prompt;
        } else {
          node.inputs[ref.field] = options.params.prompt;
        }
      }
      for (const ref of analysis.negativeNodes) {
        if (analysis.positiveNodes.some((p) => p.nodeId === ref.nodeId)) continue;
        const node = hydrated[ref.nodeId];
        if (!node?.inputs) continue;
        node.inputs[ref.field] = options.params.negativePrompt;
      }
    }

    if (bind.bindInitImage && options.uploadedInitFilename) {
      const imageSequence = [options.uploadedInitFilename, ...extraFiles];
      analysis.loadImageNodes.forEach((ref, idx) => {
        const node = hydrated[ref.nodeId];
        if (node?.inputs && 'image' in node.inputs) {
          if (ref.classType === 'LoadImageMask' && options.uploadedMaskFilename) {
            node.inputs.image = options.uploadedMaskFilename;
          } else if (
            options.uploadedMaskFilename &&
            /mask/i.test(ref.title || '')
          ) {
            node.inputs.image = options.uploadedMaskFilename;
          } else {
            node.inputs.image =
              extraFiles.length > 0 && analysis.loadImageNodes.length > 1
                ? imageSequence[idx] || options.uploadedInitFilename
                : options.uploadedInitFilename;
          }
        }
      });

      // If user attached extra references while using a single-LoadImage TextEncodeQwenImageEditPlus JSON,
      // synthesize LoadImage nodes for image2/image3 automatically.
      if (extraFiles.length > 0 && analysis.loadImageNodes.length <= 1) {
        const qwenPlusNodes = Object.values(hydrated).filter(
          (n: any) => n && typeof n === 'object' && n.class_type === 'TextEncodeQwenImageEditPlus' && n.inputs
        );
        if (qwenPlusNodes.length > 0) {
          const refNodeIds: string[] = [];
          extraFiles.slice(0, 2).forEach((filename, idx) => {
            const nodeKey = `uip_ref_${idx + 2}`;
            hydrated[nodeKey] = {
              class_type: 'LoadImage',
              inputs: { image: filename },
            };
            refNodeIds.push(nodeKey);
          });
          for (const qn of qwenPlusNodes as Array<{ inputs: Record<string, unknown> }>) {
            if (refNodeIds[0] && !qn.inputs.image2) {
              qn.inputs.image2 = [refNodeIds[0], 0];
            }
            if (refNodeIds[1] && !qn.inputs.image3) {
              qn.inputs.image3 = [refNodeIds[1], 0];
            }
          }
        }
      }
    }

    if (bind.bindSamplerAndSeed) {
      for (const ref of analysis.seedNodes) {
        const node = hydrated[ref.nodeId];
        if (node?.inputs && ref.field in node.inputs) {
          node.inputs[ref.field] = options.resolvedSeed;
        }
      }
      for (const ref of analysis.samplerNodes) {
        const node = hydrated[ref.nodeId];
        if (!node?.inputs) continue;
        if ('steps' in node.inputs) node.inputs.steps = steps;
        if ('cfg' in node.inputs) node.inputs.cfg = cfg;
        if ('sampler_name' in node.inputs && sampler) {
          node.inputs.sampler_name = sampler;
        }
        if ('scheduler' in node.inputs) {
          if (requestedScheduler) {
            node.inputs.scheduler = scheduler;
          } else if (caps?.schedulers?.length) {
            node.inputs.scheduler = resolveValidComfyOption(
              String(node.inputs.scheduler || 'normal'),
              caps.schedulers,
              [(s) => s === 'simple', (s) => s === 'normal']
            );
          }
        }
        if ('denoise' in node.inputs && options.params.mode === 'img2img') {
          node.inputs.denoise = denoise;
        }
      }
    }

    if (bind.bindDimensions) {
      for (const ref of analysis.latentNodes) {
        const node = hydrated[ref.nodeId];
        if (!node?.inputs) continue;
        if ('width' in node.inputs) node.inputs.width = width;
        if ('height' in node.inputs) node.inputs.height = height;
        if ('batch_size' in node.inputs) node.inputs.batch_size = batchSize;
      }
    }

    // Bind model AND reconcile model/clip/vae nodes against live ComfyUI capabilities
    for (const ref of analysis.modelNodes) {
      const node = hydrated[ref.nodeId];
      if (!node?.inputs || !(ref.field in node.inputs)) continue;
      const requestedModel = bind.bindModel && options.model.trim()
        ? options.model.trim()
        : String(node.inputs[ref.field] || '');

      if (caps) {
        if (ref.classType === 'CheckpointLoaderSimple') {
          const matched = resolveValidComfyOption(requestedModel, caps.checkpointModels);
          if (matched) node.inputs.ckpt_name = matched;
        } else {
          // Single-output model loaders (UNETLoader / UnetLoaderGGUF / DiffusionModelLoader)
          const resolved = resolveComfyModelAndLoader(requestedModel, 'auto', caps);
          if (
            resolved.loaderType === 'UNETLoader' ||
            resolved.loaderType === 'UnetLoaderGGUF' ||
            resolved.loaderType === 'DiffusionModelLoader'
          ) {
            hydrated[ref.nodeId] = {
              ...(node._meta ? { _meta: node._meta } : {}),
              ...buildComfyModelLoaderNode(resolved.loaderType, resolved.modelName, caps),
            };
          } else {
            // Best effort inside existing UNET loader class if resolved fell back to checkpoint
            const list =
              ref.classType === 'UnetLoaderGGUF'
                ? caps.ggufModels
                : ref.classType === 'DiffusionModelLoader'
                  ? caps.diffusionModels
                  : caps.unetLoaderModels ?? caps.unetModels;
            const matched = resolveValidComfyOption(requestedModel, list);
            if (matched) node.inputs[ref.field] = matched;
          }
        }
      } else if (bind.bindModel && options.model.trim()) {
        node.inputs[ref.field] = options.model.trim();
        if (
          ref.classType === 'UNETLoader' &&
          /\.gguf$/i.test(options.model.trim())
        ) {
          hydrated[ref.nodeId] = {
            ...(node._meta ? { _meta: node._meta } : {}),
            class_type: 'UnetLoaderGGUF',
            inputs: { unet_name: options.model.trim() },
          };
        }
      }
    }

    if (caps) {
      for (const [nodeId, rawNode] of Object.entries(hydrated)) {
        if (!rawNode || typeof rawNode !== 'object') continue;
        const ct = String(rawNode.class_type || '');
        const inputs = rawNode.inputs && typeof rawNode.inputs === 'object' ? rawNode.inputs : null;
        if (!inputs) continue;

        if (ct === 'UNETLoader' && 'weight_dtype' in inputs && caps.unetWeightDtypes?.length) {
          inputs.weight_dtype = resolveValidComfyOption(
            String(inputs.weight_dtype || 'default'),
            caps.unetWeightDtypes,
            [(d) => d === 'default']
          );
        }
        if ((ct === 'CLIPLoader' || ct === 'CLIPLoaderGGUF') && 'clip_name' in inputs) {
          const allClips = caps.clipModels || [];
          if (allClips.length > 0 && !matchComfyOption(String(inputs.clip_name || ''), allClips)) {
            const isQwenNodeGraph = analysis.positiveNodes.some((n) =>
              /Qwen/i.test(n.classType)
            );
            inputs.clip_name = pickBestClipForPipeline(
              isQwenNodeGraph ? 'qwen-image' : 'flux-unet',
              allClips
            );
          } else if (allClips.length > 0) {
            const exact = matchComfyOption(String(inputs.clip_name || ''), allClips);
            if (exact) inputs.clip_name = exact;
          }
          if ('type' in inputs && caps.supportedClipTypes?.length) {
            inputs.type = resolveValidComfyOption(
              String(inputs.type || 'qwen_image'),
              caps.supportedClipTypes,
              [(t) => t === 'qwen_image', (t) => t === 'flux', (t) => t === 'sd3']
            );
          }
          if (
            ct === 'CLIPLoader' &&
            /\.gguf$/i.test(String(inputs.clip_name || '')) &&
            caps.ggufClipModels?.length
          ) {
            hydrated[nodeId] = {
              ...(rawNode._meta ? { _meta: rawNode._meta } : {}),
              class_type: 'CLIPLoaderGGUF',
              inputs: {
                clip_name: inputs.clip_name,
                type: inputs.type || 'qwen_image',
              },
            };
          }
        }
        if (ct === 'VAELoader' && 'vae_name' in inputs && caps.vaeModels?.length) {
          if (!matchComfyOption(String(inputs.vae_name || ''), caps.vaeModels)) {
            const isQwenNodeGraph = analysis.positiveNodes.some((n) =>
              /Qwen/i.test(n.classType)
            );
            inputs.vae_name = pickBestVaeForPipeline(
              isQwenNodeGraph ? 'qwen-image' : 'flux-unet',
              caps.vaeModels
            );
          } else {
            const exact = matchComfyOption(String(inputs.vae_name || ''), caps.vaeModels);
            if (exact) inputs.vae_name = exact;
          }
        }
      }
    }
  }

  return {
    prompt: hydrated,
    client_id: options.clientId || `uip-${Date.now().toString(36)}`,
    resolvedSeed: options.resolvedSeed,
    analysis,
  };
}

export function formatComfyErrorResponse(
  status: number,
  rawBody: string,
  statusText?: string
): string {
  const trimmed = String(rawBody || '').trim();
  if (!trimmed) {
    return `ComfyUI rejected workflow (HTTP ${status}${statusText ? `: ${statusText}` : ''})`;
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, any>;
    const topMsg = String(parsed?.error?.message || '').trim();
    const topDetails = String(parsed?.error?.details || '').trim();
    const nodeErrorsObj =
      parsed?.node_errors && typeof parsed.node_errors === 'object'
        ? (parsed.node_errors as Record<string, any>)
        : null;

    const nodeMessages: string[] = [];
    if (nodeErrorsObj) {
      for (const [nodeId, nodeInfo] of Object.entries(nodeErrorsObj)) {
        const classType = String(nodeInfo?.class_type || 'Node');
        const errs = Array.isArray(nodeInfo?.errors) ? nodeInfo.errors : [];
        for (const e of errs) {
          const msg = String(e?.message || e?.type || 'validation error').trim();
          let details = String(e?.details || '').trim();
          // Trim huge array dumps in ComfyUI value_not_in_list details while preserving the field/value
          if (details.length > 260) {
            details = `${details.slice(0, 260)}...`;
          }
          nodeMessages.push(
            `Node #${nodeId} (${classType}): ${msg}${details ? ` — ${details}` : ''}`
          );
        }
      }
    }

    if (nodeMessages.length > 0) {
      return `ComfyUI rejected workflow (HTTP ${status}): ${nodeMessages.slice(0, 3).join(' | ')}`;
    }
    if (topMsg) {
      return `ComfyUI rejected workflow (HTTP ${status}): ${topMsg}${topDetails ? ` — ${topDetails.slice(0, 220)}` : ''}`;
    }
  } catch {
    // Not JSON — fall back to clean raw text
  }
  return `ComfyUI rejected workflow (HTTP ${status}): ${trimmed.slice(0, 480)}`;
}

export function loadCachedComfyCapabilities(baseUrl: string): ComfyServerCapabilities | null {
  if (typeof window === 'undefined' || !window.localStorage || !baseUrl) return null;
  try {
    const raw = window.localStorage.getItem(COMFY_CAPS_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, ComfyServerCapabilities>;
    const key = baseUrl.trim().replace(/\/+$/, '');
    return map?.[key] || null;
  } catch {
    return null;
  }
}

export function saveCachedComfyCapabilities(
  baseUrl: string,
  capabilities: ComfyServerCapabilities
): void {
  if (typeof window === 'undefined' || !window.localStorage || !baseUrl) return;
  try {
    const raw = window.localStorage.getItem(COMFY_CAPS_CACHE_KEY);
    const map: Record<string, ComfyServerCapabilities> = raw ? JSON.parse(raw) : {};
    const key = baseUrl.trim().replace(/\/+$/, '');
    map[key] = capabilities;
    window.localStorage.setItem(COMFY_CAPS_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function computeMatchedAspectDimensions(
  naturalWidth: number,
  naturalHeight: number,
  targetMaxSide = 1280
): { width: number; height: number } {
  const safeW = Math.max(1, Number(naturalWidth) || 1024);
  const safeH = Math.max(1, Number(naturalHeight) || 1024);
  const maxSide = Math.max(safeW, safeH);
  const scale = maxSide > targetMaxSide || maxSide < 768 ? targetMaxSide / maxSide : 1;

  const snap64 = (n: number) =>
    Math.min(1536, Math.max(512, Math.round((n * scale) / 64) * 64));

  return {
    width: snap64(safeW),
    height: snap64(safeH),
  };
}

export function loadSavedComfyWorkflows(): SavedComfyWorkflowPreset[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(SAVED_COMFY_WORKFLOWS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.workflowJson === 'string'
      )
      .slice(0, 20);
  } catch {
    return [];
  }
}

export function saveComfyWorkflowPreset(
  name: string,
  workflowJson: string
): SavedComfyWorkflowPreset[] {
  const cleanName = name.trim().slice(0, 60) || 'Saved Workflow';
  const existing = loadSavedComfyWorkflows().filter(
    (item) => item.name.toLowerCase() !== cleanName.toLowerCase()
  );
  const next: SavedComfyWorkflowPreset[] = [
    {
      id: `wf-${Date.now().toString(36)}`,
      name: cleanName,
      workflowJson,
      updatedAt: Date.now(),
    },
    ...existing,
  ].slice(0, 20);

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(SAVED_COMFY_WORKFLOWS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function deleteComfyWorkflowPreset(id: string): SavedComfyWorkflowPreset[] {
  const next = loadSavedComfyWorkflows().filter((item) => item.id !== id);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(SAVED_COMFY_WORKFLOWS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}
