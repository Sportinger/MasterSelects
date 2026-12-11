/**
 * Hosted Suno music and sound generation through Kie.ai.
 *
 * Contract checked 2026-12-11: https://docs.kie.ai/suno-api/generate-music and
 * https://docs.kie.ai/suno-api/generate-sounds. Both run as Market tasks
 * (`POST /api/v1/jobs/createTask` with `model: ai-music-api/generate|sounds`),
 * results come from `GET /api/v1/jobs/recordInfo` in `data.response.data[]`.
 * Kie discontinued V4…V5_5; V6, V6_MINI and V6_WILD remain.
 */
import { normalizeSunoModelId, type SunoModelId } from '../../src/services/sunoContracts';
import { calculateHostedSunoCost } from '../../src/services/kieAi/hostedCosts';
import type { Env } from './env';
import { kieAiJsonRequest, type HostedVideoTaskStatus } from './kieai';

const DEFAULT_SUNO_CALLBACK_URL = 'https://www.masterselects.com/api/ai/suno/callback';
/** Prefix for tasks created through the Market API; older ids still poll the legacy record endpoint. */
const MARKET_SUNO_TASK_PREFIX = 'market:';

export type HostedSunoModelId = SunoModelId;
export type HostedSunoVocalGender = 'm' | 'f';

export interface HostedSunoParams {
  audioWeight?: number;
  callBackUrl?: string;
  customMode?: boolean;
  duration?: number;
  instrumental?: boolean;
  model?: string;
  negativeTags?: string;
  prompt?: string;
  soundLoop?: boolean;
  style?: string;
  styleWeight?: number;
  title?: string;
  vocalGender?: HostedSunoVocalGender;
  weirdnessConstraint?: number;
}

export interface HostedSunoResult {
  audioUrl?: string;
  duration?: number;
  id?: string;
  imageUrl?: string;
  prompt?: string;
  streamAudioUrl?: string;
  tags?: string;
  title?: string;
}

export interface HostedSunoTask {
  completedAt?: string;
  createdAt: string;
  error?: string;
  id: string;
  progress?: number;
  results?: HostedSunoResult[];
  status: HostedVideoTaskStatus;
}

interface KieCreateResponse {
  code?: number;
  data?: { taskId?: string };
  msg?: string;
}

interface KieMarketRecordResponse {
  code?: number;
  data?: {
    completeTime?: number;
    createTime?: number;
    failMsg?: string;
    response?: { data?: unknown[] } | null;
    resultJson?: string;
    state?: string;
    taskId?: string;
  };
  msg?: string;
}

interface KieLegacySunoRecordResponse {
  code?: number;
  data?: {
    completeTime?: number;
    createTime?: number;
    errorMessage?: string;
    response?: { sunoData?: unknown[] };
    status?: string;
    taskId?: string;
  };
  msg?: string;
}

export { calculateHostedSunoCost };

function clampWeight(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function toIso(timestamp: number | undefined, fallbackNow: boolean): string | undefined {
  if (timestamp) return new Date(timestamp).toISOString();
  return fallbackNow ? new Date().toISOString() : undefined;
}

async function createMarketSunoTask(
  env: Env,
  model: 'ai-music-api/generate' | 'ai-music-api/sounds',
  callBackUrl: string | undefined,
  input: Record<string, unknown>,
  failureMessage: string,
): Promise<{ taskId: string }> {
  const payload = await kieAiJsonRequest<KieCreateResponse>(env, '/api/v1/jobs/createTask', 'POST', {
    callBackUrl: callBackUrl?.trim() || DEFAULT_SUNO_CALLBACK_URL,
    input,
    model,
  });
  const taskId = payload.data?.taskId;
  if (payload.code !== 200 || !taskId) {
    throw new Error(payload.msg ?? failureMessage);
  }
  return { taskId: `${MARKET_SUNO_TASK_PREFIX}${taskId}` };
}

/** Builds the `input` object for `ai-music-api/generate`. Exported for contract tests. */
export function buildHostedSunoMusicInput(params: HostedSunoParams): Record<string, unknown> {
  const prompt = params.prompt?.trim() ?? '';
  const customMode = params.customMode ?? false;
  const instrumental = params.instrumental ?? true;
  const model = normalizeSunoModelId(params.model);
  if (!prompt && (!customMode || !instrumental)) {
    throw new Error('Describe the music before generating with Suno.');
  }

  const input: Record<string, unknown> = { custom_mode: customMode, instrumental, model };
  if (!customMode) {
    input.prompt = prompt;
    return input;
  }

  const style = params.style?.trim();
  const title = params.title?.trim();
  if (!style || !title) {
    throw new Error('Custom Suno mode needs a title and style.');
  }
  input.style = style;
  input.title = title;
  // V6 models take the sung words as `lyrics`; the old `prompt`-as-lyrics field is for discontinued models.
  if (prompt && !instrumental) input.lyrics = prompt;
  if (params.negativeTags?.trim()) input.negative_tags = params.negativeTags.trim();
  if (!instrumental && params.vocalGender) input.vocal_gender = params.vocalGender;
  if (typeof params.duration === 'number' && Number.isFinite(params.duration)) {
    input.duration = Math.max(10, Math.min(360, Math.round(params.duration)));
  }
  input.style_weight = clampWeight(params.styleWeight, 0.65);
  input.weirdness_constraint = clampWeight(params.weirdnessConstraint, 0.65);
  // Kie rejects audio_weight for instrumental tracks.
  if (!instrumental) input.audio_weight = clampWeight(params.audioWeight, 0.65);
  return input;
}

export async function createHostedSunoMusicTask(env: Env, params: HostedSunoParams): Promise<{ taskId: string }> {
  return createMarketSunoTask(
    env,
    'ai-music-api/generate',
    params.callBackUrl,
    buildHostedSunoMusicInput(params),
    'Failed to create hosted Suno music task',
  );
}

export async function createHostedSunoSoundsTask(env: Env, params: HostedSunoParams): Promise<{ taskId: string }> {
  const prompt = params.prompt?.trim() ?? '';
  if (!prompt) {
    throw new Error('Describe the sound before generating with Suno Sounds.');
  }
  return createMarketSunoTask(env, 'ai-music-api/sounds', params.callBackUrl, {
    grab_lyrics: false,
    model: normalizeSunoModelId(params.model),
    prompt: prompt.slice(0, 500),
    sound_loop: params.soundLoop === true,
  }, 'Failed to create hosted Suno Sounds task');
}

function normalizeSunoTrack(value: unknown): HostedSunoResult | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const audioUrl = asString(record.audio_url ?? record.audioUrl ?? record.source_audio_url ?? record.sourceAudioUrl);
  const streamAudioUrl = asString(record.stream_audio_url ?? record.streamAudioUrl);
  if (!audioUrl && !streamAudioUrl) return null;
  return {
    audioUrl,
    duration: asNumber(record.duration),
    id: asString(record.id),
    imageUrl: asString(record.image_url ?? record.imageUrl),
    prompt: asString(record.prompt),
    streamAudioUrl,
    tags: asString(record.tags),
    title: asString(record.title),
  };
}

