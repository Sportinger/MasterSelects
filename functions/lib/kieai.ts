import { getGptImage25ValidationError } from '../../src/services/kieAi/gptImage25';

import {
  getSeedanceModelSpec,
  normalizeSeedanceDuration,
  normalizeSeedanceResolution,
} from '../../src/services/kieAi/seedanceModels';
import { buildHostedMarketImageInput, type HostedImageParams } from './hostedImageModels';
import {
  calculateHostedImageCost,
  calculateHostedKlingCost,
  calculateHostedSeedanceCost,
  calculateHostedTopazVideoCost,
  calculateHostedVeoCost,
  normalizeUpscaleFactor,
  normalizeVeoResolution,
} from '../../src/services/kieAi/hostedCosts';
import type { Env } from './env';
import { waitForHostedKieAiGenerationStart } from './kieAiGenerationRateLimiter';

export { HOSTED_KIE_CREDIT_MULTIPLIER } from '../../src/services/kieAi/pricing';

const KIEAI_BASE_URL = 'https://api.kie.ai';
const KIEAI_UPLOAD_URL = 'https://kieai.redpandaai.co/api/file-stream-upload';
const SEEDANCE_2_PROVIDER_ID = 'bytedance/seedance-2';
const FLUX_KONTEXT_PRO_PROVIDER_ID = 'flux-kontext-pro';
const FLUX_KONTEXT_MAX_PROVIDER_ID = 'flux-kontext-max';
const RECRAFT_REMOVE_BACKGROUND_PROVIDER_ID = 'recraft/remove-background';
const RECRAFT_CRISP_UPSCALE_PROVIDER_ID = 'recraft/crisp-upscale';
const TOPAZ_IMAGE_UPSCALE_PROVIDER_ID = 'topaz/image-upscale';
const TOPAZ_VIDEO_UPSCALE_PROVIDER_ID = 'topaz/video-upscale';
const VEO_3_1_PROVIDER_ID = 'veo-3.1';
const RUNWAY_VIDEO_PROVIDER_ID = 'runway-video';
const FLUX_KONTEXT_ASPECT_RATIOS = new Set(['21:9', '16:9', '4:3', '1:1', '3:4', '9:16']);
export const RUNWAY_RETIRED_MESSAGE = 'Runway is no longer available at Kie.ai. Choose Kling, Seedance or Veo instead.';

export type HostedVideoTaskStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface HostedVideoParams {
  aspectRatio?: string;
  duration: number;
  endImageUrl?: string;
  mode?: string;
  multiPrompt?: Array<{ index: number; prompt: string; duration: number }>;
  multiShots?: boolean;
  outputFormat?: 'mov' | 'mp4';
  prompt: string;
  provider?: string;
  referenceMedia?: HostedReferenceMedia[];
  sound?: boolean;
  startImageUrl?: string;
  returnLastFrame?: boolean;
  webSearch?: boolean;
}

export type HostedReferenceMediaType = 'audio' | 'image' | 'video';

export interface HostedReferenceMedia {
  fileName?: string;
  label?: string;
  mediaType: HostedReferenceMediaType;
  mimeType?: string;
  duration?: number;
  source: string;
}

export interface HostedVideoTask {
  completedAt?: string;
  createdAt: string;
  error?: string;
  id: string;
  imageUrl?: string;
  progress?: number;
  status: HostedVideoTaskStatus;
  videoUrl?: string;
}

export type { HostedImageParams } from './hostedImageModels';

interface KieAiCreateTaskResponse {
  code: number;
  data?: {
    taskId?: string;
  };
  msg?: string;
}

interface KieAiUploadResponse {
  data?: {
    downloadUrl?: string;
    fileUrl?: string;
  };
  success?: boolean;
}

interface KieAiStatusResponse {
  code: number;
  data?: {
    completeTime?: number;
    createTime?: number;
    failCode?: string;
    failMsg?: string;
    progress?: number;
    resultJson?: string;
    resultUrls?: string[];
    state?: string;
    taskId?: string;
    updateTime?: number;
  };
  msg?: string;
}

function getKieAiKey(env: Env): string {
  const apiKey = env.KIEAI_API_KEY?.trim();

  if (!apiKey) {
    throw new Error('KIEAI_API_KEY is not configured');
  }

  return apiKey;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);

  if (!match) {
    throw new Error('Invalid data URL');
  }

  const base64 = match[2];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  const mimeType = detectImageMimeType(bytes) ?? match[1];
  return new Blob([bytes], { type: mimeType });
}

