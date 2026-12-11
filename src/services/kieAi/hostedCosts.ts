/**
 * Hosted MasterSelects credit prices for Kie.ai jobs. The server bills with these functions and
 * the editor shows the same numbers, so a quote and the charge cannot drift apart.
 * Rates and their source: ./pricing.ts.
 */
import {
  KLING_3_CREDITS_PER_SECOND,
  SEEDANCE_CREDITS_PER_SECOND,
  SUNO_MUSIC_CREDITS_PER_REQUEST,
  SUNO_SOUNDS_CREDITS_PER_REQUEST,
  TOPAZ_VIDEO_CREDITS_PER_SECOND,
  VEO_3_1_LITE_CREDITS_PER_VIDEO,
  getKieImageVendorCredits,
  toHostedKieCredits,
} from './pricing';
import {
  SEEDANCE_MIN_DURATION,
  getSeedanceModelSpec,
  normalizeSeedanceDuration,
  normalizeSeedanceResolution,
} from './seedanceModels';

export function calculateHostedKlingCost(
  mode: string,
  duration: number,
  sound: boolean,
  multiShots = false,
): number {
  const normalizedMode = mode === 'pro' || mode === '4K' ? mode : 'std';
  const durationSeconds = Math.max(3, Math.min(15, Math.floor(duration)));
  const effectiveSound = multiShots ? true : sound;
  const rate = KLING_3_CREDITS_PER_SECOND[normalizedMode];
  return toHostedKieCredits(durationSeconds * (effectiveSound ? rate.audio ?? rate.normal : rate.normal));
}

/** Throws when Kie publishes no price for the model and resolution. */
export function calculateHostedSeedanceCost(
  provider: string,
  mode: string | undefined,
  duration: number,
  hasVideoInput = false,
  videoInputDuration = 0,
): number {
  const normalizedProvider = getSeedanceModelSpec(provider)?.id ?? 'bytedance/seedance-2';
  const normalizedMode = normalizeSeedanceResolution(normalizedProvider, mode);
  const durationSeconds = normalizeSeedanceDuration(
    normalizedProvider,
    Number.isFinite(duration) ? duration : SEEDANCE_MIN_DURATION,
  );
  const rates = SEEDANCE_CREDITS_PER_SECOND[normalizedProvider]?.[normalizedMode];
  if (!rates) {
    throw new Error(`No verified Kie.ai price for ${normalizedProvider} at ${normalizedMode}.`);
  }
  const billedDuration = hasVideoInput
    ? durationSeconds + Math.max(0, Math.min(30, videoInputDuration))
    : durationSeconds;
  return toHostedKieCredits(billedDuration * (hasVideoInput ? rates.videoInput ?? rates.normal : rates.normal));
}

/** Hosted credits for one image job, or null when Kie has no verified price for this model and size. */
export function calculateHostedImageCost(provider: string, resolution?: string, inputImageCount = 0): number | null {
  const vendorCredits = getKieImageVendorCredits(provider, resolution, inputImageCount);
  return vendorCredits === null ? null : toHostedKieCredits(vendorCredits);
}

export function normalizeVeoResolution(value: string | undefined): '720p' | '1080p' | '4k' {
  return value === '1080p' || value === '4k' ? value : '720p';
}

/** Veo 3.1 Lite is charged per finished video (4, 6 or 8 s cost the same). */
export function calculateHostedVeoCost(resolution: string | undefined): number {
  return toHostedKieCredits(VEO_3_1_LITE_CREDITS_PER_VIDEO[normalizeVeoResolution(resolution)]);
}

export function normalizeUpscaleFactor(value: string | undefined): '2' | '4' {
  return value === '4' || value === '4x' || value === '4X' ? '4' : '2';
}

/** Topaz Video Upscale is charged per second of the uploaded video. */
export function calculateHostedTopazVideoCost(factor: string | undefined, videoSeconds: number): number {
  const seconds = Math.max(1, Math.ceil(Number.isFinite(videoSeconds) ? videoSeconds : 1));
  return toHostedKieCredits(seconds * TOPAZ_VIDEO_CREDITS_PER_SECOND[normalizeUpscaleFactor(factor)]);
}

export function calculateHostedSunoCost(kind: 'music' | 'sounds' = 'music'): number {
  return toHostedKieCredits(kind === 'sounds' ? SUNO_SOUNDS_CREDITS_PER_REQUEST : SUNO_MUSIC_CREDITS_PER_REQUEST);
}
