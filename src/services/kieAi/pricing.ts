/**
 * Kie.ai vendor prices in Kie credits, shared by the hosted Cloudflare routes
 * and the generation UI so both quote the same amount.
 *
 * Source: https://kie.ai/pricing (machine-readable list
 * `POST https://api.kie.ai/client/v1/model-pricing/page`), checked 2026-12-11.
 * 1 Kie credit = 0.005 USD. Hosted customer credits are Kie credits × 6 to keep
 * margin after VAT, Stripe and FX, rounded up to whole credits.
 */
export const KIE_PRICING_CHECKED_AT = '2026-12-11';
export const KIEAI_USD_PER_CREDIT = 0.005;
export const HOSTED_KIE_CREDIT_MULTIPLIER = 6;
const ROUNDING_EPSILON = 1e-9;

/** Converts Kie vendor credits into whole hosted MasterSelects credits. */
export function toHostedKieCredits(vendorCredits: number): number {
  return Math.ceil(vendorCredits * HOSTED_KIE_CREDIT_MULTIPLIER - ROUNDING_EPSILON);
}

export interface KieVideoSecondRate {
  /** Kie credits per output second without sound or video input. */
  normal: number;
  /** Kie credits per second with generated sound, when the model charges extra for it. */
  audio?: number;
  /** Kie credits per second (output + input video seconds) when a reference video is used. */
  videoInput?: number;
}

export const KLING_3_CREDITS_PER_SECOND: Record<string, KieVideoSecondRate> = {
  std: { normal: 15.1, audio: 22.7 },
  pro: { normal: 20.2, audio: 30.2 },
  '4K': { normal: 75.5, audio: 75.5 },
};

export const SEEDANCE_CREDITS_PER_SECOND: Record<string, Record<string, KieVideoSecondRate>> = {
  'bytedance/seedance-2': {
    '480p': { normal: 19, videoInput: 11.5 },
    '720p': { normal: 41, videoInput: 25 },
    '1080p': { normal: 102, videoInput: 62 },
    '4k': { normal: 208, videoInput: 128 },
  },
  'bytedance/seedance-2-fast': {
    '480p': { normal: 11.7, videoInput: 6.8 },
    '720p': { normal: 24.8, videoInput: 15 },
  },
  'bytedance/seedance-2-mini': {
    '480p': { normal: 3.8, videoInput: 2.4 },
    '720p': { normal: 8.2, videoInput: 5 },
  },
  'bytedance/seedance-2-5': {
    '480p': { normal: 28, videoInput: 17 },
    '720p': { normal: 63, videoInput: 38 },
    '1080p': { normal: 158, videoInput: 95 },
    '4k': { normal: 251, videoInput: 155 },
  },
  'bytedance/seedance-2-5-flash': {
    '480p': { normal: 18.5, videoInput: 11.5 },
    '720p': { normal: 41, videoInput: 25.5 },
  },
};

/** Veo 3.1 Lite is charged per finished video, independent of the 4/6/8 s length. */
export const VEO_3_1_LITE_CREDITS_PER_VIDEO: Record<string, number> = {
  '720p': 30,
  '1080p': 35,
  '4k': 150,
};

/** Topaz Video Upscale, per second of video. */
export const TOPAZ_VIDEO_CREDITS_PER_SECOND: Record<string, number> = {
  '1': 8,
  '2': 8,
  '4': 14,
};

export const SUNO_MUSIC_CREDITS_PER_REQUEST = 12;
export const SUNO_SOUNDS_CREDITS_PER_REQUEST = 2.5;

interface KieImagePrice {
  /** Kie credits per output image, keyed by the size value the editor sends. */
  bySize: Record<string, number>;
  /** Extra Kie credits for each input image (Seedream 5.5). */
  perInputImage?: number;
}

const GPT_IMAGE_TIERED = { '1K': 6, '2K': 10, '4K': 16 };
const NANO_BANANA_LOW = { '1K': 4, '2K': 6, '4K': 9 };

const KIE_IMAGE_PRICES: Record<string, KieImagePrice> = {
  'nano-banana-2': { bySize: { '1K': 8, '2K': 12, '4K': 18 } },
  'nano-banana-pro': { bySize: { '1K': 18, '2K': 18, '4K': 24 } },
  'nano-banana-2-1': { bySize: NANO_BANANA_LOW },
  'nano-banana-3': { bySize: { ...NANO_BANANA_LOW, '8K': 18 } },
  'nano-banana-2-lite': { bySize: { '1K': 4 } },
  'gpt-image-2-5-flare-text-to-image': { bySize: GPT_IMAGE_TIERED },
  'gpt-image-2-5-flare-image-to-image': { bySize: GPT_IMAGE_TIERED },
  'gpt-image-2-5-sunburst-text-to-image': { bySize: GPT_IMAGE_TIERED },
  'gpt-image-2-5-sunburst-image-to-image': { bySize: GPT_IMAGE_TIERED },
  'gpt-image-2-text-to-image': { bySize: GPT_IMAGE_TIERED },
  'gpt-image-2-image-to-image': { bySize: GPT_IMAGE_TIERED },
  'gpt-image-2-6/economy-text-to-image': { bySize: { '1K': 5 } },
  'gpt-image-2-6/economy-image-to-image': { bySize: { '1K': 5 } },
  'flux-2/pro-text-to-image': { bySize: { '1K': 5, '2K': 7 } },
  'flux-2/pro-image-to-image': { bySize: { '1K': 5, '2K': 7 } },
  'flux-3/klein-text-to-image': { bySize: { '1K': 1.6, '2K': 2.5, '4K': 6.5 } },
  'flux-3/klein-edit-image': { bySize: { '1K': 1.6, '2K': 2.5, '4K': 6.5 } },
  'seedream/5-lite-text-to-image': { bySize: { '1K': 5.5 } },
  'seedream/5-lite-image-to-image': { bySize: { '1K': 5.5 } },
  'seedream/5-5-text-to-image': { bySize: { '1K': 3.6, '1.5K': 3.6, '2K': 6.3, '3K': 14.2 } },
  'seedream/5-5-image-to-image': {
    bySize: { '1K': 3.6, '1.5K': 3.6, '2K': 6.3, '3K': 14.2 },
    perInputImage: 1.44,
  },
  'flux-kontext-pro': { bySize: { '1K': 5 } },
  'flux-kontext-max': { bySize: { '1K': 10 } },
  'recraft/remove-background': { bySize: { '1K': 1 } },
  'recraft/crisp-upscale': { bySize: { '1K': 0.5 } },
  // Kie prices Topaz by output tier (2K / 4K); the editor maps 2x → 2K and 4x → 4K.
  'topaz/image-upscale': { bySize: { '2x': 10, '4x': 20 } },
};

/**
 * Kie credits for one image job, or null when the model has no verified price.
 * Single-price models ignore the size; sized models use their first size as default.
 */
export function getKieImageVendorCredits(
  provider: string,
  size: string | undefined,
  inputImageCount = 0,
): number | null {
  const price = KIE_IMAGE_PRICES[provider];
  if (!price) return null;
  const sizes = Object.keys(price.bySize);
  const base = (size ? price.bySize[size] : undefined) ?? (sizes.length === 1 || !size ? price.bySize[sizes[0]] : undefined);
  if (base === undefined) return null;
  return base + (price.perInputImage ?? 0) * Math.max(0, inputImageCount);
}

export function hasKieImagePrice(provider: string): boolean {
  return provider in KIE_IMAGE_PRICES;
}