function hasByteSignature(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((value, index) => bytes[offset + index] === value);
}

function detectImageMimeType(bytes: Uint8Array): string | undefined {
  if (hasByteSignature(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png';
  }

  if (hasByteSignature(bytes, [0xff, 0xd8, 0xff])) {
    return 'image/jpeg';
  }

  if (
    hasByteSignature(bytes, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61])
    || hasByteSignature(bytes, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  ) {
    return 'image/gif';
  }

  if (
    hasByteSignature(bytes, [0x52, 0x49, 0x46, 0x46])
    && hasByteSignature(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp';
  }

  return undefined;
}

function getExtensionFromMimeType(mimeType: string | undefined, fallback: string): string {
  switch ((mimeType ?? '').toLowerCase()) {
    case 'image/jpeg':
    case 'image/jpg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    case 'video/mp4':
      return 'mp4';
    case 'video/webm':
      return 'webm';
    case 'video/quicktime':
      return 'mov';
    case 'audio/mpeg':
    case 'audio/mp3':
      return 'mp3';
    case 'audio/wav':
    case 'audio/wave':
    case 'audio/x-wav':
      return 'wav';
    case 'audio/ogg':
      return 'ogg';
    case 'audio/aac':
      return 'aac';
    case 'audio/flac':
      return 'flac';
    default:
      return fallback;
  }
}

function getReferenceUploadPath(mediaType: HostedReferenceMediaType): string {
  switch (mediaType) {
    case 'audio':
      return 'audios';
    case 'video':
      return 'videos';
    case 'image':
    default:
      return 'images';
  }
}

function getReferenceFallbackExtension(mediaType: HostedReferenceMediaType): string {
  switch (mediaType) {
    case 'audio':
      return 'mp3';
    case 'video':
      return 'mp4';
    case 'image':
    default:
      return 'jpg';
  }
}

function hasFileExtension(value: string | undefined): boolean {
  return Boolean(value && /\.[a-z0-9]{1,8}$/i.test(value));
}

function sanitizeUploadBaseName(value: string | undefined, fallback: string): string {
  const trimmed = (value ?? '').trim();
  const withoutExtension = trimmed.replace(/\.[a-z0-9]{1,8}$/i, '');
  const sanitized = withoutExtension
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);

  return sanitized || fallback;
}

function createReferenceUploadFileName(reference: HostedReferenceMedia, blob: Blob): string {
  const fallbackExtension = getReferenceFallbackExtension(reference.mediaType);
  const fileNameExtension = hasFileExtension(reference.fileName)
    ? reference.fileName!.split('.').pop()!.toLowerCase()
    : undefined;
  const extension = getExtensionFromMimeType(blob.type, '')
    || getExtensionFromMimeType(reference.mimeType, '')
    || fileNameExtension
    || fallbackExtension;
  const baseName = sanitizeUploadBaseName(reference.fileName || reference.label, reference.mediaType);

  return `${baseName}_${crypto.randomUUID()}.${extension}`;
}

export async function kieAiJsonRequest<T>(
  env: Env,
  endpoint: string,
  method: 'GET' | 'POST',
  body?: object,
): Promise<T> {
  if (method === 'POST') {
    await waitForHostedKieAiGenerationStart(env);
  }

  const response = await fetch(`${KIEAI_BASE_URL}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${getKieAiKey(env)}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const responseText = await response.text();
  let payload: T;

  try {
    payload = JSON.parse(responseText) as T;
  } catch {
    throw new Error(`Kie.ai error: ${response.status} - Invalid JSON response`);
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload &&
      'msg' in payload &&
      typeof payload.msg === 'string'
        ? payload.msg
        : `Kie.ai request failed with status ${response.status}`;

    throw new Error(message);
  }

  return payload;
}

async function uploadImage(env: Env, imageUrl: string): Promise<string> {
  return uploadReferenceMedia(env, {
    label: 'image',
    mediaType: 'image',
    source: imageUrl,
  });
}

async function uploadReferenceMedia(env: Env, reference: HostedReferenceMedia): Promise<string> {
  if (reference.source.startsWith('http://') || reference.source.startsWith('https://')) {
    return reference.source;
  }

  const blob = dataUrlToBlob(reference.source);
  const filename = createReferenceUploadFileName(reference, blob);
  const formData = new FormData();
  formData.append('file', blob, filename);
  formData.append('uploadPath', getReferenceUploadPath(reference.mediaType));
  formData.append('fileName', filename);

  const response = await fetch(KIEAI_UPLOAD_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getKieAiKey(env)}`,
    },
    body: formData,
  });

  const payload = (await response.json().catch(() => null)) as KieAiUploadResponse | null;
  const uploadedUrl = payload?.data?.fileUrl ?? payload?.data?.downloadUrl;

  if (!response.ok || !payload?.success || !uploadedUrl) {
    throw new Error(`Kie.ai upload failed with status ${response.status}`);
  }

  return uploadedUrl;
}

