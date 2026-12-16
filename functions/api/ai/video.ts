import { getUserBillingSnapshot } from '../../lib/billing';
import { insertAiAuditEvent } from '../../lib/aiAudit';
import { blocksAiRequest, moderateAiInput } from '../../lib/aiModeration';
import { getCreditLedgerEntryBySource, refundCreditsForFailedTask } from '../../lib/credits';
import { getAiUser, isGuestAiUser, json, methodNotAllowed, parseJson } from '../../lib/db';
import { rejectByokCredentials } from '../../lib/noByok';
import { runReservedHostedCharge } from '../../lib/providers/hostedChargeFlow';
import {
  buildHostedKlingCapabilities,
  calculateHostedImageCost,
  calculateHostedKlingCost,
  calculateHostedSeedanceCost,
  calculateHostedTopazVideoCost,
  calculateHostedVeoCost,
  createHostedImageTask,
  createHostedKlingTask,
  createHostedSeedanceTask,
  getHostedKlingTask,
  normalizeHostedImageParams,
  normalizeHostedKlingParams,
  normalizeHostedSeedanceParams,
  normalizeHostedSpecialVideoParams,
  resolveHostedImageSize,
  RUNWAY_RETIRED_MESSAGE,
  type HostedImageParams,
  type HostedVideoParams,
  type HostedVideoTask,
} from '../../lib/providers/kieai';
import {
  createGatewayError,
  createHostedGatewayEnvelope,
  type HostedGatewayEnvelope,
} from '../../lib/providers/shared';
import {
  completeUsageEvent,
  createUsageEvent,
  getUsageEventByIdempotencyKey,
} from '../../lib/usage';
import type { AppContext, AppRouteHandler } from '../../lib/env';

interface HostedVideoRouteBody {
  action?: string;
  idempotencyKey?: string;
  params?: unknown;
  taskId?: string;
}

interface HostedAiContext {
  billing: Awaited<ReturnType<typeof getUserBillingSnapshot>> | null;
  guest: boolean;
  user: ReturnType<typeof getAiUser>;
}

interface HostedGenerationConfig {
  creditsRequired: number;
  description: string;
  feature: string;
  ledgerSource: string;
  model: string;
  outputType: 'image' | 'video';
  params: HostedImageParams | HostedVideoParams;
  provider: string;
  requestUnits: string | null;
  usageMetadata: Record<string, unknown>;
}

function readTaskIdFromLedgerMetadata(metadataJson: string | null | undefined): string | null {
  if (!metadataJson) return null;
  try {
    const metadata = JSON.parse(metadataJson) as { taskId?: unknown };
    return typeof metadata.taskId === 'string' && metadata.taskId.trim()
      ? metadata.taskId.trim()
      : null;
  } catch {
    return null;
  }
}

