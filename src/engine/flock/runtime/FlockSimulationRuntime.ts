import type { FlockSimulationHost } from './flockSimulationHost';
import { Logger } from '../../../services/logger';
import type { Keyframe } from '../../../types/keyframes';
import type { FlockDiagnostic } from '../../../types/flock';
import { hashFlockString } from '../../../services/flock/compiler/flockCompilerSupport';
import {
  indexFlockKeyframes,
  resolveFlockRender,
  type FlockEvaluationContext,
} from '../../../services/flock/compiler/flockParamEvaluation';
import { FLOCK_SOLVER_VERSION, type FlockProgram } from '../../../services/flock/compiler/flockProgramTypes';
import type { FlockLayerSourceData } from '../../../services/flock/flockLayerSource';
import { flockStepForSourceTime } from '../../../services/flock/time/flockTimeMapper';
import type { SceneFlockLayer } from '../../scene/types';
import { FlockBranchRenderer, type FlockDrawPlan, type FlockLinkBinding } from '../gpu/FlockBranchRenderer';
import { getFlockGpuPipelines } from '../gpu/FlockGpuPipelines';
import { FlockGpuSession, estimateFlockSessionBuffers } from '../gpu/FlockGpuSession';
import { awaitFlockPipelines, flockPipelineFailureMessage, type FlockPipelineGateState } from '../gpu/flockPipelineGate';
import { flockCheckpointStore } from './flockCheckpointStore';
import { buildFlockRuntimeStatus } from './flockRuntimeStatus';
import {
  type FlockHostCapabilities,
  type FlockParticleSample,
  type FlockPrecomputeResult,
  type FlockRuntimeBackend,
} from './flockRuntimeApi';
import { runFlockPrecompute, type FlockPrecomputeJob } from './flockPrecompute';

const log = Logger.create('FlockRuntime');
const PREVIEW_IDLE_DISPOSE_MS = 20_000;
const EXPORT_IDLE_DISPOSE_MS = 4_000;

export interface FlockSessionEntry {
  key: string;
  clipId: string;
  consumer: 'preview' | 'export' | 'precompute';
  session: FlockGpuSession;
  program: FlockProgram;
  behaviorHash: string;
  keyframeSignatures: Map<string, string[]>;
  cacheKey: string;
  persistedSteps: number[] | null;
  persistedLoads: Set<number>;
  lastUsedAt: number;
  targetStep: number;
  sourceTime: number;
  caughtUp: boolean;
  stale: boolean;
  runtimeDiagnostics: FlockDiagnostic[];
  timings: Record<string, number>;
  lastStatusAt: number;
  lastState: string;
  audioRevision: number;
  audioFingerprint: string;
  /** Pipeline state already published for this entry, so it is reported once. */
  pipelineReported?: FlockPipelineGateState;
}

function keyframeEntrySignature(keyframe: Keyframe): string {
  return `${keyframe.time}:${keyframe.value}:${keyframe.easing}:${keyframe.handleIn?.x ?? ''},${keyframe.handleIn?.y ?? ''}:${keyframe.handleOut?.x ?? ''},${keyframe.handleOut?.y ?? ''}`;
}

export class FlockSimulationRuntime implements FlockRuntimeBackend {
  host: FlockSimulationHost;
  constructor(host: FlockSimulationHost) { this.host = host; }
  setHost(host: FlockSimulationHost): void { this.host = host; this.contexts = new WeakMap(); }

  device: GPUDevice | null = null;
  readonly entries = new Map<string, FlockSessionEntry>();
  readonly latestInputs = new Map<string, FlockLayerSourceData>();
  readonly jobs = new Map<string, FlockPrecomputeJob>();
  private readonly lastValidPrograms = new Map<string, FlockProgram>();
  private renderer: FlockBranchRenderer | null = null;
  private contexts = new WeakMap<Keyframe[], Map<string, FlockEvaluationContext>>();
  private lastPruneAt = 0;

  private ensureDevice(device: GPUDevice): void {
    if (this.device === device) return;
    if (this.device) {
      log.info('GPU device changed; rebuilding flock sessions from checkpoints/source');
      for (const entry of this.entries.values()) entry.session.dispose();
      this.entries.clear();
      this.renderer?.dispose();
      this.renderer = null;
    }
    this.device = device;
    void device.lost?.then(() => {
      if (this.device !== device) return;
      for (const entry of this.entries.values()) entry.session.dispose();
      this.entries.clear();
      this.renderer = null;
      this.device = null;
    });
  }