function normalizeMarketState(state: string | undefined): { status: HostedVideoTaskStatus; progress?: number } {
  switch ((state ?? '').toLowerCase()) {
    case 'success':
      return { status: 'completed', progress: 1 };
    case 'fail':
      return { status: 'failed' };
    case 'generating':
      return { status: 'processing', progress: 0.5 };
    default:
      return { status: 'pending', progress: 0.05 };
  }
}

function readMarketTracks(data: KieMarketRecordResponse['data']): unknown[] {
  if (Array.isArray(data?.response?.data)) return data.response.data;
  if (!data?.resultJson) return [];
  try {
    const parsed = JSON.parse(data.resultJson) as { data?: unknown[] };
    return Array.isArray(parsed.data) ? parsed.data : [];
  } catch {
    return [];
  }
}

function normalizeLegacySunoStatus(status: string | undefined): { status: HostedVideoTaskStatus; progress?: number } {
  switch ((status ?? '').toUpperCase()) {
    case 'SUCCESS':
      return { status: 'completed', progress: 1 };
    case 'CREATE_TASK_FAILED':
    case 'GENERATE_AUDIO_FAILED':
    case 'CALLBACK_EXCEPTION':
    case 'SENSITIVE_WORD_ERROR':
      return { status: 'failed' };
    case 'PENDING':
      return { status: 'pending', progress: 0.05 };
    case 'TEXT_SUCCESS':
      return { status: 'processing', progress: 0.35 };
    case 'FIRST_SUCCESS':
      return { status: 'processing', progress: 0.75 };
    default:
      return { status: 'processing' };
  }
}

export async function getHostedSunoMusicTask(env: Env, taskId: string): Promise<HostedSunoTask> {
  if (taskId.startsWith(MARKET_SUNO_TASK_PREFIX)) {
    const rawTaskId = taskId.slice(MARKET_SUNO_TASK_PREFIX.length);
    const payload = await kieAiJsonRequest<KieMarketRecordResponse>(
      env,
      `/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(rawTaskId)}`,
      'GET',
    );
    const { status, progress } = normalizeMarketState(payload.data?.state);
    const results = readMarketTracks(payload.data)
      .map(normalizeSunoTrack)
      .filter((item): item is HostedSunoResult => item !== null);
    return {
      completedAt: toIso(payload.data?.completeTime, status === 'completed'),
      createdAt: toIso(payload.data?.createTime, true)!,
      error: status === 'failed' ? payload.data?.failMsg ?? payload.msg : undefined,
      id: taskId,
      progress,
      results,
      status,
    };
  }

  // Tasks created before 2026-12-11 through POST /api/v1/generate.
  const payload = await kieAiJsonRequest<KieLegacySunoRecordResponse>(
    env,
    `/api/v1/generate/record-info?taskId=${encodeURIComponent(taskId)}`,
    'GET',
  );
  const { status, progress } = normalizeLegacySunoStatus(payload.data?.status);
  const results = payload.data?.response?.sunoData
    ?.map(normalizeSunoTrack)
    .filter((item): item is HostedSunoResult => item !== null);
  return {
    completedAt: toIso(payload.data?.completeTime, status === 'completed'),
    createdAt: toIso(payload.data?.createTime, true)!,
    error: status === 'failed' ? payload.data?.errorMessage ?? payload.msg : undefined,
    id: payload.data?.taskId ?? taskId,
    progress,
    results,
    status,
  };
}

