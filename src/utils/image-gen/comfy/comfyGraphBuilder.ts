/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Smart ComfyUI API graph builders for checkpoint, FLUX/UNet, Qwen-Image, img2img, and inpainting pipelines.
 */

import type { ImageGenRequestParams } from '@/utils/image-gen/localImageGenConfig';
import type { ComfyPipelinePreset, ComfyServerCapabilities } from './comfyTypesAndPresets';
import {
  detectComfyPipelineFromModel,
  matchComfyOption,
  pickBestClipForPipeline,
  pickBestVaeForPipeline,
  resolveComfyModelAndLoader,
  resolveValidComfyOption,
  type ComfyModelLoaderType,
} from './comfyCapabilities';

export function clampDimForPipeline(value: number, fallback = 1024): number {
  if (!Number.isFinite(value) || value < 64) return fallback;
  const clamped = Math.min(4096, Math.max(64, Math.round(value)));
  return Math.max(64, Math.round(clamped / 8) * 8);
}

export function buildComfyModelLoaderNode(
  loaderType: ComfyModelLoaderType,
  modelName: string,
  capabilities?: Partial<ComfyServerCapabilities> | null
): Record<string, unknown> {
  if (loaderType === 'UnetLoaderGGUF') {
    return {
      class_type: 'UnetLoaderGGUF',
      inputs: {
        unet_name: modelName,
      },
    };
  }
  if (loaderType === 'DiffusionModelLoader') {
    return {
      class_type: 'DiffusionModelLoader',
      inputs: {
        model_name: modelName,
      },
    };
  }
  if (loaderType === 'CheckpointLoaderSimple') {
    return {
      class_type: 'CheckpointLoaderSimple',
      inputs: {
        ckpt_name: modelName,
      },
    };
  }
  const weightDtype =
    resolveValidComfyOption('default', capabilities?.unetWeightDtypes, [
      (d) => d === 'default',
    ]) || 'default';
  return {
    class_type: 'UNETLoader',
    inputs: {
      unet_name: modelName,
      weight_dtype: weightDtype,
    },
  };
}

function buildComfyClipLoaderNode(
  clipName: string,
  clipType: string,
  capabilities?: Partial<ComfyServerCapabilities> | null
): Record<string, unknown> {
  const isGgufClip =
    /\.gguf$/i.test(clipName) &&
    (Boolean(matchComfyOption(clipName, capabilities?.ggufClipModels)) ||
      (capabilities?.ggufClipModels?.length ?? 0) > 0);
  if (isGgufClip) {
    return {
      class_type: 'CLIPLoaderGGUF',
      inputs: {
        clip_name: clipName,
        type: clipType,
      },
    };
  }
  const inputs: Record<string, unknown> = {
    clip_name: clipName,
    type: clipType,
  };
  if (capabilities?.clipHasDeviceInput !== false) {
    inputs.device = 'default';
  }
  return {
    class_type: 'CLIPLoader',
    inputs,
  };
}