  getRenderer(device: GPUDevice): FlockBranchRenderer {
    this.ensureDevice(device);
    if (!this.renderer) this.renderer = new FlockBranchRenderer(device, getFlockGpuPipelines(device), this.host.renderAssets(device), () => this.host.requestRender());
    return this.renderer;
  }

  contextFor(clipId: string, keyframes: Keyframe[]): FlockEvaluationContext {
    let clips = this.contexts.get(keyframes);
    if (!clips) { clips = new Map(); this.contexts.set(keyframes, clips); }
    let context = clips.get(clipId);
    if (!context) {
      context = { keyframesByProperty: indexFlockKeyframes(keyframes), audio: this.host.audioSampler(clipId) };
      clips.set(clipId, context);
    }
    return context;
  }

  private signatures(program: FlockProgram, keyframes: Keyframe[]): Map<string, string[]> {
    const behavior = new Set<string>(program.behaviorProperties);
    const result = new Map<string, string[]>();
    for (const keyframe of keyframes.toSorted((a, b) => a.time - b.time)) {
      if (!behavior.has(keyframe.property)) continue;
      const list = result.get(keyframe.property) ?? [];
      list.push(keyframeEntrySignature(keyframe));
      result.set(keyframe.property, list);
    }
    return result;
  }

  private cacheKeyFor(program: FlockProgram, signatures: Map<string, string[]>, audioFingerprint: string): string {
    const keyframes = [...signatures.entries()].toSorted(([a], [b]) => a.localeCompare(b));
    const adapter = (this.device as GPUDevice & { adapterInfo?: { vendor?: string; architecture?: string } } | null)?.adapterInfo;
    const identity: unknown[] = [FLOCK_SOLVER_VERSION, program.hashes.behavior, keyframes, adapter?.vendor ?? '', adapter?.architecture ?? ''];
    if (program.assets.audioClips.length) identity.push(['audio/v1', audioFingerprint]);
    return hashFlockString(JSON.stringify(identity));
  }

  /** Earliest source step affected by keyframe edits (the preceding segment boundary for eased curves). */
  private earliestChangedStep(program: FlockProgram, previous: Map<string, string[]>, next: Map<string, string[]>): number | null {
    if (program.loopSeconds > 0) {
      const changed = [...new Set([...previous.keys(), ...next.keys()])]
        .some((property) => (previous.get(property) ?? []).join('|') !== (next.get(property) ?? []).join('|'));
      return changed ? 0 : null;
    }
    let earliest: number | null = null;
    for (const property of new Set([...previous.keys(), ...next.keys()])) {
      const a = previous.get(property) ?? [];
      const b = next.get(property) ?? [];
      if (a.join('|') === b.join('|')) continue;
      let index = 0;
      while (index < a.length && index < b.length && a[index] === b[index]) index += 1;
      const boundary = index > 0 ? Number(a[index - 1].split(':')[0]) : 0;
      const step = Math.max(0, Math.floor(boundary * program.stepRate) + program.simulation.warmupSteps);
      earliest = earliest === null ? step : Math.min(earliest, step);
    }
    return earliest;
  }

  private admit(device: GPUDevice, program: FlockProgram): { ok: true } | { ok: false; message: string } {
    const estimate = estimateFlockSessionBuffers(program);
    const limits = device.limits;
    if (estimate.largestBinding > limits.maxStorageBufferBindingSize || estimate.largestBinding > limits.maxBufferSize) {
      return {
        ok: false,
        message: `Population ${program.capacity} needs a ${Math.ceil(estimate.largestBinding / 1048576)} MB storage binding; this GPU allows ${Math.floor(limits.maxStorageBufferBindingSize / 1048576)} MB. The swarm is not reduced silently — lower the emitter count.`,
      };
    }
    return { ok: true };
  }

