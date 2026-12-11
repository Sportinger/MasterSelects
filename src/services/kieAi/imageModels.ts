/**
 * Kie.ai hosted image model contracts, checked 2026-12-11 against docs.kie.ai/market/*
 * (google/nanobanana2, nanobanana-2-1, nano-banana-3, nano-banana-2-lite, pro-image-to-image,
 * gpt/gpt-image-2-*, gpt/gpt-image-2-6-economy-*, flux2/pro-*, flux3/klein-*,
 * seedream/5-lite-*, seedream/5-5-*).
 * Shared by the hosted request builder and the model picker; no provider orchestration.
 * GPT Image 2.5 keeps its own contract in gptImage25.ts.
 */
import { GPT_IMAGE_25_1K_ONLY_RATIOS, isGptImage25Provider } from './gptImage25';

export type KieImageInputKey = 'image_input' | 'image_urls' | 'input_urls';

export interface KieImageModelSpec {
  id: string;
  name: string;
  description: string;
  aspectRatios: readonly string[];
  defaultAspectRatio: string;
  /** Field that carries the output size, and its allowed values, smallest first (first is the default). */
  sizeKey?: 'resolution' | 'size' | 'quality';
  sizes?: readonly string[];
  /** Sizes that only allow some aspect ratios: size → ratios that are NOT allowed. */
  sizeExcludedRatios?: Readonly<Record<string, readonly string[]>>;
  imageInputKey?: KieImageInputKey;
  maxImages: number;
  requiresImageInput?: boolean;
  /** Constant fields sent with every request. */
  fixedInput?: Readonly<Record<string, unknown>>;
  promptRefinerProfile: string;
}

