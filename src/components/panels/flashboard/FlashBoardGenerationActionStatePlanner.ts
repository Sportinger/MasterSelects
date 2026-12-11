import type { ElevenLabsModelRates } from '../../../services/elevenLabsService';
import { getFlashBoardPriceEstimate, type FlashBoardPriceEstimate } from '../../../services/flashboard/FlashBoardPricing';
import type {
  FlashBoardMediaType,
  FlashBoardMultiShotPrompt,
  FlashBoardOutputType,
  FlashBoardService,
} from '../../../stores/flashboardStore/types';
import { formatNumber, t } from '../../../i18n';

interface GenerationActionStateEntry {
  outputType?: FlashBoardOutputType;
  requiredReferenceMediaType?: FlashBoardMediaType | 'visual';
  requiresPrompt?: boolean;
  requiresReferenceMedia?: boolean;
}

interface BuildFlashBoardGenerationActionStateInput {
  accountAuthenticated: boolean;
  duration: number;
  effectiveGenerateAudio: boolean;
  effectivePrompt: string;
  hasGenerationBoard: boolean;
  hasHostedSession: boolean;
  hasImageReferenceInput: boolean;
  hasReferenceMediaInput: boolean;
  hasVideoReferenceInput: boolean;
  referenceVideoDuration?: number;
  hostedAIEnabled: boolean;
  imageSize: string;
  isAudioMode: boolean;
  isHostedAudioMode: boolean;
  isSunoMode: boolean;
  languageCode: string;
  languageOverride: boolean;
  mode: string;
  maxMultiShots: number;
  modelRates?: ElevenLabsModelRates;
  multiShotDurationTotal: number;
  multiShots: boolean;
  normalizedMultiPrompt: FlashBoardMultiShotPrompt[];
  providerId: string;
  selectedElevenLabsCharacterLimit: number | null;
  selectedEntry: GenerationActionStateEntry | null | undefined;
  seedanceReferenceValidationError: string | null;
  service: FlashBoardService;
  sunoCustomMode: boolean;
  sunoInstrumental: boolean;
  sunoStyle: string;
  supportsMultiShot: boolean;
  version: string;
  voiceId: string;
}

export interface FlashBoardGenerationActionState {
  audioValidationError: string | null;
  backendValidationError: string | null;
  canGenerate: boolean;
  currentPrice: FlashBoardPriceEstimate | null;
  generateActionLabel: string;
  generateButtonLabel: string;
  generateButtonTitle: string;
  multiShotValidationError: string | null;
}

export function getSunoPromptLimit(version: string, customMode: boolean): number {
  if (!customMode) {
    return 500;
  }

  return version === 'V4' ? 3000 : 5000;
}

export function getSunoStyleLimit(version: string): number {
  return version === 'V4' ? 200 : 1000;
}

function buildMultiShotValidationError({
  duration,
  maxMultiShots,
  multiShotDurationTotal,
  multiShots,
  normalizedMultiPrompt,
  supportsMultiShot,
}: Pick<
  BuildFlashBoardGenerationActionStateInput,
  'duration' | 'maxMultiShots' | 'multiShotDurationTotal' | 'multiShots' | 'normalizedMultiPrompt' | 'supportsMultiShot'
>): string | null {
  if (!multiShots) {
    return null;
  }

  if (!supportsMultiShot) {
    return t('Multishot is not available for this model.');
  }

  const maxShots = Math.min(maxMultiShots, Math.max(1, duration));

  if (normalizedMultiPrompt.length < 2) {
    return t('Add at least 2 shots.');
  }

  if (normalizedMultiPrompt.length > maxShots) {
    return t('Use at most {count} shots for {duration}s.', { count: maxShots, duration });
  }

  if (multiShotDurationTotal !== duration) {
    return t('Shot durations must add up to {duration}s.', { duration });
  }

  const emptyShot = normalizedMultiPrompt.find((shot) => shot.prompt.trim().length === 0);
  if (emptyShot) {
    return t('Shot {index} needs a prompt.', { index: emptyShot.index });
  }

  return null;
}