  acquire(
    device: GPUDevice,
    clipId: string,
    consumer: FlockSessionEntry['consumer'],
    program: FlockProgram,
    keyframes: Keyframe[],
  ): FlockSessionEntry | null {
    this.ensureDevice(device);
    const key = `${clipId}|${consumer}`;
    const context = this.contextFor(clipId, keyframes);
    let entry = this.entries.get(key);
    if (entry && (entry.session.isDisposed || entry.program.hashes.topology !== program.hashes.topology || entry.session.device !== device)) {
      entry.session.dispose();
      this.entries.delete(key);
      entry = undefined;
    }
    const nextSignatures = this.signatures(program, keyframes);
    const audioFingerprint = program.assets.audioClips.length ? this.host.audioFingerprint(clipId, program.assets.audioClips) : '';
    if (!entry) {
      const admission = this.admit(device, program);
      if (!admission.ok) {
        this.host.status.publishStatus(buildFlockRuntimeStatus({ clipId, state: 'unsupported', message: admission.message, program }));
        return null;
      }
      const session = new FlockGpuSession(device, getFlockGpuPipelines(device), program, context);
      entry = {
        key,
        clipId,
        consumer,
        session,
        program,
        behaviorHash: program.hashes.behavior,
        keyframeSignatures: nextSignatures,
        cacheKey: this.cacheKeyFor(program, nextSignatures, audioFingerprint),
        persistedSteps: null,
        persistedLoads: new Set(),
        lastUsedAt: performance.now(),
        targetStep: 0,
        sourceTime: 0,
        caughtUp: false,
        stale: false,
        runtimeDiagnostics: [],
        timings: {},
        lastStatusAt: 0,
        lastState: '',
        audioRevision: this.host.audioRevision(),
        audioFingerprint,
      };
      this.entries.set(key, entry);
      if (consumer !== 'precompute') void this.loadPersistedIndex(entry);
      return entry;
    }

    entry.session.setContext(program, context);
    const audioRevision = this.host.audioRevision();
    const audioChanged = (entry.audioRevision !== audioRevision || entry.audioFingerprint !== audioFingerprint)
      && program.values.some((value) => value.kind === 'audio');
    entry.audioRevision = audioRevision;
    entry.audioFingerprint = audioFingerprint;
    const invalidateStep = program.hashes.behavior !== entry.behaviorHash || audioChanged
      ? 0
      : this.earliestChangedStep(program, entry.keyframeSignatures, nextSignatures);
    entry.program = program;
    entry.behaviorHash = program.hashes.behavior;
    entry.keyframeSignatures = nextSignatures;
    if (invalidateStep !== null) {
      entry.session.invalidateFrom(invalidateStep);
      entry.cacheKey = this.cacheKeyFor(program, nextSignatures, audioFingerprint);
      entry.persistedSteps = null;
      entry.persistedLoads.clear();
      if (consumer !== 'precompute') void this.loadPersistedIndex(entry);
    }
    return entry;
  }

  private async loadPersistedIndex(entry: FlockSessionEntry): Promise<void> {
    const cacheKey = entry.cacheKey;
    const steps = await flockCheckpointStore.listSteps(cacheKey);
    if (entry.cacheKey === cacheKey) entry.persistedSteps = steps;
  }

  async loadPersistedCheckpoint(entry: FlockSessionEntry, targetStep: number, wait: boolean): Promise<void> {
    const steps = entry.persistedSteps;
    if (!steps?.length) return;
    const candidate = steps.filter((step) => step <= targetStep).pop();
    if (candidate === undefined || candidate <= entry.session.hasCheckpointAtOrBefore(targetStep)) return;
    if (entry.session.step >= candidate && entry.session.step <= targetStep) return;
    if (entry.persistedLoads.has(candidate)) return;
    entry.persistedLoads.add(candidate);
    const cacheKey = entry.cacheKey;
    const load = flockCheckpointStore.get(cacheKey, candidate).then((record) => {
      if (!record || entry.session.isDisposed || entry.cacheKey !== cacheKey) return;
      if (entry.session.importCheckpoint(record.step, record.state, record.rings) && !wait) this.host.requestRender();
    });
    if (wait) await load;
  }