async function uploadReferenceMediaList(
  env: Env,
  references: HostedReferenceMedia[] | undefined,
): Promise<Array<HostedReferenceMedia & { url: string }>> {
  const validReferences = (references ?? []).filter((reference) => (
    reference.mediaType === 'image' || reference.mediaType === 'video' || reference.mediaType === 'audio'
  ));

  if (validReferences.length === 0) {
    return [];
  }

  return Promise.all(validReferences.map(async (reference) => ({
    ...reference,
    url: await uploadReferenceMedia(env, reference),
  })));
}

function normalizeTaskStatus(state: string | undefined): HostedVideoTaskStatus {
  switch ((state ?? '').trim().toLowerCase()) {
    case 'success':
    case 'completed':
      return 'completed';
    case 'fail':
    case 'failed':
    case 'failure':
    case 'error':
      return 'failed';
    case 'generating':
    case 'processing':
    case 'running':
      return 'processing';
    case 'queued':
    case 'queuing':
    case 'waiting':
    case 'pending':
    default:
      return 'pending';
  }
}

function normalizeKieProgress(progress: number | undefined, status: HostedVideoTaskStatus): number | undefined {
  if (status === 'completed') {
    return 1;
  }

  if (typeof progress !== 'number' || !Number.isFinite(progress)) {
    return undefined;
  }

  if (progress > 1) {
    return Math.max(0, Math.min(1, progress / 100));
  }

  return Math.max(0, Math.min(1, progress));
}

function isFluxKontextProvider(provider: string): boolean {
  return provider === FLUX_KONTEXT_PRO_PROVIDER_ID || provider === FLUX_KONTEXT_MAX_PROVIDER_ID;
}

function isImageUtilityProvider(provider: string): boolean {
  return provider === RECRAFT_REMOVE_BACKGROUND_PROVIDER_ID
    || provider === RECRAFT_CRISP_UPSCALE_PROVIDER_ID
    || provider === TOPAZ_IMAGE_UPSCALE_PROVIDER_ID;
}

function parseHostedTaskId(taskId: string): { kind: string | null; taskId: string } {
  const separatorIndex = taskId.indexOf(':');
  if (separatorIndex <= 0) {
    return { kind: null, taskId };
  }

  const kind = taskId.slice(0, separatorIndex);
  if (kind !== 'flux' && kind !== 'runway' && kind !== 'veo') {
    return { kind: null, taskId };
  }

  return { kind, taskId: taskId.slice(separatorIndex + 1) };
}

function getResultUrls(data: KieAiStatusResponse['data'] | undefined): string[] {
  let resultUrls = data?.resultUrls;

  if ((!resultUrls || resultUrls.length === 0) && data?.resultJson) {
    try {
      const parsed = JSON.parse(data.resultJson) as {
        data?: { result_urls?: string[]; resultUrls?: string[] };
        lastFrameUrl?: string;
        last_frame_url?: string;
        resultUrls?: string[];
        result_urls?: string[];
      };
      resultUrls = parsed.resultUrls ?? parsed.result_urls ?? parsed.data?.result_urls ?? parsed.data?.resultUrls;
      const lastFrameUrl = parsed.lastFrameUrl ?? parsed.last_frame_url;
      if (lastFrameUrl && !resultUrls?.includes(lastFrameUrl)) {
        resultUrls = [...(resultUrls ?? []), lastFrameUrl];
      }
    } catch {
      resultUrls = undefined;
    }
  }

  return (resultUrls ?? []).filter((url): url is string => typeof url === 'string' && url.length > 0);
}

function resolveResultType(url: string | undefined): { imageUrl?: string; videoUrl?: string } {
  if (!url) {
    return {};
  }

  const normalizedUrl = url.toLowerCase();
  if (/\.(mp4|mov|m4v|webm|avi)(\?|$)/.test(normalizedUrl)) {
    return { videoUrl: url };
  }

  if (/\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/.test(normalizedUrl)) {
    return { imageUrl: url };
  }

  return {
    imageUrl: url,
    videoUrl: url,
  };
}

