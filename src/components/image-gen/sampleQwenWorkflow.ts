export const SAMPLE_QWEN_EDIT_COMFY_WORKFLOW = JSON.stringify(
  {
    '1': {
      class_type: 'UNETLoader',
      inputs: { unet_name: 'qwen_image_edit_fp8_e4m3fn.safetensors', weight_dtype: 'default' },
    },
    '2': {
      class_type: 'CLIPLoader',
      inputs: { clip_name: 'qwen_2.5_vl_7b_fp8_scaled.safetensors', type: 'qwen_image', device: 'default' },
    },
    '3': {
      class_type: 'VAELoader',
      inputs: { vae_name: 'qwen_image_vae.safetensors' },
    },
    '4': {
      class_type: 'ModelSamplingAuraFlow',
      inputs: { model: ['1', 0], shift: 3.1 },
    },
    '5': {
      class_type: 'LoadImage',
      inputs: { image: 'input.png' },
    },
    '6': {
      class_type: 'VAEEncode',
      inputs: { pixels: ['5', 0], vae: ['3', 0] },
    },
    '7': {
      class_type: 'TextEncodeQwenImageEditPlus',
      inputs: { clip: ['2', 0], vae: ['3', 0], image1: ['5', 0], prompt: 'Edit instruction' },
    },
    '8': {
      class_type: 'TextEncodeQwenImageEditPlus',
      inputs: { clip: ['2', 0], vae: ['3', 0], image1: ['5', 0], prompt: '' },
    },
    '10': {
      class_type: 'KSampler',
      inputs: {
        seed: 1,
        steps: 20,
        cfg: 4.0,
        sampler_name: 'euler',
        scheduler: 'simple',
        denoise: 1.0,
        model: ['4', 0],
        positive: ['7', 0],
        negative: ['8', 0],
        latent_image: ['6', 0],
      },
    },
    '11': {
      class_type: 'VAEDecode',
      inputs: { samples: ['10', 0], vae: ['3', 0] },
    },
    '12': {
      class_type: 'SaveImage',
      inputs: { filename_prefix: 'framevault_qwen', images: ['11', 0] },
    },
  },
  null,
  2
);
