// How the editor asks the browser for a GPU adapter and device: request
// deadlines, superseded requests, and the device descriptor fallbacks.
// WebGPUContext decides which adapter configurations to try and owns the
// resulting device; this module only performs one request at a time.

import { Logger } from '../../services/logger';
import { recordGpuAdapterAttempt } from '../../services/diagnostics/gpuStartupProbe';
import { DEFAULT_GPU_REQUEST_TIMEOUT_MS } from './androidAdapterMemory';

const log = Logger.create('WebGPUContext');

// Cold GPU process startup can exceed two seconds. Keep the original request
// alive until this deadline; a pending request is not a rejected configuration.
const GPU_REQUEST_TIMEOUT_MS = DEFAULT_GPU_REQUEST_TIMEOUT_MS;

export class GPURequestTimeoutError extends Error {
  readonly phase: 'adapter' | 'device';
  constructor(message: string, phase: 'adapter' | 'device') {
    super(message);
    this.phase = phase;
  }
}
/** A newer initialization (loss, destroy, preference change) replaced the one that sent this request. */
export class GPUInitializationCancelledError extends Error {}

export type GPURequestAdapterOptionsWithFeatureLevel = GPURequestAdapterOptions & {
  featureLevel: 'compatibility';
};
/** The context's initialization generation; a request belongs to the generation it started in. */
export type GPURequestGeneration = () => number;

const isTerminalRequestError = (error: unknown) =>
  error instanceof GPURequestTimeoutError || error instanceof GPUInitializationCancelledError;

/**
 * Resolves with the request's result, rejects with a timeout after the deadline,
 * and rejects as superseded when the generation moved on. A result that arrives
 * after either is disposed instead of being leaked.
 */
function withGpuRequestTimeout<T>(
  promise: Promise<T>,
  label: string,
  generation: GPURequestGeneration,
  disposeLateResult?: (result: T) => void,
  timeoutMs: number = GPU_REQUEST_TIMEOUT_MS,
): Promise<T> {
  const startedIn = generation();
  return new Promise<T>((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new GPURequestTimeoutError(`${label} timed out after ${timeoutMs}ms`, label.startsWith('requestAdapter') ? 'adapter' : 'device'));
    }, timeoutMs);
    promise.then(result => {
      clearTimeout(timer);
      if (expired || startedIn !== generation()) {
        disposeLateResult?.(result);
        reject(new GPUInitializationCancelledError('GPU initialization was superseded'));
        return;
      }
      resolve(result);
    }, error => {
      clearTimeout(timer);
      reject(startedIn === generation()
        ? error
        : new GPUInitializationCancelledError('GPU initialization was superseded'));
    });
  });
}

/**
 * One adapter configuration; a rejected configuration returns null so the caller can try the next one.
 * `timeoutMs` shortens the deadline (Android devices whose adapter requests stalled before).
 */
export async function requestGpuAdapter(
  options: GPURequestAdapterOptions | GPURequestAdapterOptionsWithFeatureLevel | undefined,
  label: string,
  generation: GPURequestGeneration,
  timeoutMs: number = GPU_REQUEST_TIMEOUT_MS,
): Promise<GPUAdapter | null> {
  const startedAt = performance.now();
  try {
    const request = options ? navigator.gpu.requestAdapter(options) : navigator.gpu.requestAdapter();
    const adapter = await withGpuRequestTimeout(request, label, generation, undefined, timeoutMs);
    recordGpuAdapterAttempt(label, adapter ? 'ok' : 'null', performance.now() - startedAt);
    return adapter;
  } catch (error) {
    if (!(error instanceof GPUInitializationCancelledError)) {
      recordGpuAdapterAttempt(label, error instanceof GPURequestTimeoutError ? 'timeout'
        : `rejected:${error instanceof Error ? error.name : typeof error}`, performance.now() - startedAt);
    }
    // A rejected configuration can recover on another backend/preference.
    // A pending or superseded request must never start another GPU request.
    if (isTerminalRequestError(error)) throw error;
    log.warn(`${label} rejected; trying the remaining adapter configurations`, error);
    return null;
  }
}

type DeviceLimits = Record<string, number>;

function requiredDeviceLimits(adapter: GPUAdapter): DeviceLimits {
  return {
    // Panoramas, LED walls and wide stills exceed the default of 8192; most desktop GPUs offer 16384.
    maxTextureDimension2D: adapter.limits.maxTextureDimension2D,
    maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
    maxBufferSize: adapter.limits.maxBufferSize,
  };
}

function requiredDeviceFeatures(adapter: GPUAdapter): GPUFeatureName[] {
  // Compatibility adapters stay on reduced validation limits unless this
  // feature is explicitly enabled. Those reduced limits are insufficient for
  // parts of the editor's effect stack on adapters that can actually expose
  // the full core profile.
  const coreFeature = 'core-features-and-limits' as GPUFeatureName;
  const features: GPUFeatureName[] = [];
  if (adapter.features?.has(coreFeature)) features.push(coreFeature);

  // Brush can train against the editor's existing device when subgroups are
  // enabled here. Reusing that device avoids a second adapter/device request,
  // which is particularly unstable on mobile WebKit GPU processes.
  const subgroupFeature = 'subgroups' as GPUFeatureName;
  if (adapter.features?.has(subgroupFeature)) features.push(subgroupFeature);
  if (adapter.features?.has('timestamp-query')) features.push('timestamp-query');
  // The path tracer's OIDN denoiser runs its network in FP16 when available.
  if (adapter.features?.has('shader-f16')) features.push('shader-f16');
  return features;
}