function wait(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

async function waitForExistingGenerationTask(
  context: AppContext,
  input: {
    idempotencyKey: string;
    ledgerSource: string;
    userId: string;
  },
): Promise<{ balance: number; taskId: string } | null> {
  const timeoutAt = Date.now() + 45_000;

  while (Date.now() < timeoutAt) {
    const charge = await getCreditLedgerEntryBySource(
      context.env.DB,
      input.userId,
      input.ledgerSource,
      input.idempotencyKey,
    );
    const taskId = readTaskIdFromLedgerMetadata(charge?.metadata_json);
    if (charge && taskId) {
      return {
        balance: charge.balance_after,
        taskId,
      };
    }

    const usage = await getUsageEventByIdempotencyKey(context.env.DB, input.idempotencyKey);
    if (!usage || usage.status === 'failed') {
      return null;
    }

    await wait(500);
  }

  return null;
}

function buildRouteEnvelope<TData>(
  input: Omit<HostedGatewayEnvelope<TData>, 'kind' | 'mode' | 'provider' | 'requestId'> & {
    requestId: string | null;
    provider?: string;
  },
): HostedGatewayEnvelope<TData> {
  const session = input.session?.email?.endsWith('@guest.masterselects.invalid')
    ? { authenticated: false, email: null, guest: true, provider: 'guest' }
    : input.session;
  return createHostedGatewayEnvelope({
    ...input,
    kind: 'ai.video',
    mode: 'hosted',
    provider: input.provider ?? 'kling-3.0',
    requestId: input.requestId,
    session,
  });
}

function resolveHostedContext(context: AppContext): HostedAiContext {
  const user = getAiUser(context);

  return {
    billing: null,
    guest: isGuestAiUser(context),
    user,
  };
}

async function loadHostedContext(context: AppContext): Promise<HostedAiContext> {
  const { user } = resolveHostedContext(context);

  if (!user) {
    return {
      billing: null,
      guest: false,
      user: null,
    };
  }

  return {
    billing: await getUserBillingSnapshot(context.env.DB, user.id, { guest: isGuestAiUser(context) }),
    guest: isGuestAiUser(context),
    user,
  };
}

function buildCapabilityResponse(context: AppContext, hostedContext: HostedAiContext): HostedGatewayEnvelope<Record<string, unknown>> {
  const requestId = context.data.requestId ?? null;
  const capabilities = buildHostedKlingCapabilities();
  const authenticated = Boolean(hostedContext.user);

  return buildRouteEnvelope({
    capability: capabilities as unknown as Record<string, unknown>,
    creditBalance: hostedContext.billing?.balance ?? 0,
    data: {
      capabilities,
      feature: 'hosted_media_generation',
      modes: ['hosted'],
      pollingSupported: true,
    },
    ok: true,
    requestId,
    session: {
      authenticated,
      email: hostedContext.user?.email ?? null,
      provider: authenticated ? 'cookie_session' : null,
    },
    status: 'ready',
  });
}

function getHostedTaskMediaUrl(task: HostedVideoTask): string | null {
  const rawUrl = task.videoUrl ?? task.imageUrl;
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return null;
  }

  try {
    const url = new URL(rawUrl.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

async function streamHostedTaskMedia(context: AppContext, taskId: string, task: HostedVideoTask): Promise<Response> {
  const requestId = context.data.requestId ?? null;

  if (task.status !== 'completed') {
    return json(
      buildRouteEnvelope({
        error: createGatewayError('task_not_completed', 'Hosted AI result is not ready yet.', {
          taskId,
          taskStatus: task.status,
        }),
        ok: false,
        requestId,
        status: task.status === 'failed' ? 'error' : 'processing',
      }),
      { status: 409 },
    );
  }

  const mediaUrl = getHostedTaskMediaUrl(task);
  if (!mediaUrl) {
    return json(
      buildRouteEnvelope({
        error: createGatewayError('provider_result_missing', 'Hosted AI task completed without a downloadable result.', {
          taskId,
        }),
        ok: false,
        requestId,
        status: 'error',
      }),
      { status: 502 },
    );
  }

  const requestHeaders = new Headers();
  const range = context.request.headers.get('Range');
  if (range) {
    requestHeaders.set('Range', range);
  }

  const upstream = await fetch(mediaUrl, { headers: requestHeaders });
  if (!upstream.ok || !upstream.body) {
    return json(
      buildRouteEnvelope({
        error: createGatewayError('provider_download_failed', 'Failed to download hosted AI result from the provider.', {
          providerStatus: upstream.status,
          taskId,
        }),
        ok: false,
        requestId,
        status: 'error',
      }),
      { status: 502 },
    );
  }

  const responseHeaders = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const header of ['Accept-Ranges', 'Content-Length', 'Content-Range', 'Content-Type', 'ETag', 'Last-Modified']) {
    const value = upstream.headers.get(header);
    if (value) {
      responseHeaders.set(header, value);
    }
  }
  if (!responseHeaders.has('Content-Type')) {
    responseHeaders.set('Content-Type', 'application/octet-stream');
  }

  return new Response(upstream.body, {
    headers: responseHeaders,
    status: upstream.status,
    statusText: upstream.statusText,
  });
}

async function attachFailedTaskRefund(
  context: AppContext,
  userId: string,
  taskId: string,
  task: HostedVideoTask,
): Promise<{ creditBalance: number | null; task: HostedVideoTask & { refund?: unknown } }> {
  if (task.status !== 'failed') {
    return { creditBalance: null, task };
  }

  const refund = await refundCreditsForFailedTask(context.env.DB, userId, taskId);
  if (refund?.idempotencyKey) {
    await completeUsageEvent(context.env.DB, refund.idempotencyKey, { creditCost: 0, status: 'failed' });
  }

  return {
    creditBalance: refund?.creditBalance ?? null,
    task: refund ? { ...task, refund } : task,
  };
}

function parseHostedGeneration(body: HostedVideoRouteBody, requestId: string): HostedGenerationConfig | null {
  const paramsInput = body.params ?? body;
  const imageParams = normalizeHostedImageParams(paramsInput);

  if (imageParams) {
    const billedSize = resolveHostedImageSize(imageParams.provider, imageParams.resolution);
    const creditsRequired = calculateHostedImageCost(
      imageParams.provider,
      billedSize,
      imageParams.imageInputs?.length ?? 0,
    );
    // No verified Kie.ai price for this model and size: refuse instead of guessing.
    if (creditsRequired === null) return null;
    return {
      creditsRequired,
      description: `Hosted ${imageParams.provider} image generation`,
      feature: 'hosted_kie_image_generation',
      ledgerSource: `hosted:${imageParams.provider}`,
      model: imageParams.provider,
      outputType: 'image',
      params: imageParams,
      provider: imageParams.provider,
      requestUnits: imageParams.resolution ?? '1K',
      usageMetadata: {
        aspectRatio: imageParams.aspectRatio,
        outputFormat: imageParams.outputFormat ?? 'png',
        provider: imageParams.provider,
        referenceCount: imageParams.imageInputs?.length ?? 0,
        requestId,
        resolution: imageParams.resolution ?? '1K',
      },
    };
  }

  const videoParams = normalizeHostedKlingParams(paramsInput);
  if (videoParams) {
    return {
      creditsRequired: calculateHostedKlingCost(
        videoParams.mode ?? 'std',
        videoParams.duration,
        Boolean(videoParams.sound),
        Boolean(videoParams.multiShots),
      ),
      description: 'Hosted Kling 3.0 generation',
      feature: 'kling_generation',
      ledgerSource: 'hosted:kling_generation',
      model: 'kling-3.0',
      outputType: 'video',
      params: videoParams,
      provider: 'kling-3.0',
      requestUnits: `${videoParams.duration}s`,
      usageMetadata: {
        aspectRatio: videoParams.aspectRatio,
        duration: videoParams.duration,
        hasEndImage: Boolean(videoParams.endImageUrl),
        hasStartImage: Boolean(videoParams.startImageUrl),
        mode: videoParams.mode,
        multiShots: Boolean(videoParams.multiShots),
        referenceImageCount: videoParams.referenceMedia
          ?.filter((reference) => reference.mediaType === 'image').length ?? 0,
        referenceVideoCount: videoParams.referenceMedia
          ?.filter((reference) => reference.mediaType === 'video').length ?? 0,
        requestId,
        shotCount: videoParams.multiPrompt?.length ?? 0,
        sound: videoParams.multiShots ? true : Boolean(videoParams.sound),
      },
    };
  }

  const seedanceParams = normalizeHostedSeedanceParams(paramsInput);
  if (seedanceParams?.provider) {
    const hasVideoInput = seedanceParams.referenceMedia?.some((reference) => reference.mediaType === 'video') === true;
    const videoInputDuration = seedanceParams.referenceMedia
      ?.filter((reference) => reference.mediaType === 'video')
      .reduce((sum, reference) => sum + Math.max(0, reference.duration ?? 0), 0) ?? 0;
    const seedanceDescription = seedanceParams.provider === 'bytedance/seedance-2-5'
      ? 'Seedance 2.5'
      : seedanceParams.provider === 'bytedance/seedance-2-fast' ? 'Seedance 2.0 Fast' : 'Seedance 2.0';

    return {
      creditsRequired: calculateHostedSeedanceCost(
        seedanceParams.provider,
        seedanceParams.mode,
        seedanceParams.duration,
        hasVideoInput,
        videoInputDuration,
      ),
      description: `Hosted ${seedanceDescription} generation`,
      feature: 'seedance_generation',
      ledgerSource: `hosted:${seedanceParams.provider}`,
      model: seedanceParams.provider,
      outputType: 'video',
      params: seedanceParams,
      provider: seedanceParams.provider,
      requestUnits: `${seedanceParams.duration}s`,
      usageMetadata: {
        aspectRatio: seedanceParams.aspectRatio,
        duration: seedanceParams.duration,
        hasEndImage: Boolean(seedanceParams.endImageUrl),
        hasStartImage: Boolean(seedanceParams.startImageUrl),
        hasVideoInput,
        videoInputDuration,
        mode: seedanceParams.mode,
        referenceAudioCount: seedanceParams.referenceMedia?.filter((reference) => reference.mediaType === 'audio').length ?? 0,
        referenceImageCount: seedanceParams.referenceMedia?.filter((reference) => reference.mediaType === 'image').length ?? 0,
        referenceVideoCount: seedanceParams.referenceMedia?.filter((reference) => reference.mediaType === 'video').length ?? 0,
        requestId,
        sound: Boolean(seedanceParams.sound),
      },
    };
  }

  const specialVideoParams = normalizeHostedSpecialVideoParams(paramsInput);
  if (!specialVideoParams?.provider) {
    return null;
  }

  const inputVideoSeconds = specialVideoParams.referenceMedia
    ?.filter((reference) => reference.mediaType === 'video')
    .reduce((sum, reference) => sum + Math.max(0, reference.duration ?? 0), 0) ?? 0;
  if (specialVideoParams.provider === 'topaz/video-upscale' && inputVideoSeconds <= 0) {
    // Topaz is billed per input second; without a known length the price cannot be quoted.
    return null;
  }
  return {
    creditsRequired: specialVideoParams.provider === 'veo-3.1'
      ? calculateHostedVeoCost(specialVideoParams.mode)
      : calculateHostedTopazVideoCost(specialVideoParams.mode, inputVideoSeconds),
    description: `Hosted ${specialVideoParams.provider} generation`,
    feature: 'hosted_kie_video_generation',
    ledgerSource: `hosted:${specialVideoParams.provider}`,
    model: specialVideoParams.provider,
    outputType: 'video',
    params: specialVideoParams,
    provider: specialVideoParams.provider,
    requestUnits: specialVideoParams.provider === 'veo-3.1' ? '1 video' : `${Math.ceil(inputVideoSeconds)}s`,
    usageMetadata: {
      aspectRatio: specialVideoParams.aspectRatio,
      duration: specialVideoParams.duration,
      hasEndImage: Boolean(specialVideoParams.endImageUrl),
      hasStartImage: Boolean(specialVideoParams.startImageUrl),
      mode: specialVideoParams.mode,
      referenceImageCount: specialVideoParams.referenceMedia?.filter((reference) => reference.mediaType === 'image').length ?? 0,
      referenceVideoCount: specialVideoParams.referenceMedia?.filter((reference) => reference.mediaType === 'video').length ?? 0,
      requestId,
    },
  };
}

/** Explains why a request has no verified price, so it is refused before any charge. */
function findUnpricedHostedRequest(paramsInput: unknown): string | null {
  const imageParams = normalizeHostedImageParams(paramsInput);
  if (imageParams) {
    const size = resolveHostedImageSize(imageParams.provider, imageParams.resolution);
    return calculateHostedImageCost(imageParams.provider, size, imageParams.imageInputs?.length ?? 0) === null
      ? `No verified Kie.ai price for ${imageParams.provider}${size ? ` at ${size}` : ''}; it cannot be charged yet.`
      : null;
  }
  const specialVideoParams = normalizeHostedSpecialVideoParams(paramsInput);
  if (specialVideoParams?.provider === 'topaz/video-upscale') {
    const hasLength = specialVideoParams.referenceMedia?.some((reference) => (
      reference.mediaType === 'video' && (reference.duration ?? 0) > 0
    ));
    return hasLength ? null : 'Topaz Video Upscale is priced per second; the reference video length is missing.';
  }
  return null;
}

export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        Allow: 'GET, POST, OPTIONS',
      },
      status: 204,
    });
  }

  const byokHeaderError = rejectByokCredentials({
    headers: context.request.headers,
  });
  if (byokHeaderError) {
    return byokHeaderError;
  }

  if (context.request.method === 'GET') {
    const url = new URL(context.request.url);
    const taskId = url.searchParams.get('taskId');
    const download = url.searchParams.get('download') === '1';

    if (taskId) {
      const hostedContext = await loadHostedContext(context);

      if (!hostedContext.user) {
        return json(
          buildRouteEnvelope({
            error: createGatewayError('auth_required', 'Hosted AI task status requires a signed-in account.', {
              taskId,
            }),
            ok: false,
            requestId: context.data.requestId ?? null,
            status: 'requires_auth',
          }),
          { status: 401 },
        );
      }

      try {
        const normalizedTaskId = taskId.trim();
        const task = await getHostedKlingTask(context.env, normalizedTaskId);
        const refunded = await attachFailedTaskRefund(context, hostedContext.user.id, normalizedTaskId, task);
        if (download) {
          return streamHostedTaskMedia(context, normalizedTaskId, refunded.task);
        }
        return json(
          buildRouteEnvelope({
            creditBalance: refunded.creditBalance ?? hostedContext.billing?.balance ?? 0,
            data: refunded.task,
            ok: true,
            requestId: context.data.requestId ?? null,
            session: {
              authenticated: true,
              email: hostedContext.user.email,
              provider: 'cookie_session',
            },
            status: task.status === 'completed' ? 'completed' : task.status === 'failed' ? 'error' : 'processing',
          }),
        );
      } catch (error) {
        return json(
          buildRouteEnvelope({
            error: createGatewayError(
              'provider_request_failed',
              error instanceof Error ? error.message : 'Failed to load hosted AI task status.',
              { taskId },
            ),
            ok: false,
            requestId: context.data.requestId ?? null,
            status: 'error',
          }),
          { status: 502 },
        );
      }
    }

    const hostedContext = await loadHostedContext(context);
    return json(buildCapabilityResponse(context, hostedContext));
  }

  if (context.request.method !== 'POST') {
    return methodNotAllowed(['GET', 'POST', 'OPTIONS']);
  }

  const requestId = context.data.requestId ?? crypto.randomUUID();
  const rawBody = (await parseJson<HostedVideoRouteBody>(context.request)) ?? null;
  const byokBodyError = rejectByokCredentials({ payload: rawBody });
  if (byokBodyError) {
    return byokBodyError;
  }

  if (rawBody?.action === 'status' || rawBody?.taskId) {
    const taskId = typeof rawBody.taskId === 'string' ? rawBody.taskId.trim() : '';

    if (!taskId) {
      return json(
        buildRouteEnvelope({
          error: createGatewayError('invalid_task_id', 'A taskId is required.', { requestId }),
          ok: false,
          requestId,
          status: 'error',
        }),
        { status: 400 },
      );
    }

    const hostedContext = await loadHostedContext(context);

    if (!hostedContext.user) {
      return json(
        buildRouteEnvelope({
          error: createGatewayError('auth_required', 'Hosted AI task status requires a signed-in account.', {
            requestId,
            taskId,
          }),
          ok: false,
          requestId,
          status: 'requires_auth',
        }),
        { status: 401 },
      );
    }

    try {
      const task = await getHostedKlingTask(context.env, taskId);
      const refunded = await attachFailedTaskRefund(context, hostedContext.user.id, taskId, task);
      return json(
        buildRouteEnvelope({
          creditBalance: refunded.creditBalance ?? hostedContext.billing?.balance ?? 0,
          data: refunded.task,
          ok: true,
          requestId,
          session: {
            authenticated: true,
            email: hostedContext.user.email,
            provider: 'cookie_session',
          },
          status: task.status === 'completed' ? 'completed' : task.status === 'failed' ? 'error' : 'processing',
        }),
      );
    } catch (error) {
      return json(
        buildRouteEnvelope({
          error: createGatewayError(
            'provider_request_failed',
            error instanceof Error ? error.message : 'Failed to load hosted AI task status.',
            { requestId, taskId },
          ),
          ok: false,
          requestId,
          status: 'error',
        }),
        { status: 502 },
      );
    }
  }

  const requestedParams = (rawBody?.params ?? rawBody) as Record<string, unknown> | null | undefined;
  if (requestedParams && typeof requestedParams === 'object' && requestedParams.provider === 'runway-video') {
    return json(
      buildRouteEnvelope({
        error: createGatewayError('model_retired', RUNWAY_RETIRED_MESSAGE, { requestId }),
        ok: false,
        requestId,
        status: 'error',
      }),
      { status: 410 },
    );
  }

  const unpricedReason = requestedParams && typeof requestedParams === 'object'
    ? findUnpricedHostedRequest(requestedParams)
    : null;
  if (unpricedReason) {
    return json(
      buildRouteEnvelope({
        error: createGatewayError('price_unavailable', unpricedReason, { requestId }),
        ok: false,
        requestId,
        status: 'error',
      }),
      { status: 400 },
    );
  }

  const generation = rawBody ? parseHostedGeneration(rawBody, requestId) : null;

  if (!generation) {
    return json(
      buildRouteEnvelope({
        error: createGatewayError(
          'invalid_request',
          'Expected valid hosted generation parameters.',
          { requestId },
        ),
        ok: false,
        requestId,
        status: 'error',
      }),
      { status: 400 },
    );
  }

  const hostedContext = await loadHostedContext(context);

  if (!hostedContext.user) {
    return json(
      buildRouteEnvelope({
        error: createGatewayError('auth_required', 'Hosted AI generation requires a signed-in account.', {
          requestId,
        }),
        next: 'auth',
        ok: false,
        requestId,
        session: {
          authenticated: false,
          email: null,
          provider: null,
        },
        status: 'requires_auth',
      }),
      { status: 401 },
    );
  }

  const { creditsRequired } = generation;
  const idempotencyKey =
    typeof rawBody?.idempotencyKey === 'string' && rawBody.idempotencyKey.trim().length > 0
      ? rawBody.idempotencyKey.trim()
      : `${requestId}:ai.video`;
  const existingCharge = await getCreditLedgerEntryBySource(
    context.env.DB,
    hostedContext.user.id,
    generation.ledgerSource,
    idempotencyKey,
  );
  const existingTaskId = readTaskIdFromLedgerMetadata(existingCharge?.metadata_json);

  if (existingCharge && existingTaskId) {
    return json(
      buildRouteEnvelope({
        creditBalance: hostedContext.billing?.balance ?? existingCharge.balance_after,
        creditsCharged: 0,
        data: {
          outputType: generation.outputType,
          provider: generation.provider,
          taskId: existingTaskId,
        },
        ok: true,
        requestId,
        session: {
          authenticated: true,
          email: hostedContext.user.email,
          provider: 'cookie_session',
        },
        status: 'accepted',
      }),
    );
  }

  const existingUsage = await getUsageEventByIdempotencyKey(context.env.DB, idempotencyKey);
  if (existingUsage && existingUsage.status !== 'failed') {
    const recoveredTask = await waitForExistingGenerationTask(context, {
      idempotencyKey,
      ledgerSource: generation.ledgerSource,
      userId: hostedContext.user.id,
    });

    if (recoveredTask) {
      return json(
        buildRouteEnvelope({
          creditBalance: hostedContext.billing?.balance ?? recoveredTask.balance,
          creditsCharged: 0,
          data: {
            outputType: generation.outputType,
            provider: generation.provider,
            taskId: recoveredTask.taskId,
          },
          ok: true,
          requestId,
          session: {
            authenticated: true,
            email: hostedContext.user.email,
            provider: 'cookie_session',
          },
          status: 'accepted',
        }),
      );
    }
  }

  if (!existingCharge && (hostedContext.billing?.balance ?? 0) < creditsRequired) {
    return json(
      buildRouteEnvelope({
        creditBalance: hostedContext.billing?.balance ?? 0,
        error: createGatewayError(
          'insufficient_credits',
          'You need more credits to create this hosted generation.',
          { creditsRequired, outputType: generation.outputType, requestId },
        ),
        next: 'pricing',
        ok: false,
        requestId,
        session: {
          authenticated: true,
          email: hostedContext.user.email,
          provider: 'cookie_session',
        },
        status: 'requires_billing',
      }),
      { status: 402 },
    );
  }

  const moderation = await moderateAiInput(context.env, generation.params);
  const moderationBlocksRequest = blocksAiRequest(
    moderation,
    generation.outputType === 'video'
      ? { allowedFlaggedCategories: ['violence'] }
      : undefined,
  );
  if (moderationBlocksRequest) {
    await insertAiAuditEvent(context, {
      feature: generation.feature,
      idempotencyKey,
      model: generation.model,
      moderation,
      prompt: generation.params,
      provider: generation.provider,
      requestId,
      status: 'blocked',
      userId: hostedContext.user.id,
    });

    return json(
      buildRouteEnvelope({
        error: createGatewayError(
          moderation.status === 'error' ? 'moderation_unavailable' : 'content_policy_violation',
          moderation.status === 'error'
            ? 'Hosted AI generation moderation is unavailable. Please try again later.'
            : 'This hosted AI generation request was blocked by content safety checks.',
          { categories: moderation.categories, outputType: generation.outputType, requestId },
        ),
        ok: false,
        requestId,
        session: {
          authenticated: true,
          email: hostedContext.user.email,
          provider: 'cookie_session',
        },
        status: 'error',
      }),
      { status: moderation.status === 'error' ? 503 : 400 },
    );
  }

  await createUsageEvent(context.env.DB, {
    creditCost: creditsRequired,
    feature: generation.feature,
    idempotencyKey,
    metadata: generation.usageMetadata,
    model: generation.model,
    provider: generation.provider,
    requestUnits: generation.requestUnits,
    userId: hostedContext.user.id,
  });

  const session = {
    authenticated: true,
    email: hostedContext.user.email,
    provider: 'cookie_session' as const,
  };
  const auditBase = {
    feature: generation.feature,
    idempotencyKey,
    model: generation.model,
    moderation,
    prompt: generation.params,
    provider: generation.provider,
    requestId,
    userId: hostedContext.user.id,
  };

  // Credits are reserved before the provider task exists; a failed provider
  // call releases the reservation (see runReservedHostedCharge).
  const outcome = await runReservedHostedCharge({
    createTask: () => (generation.outputType === 'image'
      ? createHostedImageTask(context.env, generation.params as HostedImageParams)
      : generation.provider === 'bytedance/seedance-2'
        || generation.provider === 'bytedance/seedance-2-fast'
        || generation.provider === 'bytedance/seedance-2-5'
        ? createHostedSeedanceTask(context.env, generation.params as HostedVideoParams)
        : createHostedKlingTask(context.env, generation.params as HostedVideoParams)),
    creditsRequired,
    db: context.env.DB,
    description: generation.description,
    idempotencyKey,
    ledgerSource: generation.ledgerSource,
    metadata: {
      ...generation.usageMetadata,
      outputType: generation.outputType,
      provider: generation.provider,
      requestId,
    },
    taskIdOf: (task) => task.taskId,
    userId: hostedContext.user.id,
  });

  if (outcome.status === 'insufficient') {
    await completeUsageEvent(context.env.DB, idempotencyKey, { status: 'failed' });
    context.waitUntil(
      insertAiAuditEvent(context, { ...auditBase, errorMessage: 'insufficient_credits', status: 'failed' })
        .catch(() => {}),
    );
    return json(
      buildRouteEnvelope({
        creditBalance: outcome.charge.balance,
        error: createGatewayError(
          'insufficient_credits',
          'You need more credits to create this hosted generation.',
          { creditsRequired, outputType: generation.outputType, requestId },
        ),
        next: 'pricing',
        ok: false,
        requestId,
        session,
        status: 'requires_billing',
      }),
      { status: 402 },
    );
  }

  if (outcome.status === 'provider_failed') {
    const { error } = outcome;
    await completeUsageEvent(context.env.DB, idempotencyKey, { status: 'failed' });
    context.waitUntil(
      insertAiAuditEvent(context, {
        ...auditBase,
        errorMessage: error instanceof Error ? error.message : 'Hosted AI generation failed.',
        status: 'failed',
      }).catch(() => {}),
    );

    return json(
      buildRouteEnvelope({
        creditBalance: outcome.refund?.creditBalance ?? outcome.charge.balance,
        error: createGatewayError(
          'provider_request_failed',
          error instanceof Error ? error.message : 'Hosted AI generation failed.',
          { outputType: generation.outputType, requestId },
        ),
        ok: false,
        requestId,
        session,
        status: 'error',
      }),
      { status: 502 },
    );
  }

  const { charge, result: { taskId } } = outcome;
  await completeUsageEvent(context.env.DB, idempotencyKey, {
    ledgerEntryId: charge.entry?.id ?? null,
    status: 'completed',
  });
  context.waitUntil(
    insertAiAuditEvent(context, {
      ...auditBase,
      creditCost: charge.charged ? creditsRequired : 0,
      providerTaskId: taskId,
      status: 'accepted',
    }).catch(() => {}),
  );

  return json(
    buildRouteEnvelope({
      creditBalance: charge.balance,
      creditMutationId: charge.entry?.id ?? null,
      creditsCharged: charge.charged ? creditsRequired : 0,
      data: {
        outputType: generation.outputType,
        provider: generation.provider,
        taskId,
      },
      ok: true,
      requestId,
      session,
      status: 'accepted',
    }),
  );
};
