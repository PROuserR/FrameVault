/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Public facade for ComfyUI workflow types, capability detection, graph building, and template injection.
 * Implementation lives in focused submodules under `src/utils/image-gen/comfy/*`.
 */

export {
  DEFAULT_COMFY_AUTO_BIND,
  SAVED_COMFY_WORKFLOWS_KEY,
  COMFY_CAPS_CACHE_KEY,
  COMFY_PROBE_NODE_NAMES,
  COMFY_PIPELINE_OPTIONS,
  QUICK_EDIT_CATEGORIES,
  QUICK_EDIT_PRESETS,
  filterQuickEditPresets,
  buildQuickEditPresetPromptUpdate,
  type ComfyPipelinePreset,
  type ComfyAutoBindOptions,
  type ComfyServerCapabilities,
  type ComfyBoundNodeRef,
  type ComfyWorkflowAnalysis,
  type SavedComfyWorkflowPreset,
  type QuickEditCategory,
  type QuickEditPreset,
} from './comfy/comfyTypesAndPresets';

export {
  parseComfyServerCapabilities,
  matchComfyOption,
  resolveValidComfyOption,
  resolveComfyModelAndLoader,
  detectComfyPipelineFromModel,
  pickBestClipForPipeline,
  pickBestVaeForPipeline,
  type ComfyModelLoaderType,
} from './comfy/comfyCapabilities';

export {
  buildSmartComfyGraph,
} from './comfy/comfyGraphBuilder';

export {
  inspectComfyWorkflow,
  injectUiControlsIntoComfyGraph,
  formatComfyErrorResponse,
  loadCachedComfyCapabilities,
  saveCachedComfyCapabilities,
  computeMatchedAspectDimensions,
  loadSavedComfyWorkflows,
  saveComfyWorkflowPreset,
  deleteComfyWorkflowPreset,
} from './comfy/comfyTemplateInspector';
