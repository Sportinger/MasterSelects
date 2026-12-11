import { getSeedanceModelSpec, isSeedanceExtendedModel, isSeedanceModel } from '../kieAi/seedanceModels';
import { msg } from '../../i18n';

/** Seedance 2.0 family (2.0, Fast, Mini): exact first/last frames only. */
export function isSeedance2ProviderId(providerId: string): boolean {
  return isSeedanceModel(providerId) && !isSeedanceExtendedModel(providerId);
}

export function isSeedanceProviderId(providerId: string): boolean {
  return isSeedanceModel(providerId);
}

export interface SeedanceReferenceValidationInput {
  audioReferenceCount?: number;
  audioReferenceDuration?: number;
  hasExactFrames?: boolean;
  hasReferenceMedia: boolean;
  imageReferenceCount?: number;
  providerId: string;
  videoReferenceCount?: number;
  videoReferenceDuration?: number;
}

export function getSeedanceReferenceValidationError(input: SeedanceReferenceValidationInput): string | null {
  if (isSeedance2ProviderId(input.providerId)) {
    return input.hasReferenceMedia
      ? msg('Seedance 2.0 multimodal references are temporarily disabled. Use the IN and OUT frame slots for exact first/last-frame mode.')
      : null;
  }

  if (!isSeedanceExtendedModel(input.providerId)) {
    return null;
  }

  if (input.hasExactFrames && input.hasReferenceMedia) {
    return msg('Seedance 2.5 exact first/last frames and multimodal references are separate modes. Remove one set of inputs.');
  }

  const imageCount = input.imageReferenceCount ?? 0;
  const videoCount = input.videoReferenceCount ?? 0;
  const audioCount = input.audioReferenceCount ?? 0;
  const limits = getSeedanceModelSpec(input.providerId)?.multimodal;
  if (limits && limits.images < 30) {
    // Seedance 2.5 Flash: 10 pictures, 5 videos, 5 sounds.
    if (imageCount > limits.images) return msg('Seedance 2.5 Flash accepts at most 10 reference images.');
    if (videoCount > limits.videos) return msg('Seedance 2.5 Flash accepts at most 5 reference videos.');
    if (audioCount > limits.audios) return msg('Seedance 2.5 Flash accepts at most 5 reference audio files.');
  }
  if (imageCount + videoCount + audioCount > 50) {
    return msg('Seedance 2.5 accepts at most 50 multimodal references.');
  }
  if (imageCount > 30) return msg('Seedance 2.5 accepts at most 30 reference images.');
  if (videoCount > 10) return msg('Seedance 2.5 accepts at most 10 reference videos.');
  if (audioCount > 10) return msg('Seedance 2.5 accepts at most 10 reference audio files.');
  if ((input.videoReferenceDuration ?? 0) > 30) {
    return msg('Seedance 2.5 reference videos may total at most 30 seconds.');
  }
  if ((input.audioReferenceDuration ?? 0) > 30) {
    return msg('Seedance 2.5 reference audio may total at most 30 seconds.');
  }

  return null;
}