  prepare(
    device: GPUDevice,
    commandEncoder: GPUCommandEncoder,
    layer: Pick<SceneFlockLayer, 'clipId' | 'worldMatrix' | 'flock'>,
    options: { realtime: boolean; submissionWindow?: 1 | 2; previewStepBudget?: number },
  ): FlockDrawPlan | null {
    const data = layer.flock;
    if (data.program) this.lastValidPrograms.set(data.clipId, data.program);
    if (data.consumer === 'preview') this.latestInputs.set(data.clipId, data);
    const program = data.program ?? this.lastValidPrograms.get(data.clipId) ?? null;
    if (!program) {
      this.host.status.publishStatus(buildFlockRuntimeStatus({ clipId: data.clipId, state: 'invalid', diagnostics: data.diagnostics }));
      return null;
    }
    const entry = this.acquire(device, data.clipId, data.consumer, program, data.keyframes);
    if (!entry) return null;
    if (!this.pipelinesReady(entry)) return null;
    entry.stale = !data.program;
    const sample = flockStepForSourceTime(program, data.sourceTime);
    const targetStep = sample.step + 1;
    void this.loadPersistedCheckpoint(entry, targetStep, false);
    entry.session.seekCheckpoint(targetStep);
    const budget = data.consumer === 'export' ? Number.MAX_SAFE_INTEGER
      : Math.min(options.realtime ? 12 : 90, Math.max(1, options.previewStepBudget ?? 90));
    const stepStarted = performance.now();
    const caughtUp = entry.session.advanceTo(targetStep, budget, data.consumer !== 'export', options.submissionWindow);
    entry.timings.stepsEncode = performance.now() - stepStarted;
    if (!caughtUp && data.consumer !== 'export') this.host.requestRender();

    const context = this.contextFor(data.clipId, data.keyframes);
    const render = resolveFlockRender(program, sample.sourceTime, context);
    const links = new Map<number, FlockLinkBinding>();
    const linksStarted = performance.now();
    const runtimeDiagnostics: FlockDiagnostic[] = entry.session.pipelineFallbacks.map((failure) => ({
      code: 'gpu-pipeline-fallback',
      severity: 'info',
      message: `This GPU could not build ${failure.label}; the liquid uses the reference particle-to-grid transfer instead (same result, slower).`,
    }));
    for (const branch of render.branches) {
      if (branch.spec.kind === 'instances' && branch.p.e.mesh === 'model') {
        const model = this.host.modelState(branch.p.a.model ?? '');
        if (!branch.p.a.model || !model || model.status !== 'ready' || model.decimated) {
          runtimeDiagnostics.push({
            code: model?.status === 'loading' ? 'model-loading' : model?.decimated ? 'model-decimated' : 'model-unavailable',
            severity: model?.status === 'loading' || model?.decimated ? 'info' : 'warning',
            message: model?.message ?? (branch.p.a.model ? 'Loading model asset…' : 'Choose a model asset; a placeholder arrow mesh is drawn meanwhile.'),
            nodeIds: [branch.spec.sourceNodeId],
          });
        }
      }
      if (branch.spec.kind !== 'links') continue;
      const perParticle = branch.spec.params.integers.perParticle ?? 2;
      const maxLinks = branch.spec.params.integers.maxLinks ?? 20_000;
      const fraction = Math.min(branch.p.n.sampleFraction ?? 0.3, maxLinks / Math.max(1, program.capacity * perParticle));
      const radius = branch.p.n.radius ?? 10;
      if (radius > entry.session.lastGridCellSize * 2) {
        runtimeDiagnostics.push({ code: 'link-radius-clamped', severity: 'warning', message: `Link distance ${radius} exceeds twice the simulation neighborhood (${(entry.session.lastGridCellSize * 2).toFixed(1)}); links are limited to that range. The simulation radius is not changed.`, nodeIds: [branch.spec.sourceNodeId] });
      }
      const result = entry.session.encodeLinks(commandEncoder, { branchIndex: branch.spec.index, radius, perParticle, fraction, salt: 211 });
      links.set(branch.spec.index, { buffer: result.buffer, perParticle: result.perParticle, fraction });
    }
    const unavailableAudio = program.values
      .filter((value) => value.kind === 'audio' && value.params.assets.clipId && context.audio?.(value.params.assets.clipId, sample.sourceTime, 0) === null)
      .map((value) => value.sourceNodeId);
    if (unavailableAudio.length > 0) {
      runtimeDiagnostics.push({ code: 'audio-unavailable', severity: 'warning', message: 'Loudness of the chosen audio clip is not available (yet); the Audio Level node outputs its floor value. It is analyzed automatically when the media is online.', nodeIds: unavailableAudio });
    }
    entry.timings.links = performance.now() - linksStarted;
    entry.runtimeDiagnostics = runtimeDiagnostics;
    entry.lastUsedAt = performance.now();
    entry.targetStep = targetStep;
    entry.sourceTime = sample.sourceTime;
    entry.caughtUp = caughtUp;
    this.publishEntryStatus(entry, data);
    this.pruneIdle();
    return { layer, session: entry.session, program, render, alpha: caughtUp ? sample.alpha : 1, links };
  }

