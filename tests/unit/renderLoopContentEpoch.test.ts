import { afterEach, describe, expect, it, vi } from 'vitest';
import { RenderLoop } from '../../src/engine/render/RenderLoop';
import { SceneNestedFrameEpochs } from '../../src/engine/render/nestedComp/sceneNestedCompositions';

vi.mock('../../src/services/logger', () => ({
  Logger: { create: () => ({ debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }) },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function createLoop() {
  const callbacks: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { callbacks.push(cb); return callbacks.length; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const epochs: number[] = [];
  const loop: RenderLoop = new RenderLoop({ recordRafGap: vi.fn(), resetPerSecondCounters: vi.fn() } as never, {
    isRecovering: () => false,
    isExporting: () => false,
    onRender: () => { epochs.push(loop.getContentEpoch()); },
  });
  const tick = () => { now += 1000 / 60; callbacks.shift()!(now); };
  return { loop, tick, epochs };
}

describe('render loop content epoch', () => {
  it('keeps the epoch for camera-only frames and advances it for any other request', () => {
    const { loop, tick, epochs } = createLoop();
    try {
      loop.start();
      for (let i = 0; i < 90; i++) tick();
      expect(loop.getIsIdle()).toBe(true);
      const settled = loop.getContentEpoch();

      loop.requestCameraRender(); tick();
      loop.requestCameraRender(); tick();
      expect(epochs.slice(-2)).toEqual([settled, settled]);

      loop.requestRender(); tick();
      expect(epochs.at(-1)).toBe(settled + 1);

      // A content request between two camera moves invalidates composition frames.
      loop.requestCameraRender(); loop.requestRender(); tick();
      expect(epochs.at(-1)).toBe(settled + 2);
    } finally { loop.stop(); }
  });

  it('advances the epoch for continuous frames even when the camera asked for them', () => {
    const { loop, tick, epochs } = createLoop();
    try {
      loop.start();
      for (let i = 0; i < 90; i++) tick();
      loop.setContinuousRender(true);
      loop.requestCameraRender();
      for (let i = 0; i < 4; i++) tick();
      const distinct = new Set(epochs.slice(-3));
      expect(distinct.size).toBe(3);
    } finally { loop.stop(); }
  });
});

describe('scene nested frame epochs', () => {
  it('reuses a plane frame only at the epoch it was rendered and never for a partial render', () => {
    const epochs = new SceneNestedFrameEpochs(2);
    epochs.record('a', 4, true);
    expect(epochs.canReuse('a', 4)).toBe(true);
    expect(epochs.canReuse('a', 5)).toBe(false);
    expect(epochs.canReuse('a', null)).toBe(false);

    epochs.record('a', 5, false);
    expect(epochs.canReuse('a', 5)).toBe(false);

    epochs.record('b', 5, true);
    epochs.record('c', 5, true);
    epochs.record('d', 5, true);
    expect(epochs.canReuse('b', 5)).toBe(false);
    expect(epochs.canReuse('d', 5)).toBe(true);
  });
});