type RefusedRequirement = { feature: string } | { limit: number; supported: number };

const featureKey = (name: string) => name.replace(/-/g, '').toLowerCase();

/** What the browser named when it refused a requirement the adapter advertised, or null when it named nothing. */
function refusedRequirement(error: unknown): RefusedRequirement | null {
  const message = error instanceof Error ? error.message : String(error);
  const limit = /Required limit \((\d+)\) is greater than the supported limit \((\d+)\)/i.exec(message);
  if (limit) {
    const [requested, supported] = [Number(limit[1]), Number(limit[2])];
    return supported < requested ? { limit: requested, supported } : null;
  }
  const named = /(?:Unsupported feature:|Requested feature)\s+(?:FeatureName::)?([\w-]+)/i.exec(message)?.[1];
  return named ? { feature: featureKey(named) } : null;
}

/** Fetches a new adapter with the options of the first one; null when the browser has none. */
export type FreshGpuAdapter = () => Promise<GPUAdapter | null>;

export interface EditorDevice {
  device: GPUDevice;
  /** The adapter the device came from; a retry can use a different one than the caller passed. */
  adapter: GPUAdapter;
}

type DeviceRequestStep = 'with limits' | 'no limits' | 'compatibility limits';

// Six named refusals (as many as the editor can require) plus the two fallback steps.
const MAX_DEVICE_REQUESTS = 8;

/**
 * The editor's device: full limits and optional features first, then without the
 * requirements the browser refuses by name, then without limits, then a bare device.
 *
 * Chromium/Dawn consumes an adapter with its first requestDevice, also a refused one,
 * and an adapter that no longer matches what it advertises is stale (production
 * a70cf2b1db26: it offered shader-f16 and 2 GiB buffers, the browser refused both and
 * named its default limits as supported, and every device from that adapter was lost
 * seconds later). So every further request asks `freshAdapter` for a new adapter,
 * derives the requirements from what that adapter offers, and still leaves out what the
 * browser refused before.
 * Null when no device came about; timeouts and superseded requests throw.
 */
export async function requestEditorDevice(
  adapter: GPUAdapter,
  generation: GPURequestGeneration,
  freshAdapter: FreshGpuAdapter,
): Promise<EditorDevice | null> {
  log.info('Requesting GPU device...');
  const refusedFeatures = new Set<string>();
  const limitCaps = new Map<number, number>();
  let step: DeviceRequestStep = 'with limits';
  let current = adapter;
  const dispose = (device: GPUDevice) => device.destroy();
  for (let request = 0; request < MAX_DEVICE_REQUESTS; request++) {
    if (request > 0) {
      const next = await freshAdapter();
      if (!next) {
        log.warn('No fresh GPU adapter for the next device request', { request, step });
        return null;
      }
      log.warn('Requested a fresh GPU adapter for the next device request', { request, step });
      current = next;
    }
    const features = step === 'compatibility limits'
      ? []
      : requiredDeviceFeatures(current).filter(feature => !refusedFeatures.has(featureKey(feature)));
    const limits = Object.fromEntries(Object.entries(requiredDeviceLimits(current))
      .map(([name, value]) => [name, Math.min(value, limitCaps.get(value) ?? value)]));
    const descriptor: GPUDeviceDescriptor | undefined = step === 'with limits'
      ? { requiredFeatures: features, requiredLimits: limits }
      : step === 'no limits' ? { requiredFeatures: features } : undefined;
    try {
      const device = await withGpuRequestTimeout(
        descriptor ? current.requestDevice(descriptor) : current.requestDevice(),
        `requestDevice (${step})`, generation, dispose,
      );
      return { device, adapter: current };
    } catch (error) {
      if (isTerminalRequestError(error)) throw error;
      const refused = step === 'compatibility limits' ? null : refusedRequirement(error);
      if (refused && 'feature' in refused && features.some(feature => featureKey(feature) === refused.feature)) {
        log.warn('The browser refused a GPU requirement its own adapter advertises; retrying without it', error);
        refusedFeatures.add(refused.feature);
        continue;
      }
      if (refused && 'limit' in refused && step === 'with limits' && Object.values(limits).includes(refused.limit)) {
        log.warn('The browser refused a GPU requirement its own adapter advertises; retrying without it', error);
        limitCaps.set(refused.limit, refused.supported);
        continue;
      }
      if (step === 'with limits') {
        log.warn('Device request with limits failed, retrying without limits...', error);
        step = 'no limits';
      } else if (step === 'no limits') {
        log.warn('Device request without limits failed', error);
        // A compatibility-defaulting adapter can advertise the core capability
        // but still reject it on a particular driver. Keep the final bare-device
        // fallback so preview remains available with compatibility limits.
        if (features.length === 0) return null;
        log.warn('Retrying GPU device without optional core features...');
        step = 'compatibility limits';
      } else {
        throw error;
      }
    }
  }
  log.warn('GPU device requests exhausted', { requests: MAX_DEVICE_REQUESTS });
  return null;
}
