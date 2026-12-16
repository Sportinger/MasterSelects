import { GPT_IMAGE_25_MODELS, GPT_IMAGE_25_ASPECT_RATIOS, GPT_IMAGE_25_RESOLUTIONS, GPT_IMAGE_25_BACKGROUNDS } from '../kieAi/gptImage25';
import type { CatalogEntry } from './types';
import { DEFAULT_ELEVENLABS_MODEL_ID } from '../../stores/flashboardStore/defaults';
import { DEFAULT_SUNO_MODEL_ID, SUNO_MODEL_IDS, SUNO_PROVIDER_ID, SUNO_SOUNDS_PROVIDER_ID } from '../sunoContracts';
import {
  FLUX_KONTEXT_MAX_PROVIDER_ID,
  FLUX_KONTEXT_PRO_PROVIDER_ID,
  KLING_3_ASPECT_RATIOS,
  KLING_3_DURATIONS,
  KLING_3_MODES,
  RECRAFT_CRISP_UPSCALE_PROVIDER_ID,
  RECRAFT_REMOVE_BACKGROUND_PROVIDER_ID,
  SEEDANCE_2_5_ASPECT_RATIOS,
  SEEDANCE_2_ASPECT_RATIOS,
  TOPAZ_IMAGE_UPSCALE_PROVIDER_ID,
  TOPAZ_VIDEO_UPSCALE_PROVIDER_ID,
  VEO_3_1_ASPECT_RATIOS,
  VEO_3_1_PROVIDER_ID,
  VEO_3_1_RESOLUTIONS,
} from '../kieAi/config';
import { KIE_IMAGE_MODEL_SPECS, type KieImageModelSpec } from '../kieAi/imageModels';
import { SEEDANCE_MIN_DURATION, SEEDANCE_MODEL_SPECS, type SeedanceModelSpec } from '../kieAi/seedanceModels';
import { msg } from '../../i18n';

const FLUX_KONTEXT_ASPECT_RATIOS = ['16:9', '21:9', '4:3', '1:1', '3:4', '9:16'];
const KLING_MODE_LABELS = { std: '720p', pro: '1080p', '4K': '4K' };
const SEEDANCE_MODE_LABELS = { '4k': '4K' };
const VEO_MODE_LABELS = { '4k': '4K' };

function toImageCatalogEntry(spec: KieImageModelSpec): CatalogEntry {
  return {
    service: 'cloud',
    providerId: spec.id,
    name: spec.name,
    description: spec.description,
    versions: ['latest'],
    modes: [],
    durations: [],
    aspectRatios: [...spec.aspectRatios],
    supportsTextToVideo: false,
    supportsImageToVideo: false,
    supportsTextToImage: true,
    supportsGenerateAudio: false,
    supportsMultiShot: false,
    ...(spec.sizes?.length ? { imageSizes: [...spec.sizes] } : {}),
    ...(spec.maxImages > 0 ? { maxReferenceImages: spec.maxImages, maxReferenceMedia: spec.maxImages } : {}),
    outputType: 'image',
    promptRefinerProfile: spec.promptRefinerProfile,
    ...(spec.requiresImageInput ? { requiresReferenceMedia: true } : {}),
  };
}

