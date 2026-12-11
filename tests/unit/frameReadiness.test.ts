import { describe, expect, it, vi } from 'vitest';
import type { RenderDispatcherDebugSnapshot } from '../../src/engine/render/dispatcher/dispatcherDebugSnapshot';
import { findMissingFrameLayers, waitForFrameReady, type FrameReadinessDeps } from '../../src/services/render/frameReadiness';

// ekki's repro: two clips of one source, a 0-3 s and b 3-6 s, both from source time 20 s.
const clipA = { id: 'a', startTime: 0, duration: 3, inPoint: 20 };
const clipB = { id: 'b', startTime: 3, duration: 3, inPoint: 20 };

function snapshot(time: number, clipId: string, drawn?: { displayed: number; target: number; path?: string },
  extra: Partial<RenderDispatcherDebugSnapshot> = {}): RenderDispatcherDebugSnapshot {
  return {
    inputLayers: 1, collectedLayerData: drawn ? 1 : 0, timelineTimeSeconds: time,
    inputLayerDetails: [{ id: `layer-${clipId}`, sourceClipId: clipId, sourceType: 'video', opacity: 1 }],
    collectedLayerDetails: drawn ? [{ id: `layer-${clipId}`, sourceClipId: clipId, sourceType: 'video',
      displayedMediaTime: drawn.displayed, targetMediaTime: drawn.target, previewPath: drawn.path ?? 'copied-preview' }] : [],
    after3DLayerData: 0, gaussianCandidates: 0, gaussianRendered: 0, gaussianPendingLoad: 0,
    gaussianMissingUrl: 0, gaussianNoTextureView: 0, finalLayerData: 0, ...extra,
  };
}

describe('frame readiness after a jump', () => {
  it('is ready when the drawn frame is the target frame', () => {
    expect(findMissingFrameLayers(snapshot(2.5, 'a', { displayed: 22.517, target: 22.5 }), [clipA], 2.5)).toEqual([]);
  });

  it('does not pass a frame drawn before the jump, even of the same clip', () => {
    const missing = findMissingFrameLayers(snapshot(0.2, 'a', { displayed: 20.2, target: 20.2 }), [clipA], 2.5);
    expect(missing).toEqual([expect.objectContaining({ clipId: 'a', reason: 'other-time', targetMediaTime: 22.5 })]);
  });

  it('reports an empty layer, a held one and a neighbouring frame', () => {
    expect(findMissingFrameLayers(snapshot(3.5, 'b'), [clipB], 3.5)[0].reason).toBe('not-drawn');
    const held = snapshot(2.5, 'a', undefined, { pausedSeekHold: { clipIds: ['a'], targetTimelineTime: 2.5, heldMs: 200, timedOut: false } });
    expect(findMissingFrameLayers(held, [clipA], 2.5)[0].reason).toBe('held-frame');
    expect(findMissingFrameLayers(snapshot(2.5, 'a', { displayed: 22.46, target: 22.5 }), [clipA], 2.5)[0].reason).toBe('other-time');
  });

  it('flags the old clip still drawn after a cut to another clip', () => {
    const missing = findMissingFrameLayers(snapshot(3.5, 'a', { displayed: 20.5, target: 20.5 }, { timelineTimeSeconds: undefined }), [clipB], 3.5);
    expect(missing.map(layer => [layer.clipId, layer.reason])).toEqual([['a', 'other-time'], ['b', 'not-drawn']]);
  });
});

function deps(snapshots: RenderDispatcherDebugSnapshot[], hidden = false) {
  let now = 0;
  let index = 0;
  const sleep = vi.fn(async (ms: number) => { now += ms; index = Math.min(index + 1, snapshots.length - 1); });
  const value: FrameReadinessDeps = { getSnapshot: () => snapshots[index], requestRender: vi.fn(),
    isTabHidden: () => hidden, now: () => now, sleep };
  return { value, sleep };
}

describe('waitForFrameReady', () => {
  it('waits while the layer is empty and answers ready once the frame arrives', async () => {
    const { value } = deps([snapshot(2.5, 'a'), snapshot(2.5, 'a'), snapshot(2.5, 'a', { displayed: 22.5, target: 22.5 })]);
    await expect(waitForFrameReady(2.5, [clipA], value, { pollMs: 40 })).resolves.toEqual({ ready: true, missingLayers: [], waitedMs: 80 });
  });

  it('says what a ready answer rests on: a presented frame or only the element time', async () => {
    const { value } = deps([snapshot(2.5, 'a', { displayed: 22.5, target: 22.5 })]);
    await expect(waitForFrameReady(2.5, [clipA], { ...value, frameBasis: () => 'element-time' }))
      .resolves.toMatchObject({ ready: true, basis: 'element-time' });
  });

  it('answers not ready with the missing layer after the timeout', async () => {
    const { value } = deps([snapshot(3.5, 'b')]);
    const result = await waitForFrameReady(3.5, [clipB], value, { timeoutMs: 200, pollMs: 50 });
    expect(result).toMatchObject({ ready: false, reason: 'timeout', waitedMs: 200, missingLayers: [{ clipId: 'b', reason: 'not-drawn' }] });
  });

  it('names a decoder that did not deliver within the hold limit', async () => {
    const held = snapshot(2.5, 'a', undefined, { pausedSeekHold: { clipIds: ['a'], targetTimelineTime: 2.5, heldMs: 4000, timedOut: true } });
    const result = await waitForFrameReady(2.5, [clipA], deps([held]).value);
    expect(result).toMatchObject({ ready: false, reason: 'decoder timeout', missingLayers: [{ reason: 'held-frame' }] });
  });

  it('answers at once in a hidden tab without waiting', async () => {
    const { value, sleep } = deps([snapshot(3.5, 'b')], true);
    await expect(waitForFrameReady(3.5, [clipB], value)).resolves.toMatchObject({ ready: false, reason: 'tab hidden', waitedMs: 0 });
    expect(sleep).not.toHaveBeenCalled();
  });
});