/** Kling 3.0 `multi_prompt` items are `{ prompt, duration }` with an integer duration (docs 2026-12-11). */
function normalizeMultiPrompt(
  multiPrompt?: Array<{ index: number; prompt: string; duration: number }>,
): Array<{ prompt: string; duration: number }> | undefined {
  const normalized = (multiPrompt ?? [])
    .map((shot) => ({
      prompt: typeof shot.prompt === 'string' ? shot.prompt.trim() : '',
      duration: Math.max(1, Math.floor(Number(shot.duration) || 0)),
    }))
    .filter((shot) => shot.prompt.length > 0);

  return normalized.length > 0 ? normalized : undefined;
}

interface KieAiFluxStatusResponse {
  code?: number;
  data?: {
    completeTime?: number;
    createTime?: number;
    errorMessage?: string;
    failMsg?: string;
    response?: {
      resultImageUrl?: string;
    };
    successFlag?: number;
  };
  msg?: string;
}

interface KieAiVeoStatusResponse {
  code?: number;
  data?: {
    completeTime?: number;
    createTime?: number;
    errorMessage?: string;
    failMsg?: string;
    response?: {
      resultUrl?: string;
      resultUrls?: string[];
      videoUrl?: string;
    };
    successFlag?: number;
  };
  msg?: string;
}

interface KieAiRunwayStatusResponse {
  code?: number;
  data?: {
    completeTime?: number;
    createTime?: number;
    errorMessage?: string;
    failMsg?: string;
    state?: string;
    videoInfo?: {
      videoUrl?: string;
    };
  };
  msg?: string;
}

function getKlingReferenceToken(index: number): string {
  return `ref_${index + 1}`;
}

interface KlingReferenceElement {
  description: string;
  element_input_urls: string[];
  name: string;
}

function createKlingReferenceElements(
  references: Array<HostedReferenceMedia & { url: string }>,
): KlingReferenceElement[] {
  const elements: KlingReferenceElement[] = [];
  const imageReferences = references
    .filter((reference) => reference.mediaType === 'image')
    .slice(0, 4);

  if (imageReferences.length >= 2) {
    elements.push({
      description: imageReferences
        .map((reference, index) => reference.label || `Reference ${index + 1}`)
        .join(', '),
      element_input_urls: imageReferences.map((reference) => reference.url),
      name: getKlingReferenceToken(elements.length),
    });
  }

  for (const reference of references) {
    if (reference.mediaType !== 'video' || elements.length >= 3) {
      continue;
    }

    elements.push({
      description: reference.label || `Reference ${elements.length + 1}`,
      element_input_urls: [reference.url],
      name: getKlingReferenceToken(elements.length),
    });
  }

  return elements;
}

function applyKlingReferenceTokens(
  prompt: string,
  elements: KlingReferenceElement[],
): string {
  if (elements.length === 0) {
    return prompt;
  }

  let nextPrompt = prompt;
  const tokens = elements.map((element) => element.name);

  tokens.forEach((token, index) => {
    const pattern = new RegExp(`\\bREF\\s*${index + 1}\\b`, 'gi');
    nextPrompt = nextPrompt.replace(pattern, `@${token}`);
  });

  const mentionsReference = tokens.some((token) => new RegExp(`@${token}\\b`, 'i').test(nextPrompt));
  if (mentionsReference) {
    return nextPrompt;
  }

  return `${nextPrompt.trim()} ${tokens.map((token) => `@${token}`).join(' ')}`.trim();
}

function addHostedKlingReferenceInput(
  input: Record<string, unknown>,
  elements: KlingReferenceElement[],
): void {
  if (elements.length === 0) {
    return;
  }

  input.kling_elements = elements;
}

function normalizeSeedanceProvider(provider: string | undefined): string {
  return getSeedanceModelSpec(provider)?.id ?? SEEDANCE_2_PROVIDER_ID;
}

