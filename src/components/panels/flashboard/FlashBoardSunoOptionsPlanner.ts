import {
  DEFAULT_SUNO_AUDIO_WEIGHT,
  DEFAULT_SUNO_MODEL_ID,
  DEFAULT_SUNO_STYLE_WEIGHT,
  DEFAULT_SUNO_WEIRDNESS_CONSTRAINT,
  SUNO_MODEL_IDS,
  type SunoModelId,
  type SunoVocalGender,
} from '../../../services/sunoContracts';
import { t } from '../../../i18n';

export interface FlashBoardSunoOption {
  id: string;
  label: string;
}

export interface FlashBoardSunoOptionsState {
  currentModelId: SunoModelId;
  modelButtonLabel: string;
  modelOptions: FlashBoardSunoOption[];
  tuningChanged: boolean;
  vocalGenderOptions: FlashBoardSunoOption[];
}

export interface FlashBoardSunoTuningResetState {
  audioWeight: number;
  styleWeight: number;
  vocalGender: '';
  weirdnessConstraint: number;
}

interface BuildFlashBoardSunoOptionsStateInput {
  audioWeight: number;
  modelId: string | undefined;
  styleWeight: number;
  vocalGender: SunoVocalGender | '';
  weirdnessConstraint: number;
}

const SUNO_MODEL_LABELS: Record<SunoModelId, string> = {
  V6: 'V6',
  V6_MINI: 'V6 Mini',
  V6_WILD: 'V6 Wild',
};

const SUNO_VOCAL_GENDER_OPTIONS: FlashBoardSunoOption[] = [
  { id: 'f', label: t('Female') },
  { id: 'm', label: t('Male') },
];

export function normalizeFlashBoardSunoWeight(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }

  const clamped = Math.max(0, Math.min(1, value));
  return Math.round(clamped * 100) / 100;
}

export function normalizeFlashBoardSunoModel(value: string | undefined): SunoModelId {
  return value && SUNO_MODEL_IDS.includes(value as SunoModelId)
    ? value as SunoModelId
    : DEFAULT_SUNO_MODEL_ID;
}

export function buildFlashBoardSunoOptionsState({
  audioWeight,
  modelId,
  styleWeight,
  vocalGender,
  weirdnessConstraint,
}: BuildFlashBoardSunoOptionsStateInput): FlashBoardSunoOptionsState {
  const currentModelId = normalizeFlashBoardSunoModel(modelId);
  const normalizedAudioWeight = normalizeFlashBoardSunoWeight(audioWeight, DEFAULT_SUNO_AUDIO_WEIGHT);
  const normalizedStyleWeight = normalizeFlashBoardSunoWeight(styleWeight, DEFAULT_SUNO_STYLE_WEIGHT);
  const normalizedWeirdnessConstraint = normalizeFlashBoardSunoWeight(
    weirdnessConstraint,
    DEFAULT_SUNO_WEIRDNESS_CONSTRAINT,
  );
  return {
    currentModelId,
    modelButtonLabel: SUNO_MODEL_LABELS[currentModelId] ?? currentModelId,
    modelOptions: SUNO_MODEL_IDS.map((model) => ({
      id: model,
      label: SUNO_MODEL_LABELS[model] ?? model,
    })),
    tuningChanged: normalizedStyleWeight !== DEFAULT_SUNO_STYLE_WEIGHT
      || normalizedWeirdnessConstraint !== DEFAULT_SUNO_WEIRDNESS_CONSTRAINT
      || normalizedAudioWeight !== DEFAULT_SUNO_AUDIO_WEIGHT
      || vocalGender !== '',
    vocalGenderOptions: SUNO_VOCAL_GENDER_OPTIONS,
  };
}

export function buildFlashBoardSunoTuningResetState(): FlashBoardSunoTuningResetState {
  return {
    audioWeight: DEFAULT_SUNO_AUDIO_WEIGHT,
    styleWeight: DEFAULT_SUNO_STYLE_WEIGHT,
    vocalGender: '',
    weirdnessConstraint: DEFAULT_SUNO_WEIRDNESS_CONSTRAINT,
  };
}