const NANO_BANANA_RATIOS = ['auto', '1:1', '1:4', '1:8', '2:3', '3:2', '3:4', '4:1', '4:3', '4:5', '5:4', '8:1', '9:16', '16:9', '21:9'];
const NANO_BANANA_PRO_RATIOS = ['auto', '1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
const GPT_IMAGE_2_RATIOS = ['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '2:1', '1:2', '3:1', '1:3', '21:9', '9:21', '5:4', '4:5'];
const GPT_IMAGE_26_ECONOMY_RATIOS = ['auto', '1:1', '16:9', '9:16', '3:2', '2:3', '21:9', '4:3'];
const FLUX_2_TEXT_RATIOS = ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3'];
const FLUX_3_TEXT_RATIOS = ['1:1', '4:3', '3:4', '3:2', '2:3', '16:9', '9:16', '21:9', '9:21'];
const SEEDREAM_RATIOS = ['1:1', '4:3', '3:4', '16:9', '9:16', '2:3', '3:2', '21:9'];

export const KIE_IMAGE_MODEL_SPECS: readonly KieImageModelSpec[] = [
  {
    id: 'nano-banana-2',
    name: 'Nano Banana 2',
    description: 'Image generation via Kie.ai with up to 10 ordered reference images',
    aspectRatios: NANO_BANANA_RATIOS, defaultAspectRatio: 'auto',
    sizeKey: 'resolution', sizes: ['1K', '2K', '4K'],
    imageInputKey: 'image_input', maxImages: 10,
    fixedInput: { output_format: 'png' },
    promptRefinerProfile: 'nano-banana',
  },
  {
    id: 'nano-banana-2-1',
    name: 'Nano Banana 2.1',
    description: 'Newer, lower-cost Nano Banana with up to 10 reference images',
    aspectRatios: NANO_BANANA_RATIOS, defaultAspectRatio: 'auto',
    sizeKey: 'resolution', sizes: ['1K', '2K', '4K'],
    imageInputKey: 'image_input', maxImages: 10,
    fixedInput: { output_format: 'png' },
    promptRefinerProfile: 'nano-banana',
  },
  {
    id: 'nano-banana-3',
    name: 'Nano Banana 3',
    description: 'Latest Nano Banana with up to 14 reference images and 8K output',
    aspectRatios: NANO_BANANA_RATIOS, defaultAspectRatio: 'auto',
    sizeKey: 'resolution', sizes: ['1K', '2K', '4K', '8K'],
    imageInputKey: 'image_input', maxImages: 14,
    fixedInput: { output_format: 'png' },
    promptRefinerProfile: 'nano-banana',
  },
  {
    id: 'nano-banana-2-lite',
    name: 'Nano Banana 2 Lite',
    description: 'Fast low-cost Nano Banana at 1K with up to 10 reference images',
    aspectRatios: NANO_BANANA_RATIOS, defaultAspectRatio: 'auto',
    imageInputKey: 'image_urls', maxImages: 10,
    promptRefinerProfile: 'nano-banana',
  },
  {
    id: 'nano-banana-pro',
    name: 'Nano Banana Pro',
    description: 'Higher-fidelity Nano Banana image generation via Kie.ai',
    aspectRatios: NANO_BANANA_PRO_RATIOS, defaultAspectRatio: '1:1',
    sizeKey: 'resolution', sizes: ['1K', '2K', '4K'],
    imageInputKey: 'image_input', maxImages: 8,
    fixedInput: { output_format: 'png' },
    promptRefinerProfile: 'nano-banana',
  },
  {
    id: 'gpt-image-2-6/economy-text-to-image',
    name: 'GPT Image 2.6 Economy',
    description: 'Low-cost GPT Image 2.6 pictures at 1K',
    aspectRatios: GPT_IMAGE_26_ECONOMY_RATIOS, defaultAspectRatio: 'auto',
    maxImages: 0,
    fixedInput: { background: 'auto', output_format: 'png' },
    promptRefinerProfile: 'gpt-image',
  },
  {
    id: 'gpt-image-2-6/economy-image-to-image',
    name: 'GPT Image 2.6 Economy Edit',
    description: 'Low-cost GPT Image 2.6 editing at 1K with up to 16 reference images',
    aspectRatios: GPT_IMAGE_26_ECONOMY_RATIOS, defaultAspectRatio: 'auto',
    imageInputKey: 'input_urls', maxImages: 16, requiresImageInput: true,
    fixedInput: { background: 'auto', output_format: 'png' },
    promptRefinerProfile: 'gpt-image-edit',
  },
  {
    id: 'gpt-image-2-text-to-image',
    name: 'GPT Image 2',
    description: 'GPT Image 2 text-to-image generation via Kie.ai',
    aspectRatios: GPT_IMAGE_2_RATIOS, defaultAspectRatio: 'auto',
    sizeKey: 'resolution', sizes: ['1K', '2K', '4K'],
    sizeExcludedRatios: { '2K': ['5:4', '4:5', '3:1', '1:3', '9:21'], '4K': ['3:1', '1:3', '9:21'] },
    maxImages: 0,
    promptRefinerProfile: 'gpt-image',
  },
  {
    id: 'gpt-image-2-image-to-image',
    name: 'GPT Image 2 Edit',
    description: 'GPT Image 2 image-to-image editing via Kie.ai',
    aspectRatios: GPT_IMAGE_2_RATIOS, defaultAspectRatio: 'auto',
    sizeKey: 'resolution', sizes: ['1K', '2K', '4K'],
    sizeExcludedRatios: { '2K': ['5:4', '4:5', '3:1', '1:3', '9:21'], '4K': ['3:1', '1:3', '9:21'] },
    imageInputKey: 'input_urls', maxImages: 16, requiresImageInput: true,
    promptRefinerProfile: 'gpt-image-edit',
  },
  {
    id: 'flux-2/pro-text-to-image',
    name: 'Flux 2 Pro',
    description: 'Flux 2 Pro text-to-image generation via Kie.ai',
    aspectRatios: FLUX_2_TEXT_RATIOS, defaultAspectRatio: '1:1',
    sizeKey: 'resolution', sizes: ['1K', '2K'],
    maxImages: 0,
    fixedInput: { nsfw_checker: false },
    promptRefinerProfile: 'flux',
  },
  {
    id: 'flux-2/pro-image-to-image',
    name: 'Flux 2 Pro Edit',
    description: 'Flux 2 Pro image-to-image editing via Kie.ai',
    aspectRatios: [...FLUX_2_TEXT_RATIOS, 'auto'], defaultAspectRatio: '1:1',
    sizeKey: 'resolution', sizes: ['1K', '2K'],
    imageInputKey: 'input_urls', maxImages: 8, requiresImageInput: true,
    fixedInput: { nsfw_checker: false },
    promptRefinerProfile: 'flux-edit',
  },
  {
    id: 'flux-3/klein-text-to-image',
    name: 'Flux 3 Klein',
    description: 'Fast, low-cost Flux 3 text-to-image generation',
    aspectRatios: FLUX_3_TEXT_RATIOS, defaultAspectRatio: '1:1',
    sizeKey: 'resolution', sizes: ['1K', '2K', '4K'],
    maxImages: 0,
    // num_images is billed per image; enhance_prompt is off so the visible prompt is what runs.
    fixedInput: { enhance_prompt: false, num_images: 1, output_format: 'png' },
    promptRefinerProfile: 'flux',
  },
  {
    id: 'flux-3/klein-edit-image',
    name: 'Flux 3 Klein Edit',
    description: 'Fast, low-cost Flux 3 editing with up to 10 reference images',
    aspectRatios: [...FLUX_3_TEXT_RATIOS, 'auto'], defaultAspectRatio: 'auto',
    sizeKey: 'resolution', sizes: ['1K', '2K', '4K'],
    imageInputKey: 'image_urls', maxImages: 10, requiresImageInput: true,
    fixedInput: { enhance_prompt: false, num_images: 1, output_format: 'png' },
    promptRefinerProfile: 'flux-edit',
  },
  {
    id: 'seedream/5-5-text-to-image',
    name: 'Seedream 5.5',
    description: 'Seedream 5.5 text-to-image generation via Kie.ai',
    aspectRatios: SEEDREAM_RATIOS, defaultAspectRatio: '1:1',
    sizeKey: 'size', sizes: ['1K', '1.5K', '2K', '3K'],
    maxImages: 0,
    fixedInput: { background: 'auto', nsfw_checker: false, output_format: 'png' },
    promptRefinerProfile: 'seedream-image',
  },
  {
    id: 'seedream/5-5-image-to-image',
    name: 'Seedream 5.5 Edit',
    description: 'Seedream 5.5 editing with up to 10 reference images',
    aspectRatios: [...SEEDREAM_RATIOS, 'auto'], defaultAspectRatio: '1:1',
    sizeKey: 'size', sizes: ['1K', '1.5K', '2K', '3K'],
    sizeExcludedRatios: { '3K': ['auto'] },
    imageInputKey: 'image_urls', maxImages: 10, requiresImageInput: true,
    fixedInput: { background: 'auto', nsfw_checker: false, output_format: 'png' },
    promptRefinerProfile: 'seedream-edit',
  },
  {
    id: 'seedream/5-lite-text-to-image',
    name: 'Seedream 5 Lite',
    description: 'Seedream 5 Lite text-to-image generation via Kie.ai',
    aspectRatios: SEEDREAM_RATIOS, defaultAspectRatio: '1:1',
    maxImages: 0,
    fixedInput: { nsfw_checker: false, output_format: 'png', quality: 'basic' },
    promptRefinerProfile: 'seedream-image',
  },
  {
    id: 'seedream/5-lite-image-to-image',
    name: 'Seedream 5 Lite Edit',
    description: 'Seedream 5 Lite image-to-image editing via Kie.ai',
    aspectRatios: SEEDREAM_RATIOS, defaultAspectRatio: '1:1',
    imageInputKey: 'image_urls', maxImages: 14, requiresImageInput: true,
    fixedInput: { nsfw_checker: false, output_format: 'png', quality: 'basic' },
    promptRefinerProfile: 'seedream-edit',
  },
];

/**
 * Whether a hosted image model accepts this size and aspect ratio together
 * (GPT Image 2.5 wide ratios only at 1K, GPT Image 2 limits at 2K/4K, Seedream 5.5 3K without auto).
 */
export function isKieImageSizeRatioAllowed(provider: string, size: string | undefined, ratio: string | undefined): boolean {
  if (!size || !ratio) return true;
  if (isGptImage25Provider(provider)) return size === '1K' || !GPT_IMAGE_25_1K_ONLY_RATIOS.includes(ratio);
  return !getKieImageModelSpec(provider)?.sizeExcludedRatios?.[size]?.includes(ratio);
}

export function getKieImageModelSpec(provider: string): KieImageModelSpec | undefined {
  return KIE_IMAGE_MODEL_SPECS.find((spec) => spec.id === provider);
}

/** Aspect ratios this model allows at the given size. */
export function getKieImageAspectRatiosForSize(spec: KieImageModelSpec, size: string | undefined): string[] {
  const excluded = (size && spec.sizeExcludedRatios?.[size]) || [];
  return spec.aspectRatios.filter((ratio) => !excluded.includes(ratio));
}

/** Sizes this model allows with the given aspect ratio. */
export function getKieImageSizesForAspectRatio(spec: KieImageModelSpec, aspectRatio: string | undefined): string[] {
  return (spec.sizes ?? []).filter((size) => !aspectRatio || !spec.sizeExcludedRatios?.[size]?.includes(aspectRatio));
}

const SIZE_ORDER = ['1K', '1.5K', '2K', '3K', '4K', '8K'];

/**
 * Returns a size the model accepts. A size the model does not offer (for example 4K
 * saved with Flux 2 Pro, which Kie limits to 2K) becomes the largest size below it.
 */
export function normalizeKieImageSize(spec: KieImageModelSpec, size: string | undefined): string | undefined {
  if (!spec.sizes?.length) return undefined;
  if (size && spec.sizes.includes(size)) return size;
  const requestedRank = size ? SIZE_ORDER.indexOf(size) : -1;
  if (requestedRank < 0) return spec.sizes[0];
  const below = spec.sizes.filter((candidate) => SIZE_ORDER.indexOf(candidate) <= requestedRank);
  return below.at(-1) ?? spec.sizes[0];
}

/**
 * The size a hosted image request actually sends, which is also the size it is billed at.
 * Models without a size field (Flux Kontext, Recraft) and Topaz (2x/4x) keep the value as given.
 */
export function resolveKieImageRequestSize(provider: string, size: string | undefined): string | undefined {
  if (isGptImage25Provider(provider)) return size === '2K' || size === '4K' ? size : '1K';
  const spec = getKieImageModelSpec(provider);
  if (spec) return normalizeKieImageSize(spec, size);
  if (provider === 'topaz/image-upscale') return size === '4x' || size === '4' ? '4x' : '2x';
  return size;
}