function buildAudioValidationError({
  accountAuthenticated,
  effectivePrompt,
  hostedAIEnabled,
  isAudioMode,
  isSunoMode,
  languageCode,
  languageOverride,
  selectedElevenLabsCharacterLimit,
  service,
  sunoCustomMode,
  sunoStyle,
  version,
  voiceId,
}: BuildFlashBoardGenerationActionStateInput): string | null {
  if (!isAudioMode) {
    return null;
  }

  if (isSunoMode) {
    if (service === 'cloud') {
      if (!accountAuthenticated) {
        return t('Choose a plan to use MasterSelects Cloud music.');
      }

      if (!hostedAIEnabled) {
        return t('Enable hosted credits to generate cloud music.');
      }
    }

    const promptLimit = getSunoPromptLimit(version, sunoCustomMode);
    const styleLimit = getSunoStyleLimit(version);

    if (effectivePrompt.length > promptLimit) {
      return t('Prompt exceeds the selected Suno limit of {limit} characters.', { limit: formatNumber(promptLimit) });
    }

    if (sunoCustomMode) {
      if (!sunoStyle.trim()) {
        return t('Add a Suno style.');
      }

      if (sunoStyle.length > styleLimit) {
        return t('Style exceeds the selected Suno limit of {limit} characters.', { limit: formatNumber(styleLimit) });
      }
    }

    return null;
  }

  if (!accountAuthenticated) {
    return t('Choose a plan to use MasterSelects Cloud speech.');
  }

  if (!hostedAIEnabled) {
    return t('Enable hosted credits to generate cloud speech.');
  }

  if (!voiceId.trim()) {
    return t('Add an ElevenLabs voice ID.');
  }

  if (!version.trim()) {
    return t('Choose an ElevenLabs model.');
  }

  if (languageOverride && !languageCode.trim()) {
    return t('Add a language code or turn language override off.');
  }

  if (
    selectedElevenLabsCharacterLimit !== null
    && effectivePrompt.length > selectedElevenLabsCharacterLimit
  ) {
    return t('Text exceeds the selected model limit of {limit} characters.', { limit: formatNumber(selectedElevenLabsCharacterLimit) });
  }

  return null;
}

function buildBackendValidationError({
  hasHostedSession,
  hasImageReferenceInput,
  hasReferenceMediaInput,
  hasVideoReferenceInput,
  isHostedAudioMode,
  selectedEntry,
  service,
}: BuildFlashBoardGenerationActionStateInput): string | null {
  if (selectedEntry?.requiresReferenceMedia && !hasReferenceMediaInput) {
    if (selectedEntry.requiredReferenceMediaType === 'video') {
      return t('Add a reference video for this model.');
    }
    if (selectedEntry.requiredReferenceMediaType === 'image') {
      return t('Add a reference image for this model.');
    }
    return t('Add a visual reference for this model.');
  }

  if (selectedEntry?.requiredReferenceMediaType === 'image' && !hasImageReferenceInput) {
    return t('Add a reference image for this model.');
  }

  if (selectedEntry?.requiredReferenceMediaType === 'video' && !hasVideoReferenceInput) {
    return t('Add a reference video for this model.');
  }

  if (service !== 'cloud') {
    return t('This provider route is no longer available. Choose a hosted model.');
  }

  if (service === 'cloud' && !isHostedAudioMode && !hasHostedSession) {
    return t('Choose a plan to use MasterSelects Cloud generation.');
  }

  return null;
}

export function buildFlashBoardGenerationActionState(input: BuildFlashBoardGenerationActionStateInput): FlashBoardGenerationActionState {
  const multiShotValidationError = buildMultiShotValidationError(input);
  const audioValidationError = buildAudioValidationError(input);
  const backendValidationError = buildBackendValidationError(input);
  const currentPrice = input.selectedEntry
    ? getFlashBoardPriceEstimate({
      service: input.service,
      providerId: input.providerId,
      outputType: input.selectedEntry.outputType,
      mode: input.mode,
      duration: input.duration,
      imageSize: input.imageSize,
      modelId: input.version,
      modelRates: input.modelRates,
      text: input.effectivePrompt,
      generateAudio: input.effectiveGenerateAudio,
      multiShots: input.multiShots,
      hasVideoInput: input.hasVideoReferenceInput,
      videoInputDuration: input.referenceVideoDuration,
    })
    : null;
  const generateActionLabel = input.isSunoMode ? t('Compose') : input.isAudioMode ? t('Speak') : t('Generate');
  const generateButtonLabel = currentPrice
    ? `${generateActionLabel} - ${currentPrice.compactLabel}`
    : generateActionLabel;
  const generateButtonTitle = currentPrice
    ? t('{label} (Ctrl+Enter)', { label: currentPrice.fullLabel })
    : t('{label} (Ctrl+Enter)', { label: generateActionLabel });
  const promptReady = input.selectedEntry?.requiresPrompt === false
    || input.effectivePrompt.trim().length > 0
    || (input.isSunoMode && input.sunoCustomMode && input.sunoInstrumental);
  const canGenerate = Boolean(input.hasGenerationBoard && input.selectedEntry && promptReady)
    && !multiShotValidationError
    && !audioValidationError
    && !input.seedanceReferenceValidationError
    && !backendValidationError;

  return {
    audioValidationError,
    backendValidationError,
    canGenerate,
    currentPrice,
    generateActionLabel,
    generateButtonLabel,
    generateButtonTitle,
    multiShotValidationError,
  };
}