function toSeedanceCatalogEntry(spec: SeedanceModelSpec): CatalogEntry {
  const multimodal = spec.multimodal;
  return {
    service: 'cloud',
    providerId: spec.id,
    name: spec.name,
    description: spec.description,
    versions: ['latest'],
    modes: [...spec.resolutions],
    modeLabels: SEEDANCE_MODE_LABELS,
    modeControlLabel: msg('Resolution'),
    durations: Array.from({ length: spec.maxDuration - SEEDANCE_MIN_DURATION + 1 }, (_, index) => index + SEEDANCE_MIN_DURATION),
    aspectRatios: spec.extendedOptions ? SEEDANCE_2_5_ASPECT_RATIOS : SEEDANCE_2_ASPECT_RATIOS,
    referenceInputKinds: multimodal
      ? ['start-frame', 'end-frame', 'image-reference', 'video-reference', 'audio-reference']
      : ['start-frame', 'end-frame'],
    supportsTextToVideo: true,
    supportsImageToVideo: true,
    supportsGenerateAudio: true,
    supportsMultiShot: false,
    ...(multimodal
      ? {
          maxReferenceImages: multimodal.images,
          maxReferenceVideos: multimodal.videos,
          maxReferenceAudio: multimodal.audios,
          maxReferenceMedia: multimodal.images + multimodal.videos + multimodal.audios,
        }
      : { maxReferenceMedia: 0 }),
    outputType: 'video',
  };
}
const HOSTED_KIE_IMAGE_ENTRIES: CatalogEntry[] = [
  ...GPT_IMAGE_25_MODELS.map((model): CatalogEntry => ({
    service: 'cloud', providerId: model.id, name: model.name,
    description: model.id.includes('flare') ? 'Fast GPT Image 2.5 generation and editing via Kie.ai' : 'GPT Image 2.5 for precise image generation and editing via Kie.ai',
    versions: ['latest'], modes: [...GPT_IMAGE_25_BACKGROUNDS],
    modeLabels: { auto: msg('Auto background'), opaque: msg('Opaque'), transparent: msg('Transparent') },
    modeControlLabel: msg('Background'), durations: [], aspectRatios: GPT_IMAGE_25_ASPECT_RATIOS,
    imageSizes: GPT_IMAGE_25_RESOLUTIONS,
    supportsTextToVideo: false, supportsImageToVideo: false, supportsTextToImage: true,
    supportsGenerateAudio: false, supportsMultiShot: false, outputType: 'image',
    maxReferenceImages: model.edit ? 16 : 0, maxReferenceMedia: model.edit ? 16 : 0,
    requiresReferenceMedia: model.edit, requiredReferenceMediaType: model.edit ? 'image' : undefined,
    promptRefinerProfile: model.edit ? 'gpt-image-edit' : 'gpt-image',
  })),
  ...KIE_IMAGE_MODEL_SPECS.map(toImageCatalogEntry),
  {
    service: 'cloud',
    providerId: FLUX_KONTEXT_PRO_PROVIDER_ID,
    name: 'Flux Kontext Pro',
    description: 'Flux Kontext image generation and single-image editing via Kie.ai',
    versions: ['latest'],
    modes: [],
    durations: [],
    aspectRatios: FLUX_KONTEXT_ASPECT_RATIOS,
    supportsTextToVideo: false,
    supportsImageToVideo: false,
    supportsTextToImage: true,
    supportsGenerateAudio: false,
    supportsMultiShot: false,
    maxReferenceImages: 1,
    maxReferenceMedia: 1,
    outputType: 'image',
    promptRefinerProfile: 'flux-kontext',
    requiredReferenceMediaType: 'image',
  },
  {
    service: 'cloud',
    providerId: FLUX_KONTEXT_MAX_PROVIDER_ID,
    name: 'Flux Kontext Max',
    description: 'Higher-quality Flux Kontext image generation and editing via Kie.ai',
    versions: ['latest'],
    modes: [],
    durations: [],
    aspectRatios: FLUX_KONTEXT_ASPECT_RATIOS,
    supportsTextToVideo: false,
    supportsImageToVideo: false,
    supportsTextToImage: true,
    supportsGenerateAudio: false,
    supportsMultiShot: false,
    maxReferenceImages: 1,
    maxReferenceMedia: 1,
    outputType: 'image',
    promptRefinerProfile: 'flux-kontext',
    requiredReferenceMediaType: 'image',
  },
  {
    service: 'cloud',
    providerId: RECRAFT_REMOVE_BACKGROUND_PROVIDER_ID,
    name: 'Recraft Remove Background',
    description: 'Remove image backgrounds via Kie.ai',
    versions: ['latest'],
    modes: [],
    durations: [],
    aspectRatios: [],
    supportsTextToVideo: false,
    supportsImageToVideo: false,
    supportsTextToImage: true,
    supportsGenerateAudio: false,
    supportsMultiShot: false,
    maxReferenceImages: 1,
    maxReferenceMedia: 1,
    outputType: 'image',
    promptRefinerProfile: 'utility-image',
    requiredReferenceMediaType: 'image',
    requiresPrompt: false,
    requiresReferenceMedia: true,
  },
  {
    service: 'cloud',
    providerId: RECRAFT_CRISP_UPSCALE_PROVIDER_ID,
    name: 'Recraft Crisp Upscale',
    description: 'Crisp image upscaling via Kie.ai',
    versions: ['latest'],
    modes: [],
    durations: [],
    aspectRatios: [],
    supportsTextToVideo: false,
    supportsImageToVideo: false,
    supportsTextToImage: true,
    supportsGenerateAudio: false,
    supportsMultiShot: false,
    maxReferenceImages: 1,
    maxReferenceMedia: 1,
    outputType: 'image',
    promptRefinerProfile: 'utility-image',
    requiredReferenceMediaType: 'image',
    requiresPrompt: false,
    requiresReferenceMedia: true,
  },
  {
    service: 'cloud',
    providerId: TOPAZ_IMAGE_UPSCALE_PROVIDER_ID,
    name: 'Topaz Image Upscale',
    description: 'Topaz image upscaling via Kie.ai',
    versions: ['latest'],
    modes: [],
    durations: [],
    aspectRatios: [],
    supportsTextToVideo: false,
    supportsImageToVideo: false,
    supportsTextToImage: true,
    supportsGenerateAudio: false,
    supportsMultiShot: false,
    imageSizes: ['2x', '4x'],
    maxReferenceImages: 1,
    maxReferenceMedia: 1,
    outputType: 'image',
    promptRefinerProfile: 'utility-image',
    requiredReferenceMediaType: 'image',
    requiresPrompt: false,
    requiresReferenceMedia: true,
  },
];

