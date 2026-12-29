/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ComfyUI pipeline types, node probing constants, and quick-edit preset catalog.
 */

export type ComfyPipelinePreset =
  | 'auto'
  | 'qwen-image'
  | 'flux-unet'
  | 'checkpoint'
  | 'custom-json';

export interface ComfyAutoBindOptions {
  bindPrompts: boolean;
  bindInitImage: boolean;
  bindSamplerAndSeed: boolean;
  bindDimensions: boolean;
  bindModel: boolean;
}

export const DEFAULT_COMFY_AUTO_BIND: ComfyAutoBindOptions = {
  bindPrompts: true,
  bindInitImage: true,
  bindSamplerAndSeed: true,
  bindDimensions: true,
  bindModel: true,
};

export interface ComfyServerCapabilities {
  checkpointModels: string[];
  unetModels: string[];
  unetLoaderModels?: string[];
  diffusionModels?: string[];
  unetWeightDtypes?: string[];
  ggufModels: string[];
  clipModels: string[];
  ggufClipModels?: string[];
  clipHasDeviceInput?: boolean;
  vaeModels: string[];
  samplers: string[];
  schedulers: string[];
  qwenEditNode: 'TextEncodeQwenImageEditPlus' | 'TextEncodeQwenImageEdit' | null;
  hasAuraFlow: boolean;
  hasFluxGuidance: boolean;
  hasReferenceLatent: boolean;
  hasEmptySd3Latent: boolean;
  supportedClipTypes: string[];
}

export interface ComfyBoundNodeRef {
  nodeId: string;
  classType: string;
  field: string;
  title?: string;
}

export interface ComfyWorkflowAnalysis {
  valid: boolean;
  format: 'api' | 'ui-graph' | 'invalid';
  error?: string;
  nodeCount: number;
  hasPlaceholders: boolean;
  positiveNodes: ComfyBoundNodeRef[];
  negativeNodes: ComfyBoundNodeRef[];
  loadImageNodes: ComfyBoundNodeRef[];
  samplerNodes: ComfyBoundNodeRef[];
  latentNodes: ComfyBoundNodeRef[];
  modelNodes: ComfyBoundNodeRef[];
  seedNodes: ComfyBoundNodeRef[];
}

export interface SavedComfyWorkflowPreset {
  id: string;
  name: string;
  workflowJson: string;
  updatedAt: number;
}

export type QuickEditCategory = 'all' | 'cleanup' | 'cutout' | 'relight';

export interface QuickEditPreset {
  id: string;
  label: string;
  category: Exclude<QuickEditCategory, 'all'>;
  hint: string;
  prompt: string;
  negativePrompt?: string;
}

export const SAVED_COMFY_WORKFLOWS_KEY = 'uip_saved_comfy_workflows_v1';

export const COMFY_CAPS_CACHE_KEY = 'uip_comfy_capabilities_cache_v1';

export const COMFY_PROBE_NODE_NAMES = [
  'CheckpointLoaderSimple',
  'KSampler',
  'UNETLoader',
  'UnetLoaderGGUF',
  'DiffusionModelLoader',
  'CLIPLoader',
  'DualCLIPLoader',
  'CLIPLoaderGGUF',
  'DualCLIPLoaderGGUF',
  'VAELoader',
  'TextEncodeQwenImageEditPlus',
  'TextEncodeQwenImageEdit',
  'ModelSamplingAuraFlow',
  'FluxGuidance',
  'ReferenceLatent',
  'EmptySD3LatentImage',
] as const;

export const COMFY_PIPELINE_OPTIONS: Array<{
  id: ComfyPipelinePreset;
  label: string;
  hint: string;
}> = [
  {
    id: 'auto',
    label: 'Auto-Detect',
    hint: 'Picks Qwen, Flux, or Checkpoint from your selected model',
  },
  {
    id: 'qwen-image',
    label: 'Qwen 2.1 / Image',
    hint: 'UNET + Qwen CLIP + VAE · native Txt2Img & Edit without JSON',
  },
  {
    id: 'flux-unet',
    label: 'Flux / UNET',
    hint: 'UNET + CLIP + VAE + FluxGuidance',
  },
  {
    id: 'checkpoint',
    label: 'SD Checkpoint',
    hint: 'Standard CheckpointLoaderSimple (SD1.5 / SDXL)',
  },
  {
    id: 'custom-json',
    label: 'Custom JSON',
    hint: 'Drop any ComfyUI API workflow JSON & drive it from the UI',
  },
];

export const QUICK_EDIT_CATEGORIES: Array<{ id: QuickEditCategory; label: string }> = [
  { id: 'all', label: 'All Edits' },
  { id: 'cleanup', label: 'Cleanup & Restore' },
  { id: 'cutout', label: 'Subject & BG' },
  { id: 'relight', label: 'Relight & Swap' },
];

