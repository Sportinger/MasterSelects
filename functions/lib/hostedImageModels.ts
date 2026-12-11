import { GPT_IMAGE_25_MODELS, getGptImage25ValidationError, isGptImage25Provider, type GptImage25Background } from '../../src/services/kieAi/gptImage25';
import {
  getKieImageAspectRatiosForSize,
  getKieImageModelSpec,
  normalizeKieImageSize,
  resolveKieImageRequestSize,
} from '../../src/services/kieAi/imageModels';

export interface HostedImageParams {
  aspectRatio?: string;
  background?: GptImage25Background;
  imageInputs?: string[];
  negativePrompt?: string;
  outputFormat?: 'png' | 'jpeg' | 'webp';
  prompt: string;
  provider: string;
  resolution?: string;
}

export function normalizeImageResolution(resolution?: string): '1K' | '2K' | '4K' {
  if (resolution === '2K' || resolution === '4K') {
    return resolution;
  }

  return '1K';
}

/** Size the hosted request will actually send for this provider (also the size it is billed at). */
export function resolveHostedImageSize(provider: string, resolution: string | undefined): string | undefined {
  return resolveKieImageRequestSize(provider, resolution);
}

function buildGptImage25Input(params: HostedImageParams, imageInputs: string[]): Record<string, unknown> {
  const model = GPT_IMAGE_25_MODELS.find((candidate) => candidate.id === params.provider)!;
  const resolution = normalizeImageResolution(params.resolution);
  const input: Record<string, unknown> = {
    aspect_ratio: params.aspectRatio ?? 'auto',
    prompt: params.prompt,
    resolution,
  };
  if (model.edit && imageInputs.length > 0) input.input_urls = imageInputs.slice(0, 16);
  // Kie accepts `background` only at 1K (docs 2026-12-11).
  if (resolution === '1K') input.background = params.background ?? 'auto';
  return input;
}

export function buildHostedMarketImageInput(params: HostedImageParams, imageInputs: string[]): Record<string, unknown> {
  const error = getGptImage25ValidationError({ ...params, imageInputs });
  if (error) throw new Error(error);
  if (isGptImage25Provider(params.provider)) return buildGptImage25Input(params, imageInputs);

  const spec = getKieImageModelSpec(params.provider);
  if (!spec) {
    throw new Error(`Unsupported hosted image provider: ${params.provider}`);
  }
  const effectiveImageInputs = imageInputs.slice(0, spec.maxImages);

  if (spec.requiresImageInput && effectiveImageInputs.length === 0) {
    throw new Error('Add at least one reference image for this hosted image model.');
  }

  const size = normalizeKieImageSize(spec, params.resolution);
  const allowedRatios = getKieImageAspectRatiosForSize(spec, size);
  const input: Record<string, unknown> = {
    ...spec.fixedInput,
    aspect_ratio: params.aspectRatio && allowedRatios.includes(params.aspectRatio)
      ? params.aspectRatio
      : spec.defaultAspectRatio,
    prompt: params.prompt,
  };

  if (spec.imageInputKey && effectiveImageInputs.length > 0) {
    input[spec.imageInputKey] = effectiveImageInputs;
  }

  if (spec.sizeKey && size) {
    input[spec.sizeKey] = size;
  }

  return input;
}