export async function createHostedKlingTask(
  env: Env,
  params: HostedVideoParams,
): Promise<{ taskId: string }> {
  if (params.provider === RUNWAY_VIDEO_PROVIDER_ID) {
    return createHostedRunwayTask(env, params);
  }

  if (params.provider === VEO_3_1_PROVIDER_ID) {
    return createHostedVeoTask(env, params);
  }

  if (params.provider === TOPAZ_VIDEO_UPSCALE_PROVIDER_ID) {
    return createHostedTopazVideoTask(env, params);
  }

  const imageUrls: string[] = [];
  const multiPrompt = params.multiShots ? normalizeMultiPrompt(params.multiPrompt) : undefined;
  const effectiveSound = params.multiShots ? true : Boolean(params.sound);
  const elementReferences = await uploadReferenceMediaList(
    env,
    (params.referenceMedia ?? [])
      .filter((reference) => reference.mediaType === 'image' || reference.mediaType === 'video')
      .slice(0, 3),
  );
  const referenceElements = createKlingReferenceElements(elementReferences);
  const prompt = applyKlingReferenceTokens(params.prompt, referenceElements);

  if (params.startImageUrl) {
    imageUrls.push(await uploadImage(env, params.startImageUrl));
  }

  if (params.endImageUrl && !params.multiShots) {
    imageUrls.push(await uploadImage(env, params.endImageUrl));
  }

  const input: Record<string, unknown> = {
    aspect_ratio: params.aspectRatio ?? '16:9',
    duration: String(params.duration),
    mode: params.mode === 'pro' || params.mode === '4K' ? params.mode : 'std',
    multi_shots: Boolean(params.multiShots),
    prompt,
    sound: effectiveSound,
  };

  if (imageUrls.length > 0) {
    input.image_urls = imageUrls;
  }

  if (multiPrompt) {
    input.multi_prompt = multiPrompt.map((shot) => ({
      ...shot,
      prompt: applyKlingReferenceTokens(shot.prompt, referenceElements),
    }));
  }

  addHostedKlingReferenceInput(input, referenceElements);

  const payload = await kieAiJsonRequest<KieAiCreateTaskResponse>(env, '/api/v1/jobs/createTask', 'POST', {
    input,
    model: 'kling-3.0/video',
  });
  const taskId = payload.data?.taskId;

  if (payload.code !== 200 || !taskId) {
    throw new Error(payload.msg ?? 'Failed to create Kling 3.0 task');
  }

  return { taskId };
}

async function createHostedRunwayTask(
  _env: Env,
  _params: HostedVideoParams,
): Promise<{ taskId: string }> {
  // Kie.ai removed Runway (requests answer code 410); refuse before charging or uploading.
  throw new Error(RUNWAY_RETIRED_MESSAGE);
}

/**
 * Veo 3.1 as a Market task (docs 2026-12-11): `model: veo-3-1`, tier in `input.model`.
 * Kie retired veo3_fast and veo3 on 2026-12-09, so every request uses veo3_lite.
 */
async function createHostedVeoTask(
  env: Env,
  params: HostedVideoParams,
): Promise<{ taskId: string }> {
  const startImageUrl = params.startImageUrl ? await uploadImage(env, params.startImageUrl) : undefined;
  const endImageUrl = params.endImageUrl ? await uploadImage(env, params.endImageUrl) : undefined;
  const referenceImages = await uploadReferenceMediaList(
    env,
    (params.referenceMedia ?? []).filter((reference) => reference.mediaType === 'image'),
  );
  const imageUrls = [startImageUrl, endImageUrl, ...referenceImages.map((reference) => reference.url)]
    .filter((url): url is string => Boolean(url))
    .slice(0, 3);
  const generationType = startImageUrl && endImageUrl
    ? 'FIRST_AND_LAST_FRAMES_2_VIDEO'
    : imageUrls.length > 0
      ? 'REFERENCE_2_VIDEO'
      : 'TEXT_2_VIDEO';
  const input: Record<string, unknown> = {
    aspect_ratio: params.aspectRatio === '9:16' ? '9:16' : '16:9',
    duration: 8,
    enable_translation: true,
    generation_type: generationType,
    model: 'veo3_lite',
    prompt: params.prompt,
    resolution: normalizeVeoResolution(params.mode),
  };
  if (imageUrls.length > 0) input.image_urls = imageUrls;

  const payload = await kieAiJsonRequest<KieAiCreateTaskResponse>(env, '/api/v1/jobs/createTask', 'POST', {
    input,
    model: 'veo-3-1',
  });
  const taskId = payload.data?.taskId;

  if (payload.code !== 200 || !taskId) {
    throw new Error(payload.msg ?? 'Failed to create Veo task');
  }

  return { taskId };
}