  /** Export: advances pinned export sessions to every layer's time before rendering. */
  async prepareForExport(device: GPUDevice, layers: FlockLayerSourceData[]): Promise<void> {
    for (const data of layers) {
      if (!data.program) {
        const first = data.diagnostics.find((diagnostic) => diagnostic.severity === 'error');
        throw new Error(`Flock graph is invalid and cannot be exported${first ? `: ${first.message}` : ''}`);
      }
      const entry = this.acquire(device, data.clipId, 'export', data.program, data.keyframes);
      if (!entry) {
        throw new Error(this.host.status.getStatus(data.clipId)?.message ?? 'Flock simulation is not supported on this GPU.');
      }
      await awaitFlockPipelines(entry.session);
      const targetStep = flockStepForSourceTime(data.program, data.sourceTime).step + 1;
      const audioFingerprint = entry.audioFingerprint;
      const assertAudioCurrent = () => {
        if (data.program!.assets.audioClips.length
          && this.host.audioFingerprint(data.clipId, data.program!.assets.audioClips) !== audioFingerprint) {
          throw new Error('Audio input changed while preparing Flock export.');
        }
      };
      await this.loadPersistedCheckpoint(entry, targetStep, true);
      assertAudioCurrent();
      entry.session.seekCheckpoint(targetStep);
      while (entry.session.step < targetStep && !entry.session.isDisposed) {
        entry.session.advanceTo(Math.min(targetStep, entry.session.step + 240), 240);
        await device.queue.onSubmittedWorkDone();
        assertAudioCurrent();
      }
      entry.lastUsedAt = performance.now();
    }
  }

  /**
   * Explains a null plan from `prepare` for a session gated by its pipelines:
   * resolves once the verdicts are in and the session may encode, rejects with the
   * readable message when a required pipeline was rejected. Null when the session
   * is not waiting on pipelines (the null plan has another cause, see its status).
   */
  pipelineHold(clipId: string, consumer: FlockSessionEntry['consumer']): Promise<void> | null {
    const entry = this.entries.get(`${clipId}|${consumer}`);
    if (!entry || entry.session.isDisposed || entry.session.pipelineState === 'ready') return null;
    return awaitFlockPipelines(entry.session);
  }

  /**
   * A session draws nothing until its pipeline verdicts are in. Pending and failed
   * states are published once per entry (not every frame); a failure stays visible
   * in the flock status and diagnostics and is logged once.
   */
  private pipelinesReady(entry: FlockSessionEntry): boolean {
    const state = entry.session.pipelineState;
    if (state === 'ready') return true;
    entry.lastUsedAt = performance.now();
    if (entry.pipelineReported === state) return false;
    entry.pipelineReported = state;
    if (state === 'pending') {
      void entry.session.whenPipelinesSettled().then(() => this.host.requestRender(), () => undefined);
      if (entry.consumer === 'preview') {
        this.host.status.publishStatus(buildFlockRuntimeStatus({ clipId: entry.clipId, state: 'compiling', message: 'Preparing GPU pipelines…', program: entry.program, entry }));
      }
      return false;
    }
    const message = flockPipelineFailureMessage(entry.session.pipelineFailure!);
    log.warn(`Flock simulation skipped for clip ${entry.clipId}`, { failure: entry.session.pipelineFailure });
    if (entry.consumer === 'preview') {
      entry.lastState = 'unsupported';
      this.host.status.publishStatus(buildFlockRuntimeStatus({
        clipId: entry.clipId, state: 'unsupported', message, program: entry.program, entry,
        diagnostics: [{ code: 'gpu-pipeline-failed', severity: 'error', message }],
      }));
    }
    return false;
  }

  private publishEntryStatus(entry: FlockSessionEntry, data: FlockLayerSourceData): void {
    if (entry.consumer !== 'preview') return;
    const job = this.jobs.get(entry.clipId);
    const state = data.program ? (entry.caughtUp ? 'ready' : 'computing') : 'stale';
    const now = performance.now();
    if (state === entry.lastState && now - entry.lastStatusAt < 250 && !job) return;
    entry.lastState = state;
    entry.lastStatusAt = now;
    this.host.status.publishStatus(buildFlockRuntimeStatus({
      clipId: entry.clipId,
      state,
      program: entry.program,
      entry,
      diagnostics: [...data.diagnostics, ...entry.runtimeDiagnostics],
      job,
    }));
  }