export function getCatalogEntries(): CatalogEntry[] {
  const entries: CatalogEntry[] = [];

  entries.push({
    service: 'cloud',
    providerId: 'cloud-elevenlabs-tts',
    name: 'ElevenLabs',
    description: 'Hosted text-to-speech generation via MasterSelects Cloud credits',
    versions: [DEFAULT_ELEVENLABS_MODEL_ID],
    modes: [],
    durations: [],
    aspectRatios: [],
    supportsTextToVideo: false,
    supportsImageToVideo: false,
    supportsTextToImage: false,
    supportsTextToAudio: true,
    supportsGenerateAudio: false,
    supportsMultiShot: false,
    outputType: 'audio',
  });

  entries.push({
    service: 'cloud',
    providerId: SUNO_PROVIDER_ID,
    name: 'Suno',
    description: 'Hosted text-to-music generation via MasterSelects Cloud credits',
    versions: [DEFAULT_SUNO_MODEL_ID, ...SUNO_MODEL_IDS.filter((model) => model !== DEFAULT_SUNO_MODEL_ID)],
    modes: [],
    durations: [],
    aspectRatios: [],
    supportsTextToVideo: false,
    supportsImageToVideo: false,
    supportsTextToImage: false,
    supportsTextToAudio: true,
    supportsGenerateAudio: false,
    supportsMultiShot: false,
    outputType: 'audio',
  });

  entries.push({
    service: 'cloud',
    providerId: SUNO_SOUNDS_PROVIDER_ID,
    name: 'Suno Sounds',
    description: 'Hosted text-to-sound generation via MasterSelects Cloud',
    versions: [DEFAULT_SUNO_MODEL_ID, ...SUNO_MODEL_IDS.filter((model) => model !== DEFAULT_SUNO_MODEL_ID)],
    modes: ['one-shot', 'loop'],
    durations: [],
    aspectRatios: [],
    supportsTextToVideo: false,
    supportsImageToVideo: false,
    supportsTextToImage: false,
    supportsTextToAudio: true,
    supportsGenerateAudio: false,
    supportsMultiShot: false,
    outputType: 'audio',
    promptRefinerProfile: 'suno-sounds',
  });

  entries.push({
    service: 'cloud',
    providerId: 'cloud-kling',
    name: 'Kling',
    description: 'Hosted Kling via MasterSelects Cloud',
    versions: ['latest'],
    modes: KLING_3_MODES,
    modeLabels: KLING_MODE_LABELS,
    modeControlLabel: msg('Resolution'),
    durations: KLING_3_DURATIONS,
    aspectRatios: KLING_3_ASPECT_RATIOS,
    referenceInputKinds: ['start-frame', 'end-frame', 'image-reference', 'video-reference'],
    supportsTextToVideo: true,
    supportsImageToVideo: true,
    supportsGenerateAudio: true,
    supportsMultiShot: true,
    maxReferenceMedia: 3,
    outputType: 'video',
  });

  entries.push(...SEEDANCE_MODEL_SPECS.map(toSeedanceCatalogEntry));

  entries.push({
    service: 'cloud',
    providerId: VEO_3_1_PROVIDER_ID,
    name: 'Veo 3.1',
    description: 'Hosted Veo 3.1 Lite via MasterSelects Cloud, 8-second videos',
    versions: ['3.1'],
    modes: VEO_3_1_RESOLUTIONS,
    modeLabels: VEO_MODE_LABELS,
    modeControlLabel: msg('Resolution'),
    durations: [],
    aspectRatios: VEO_3_1_ASPECT_RATIOS,
    referenceInputKinds: ['start-frame', 'end-frame', 'image-reference'],
    supportsTextToVideo: true,
    supportsImageToVideo: true,
    supportsGenerateAudio: false,
    supportsMultiShot: false,
    maxReferenceMedia: 3,
    outputType: 'video',
    promptRefinerProfile: 'veo',
  });

  entries.push({
    service: 'cloud',
    providerId: TOPAZ_VIDEO_UPSCALE_PROVIDER_ID,
    name: 'Topaz Video Upscale',
    description: 'Hosted Topaz video upscaling via MasterSelects Cloud',
    versions: ['latest'],
    modes: ['2x', '4x'],
    modeControlLabel: msg('Scale'),
    durations: [],
    aspectRatios: [],
    referenceInputKinds: ['video-input'],
    supportsTextToVideo: true,
    supportsImageToVideo: false,
    supportsGenerateAudio: false,
    supportsMultiShot: false,
    maxReferenceMedia: 1,
    outputType: 'video',
    promptRefinerProfile: 'utility-video',
    requiredReferenceMediaType: 'video',
    requiresPrompt: false,
    requiresReferenceMedia: true,
  });

  entries.push(...HOSTED_KIE_IMAGE_ENTRIES);

  return entries;
}

export function getCatalogEntry(service: string, providerId: string): CatalogEntry | undefined {
  return getCatalogEntries().find(e => e.service === service && e.providerId === providerId);
}