async function createHostedTopazVideoTask(
  env: Env,
  params: HostedVideoParams,
): Promise<{ taskId: string }> {
  const uploadedVideos = await uploadReferenceMediaList(
    env,
    (params.referenceMedia ?? []).filter((reference) => reference.mediaType === 'video').slice(0, 1),
  );
  const videoUrl = uploadedVideos[0]?.url;

  if (!videoUrl) {
    throw new Error('Add a reference video for Topaz Video Upscale.');
  }

  const payload = await kieAiJsonRequest<KieAiCreateTaskResponse>(env, '/api/v1/jobs/createTask', 'POST', {
    input: {
      upscale_factor: normalizeUpscaleFactor(params.mode),
      video_url: videoUrl,
    },
    model: TOPAZ_VIDEO_UPSCALE_PROVIDER_ID,
  });
  const taskId = payload.data?.taskId;

  if (payload.code !== 200 || !taskId) {
    throw new Error(payload.msg ?? 'Failed to create Topaz Video Upscale task');
  }

  return { taskId };
}

export async function createHostedSeedanceTask(
  env: Env,
  params: HostedVideoParams,
): Promise<{ taskId: string }> {
  const provider = normalizeSeedanceProvider(params.provider);
  const spec = getSeedanceModelSpec(provider)!;
  const references = params.referenceMedia ?? [];
  if (!spec.multimodal && references.length > 0) {
    throw new Error(
      `${spec.name} multimodal references are temporarily disabled. Use start and end frames instead.`,
    );
  }
  if (spec.multimodal && references.length > 0 && (params.startImageUrl || params.endImageUrl)) {
    throw new Error(`${spec.name} exact first/last frames cannot be combined with multimodal references.`);
  }

  const imageReferences = references.filter((reference) => reference.mediaType === 'image');
  const videoReferences = references.filter((reference) => reference.mediaType === 'video');
  const audioReferences = references.filter((reference) => reference.mediaType === 'audio');
  const totalDuration = (items: HostedReferenceMedia[]) => items.reduce((sum, reference) => (
    sum + Math.max(0, reference.duration ?? 0)
  ), 0);
  if (spec.multimodal) {
    const limits = spec.multimodal;
    if (imageReferences.length > limits.images) throw new Error(`${spec.name} accepts at most ${limits.images} reference images.`);
    if (videoReferences.length > limits.videos) throw new Error(`${spec.name} accepts at most ${limits.videos} reference videos.`);
    if (audioReferences.length > limits.audios) throw new Error(`${spec.name} accepts at most ${limits.audios} reference audio files.`);
    if (totalDuration(videoReferences) > limits.mediaSeconds) throw new Error(`${spec.name} reference videos may total at most ${limits.mediaSeconds} seconds.`);
    if (totalDuration(audioReferences) > limits.mediaSeconds) throw new Error(`${spec.name} reference audio may total at most ${limits.mediaSeconds} seconds.`);
  }

  const firstFrameUrl = params.startImageUrl
    ? await uploadImage(env, params.startImageUrl)
    : undefined;
  const lastFrameUrl = params.endImageUrl
    ? await uploadImage(env, params.endImageUrl)
    : undefined;
  const uploadedReferences = spec.multimodal
    ? await uploadReferenceMediaList(env, references)
    : [];

  const input: Record<string, unknown> = {
    aspect_ratio: spec.extendedOptions && (firstFrameUrl || lastFrameUrl)
      ? 'adaptive'
      : params.aspectRatio ?? '16:9',
    duration: normalizeSeedanceDuration(provider, params.duration),
    generate_audio: Boolean(params.sound),
    prompt: params.prompt,
    resolution: normalizeSeedanceResolution(provider, params.mode),
  };

  // return_last_frame is deprecated for Seedance 2.0 / Fast / Mini; web_search only matters for 2.5.
  if (spec.extendedOptions) {
    input.return_last_frame = params.returnLastFrame === true;
    input.web_search = params.webSearch === true;
    input.output_format = params.outputFormat === 'mov' ? 'mov' : 'mp4';
    input.nsfw_checker = true;
    const urlsFor = (mediaType: HostedReferenceMediaType) => uploadedReferences
      .filter((reference) => reference.mediaType === mediaType)
      .map((reference) => reference.url);
    const referenceImageUrls = urlsFor('image');
    const referenceVideoUrls = urlsFor('video');
    const referenceAudioUrls = urlsFor('audio');
    if (referenceImageUrls.length > 0) input.reference_image_urls = referenceImageUrls;
    if (referenceVideoUrls.length > 0) input.reference_video_urls = referenceVideoUrls;
    if (referenceAudioUrls.length > 0) input.reference_audio_urls = referenceAudioUrls;
  }

  if (firstFrameUrl) {
    input.first_frame_url = firstFrameUrl;
  }

  if (lastFrameUrl) {
    input.last_frame_url = lastFrameUrl;
  }

  const payload = await kieAiJsonRequest<KieAiCreateTaskResponse>(env, '/api/v1/jobs/createTask', 'POST', {
    input,
    model: provider,
  });
  const taskId = payload.data?.taskId;

  if (payload.code !== 200 || !taskId) {
    throw new Error(payload.msg ?? `Failed to create ${spec.name} task`);
  }

  return { taskId };
}

