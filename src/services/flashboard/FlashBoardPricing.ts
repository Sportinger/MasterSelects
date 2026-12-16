import type { FlashBoardGenerationRequest } from '../../stores/flashboardStore/types';
import {
  calculateHostedImageCost,
  calculateHostedKlingCost,
  calculateHostedSeedanceCost,
  calculateHostedSunoCost,
  calculateHostedTopazVideoCost,
  calculateHostedVeoCost,
} from '../kieAi/hostedCosts';
import { resolveKieImageRequestSize } from '../kieAi/imageModels';
import { hasKieImagePrice } from '../kieAi/pricing';
import { isSeedanceModel } from '../kieAi/seedanceModels';
import { estimateHostedElevenLabsSpeechCredits, type ElevenLabsModelRates } from '../elevenLabsService';
import { SUNO_SOUNDS_PROVIDER_ID, SUNO_PROVIDER_ID } from '../sunoContracts';
import type { CatalogEntry } from './types';

export { HOSTED_KIE_CREDIT_MULTIPLIER, KIEAI_USD_PER_CREDIT } from '../kieAi/pricing';
/** Kie.ai prices checked 2026-12-11 (src/services/kieAi/pricing.ts). */
export const FLASHBOARD_PRICING_VERSION = 'flashboard-pricing-2026-12-11-v1';

type PricingService = CatalogEntry['service'];

export interface FlashBoardPriceEstimate {
  compactLabel: string;
  fullLabel: string;
}

export type FlashBoardPriceUnit = 'hosted-credit' | 'kie-credit' | 'usd';

/**
 * Machine-readable pricing used by approval gates. UI labels remain a
 * presentation concern and must never be parsed to recover spend limits.
 */
export interface FlashBoardPriceQuote {
  amount: number;
  exact: true;
  pricingVersion: string;
  unit: FlashBoardPriceUnit;
}

export interface FlashBoardPricingInput {
  duration?: number;
  generateAudio?: boolean;
  imageSize?: string;
  mode?: string;
  modelId?: string;
  modelRates?: ElevenLabsModelRates;
  multiShots?: boolean;
  outputType?: FlashBoardGenerationRequest['outputType'];
  providerId: string;
  service: PricingService;
  text?: string;
  hasVideoInput?: boolean;
  /** Reference images sent with an image job (Seedream 5.5 edit charges per input image). */
  referenceImageCount?: number;
  videoInputDuration?: number;
}

function quote(
  amount: number,
  unit: FlashBoardPriceUnit,
  pricingVersion = FLASHBOARD_PRICING_VERSION,
): FlashBoardPriceQuote {
  return {
    amount,
    exact: true,
    pricingVersion,
    unit,
  };
}

function credits(amount: number): FlashBoardPriceEstimate {
  return {
    compactLabel: `${amount} cr`,
    fullLabel: `${amount} credits`,
  };
}

function calculateHostedKlingAmount(input: FlashBoardPricingInput): number {
  return calculateHostedKlingCost(
    input.mode ?? 'std',
    typeof input.duration === 'number' && Number.isFinite(input.duration) ? input.duration : 5,
    Boolean(input.generateAudio),
    Boolean(input.multiShots),
  );
}

function isImagePricing(input: FlashBoardPricingInput): boolean {
  return input.outputType === 'image' || (input.outputType === undefined && hasKieImagePrice(input.providerId));
}

function calculateHostedImageAmount(input: FlashBoardPricingInput): number | null {
  return calculateHostedImageCost(
    input.providerId,
    resolveKieImageRequestSize(input.providerId, input.imageSize),
    input.referenceImageCount ?? 0,
  );
}

function calculateHostedSeedanceAmount(input: FlashBoardPricingInput): number | null {
  try {
    return calculateHostedSeedanceCost(
      input.providerId,
      input.mode,
      input.duration ?? Number.NaN,
      Boolean(input.hasVideoInput),
      input.videoInputDuration ?? 0,
    );
  } catch {
    return null;
  }
}

/** Veo 3.1 Lite (per video) and Topaz video (per input second); other providers have no hosted price here. */
function calculateHostedSpecialVideoAmount(input: FlashBoardPricingInput): number | null {
  if (input.providerId === 'veo-3.1') return calculateHostedVeoCost(input.mode);
  if (input.providerId === 'topaz/video-upscale') {
    return input.videoInputDuration && input.videoInputDuration > 0
      ? calculateHostedTopazVideoCost(input.mode, input.videoInputDuration)
      : null;
  }
  return null;
}

function calculateHostedVideoAmount(input: FlashBoardPricingInput): number | null {
  if (isSeedanceModel(input.providerId)) return calculateHostedSeedanceAmount(input);
  if (input.providerId === 'cloud-kling') return calculateHostedKlingAmount(input);
  return calculateHostedSpecialVideoAmount(input);
}

function buildHostedElevenLabsEstimate(input: FlashBoardPricingInput): FlashBoardPriceEstimate | null {
  const text = input.text?.trim() ?? '';
  if (!text) {
    return null;
  }

  const estimate = estimateHostedElevenLabsSpeechCredits(
    text,
    input.modelId ?? 'eleven_multilingual_v2',
    input.modelRates,
  );

  return {
    compactLabel: `${estimate.creditsRequired} cr`,
    fullLabel: `${estimate.creditsRequired} credits for ${estimate.textCharacters.toLocaleString()} chars`,
  };
}

export function getFlashBoardPriceQuote(
  input: FlashBoardPricingInput,
): FlashBoardPriceQuote | null {
  if (input.outputType === 'audio') {
    // Hosted speech can charge a provider-reported character count and hosted
    // Suno does not yet replay task creation safely. Keep both outside the
    // exact approval API until those server contracts are durable.
    return null;
  }

  if (input.service !== 'cloud') return null;
  const amount = isImagePricing(input)
    ? calculateHostedImageAmount(input)
    : calculateHostedVideoAmount(input);
  return amount == null ? null : quote(amount, 'hosted-credit');
}

export function getFlashBoardPriceEstimate(input: FlashBoardPricingInput): FlashBoardPriceEstimate | null {
  if (input.service !== 'cloud') return null;

  if (input.outputType === 'audio') {
    if (input.providerId === SUNO_PROVIDER_ID) return credits(calculateHostedSunoCost('music'));
    if (input.providerId === SUNO_SOUNDS_PROVIDER_ID) return credits(calculateHostedSunoCost('sounds'));
    return buildHostedElevenLabsEstimate(input);
  }

  const amount = isImagePricing(input)
    ? calculateHostedImageAmount(input)
    : calculateHostedVideoAmount(input);
  return amount == null ? null : credits(amount);
}

export function getCatalogEntryPriceEstimate(
  entry: CatalogEntry,
  overrides: Partial<Omit<FlashBoardPricingInput, 'providerId' | 'service'>> = {},
): FlashBoardPriceEstimate | null {
  return getFlashBoardPriceEstimate({
    duration: entry.durations.includes(overrides.duration ?? -1) ? overrides.duration : entry.durations[0],
    generateAudio: overrides.generateAudio ?? false,
    hasVideoInput: overrides.hasVideoInput,
    imageSize: entry.imageSizes?.includes(overrides.imageSize ?? '') ? overrides.imageSize : entry.imageSizes?.[0],
    mode: entry.modes.includes(overrides.mode ?? '') ? overrides.mode : entry.modes[0],
    multiShots: overrides.multiShots ?? false,
    outputType: overrides.outputType ?? entry.outputType,
    providerId: entry.providerId,
    service: entry.service,
    videoInputDuration: overrides.videoInputDuration,
  });
}