export function buildSmartComfyGraph(options: {
  pipeline: Exclude<ComfyPipelinePreset, 'auto' | 'custom-json'>;
  params: ImageGenRequestParams;
  model: string;
  resolvedSeed: number;
  clipModel?: string;
  vaeModel?: string;
  capabilities?: Partial<ComfyServerCapabilities> | null;
  uploadedInitFilename?: string;
  uploadedMaskFilename?: string;
  uploadedExtraFilenames?: string[];
}): Record<string, unknown> {
  const {
    pipeline,
    params,
    model,
    resolvedSeed,
    clipModel,
    vaeModel,
    capabilities,
    uploadedInitFilename,
    uploadedMaskFilename,
    uploadedExtraFilenames,
  } = options;

  const width = clampDimForPipeline(params.width);
  const height = clampDimForPipeline(params.height);
  const steps = Math.max(1, Math.min(150, Math.round(params.steps || 20)));
  const cfg = Math.max(1, Math.min(30, Number(params.cfgScale ?? 4)));
  const batchSize = Math.max(1, Math.min(4, Math.round(params.batchCount || 1)));
  const samplerName =
    resolveValidComfyOption(params.sampler || 'euler', capabilities?.samplers, [
      (s) => s === 'euler',
    ]) || 'euler';
  const preferredSched = params.scheduler?.trim() || 'simple';
  const schedulerName =
    resolveValidComfyOption(preferredSched, capabilities?.schedulers, [
      (s) => s === 'simple',
      (s) => s === 'normal',
    ]) || preferredSched;
  const isImg2Img = params.mode === 'img2img' && Boolean(uploadedInitFilename);
  const denoise = isImg2Img
    ? Math.max(0.01, Math.min(1, Number(params.denoisingStrength ?? 0.75)))
    : 1.0;

  if (pipeline === 'qwen-image') {
    const resolvedLoader = resolveComfyModelAndLoader(model, 'qwen-image', capabilities);
    const usesAioCheckpoint = resolvedLoader.loaderType === 'CheckpointLoaderSimple';
    const hasDedicatedQwenClip = Boolean(
      capabilities?.clipModels?.some((c) => /qwen/i.test(c))
    );
    const hasDedicatedQwenVae = Boolean(
      capabilities?.vaeModels?.some((v) => /qwen|wan/i.test(v))
    );

    const chosenClip = pickBestClipForPipeline(
      'qwen-image',
      capabilities?.clipModels || [],
      clipModel
    );
    const chosenVae = pickBestVaeForPipeline(
      'qwen-image',
      capabilities?.vaeModels || [],
      vaeModel
    );
    const clipType =
      capabilities?.supportedClipTypes?.includes('qwen_image') ||
      !capabilities?.supportedClipTypes?.length
        ? 'qwen_image'
        : capabilities.supportedClipTypes.includes('sd3')
          ? 'sd3'
          : capabilities.supportedClipTypes[0];

    const useExternalClip = !usesAioCheckpoint || hasDedicatedQwenClip;
    const useExternalVae = !usesAioCheckpoint || hasDedicatedQwenVae;
    const clipRef: [string, number] = useExternalClip ? ['2', 0] : ['1', 1];
    const vaeRef: [string, number] = useExternalVae ? ['3', 0] : ['1', 2];

    const useAuraFlow = capabilities?.hasAuraFlow !== false;
    const modelSourceRef: [string, number] = useAuraFlow ? ['4', 0] : ['1', 0];

    const graph: Record<string, unknown> = {
      '1': buildComfyModelLoaderNode(
        resolvedLoader.loaderType,
        resolvedLoader.modelName,
        capabilities
      ),
      ...(useExternalClip
        ? { '2': buildComfyClipLoaderNode(chosenClip, clipType, capabilities) }
        : {}),
      ...(useExternalVae
        ? {
            '3': {
              class_type: 'VAELoader',
              inputs: {
                vae_name: chosenVae,
              },
            },
          }
        : {}),
      ...(useAuraFlow
        ? {
            '4': {
              class_type: 'ModelSamplingAuraFlow',
              inputs: {
                model: ['1', 0],
                shift: 3.1,
              },
            },
          }
        : {}),
    };

    const qwenEditClass = capabilities?.qwenEditNode;

    if (isImg2Img && uploadedInitFilename) {
      graph['5'] = {
        class_type: 'LoadImage',
        inputs: {
          image: uploadedInitFilename,
        },
      };
      graph['6'] = {
        class_type: 'VAEEncode',
        inputs: {
          pixels: ['5', 0],
          vae: vaeRef,
        },
      };

      if (qwenEditClass === 'TextEncodeQwenImageEditPlus') {
        const extraFiles = (uploadedExtraFilenames || [])
          .map((f) => f.trim())
          .filter(Boolean)
          .slice(0, 2);

        if (extraFiles[0]) {
          graph['13'] = {
            class_type: 'LoadImage',
            inputs: {
              image: extraFiles[0],
            },
          };
        }
        if (extraFiles[1]) {
          graph['14'] = {
            class_type: 'LoadImage',
            inputs: {
              image: extraFiles[1],
            },
          };
        }

        graph['7'] = {
          class_type: 'TextEncodeQwenImageEditPlus',
          inputs: {
            clip: clipRef,
            vae: vaeRef,
            image1: ['5', 0],
            ...(extraFiles[0] ? { image2: ['13', 0] } : {}),
            ...(extraFiles[1] ? { image3: ['14', 0] } : {}),
            prompt: params.prompt,
          },
        };
        graph['8'] = {
          class_type: 'TextEncodeQwenImageEditPlus',
          inputs: {
            clip: clipRef,
            vae: vaeRef,
            image1: ['5', 0],
            ...(extraFiles[0] ? { image2: ['13', 0] } : {}),
            ...(extraFiles[1] ? { image3: ['14', 0] } : {}),
            prompt: params.negativePrompt,
          },
        };
      } else if (qwenEditClass === 'TextEncodeQwenImageEdit') {
        graph['7'] = {
          class_type: 'TextEncodeQwenImageEdit',
          inputs: {
            clip: clipRef,
            vae: vaeRef,
            image: ['5', 0],
            prompt: params.prompt,
          },
        };
        graph['8'] = {
          class_type: 'TextEncodeQwenImageEdit',
          inputs: {
            clip: clipRef,
            vae: vaeRef,
            image: ['5', 0],
            prompt: params.negativePrompt,
          },
        };
      } else {
        graph['7'] = {
          class_type: 'CLIPTextEncode',
          inputs: {
            text: params.prompt,
            clip: clipRef,
          },
        };
        graph['8'] = {
          class_type: 'CLIPTextEncode',
          inputs: {
            text: params.negativePrompt,
            clip: clipRef,
          },
        };
      }

      const positiveRef: [string, number] =
        !qwenEditClass && capabilities?.hasReferenceLatent ? ['9', 0] : ['7', 0];
      if (!qwenEditClass && capabilities?.hasReferenceLatent) {
        graph['9'] = {
          class_type: 'ReferenceLatent',
          inputs: {
            conditioning: ['7', 0],
            latent: ['6', 0],
          },
        };
      }

      const hasMask = Boolean(uploadedMaskFilename);
      if (hasMask && uploadedMaskFilename) {
        graph['15'] = {
          class_type: 'LoadImage',
          inputs: {
            image: uploadedMaskFilename,
          },
        };
        graph['16'] = {
          class_type: 'ImageToMask',
          inputs: {
            image: ['15', 0],
            channel: 'red',
          },
        };
        if (params.inpaintInvertMask) {
          graph['17'] = {
            class_type: 'InvertMask',
            inputs: {
              mask: ['16', 0],
            },
          };
        }
        graph['18'] = {
          class_type: 'SetLatentNoiseMask',
          inputs: {
            samples: ['6', 0],
            mask: params.inpaintInvertMask ? ['17', 0] : ['16', 0],
          },
        };
      }

      graph['10'] = {
        class_type: 'KSampler',
        inputs: {
          seed: resolvedSeed,
          steps,
          cfg,
          sampler_name: samplerName,
          scheduler: schedulerName,
          denoise: hasMask ? Math.max(0.25, Math.min(1, denoise || 0.85)) : qwenEditClass ? 1.0 : denoise,
          model: modelSourceRef,
          positive: positiveRef,
          negative: ['8', 0],
          latent_image: hasMask ? ['18', 0] : ['6', 0],
        },
      };
    } else {
      const latentClass =
        capabilities?.hasEmptySd3Latent === false ? 'EmptyLatentImage' : 'EmptySD3LatentImage';
      graph['5'] = {
        class_type: latentClass,
        inputs: {
          width,
          height,
          batch_size: batchSize,
        },
      };
      graph['7'] = {
        class_type: 'CLIPTextEncode',
        inputs: {
          text: params.prompt,
          clip: clipRef,
        },
      };
      graph['8'] = {
        class_type: 'CLIPTextEncode',
        inputs: {
          text: params.negativePrompt,
          clip: clipRef,
        },
      };
      graph['10'] = {
        class_type: 'KSampler',
        inputs: {
          seed: resolvedSeed,
          steps,
          cfg,
          sampler_name: samplerName,
          scheduler: schedulerName,
          denoise: 1.0,
          model: modelSourceRef,
          positive: ['7', 0],
          negative: ['8', 0],
          latent_image: ['5', 0],
        },
      };
    }

    graph['11'] = {
      class_type: 'VAEDecode',
      inputs: {
        samples: ['10', 0],
        vae: vaeRef,
      },
    };
    graph['12'] = {
      class_type: 'SaveImage',
      inputs: {
        filename_prefix: 'framevault_qwen',
        images: ['11', 0],
      },
    };

    return graph;
  }

  if (pipeline === 'flux-unet') {
    const resolvedLoader = resolveComfyModelAndLoader(model, 'flux-unet', capabilities);
    const usesAioCheckpoint = resolvedLoader.loaderType === 'CheckpointLoaderSimple';
    const hasDedicatedFluxClip = Boolean(
      capabilities?.clipModels?.some((c) => /t5xxl|clip_l|flux/i.test(c))
    );
    const hasDedicatedFluxVae = Boolean(
      capabilities?.vaeModels?.some((v) => /(^|\/|_)ae\.safetensors|flux/i.test(v))
    );

    const chosenClip = pickBestClipForPipeline(
      'flux-unet',
      capabilities?.clipModels || [],
      clipModel
    );
    const chosenVae = pickBestVaeForPipeline(
      'flux-unet',
      capabilities?.vaeModels || [],
      vaeModel
    );
    const clipType = capabilities?.supportedClipTypes?.includes('flux')
      ? 'flux'
      : capabilities?.supportedClipTypes?.[0] || 'flux';
    const useGuidance = capabilities?.hasFluxGuidance !== false;

    const useExternalClip = !usesAioCheckpoint || hasDedicatedFluxClip;
    const useExternalVae = !usesAioCheckpoint || hasDedicatedFluxVae;
    const clipRef: [string, number] = useExternalClip ? ['2', 0] : ['1', 1];
    const vaeRef: [string, number] = useExternalVae ? ['3', 0] : ['1', 2];

    const graph: Record<string, unknown> = {
      '1': buildComfyModelLoaderNode(
        resolvedLoader.loaderType,
        resolvedLoader.modelName,
        capabilities
      ),
      ...(useExternalClip
        ? { '2': buildComfyClipLoaderNode(chosenClip, clipType, capabilities) }
        : {}),
      ...(useExternalVae
        ? {
            '3': {
              class_type: 'VAELoader',
              inputs: {
                vae_name: chosenVae,
              },
            },
          }
        : {}),
      '4': {
        class_type: 'CLIPTextEncode',
        inputs: {
          text: params.prompt,
          clip: clipRef,
        },
      },
      '5': {
        class_type: 'CLIPTextEncode',
        inputs: {
          text: params.negativePrompt,
          clip: clipRef,
        },
      },
    };

    if (useGuidance) {
      graph['6'] = {
        class_type: 'FluxGuidance',
        inputs: {
          conditioning: ['4', 0],
          guidance: Math.max(1, Math.min(15, Number(params.cfgScale || 3.5))),
        },
      };
    }

    if (isImg2Img && uploadedInitFilename) {
      graph['7'] = {
        class_type: 'LoadImage',
        inputs: {
          image: uploadedInitFilename,
        },
      };
      graph['8'] = {
        class_type: 'VAEEncode',
        inputs: {
          pixels: ['7', 0],
          vae: vaeRef,
        },
      };
    } else {
      graph['8'] = {
        class_type:
          capabilities?.hasEmptySd3Latent === false ? 'EmptyLatentImage' : 'EmptySD3LatentImage',
        inputs: {
          width,
          height,
          batch_size: batchSize,
        },
      };
    }

    const hasMask = isImg2Img && Boolean(uploadedMaskFilename);
    if (hasMask && uploadedMaskFilename) {
      graph['12'] = {
        class_type: 'LoadImage',
        inputs: { image: uploadedMaskFilename },
      };
      graph['13'] = {
        class_type: 'ImageToMask',
        inputs: { image: ['12', 0], channel: 'red' },
      };
      if (params.inpaintInvertMask) {
        graph['14'] = {
          class_type: 'InvertMask',
          inputs: { mask: ['13', 0] },
        };
      }
      graph['15'] = {
        class_type: 'SetLatentNoiseMask',
        inputs: {
          samples: ['8', 0],
          mask: params.inpaintInvertMask ? ['14', 0] : ['13', 0],
        },
      };
    }

    graph['9'] = {
      class_type: 'KSampler',
      inputs: {
        seed: resolvedSeed,
        steps,
        cfg: 1.0,
        sampler_name: samplerName,
        scheduler: schedulerName,
        denoise,
        model: ['1', 0],
        positive: useGuidance ? ['6', 0] : ['4', 0],
        negative: ['5', 0],
        latent_image: hasMask ? ['15', 0] : ['8', 0],
      },
    };
    graph['10'] = {
      class_type: 'VAEDecode',
      inputs: {
        samples: ['9', 0],
        vae: vaeRef,
      },
    };
    graph['11'] = {
      class_type: 'SaveImage',
      inputs: {
        filename_prefix: 'framevault_flux',
        images: ['10', 0],
      },
    };

    return graph;
  }

  // Standard SD / SDXL checkpoint fallback
  const resolvedLoader = resolveComfyModelAndLoader(model, 'checkpoint', capabilities);
  const preferredCkptScheduler = params.scheduler?.trim() || 'normal';
  const ckptScheduler =
    resolveValidComfyOption(preferredCkptScheduler, capabilities?.schedulers, [
      (s) => s === 'normal',
    ]) || preferredCkptScheduler;

  const hasMask = isImg2Img && Boolean(uploadedMaskFilename);

  return {
    '1': buildComfyModelLoaderNode(
      resolvedLoader.loaderType,
      resolvedLoader.modelName,
      capabilities
    ),
    '2': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: params.prompt,
        clip: ['1', 1],
      },
    },
    '3': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: params.negativePrompt,
        clip: ['1', 1],
      },
    },
    '4': isImg2Img
      ? {
          class_type: 'LoadImage',
          inputs: {
            image: uploadedInitFilename,
          },
        }
      : {
          class_type: 'EmptyLatentImage',
          inputs: {
            width,
            height,
            batch_size: batchSize,
          },
        },
    ...(isImg2Img
      ? {
          '5': {
            class_type: 'VAEEncode',
            inputs: {
              pixels: ['4', 0],
              vae: ['1', 2],
            },
          },
          ...(hasMask && uploadedMaskFilename
            ? {
                '9': {
                  class_type: 'LoadImage',
                  inputs: {
                    image: uploadedMaskFilename,
                  },
                },
                '10': {
                  class_type: 'ImageToMask',
                  inputs: {
                    image: ['9', 0],
                    channel: 'red',
                  },
                },
                ...(params.inpaintInvertMask
                  ? {
                      '11': {
                        class_type: 'InvertMask',
                        inputs: { mask: ['10', 0] },
                      },
                    }
                  : {}),
                '12': {
                  class_type: 'SetLatentNoiseMask',
                  inputs: {
                    samples: ['5', 0],
                    mask: params.inpaintInvertMask ? ['11', 0] : ['10', 0],
                  },
                },
              }
            : {}),
        }
      : {}),
    '6': {
      class_type: 'KSampler',
      inputs: {
        seed: resolvedSeed,
        steps,
        cfg,
        sampler_name: samplerName,
        scheduler: ckptScheduler,
        denoise,
        model: ['1', 0],
        positive: ['2', 0],
        negative: ['3', 0],
        latent_image: hasMask ? ['12', 0] : isImg2Img ? ['5', 0] : ['4', 0],
      },
    },
    '7': {
      class_type: 'VAEDecode',
      inputs: {
        samples: ['6', 0],
        vae: ['1', 2],
      },
    },
    '8': {
      class_type: 'SaveImage',
      inputs: {
        filename_prefix: 'uip_generated',
        images: ['7', 0],
      },
    },
  };
}