  private pruneIdle(): void {
    const now = performance.now();
    if (now - this.lastPruneAt < 1000) return;
    this.lastPruneAt = now;
    for (const [key, entry] of this.entries) {
      const limit = entry.consumer === 'export' ? EXPORT_IDLE_DISPOSE_MS : entry.consumer === 'preview' ? PREVIEW_IDLE_DISPOSE_MS : Number.POSITIVE_INFINITY;
      if (now - entry.lastUsedAt <= limit) continue;
      entry.session.dispose();
      this.entries.delete(key);
      if (entry.consumer === 'preview') this.host.status.clearStatus(entry.clipId);
    }
  }

  // ----- FlockRuntimeBackend -----

  getCapabilities(): FlockHostCapabilities {
    const limits = this.device?.limits;
    return {
      webgpu: typeof navigator !== 'undefined' && 'gpu' in navigator,
      gpuCompute: !!this.device,
      fallback: this.device ? 'none' : 'cpu-limited',
      cpuFallbackMaxParticles: 0,
      maxStorageBufferBindingSize: limits?.maxStorageBufferBindingSize ?? 0,
      maxBufferSize: limits?.maxBufferSize ?? 0,
      maxStorageBuffersPerShaderStage: limits?.maxStorageBuffersPerShaderStage ?? 0,
      maxComputeWorkgroupsPerDimension: limits?.maxComputeWorkgroupsPerDimension ?? 0,
    };
  }

  requestPrecompute(clipId: string, range: { start: number; end: number }, options: { persist: boolean }): Promise<FlockPrecomputeResult> {
    return runFlockPrecompute(this, clipId, range, options);
  }

  cancelPrecompute(clipId: string): void {
    const job = this.jobs.get(clipId);
    if (job) job.cancelled = true;
  }

  /**
   * Returns null only when the clip has no live preview session. A session still
   * waiting for its pipeline verdicts is sampled once they arrive; a session whose
   * required pipeline the driver rejected throws the readable failure.
   */
  async sampleParticles(clipId: string, options: { maxCount: number }): Promise<FlockParticleSample | null> {
    const entry = this.entries.get(`${clipId}|preview`);
    if (!entry || entry.session.isDisposed) return null;
    await awaitFlockPipelines(entry.session);
    if (entry.session.isDisposed) return null;
    const raw = await entry.session.sampleParticles(options.maxCount);
    const count = raw.length / 16;
    const values: number[] = [];
    for (let index = 0; index < count; index += 1) {
      const base = index * 16;
      values.push(raw[base], raw[base + 1], raw[base + 2], raw[base + 4], raw[base + 5], raw[base + 6], raw[base + 3], raw[base + 11]);
    }
    return { clipId, step: entry.session.step, sourceTime: entry.sourceTime, count, values: values.map((value) => Math.round(value * 1000) / 1000) };
  }

  async clearCache(clipId: string): Promise<void> {
    for (const entry of this.entries.values()) {
      if (entry.clipId !== clipId) continue;
      entry.session.clearCheckpoints();
      entry.persistedSteps = [];
      entry.persistedLoads.clear();
    }
    await flockCheckpointStore.pruneClip(clipId);
    this.host.requestRender();
  }
  /** Release transient state without deleting persisted checkpoints. */
  releaseClip(clipId: string): void {
    this.cancelPrecompute(clipId);
    for (const [key, entry] of this.entries) if (entry.clipId === clipId) {
      entry.session.dispose(); this.entries.delete(key);
    }
    this.latestInputs.delete(clipId); this.lastValidPrograms.delete(clipId);
    this.host.status.clearStatus(clipId);
  }

  dispose(): void {
    for (const job of this.jobs.values()) job.cancelled = true;
    for (const entry of this.entries.values()) {
      entry.session.dispose();
      if (entry.consumer === 'preview') this.host.status.clearStatus(entry.clipId);
    }
    this.entries.clear(); this.latestInputs.clear(); this.lastValidPrograms.clear();
    this.renderer?.dispose(); this.renderer = null; this.device = null;
  }

}

