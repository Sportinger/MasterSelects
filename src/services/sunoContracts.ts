import type { HostedAiRefundInfo, TaskStatus } from './aiGenerationContracts';

export const SUNO_PROVIDER_ID = 'suno-music';
export const SUNO_SOUNDS_PROVIDER_ID = 'suno-sounds';
/** Kie.ai Suno models, checked 2026-12-11; V4…V5_5 were discontinued. */
export const SUNO_MODEL_IDS = ['V6', 'V6_MINI', 'V6_WILD'] as const;
export const DEFAULT_SUNO_MODEL_ID = 'V6';
/** Discontinued Suno models stored in older projects, mapped to the closest current model. */
const RETIRED_SUNO_MODEL_IDS: Record<string, SunoModelId> = {
  V4: 'V6',
  V4_5: 'V6',
  V4_5PLUS: 'V6',
  V4_5ALL: 'V6',
  V5: 'V6',
  V5_5: 'V6',
};
export const DEFAULT_SUNO_CUSTOM_MODE = false;
export const DEFAULT_SUNO_INSTRUMENTAL = true;
export const DEFAULT_SUNO_STYLE_WEIGHT = 0.65;
export const DEFAULT_SUNO_WEIRDNESS_CONSTRAINT = 0.65;
export const DEFAULT_SUNO_AUDIO_WEIGHT = 0.65;
export const DEFAULT_SUNO_DURATION = 20;
export const MIN_SUNO_DURATION = 10;
export const MAX_SUNO_DURATION = 360;

export type SunoModelId = typeof SUNO_MODEL_IDS[number];

export function isRetiredSunoModelId(model: string | undefined): boolean {
  return Boolean(model && model in RETIRED_SUNO_MODEL_IDS);
}

/** Returns a current Suno model; discontinued ids map to their successor, unknown ids to the default. */
export function normalizeSunoModelId(model: string | undefined): SunoModelId {
  if (model && (SUNO_MODEL_IDS as readonly string[]).includes(model)) return model as SunoModelId;
  return (model && RETIRED_SUNO_MODEL_IDS[model]) || DEFAULT_SUNO_MODEL_ID;
}
export type SunoVocalGender = 'm' | 'f';

export interface SunoCreateMusicParams {
  audioWeight?: number;
  callBackUrl?: string;
  customMode?: boolean;
  duration?: number;
  instrumental?: boolean;
  model?: string;
  negativeTags?: string;
  prompt?: string;
  style?: string;
  styleWeight?: number;
  title?: string;
  vocalGender?: SunoVocalGender;
  weirdnessConstraint?: number;
}

export interface SunoCreateSoundsParams {
  callBackUrl?: string;
  grabLyrics?: boolean;
  model?: string;
  prompt: string;
  soundKey?: string;
  soundLoop?: boolean;
  soundTempo?: number;
}

export interface SunoMusicResult {
  audioUrl?: string;
  duration?: number;
  id?: string;
  imageUrl?: string;
  prompt?: string;
  streamAudioUrl?: string;
  tags?: string;
  title?: string;
}

export interface SunoMusicTask {
  completedAt?: Date;
  createdAt: Date;
  error?: string;
  id: string;
  progress?: number;
  refund?: HostedAiRefundInfo;
  results?: SunoMusicResult[];
  status: TaskStatus;
}
