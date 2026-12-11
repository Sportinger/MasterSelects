import { describe, expect, it, vi } from 'vitest';
import { runFlockPrecompute } from '../../src/engine/flock/runtime/flockPrecompute';
import type { FlockSimulationRuntime } from '../../src/engine/flock/runtime/FlockSimulationRuntime';
import { compileFlockDefinition } from '../../src/services/flock/compiler/flockCompiler';
import { flockKeyframesOf } from '../../src/services/layerBuilder/layerBuilderFlockLayers';
import type { Keyframe } from '../../src/types/keyframes';
import { nativeSceneFixture } from '../fixtures/workerNativeScene';
const stored = vi.hoisted(() => ({ put: vi.fn(async () => ({ ok: true })), pruneClip: vi.fn(async () => undefined) }));
vi.mock('../../src/engine/flock/runtime/flockCheckpointStore', () => ({ flockCheckpointStore: stored }));

/**
 * F7: Precompute stopped after about 2 s with "Precompute cancelled." on a clip without keyframes,
 * because every preview frame handed in a fresh `[]` and the job compared keyframes by identity.
 */
function fixtureProgram() {
  const fixture = nativeSceneFixture(0.2, 1000, 'audio', undefined, false);
  const layer = fixture.payload.layers[0];
  if (layer.kind !== 'flock') throw new Error('Invalid fixture');
  return compileFlockDefinition(layer.definition).program!;
}

function setup(nextKeyframes: () => Keyframe[]) {
  const program = fixtureProgram();
  const latestInputs = new Map([['flock', { program, keyframes: nextKeyframes() }]]);
  const session = { whenPipelinesSettled: () => Promise.resolve('ready' as const), pipelineFailure: null, step: 0, checkpointInterval: 1, isDisposed: false, dispose: vi.fn(), stats: { checkpointSteps: [] },
    advanceTo(step: number) { this.step = step; }, listCheckpointSteps: () => [], readCheckpoint: async () => null, adoptCheckpoints: vi.fn() };
  const worker = { session, audioFingerprint: '', cacheKey: 'key', key: 'flock|precompute' };
  const registry = {
    // Each GPU round trip is a new preview frame: the layer builder stores fresh inputs.
    device: { queue: { onSubmittedWorkDone: async () => { latestInputs.set('flock', { program, keyframes: nextKeyframes() }); } } },
    latestInputs, jobs: new Map(), entries: new Map(), acquire: () => worker,
    host: { audioFingerprint: () => '', requestRender: vi.fn(), status: { getStatus: () => null, publishStatus: vi.fn() } },
  };
  return { registry: registry as unknown as FlockSimulationRuntime };
}

const keyframe = (value: number): Keyframe => ({ id: 'k', clipId: 'flock', property: 'flock.node.x.y' as Keyframe['property'], time: 0, value, easing: 'linear' });

describe('flock precompute and per-frame keyframe arrays (F7)', () => {
  it('hands out one shared empty list for a clip without flock keyframes', () => {
    expect(flockKeyframesOf(undefined)).toBe(flockKeyframesOf([]));
    const other = [{ ...keyframe(1), property: 'opacity' as Keyframe['property'] }];
    expect(flockKeyframesOf(other)).toBe(flockKeyframesOf([]));
  });

  it('runs to the end while every frame brings a fresh but equal keyframe array', async () => {
    const { registry } = setup(() => []);
    const result = await runFlockPrecompute(registry, 'flock', { start: 0, end: 0.5 }, { persist: false });
    expect(result.ok).toBe(true);
  });

  it('still cancels, with the reason, when a simulation keyframe really changes', async () => {
    let value = 0;
    const property = fixtureProgram().behaviorProperties[0] as Keyframe['property'];
    expect(property).toBeDefined();
    const { registry } = setup(() => [{ ...keyframe(value++), property }]);
    const result = await runFlockPrecompute(registry, 'flock', { start: 0, end: 0.5 }, { persist: false });
    expect(result).toEqual({ ok: false, message: 'Precompute cancelled: the flock keyframes changed.' });
  });
});
