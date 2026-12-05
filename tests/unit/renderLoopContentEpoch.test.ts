import { afterEach, describe, expect, it, vi } from 'vitest';
import { RenderLoop, type RenderLoopFrameReason } from '../../src/engine/render/RenderLoop';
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
  const reasons: Array<RenderLoopFrameReason | undefined> = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { callbacks.push(cb); return callbacks.length; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const epochs: number[] = [];
  const loop: RenderLoop = new RenderLoop({ recordRafGap: vi.fn(), resetPerSecondCounters: vi.fn(), setTargetFps: vi.fn() } as never, {
    isRecovering: () => false,
    isExporting: () => false,
    onRender: (reason) => { epochs.push(loop.getContentEpoch()); reasons.push(reason); },
  });
  const tick = () => { now += 1000 / 60; callbacks.shift()!(now); };
  return { loop, tick, epochs, reasons };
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

describe('render loop request epoch and camera frames', () => {
  it('advances the request epoch only for explicit render requests', () => {
    const { loop, tick } = createLoop();
    try {
      loop.start();
      for (let i = 0; i < 90; i++) tick();
      const settled = loop.getRequestEpoch();
      loop.requestCameraRender(); tick(); tick();
      expect(loop.getRequestEpoch()).toBe(settled);
      loop.requestRender();
      expect(loop.getRequestEpoch()).toBe(settled + 1);
      // Switching continuous rendering on asks once; its frames do not.
      loop.setContinuousRender(true); tick();
      const continuous = loop.getRequestEpoch();
      for (let i = 0; i < 5; i++) tick();
      expect(loop.getRequestEpoch()).toBe(continuous);
    } finally { loop.stop(); }
  });

  it('renders a scene-camera move during playback between the sampling deadlines', () => {
    const { loop, tick, reasons } = createLoop();
    try {
      loop.start();
      loop.setVisualTargetFps(10);
      loop.setIsPlaying(true);
      for (let i = 0; i < 30; i++) tick();
      const sampled = reasons.length;
      // Sampling a 10 fps timeline renders far fewer than 30 frames per 30 display ticks.
      expect(sampled).toBeLessThan(15);
      const before = reasons.length;
      let cameraFrames = 0;
      for (let i = 0; i < 10; i++) {
        loop.requestCameraRender();
        tick();
      }
      cameraFrames = reasons.slice(before).filter((reason) => reason?.cameraFrame).length;
      expect(cameraFrames).toBeGreaterThanOrEqual(9);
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
