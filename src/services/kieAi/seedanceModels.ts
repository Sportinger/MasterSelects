/**
 * Kie.ai Seedance model contracts, checked 2026-12-11 against
 * https://docs.kie.ai/market/bytedance/seedance-2 (and -2-fast, -2-mini, -2-5, -2-5-flash).
 * Shared by the hosted boundary and the generation UI; no provider orchestration.
 */
export interface SeedanceMultimodalLimits {
  images: number;
  videos: number;
  audios: number;
  /** Total seconds for all reference videos, and separately for all reference audio. */
  mediaSeconds: number;
}

export interface SeedanceModelSpec {
  id: string;
  name: string;
  description: string;
  resolutions: readonly string[];
  maxDuration: number;
  /** null: the editor sends exact first/last frames only (references stay disabled for this model). */
  multimodal: SeedanceMultimodalLimits | null;
  /** Seedance 2.5 family: return_last_frame, web_search, output_format and adaptive ratio. */
  extendedOptions: boolean;
}

export const SEEDANCE_MODEL_SPECS: readonly SeedanceModelSpec[] = [
  {
    id: 'bytedance/seedance-2-5',
    name: 'Seedance 2.5',
    description: 'Hosted Seedance 2.5 with up to 30-second multimodal video generation',
    resolutions: ['480p', '720p', '1080p', '4k'],
    maxDuration: 30,
    multimodal: { images: 30, videos: 10, audios: 10, mediaSeconds: 30 },
    extendedOptions: true,
  },
  {
    id: 'bytedance/seedance-2-5-flash',
    name: 'Seedance 2.5 Flash',
    description: 'Faster, cheaper Seedance 2.5 with multimodal references',
    resolutions: ['480p', '720p'],
    maxDuration: 30,
    multimodal: { images: 10, videos: 5, audios: 5, mediaSeconds: 30 },
    extendedOptions: true,
  },
  {
    id: 'bytedance/seedance-2',
    name: 'Seedance 2.0',
    description: 'Hosted Seedance 2.0 with exact first/last-frame inputs',
    resolutions: ['480p', '720p', '1080p', '4k'],
    maxDuration: 15,
    multimodal: null,
    extendedOptions: false,
  },
  {
    id: 'bytedance/seedance-2-fast',
    name: 'Seedance 2.0 Fast',
    description: 'Hosted Seedance 2.0 Fast with exact first/last-frame inputs',
    resolutions: ['480p', '720p'],
    maxDuration: 15,
    multimodal: null,
    extendedOptions: false,
  },
  {
    id: 'bytedance/seedance-2-mini',
    name: 'Seedance 2.0 Mini',
    description: 'Lowest-cost Seedance 2.0 with exact first/last-frame inputs',
    resolutions: ['480p', '720p'],
    maxDuration: 15,
    multimodal: null,
    extendedOptions: false,
  },
];

export const SEEDANCE_MIN_DURATION = 4;

export function getSeedanceModelSpec(provider: string | undefined): SeedanceModelSpec | undefined {
  return SEEDANCE_MODEL_SPECS.find((spec) => spec.id === provider);
}

export function isSeedanceModel(provider: string | undefined): boolean {
  return getSeedanceModelSpec(provider) !== undefined;
}

/** Seedance 2.5 family (2.5, 2.5 Flash): multimodal references, adaptive ratio, MOV, web search, last frame. */
export function isSeedanceExtendedModel(provider: string | undefined): boolean {
  return getSeedanceModelSpec(provider)?.extendedOptions === true;
}

/** Returns a resolution the model accepts; unknown or unsupported values fall back to 720p. */
export function normalizeSeedanceResolution(provider: string | undefined, mode: string | undefined): string {
  const spec = getSeedanceModelSpec(provider);
  const requested = mode === '4K' ? '4k' : mode;
  return requested && spec?.resolutions.includes(requested) ? requested : '720p';
}

export function normalizeSeedanceDuration(provider: string | undefined, duration: number): number {
  const maximum = getSeedanceModelSpec(provider)?.maxDuration ?? 15;
  const value = Number.isFinite(duration) ? Math.floor(duration) : 5;
  return Math.max(SEEDANCE_MIN_DURATION, Math.min(maximum, value));
}