export async function createHostedImageTask(
  env: Env,
  params: HostedImageParams,
): Promise<{ taskId: string }> {
  const validationError = getGptImage25ValidationError(params);
  if (validationError) throw new Error(validationError);
  const uploadedInputs = params.imageInputs?.length
    ? await Promise.all(params.imageInputs.map((imageUrl) => uploadImage(env, imageUrl)))
    : undefined;
  const firstInput = uploadedInputs?.[0];

  if (isFluxKontextProvider(params.provider)) {
    // Market task since 2026-12 (docs: flux-kontext-api/generate-or-edit-image); tier in input.model.
    const payload = await kieAiJsonRequest<KieAiCreateTaskResponse>(env, '/api/v1/jobs/createTask', 'POST', {
      input: {
        aspect_ratio: FLUX_KONTEXT_ASPECT_RATIOS.has(params.aspectRatio ?? '') ? params.aspectRatio : '16:9',
        enable_translation: true,
        ...(firstInput ? { input_image: firstInput } : {}),
        model: params.provider,
        output_format: params.outputFormat === 'jpeg' ? 'jpeg' : 'png',
        prompt: params.prompt,
        prompt_upsampling: false,
        safety_tolerance: 2,
      },
      model: 'flux1-kontext',
    });
    const taskId = payload.data?.taskId;

    if (payload.code !== 200 || !taskId) {
      throw new Error(payload.msg ?? 'Failed to create Flux Kontext task');
    }

    return { taskId };
  }

  if (isImageUtilityProvider(params.provider)) {
    if (!firstInput) {
      throw new Error('Add a reference image for this hosted image utility.');
    }

    const input = params.provider === TOPAZ_IMAGE_UPSCALE_PROVIDER_ID
      ? { image_url: firstInput, upscale_factor: normalizeUpscaleFactor(params.resolution) }
      : { image: firstInput };
    const payload = await kieAiJsonRequest<KieAiCreateTaskResponse>(env, '/api/v1/jobs/createTask', 'POST', {
      input,
      model: params.provider,
    });
    const taskId = payload.data?.taskId;

    if (payload.code !== 200 || !taskId) {
      throw new Error(payload.msg ?? 'Failed to create hosted image utility task');
    }

    return { taskId };
  }

  const payload = await kieAiJsonRequest<KieAiCreateTaskResponse>(env, '/api/v1/jobs/createTask', 'POST', {
    input: buildHostedMarketImageInput(params, uploadedInputs ?? []),
    model: params.provider,
  });
  const taskId = payload.data?.taskId;

  if (payload.code !== 200 || !taskId) {
    throw new Error(payload.msg ?? 'Failed to create hosted image task');
  }

  return { taskId };
}

export async function getHostedKlingTask(
  env: Env,
  taskId: string,
): Promise<HostedVideoTask> {
  const parsedTaskId = parseHostedTaskId(taskId);
  if (parsedTaskId.kind === 'flux') {
    return getHostedFluxTask(env, parsedTaskId.taskId, taskId);
  }
  if (parsedTaskId.kind === 'runway') {
    return getHostedRunwayTask(env, parsedTaskId.taskId, taskId);
  }
  if (parsedTaskId.kind === 'veo') {
    return getHostedVeoTask(env, parsedTaskId.taskId, taskId);
  }

  const payload = await kieAiJsonRequest<KieAiStatusResponse>(
    env,
    `/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(parsedTaskId.taskId)}`,
    'GET',
  );
  const status = normalizeTaskStatus(payload.data?.state);
  const resultUrls = getResultUrls(payload.data);
  const primaryResult = resolveResultType(resultUrls[0]);
  const imageUrl = primaryResult.videoUrl
    ? resultUrls.slice(1).find((url) => Boolean(resolveResultType(url).imageUrl))
    : primaryResult.imageUrl;
  const videoUrl = primaryResult.videoUrl;

  return {
    completedAt: payload.data?.completeTime
      ? new Date(payload.data.completeTime).toISOString()
      : status === 'completed' ? new Date().toISOString() : undefined,
    createdAt: payload.data?.createTime ? new Date(payload.data.createTime).toISOString() : new Date().toISOString(),
    error: status === 'failed' ? payload.data?.failMsg ?? payload.msg : undefined,
    id: payload.data?.taskId ?? taskId,
    imageUrl,
    progress: normalizeKieProgress(payload.data?.progress, status),
    status,
    videoUrl,
  };
}