export const QUICK_EDIT_PRESETS: QuickEditPreset[] = [
  // ---------------- Cleanup & Restore (Qwen 2.1 Work-Order Structure) ----------------
  {
    id: 'remove-watermark',
    label: 'Remove Watermark',
    category: 'cleanup',
    hint: 'Surgically erases corner logos, text stamps, and watermarks while reconstructing background texture.',
    prompt:
      'Remove all text watermarks, corner logos, and semi-transparent watermark overlays from the image. Seamlessly reconstruct the underlying background texture, surface grain, and lighting where the watermark was located. Keep the subject identity, composition, and everything else strictly unchanged.',
    negativePrompt: 'watermark, text stamp, logo, blurry patch, smeared smudge',
  },
  {
    id: 'upscale-resolution',
    label: 'Upscale & Sharpen',
    category: 'cleanup',
    hint: 'Increases perceived resolution and refines micro-textures without altering identity or layout.',
    prompt:
      'Increase image clarity and refine high-frequency micro-details across skin, eyes, hair strands, fabric weaves, and architectural edges. Eliminate blur, compression blocks, and noise while strictly preserving the original composition, color balance, and facial identity with zero structural alterations.',
    negativePrompt: 'blurry, low-res, JPEG artifacts, plastic skin, altered face',
  },
  {
    id: 'remove-object',
    label: 'Remove Clutter',
    category: 'cleanup',
    hint: 'Removes distracting background passersby, cables, or clutter and inpaints seamless surroundings.',
    prompt:
      'Remove unwanted background people, stray power lines, and distracting clutter objects from the frame. Seamlessly reconstruct the clean background geometry, lighting, and surface textures behind them. Keep the main subject and foreground framing completely unchanged.',
    negativePrompt: 'ghosting, distorted background, smear, leftover shadow',
  },
  {
    id: 'restore-old-photo',
    label: 'Restore Old Photo',
    category: 'cleanup',
    hint: 'Repairs scratches, creases, stains, and faded focus on vintage prints.',
    prompt:
      'Restore this damaged vintage photograph by removing all scratches, dust specks, fold creases, and water stains. Recover natural crisp facial features and realistic tonal depth while keeping the subject identity, pose, and period composition strictly unchanged.',
    negativePrompt: 'scratches, creases, faded haze, plastic AI smoothing',
  },
  {
    id: 'remove-glare',
    label: 'Remove Glare',
    category: 'cleanup',
    hint: 'Eliminates harsh glass reflections, specular hotspots, and lens haze.',
    prompt:
      'Remove harsh glass glare, specular flash hotspots, and window reflections across the image while recovering crisp natural details underneath. Keep natural colors, contrast, and scene structure strictly unchanged.',
    negativePrompt: 'blown highlights, lens flare, hazy wash',
  },
  {
    id: 'colorize-photo',
    label: 'Colorize B&W',
    category: 'cleanup',
    hint: 'Adds true-to-life natural color to monochrome photographs while keeping grain and lighting.',
    prompt:
      'Colorize this black-and-white photograph with realistic, natural skin tones, authentic fabric hues, foliage, and balanced ambient daylight. Preserve original film grain, shadows, highlights, and every structural detail completely unchanged.',
    negativePrompt: 'washed out sepia, oversaturated neon, blotchy color bleed',
  },

  // ---------------- Subject & Background Isolation ----------------
  {
    id: 'extract-subject',
    label: 'Extract Main Subject',
    category: 'cutout',
    hint: 'Isolates the primary subject cleanly on pure solid white with crisp hair and edge preservation.',
    prompt:
      'Isolate the main foreground subject cleanly from the background and place it on a pure solid seamless white studio background, preserving fine edge details such as stray hair and fabric contours. Keep the subject appearance, lighting, and proportions completely unchanged.',
    negativePrompt: 'background clutter, jagged cutout halo, altered pose',
  },
  {
    id: 'alpha-cutout',
    label: 'Transparent Cutout',
    category: 'cutout',
    hint: 'Qwen 2.1 alpha-ready subject isolation removing background and cast shadows cleanly.',
    prompt:
      'Extract only the primary subject onto an isolated clean transparent-ready backdrop (alpha cutout style) with razor-sharp edge separation and intact fine hair detail. Remove the entire original environment and cast background shadows while keeping the subject strictly unchanged.',
    negativePrompt: 'drop shadow, patterned backdrop, edge fringing',
  },
  {
    id: 'clean-backdrop',
    label: 'Clean Studio Backdrop',
    category: 'cutout',
    hint: 'Places the subject in front of a seamless soft-lit studio sweep with grounded shadow.',
    prompt:
      'Place the main subject against a clean seamless neutral studio cyclorama backdrop with soft directional rim lighting and a subtle grounded contact shadow. Keep the subject identity, clothing, and pose completely unchanged.',
    negativePrompt: 'cluttered background, harsh cutout border',
  },
  {
    id: 'shallow-bokeh',
    label: 'DSLR f/1.4 Bokeh',
    category: 'cutout',
    hint: 'Keeps the subject tack-sharp and melts the background into smooth optical lens blur.',
    prompt:
      'Keep the main foreground subject tack-sharp and transform the background into smooth optical 85mm f/1.4 shallow depth-of-field lens bokeh with gentle circular highlights. Keep subject identity, colors, and composition strictly unchanged.',
    negativePrompt: 'blurry foreground subject, artificial halo',
  },

  // ---------------- Relight, Text & Wardrobe Transform ----------------
  {
    id: 'relight-golden',
    label: 'Golden Hour Relight',
    category: 'relight',
    hint: 'Bathes the scene in warm golden hour sunlight while locking subject pose and framing.',
    prompt:
      'Relight the scene with warm golden hour sunlight entering from the side, casting natural soft shadows and amber rim highlights. Keep the subject identity, expression, clothing, and camera framing completely unchanged.',
  },
  {
    id: 'night-neon',
    label: 'Night Neon Scene',
    category: 'relight',
    hint: 'Shifts ambience to evening rain-lit neon cyan and amber reflections.',
    prompt:
      'Convert the environment lighting into an atmospheric night scene illuminated by soft cyan and warm amber practical neon reflections. Preserve the subject pose, facial identity, and key structural details strictly unchanged.',
  },
  {
    id: 'cinematic-grade',
    label: '35mm Film Look',
    category: 'relight',
    hint: 'Applies moody 35mm cinema shadow roll-off and rich filmic contrast.',
    prompt:
      'Transform the lighting and tonal atmosphere into a moody 35mm cinema still with deep shadow roll-off, warm highlights, and fine organic grain. Maintain the exact subject identity and composition unchanged.',
  },
  {
    id: 'replace-text',
    label: 'Edit / Replace Text',
    category: 'relight',
    hint: 'Bilingual typography swap matching original surface texture and 3D perspective.',
    prompt:
      "Replace the visible text '[OLD TEXT]' with '[NEW TEXT]', matching the exact original font style, color, material texture, and perspective alignment. Keep the rest of the image strictly unchanged.",
  },
  {
    id: 'swap-outfit',
    label: 'Swap Outfit',
    category: 'relight',
    hint: 'Changes attire cleanly while locking face, hair, posture, and background.',
    prompt:
      'Change the subject clothing into a tailored charcoal wool blazer over a crisp white shirt that drapes naturally to their pose and ambient lighting. Keep face, hair, hands, body pose, and background completely unchanged.',
  },
  {
    id: 'swap-outfit-shoes-refs',
    label: 'Swap Outfit & Shoes (Multi-Ref)',
    category: 'relight',
    hint: 'Dresses the person in Image 1 with the outfit from Image 2 and shoes from Image 3.',
    prompt:
      "Dress the person from image 1 in the complete outfit shown in image 2 and the shoes shown in image 3, fitting garment drape, seams, and footwear perspective naturally to their body pose and ground contact. Keep the person's face, hair, skin tone, hands, body proportions, lighting, and background from image 1 strictly unchanged.",
    negativePrompt: 'mismatched shoes, distorted hands, altered face, floating footwear, blurry fabric',
  },
  {
    id: 'swap-outfit-ref',
    label: 'Transfer Outfit (Ref 2)',
    category: 'relight',
    hint: 'Transfers the garment shown in Reference Image 2 onto the person in Image 1.',
    prompt:
      "Dress the person from image 1 in the outfit shown in image 2, matching natural fabric folds, collar fit, and scene lighting to their exact posture. Keep the subject's face, hair, hands, shoes, and original background from image 1 strictly unchanged.",
    negativePrompt: 'altered face, changed background, smeared clothing texture, extra fingers',
  },
  {
    id: 'swap-shoes-ref',
    label: 'Transfer Shoes (Ref 2)',
    category: 'relight',
    hint: 'Replaces footwear on the person in Image 1 with the shoes shown in Reference Image 2.',
    prompt:
      "Replace the shoes worn by the person in image 1 with the exact footwear design, material, and color shown in image 2, aligned naturally to their feet, ankle angle, and floor shadow. Keep the person's face, outfit, pose, and background from image 1 strictly unchanged.",
    negativePrompt: 'deformed feet, floating shoes, altered trousers or face, mismatched scale',
  },
  {
    id: 'swap-product-bg-refs',
    label: 'Place Subject in BG (Ref 2)',
    category: 'relight',
    hint: 'Composites the main subject from Image 1 cleanly into the background of Image 2.',
    prompt:
      "Place the main subject from image 1 naturally into the environment of image 2, matching directional shadows, color temperature, and scale to the new surroundings. Keep the subject's identity, wardrobe, and fine details from image 1 strictly unchanged.",
    negativePrompt: 'pasted sticker border, mismatched shadow direction, edge halo',
  },
];

export function filterQuickEditPresets(category: QuickEditCategory): QuickEditPreset[] {
  if (category === 'all') return QUICK_EDIT_PRESETS;
  return QUICK_EDIT_PRESETS.filter((preset) => preset.category === category);
}

export function buildQuickEditPresetPromptUpdate(preset: QuickEditPreset): {
  prompt: string;
  negativePrompt?: string;
} {
  return {
    prompt: preset.prompt,
    ...(preset.negativePrompt ? { negativePrompt: preset.negativePrompt } : {}),
  };
}