async function getHostedFluxTask(env: Env, rawTaskId: string, visibleTaskId: string): Promise<HostedVideoTask> {
  const payload = await kieAiJsonRequest<KieAiFluxStatusResponse>(
    env,
    `/api/v1/flux/kontext/record-info?taskId=${encodeURIComponent(rawTaskId)}`,
    'GET',
  );
  const successFlag = payload.data?.successFlag;
  const status: HostedVideoTaskStatus = successFlag === 1
    ? 'completed'
    : successFlag === 2 || successFlag === 3
      ? 'failed'
      : 'processing';

  return {
    completedAt: payload.data?.completeTime
      ? new Date(payload.data.completeTime).toISOString()
      : status === 'completed' ? new Date().toISOString() : undefined,
    createdAt: payload.data?.createTime ? new Date(payload.data.createTime).toISOString() : new Date().toISOString(),
    error: status === 'failed' ? payload.data?.errorMessage ?? payload.data?.failMsg ?? payload.msg : undefined,
    id: visibleTaskId,
    imageUrl: payload.data?.response?.resultImageUrl,
    progress: normalizeKieProgress(undefined, status),
    status,
  };
}

async function getHostedRunwayTask(env: Env, rawTaskId: string, visibleTaskId: string): Promise<HostedVideoTask> {
  const payload = await kieAiJsonRequest<KieAiRunwayStatusResponse>(
    env,
    `/api/v1/runway/record-detail?taskId=${encodeURIComponent(rawTaskId)}`,
    'GET',
  );
  const status = normalizeTaskStatus(payload.data?.state);

  return {
    completedAt: payload.data?.completeTime
      ? new Date(payload.data.completeTime).toISOString()
      : status === 'completed' ? new Date().toISOString() : undefined,
    createdAt: payload.data?.createTime ? new Date(payload.data.createTime).toISOString() : new Date().toISOString(),
    error: status === 'failed' ? payload.data?.errorMessage ?? payload.data?.failMsg ?? payload.msg : undefined,
    id: visibleTaskId,
    progress: normalizeKieProgress(undefined, status),
    status,
    videoUrl: payload.data?.videoInfo?.videoUrl,
  };
}

async function getHostedVeoTask(env: Env, rawTaskId: string, visibleTaskId: string): Promise<HostedVideoTask> {
  const payload = await kieAiJsonRequest<KieAiVeoStatusResponse>(
    env,
    `/api/v1/veo/record-info?taskId=${encodeURIComponent(rawTaskId)}`,
    'GET',
  );
  const successFlag = payload.data?.successFlag;
  const status: HostedVideoTaskStatus = successFlag === 1
    ? 'completed'
    : successFlag === 2 || successFlag === 3
      ? 'failed'
      : 'processing';

  return {
    completedAt: payload.data?.completeTime
      ? new Date(payload.data.completeTime).toISOString()
      : status === 'completed' ? new Date().toISOString() : undefined,
    createdAt: payload.data?.createTime ? new Date(payload.data.createTime).toISOString() : new Date().toISOString(),
    error: status === 'failed' ? payload.data?.errorMessage ?? payload.data?.failMsg ?? payload.msg : undefined,
    id: visibleTaskId,
    progress: normalizeKieProgress(undefined, status),
    status,
    videoUrl: payload.data?.response?.resultUrls?.[0]
      ?? payload.data?.response?.resultUrl
      ?? payload.data?.response?.videoUrl,
  };
}

export {
  calculateHostedSunoCost,
  createHostedSunoMusicTask,
  createHostedSunoSoundsTask,
  getHostedSunoMusicTask,
  type HostedSunoModelId,
  type HostedSunoParams,
  type HostedSunoResult,
  type HostedSunoTask,
  type HostedSunoVocalGender,
} from './kieSuno';

export {
  calculateHostedImageCost,
  calculateHostedKlingCost,
  calculateHostedSeedanceCost,
  calculateHostedTopazVideoCost,
  calculateHostedVeoCost,
  normalizeVeoResolution,
};
