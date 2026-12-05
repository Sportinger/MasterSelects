import { describe, expect, it } from 'vitest';
import { FreeRunClock, normalizeFreeRunFrameRate, sampleFreeRunLoop } from '../../src/services/freeRun/freeRunClock';

describe('sampleFreeRunLoop', () => {
  it('steps on the frame grid and loops over [start, end)', () => {
    const loop = { start: 1, end: 3, frameRate: 25 };
    expect(sampleFreeRunLoop(loop, 0)).toEqual({ time: 1, frame: 0 });
    expect(sampleFreeRunLoop(loop, 39)).toEqual({ time: 1, frame: 0 });
    expect(sampleFreeRunLoop(loop, 40)).toEqual({ time: 1.04, frame: 1 });
    // 2 s = 50 frames: frame 50 wraps to the loop start, frame 51 is its second frame.
    expect(sampleFreeRunLoop(loop, 1999).time).toBeCloseTo(2.96, 6);
    expect(sampleFreeRunLoop(loop, 2000)).toEqual({ time: 1, frame: 50 });
    expect(sampleFreeRunLoop(loop, 2040).time).toBeCloseTo(1.04, 6);
  });

  it('keeps a last partial frame that starts before the end', () => {
    // 10.01 s at 25 fps: frame 250 starts at 10.00 s, inside the loop.
    const loop = { start: 0, end: 10.01, frameRate: 25 };
    expect(sampleFreeRunLoop(loop, 10_000).time).toBeCloseTo(10, 6);
    expect(sampleFreeRunLoop(loop, 10_040).time).toBe(0);
  });

  it('holds the start for an empty range and caps the frame rate at 60', () => {
    expect(sampleFreeRunLoop({ start: 2, end: 2, frameRate: 30 }, 5000).time).toBe(2);
    expect(normalizeFreeRunFrameRate(120)).toBe(60);
    expect(normalizeFreeRunFrameRate(0)).toBe(30);
    expect(normalizeFreeRunFrameRate(Number.NaN)).toBe(30);
  });
});

describe('FreeRunClock', () => {
  const loop = { start: 0, end: 4, frameRate: 30 };

  it('starts a clock on first sight and keeps it running across builds', () => {
    const clock = new FreeRunClock();
    clock.beginBuild();
    expect(clock.sample('comp:a', loop, 1000).time).toBe(0);
    clock.endBuild();
    clock.beginBuild();
    expect(clock.sample('comp:a', loop, 2500).time).toBeCloseTo(1.5, 6);
    // Same instant, same answer (video sync and layer build of one frame agree).
    expect(clock.sample('comp:a', loop, 2500).time).toBeCloseTo(1.5, 6);
    clock.endBuild();
    expect(clock.hasActive()).toBe(true);
  });

  it('drops a clock that a build did not sample, so it restarts on its next appearance', () => {
    const clock = new FreeRunClock();
    clock.beginBuild();
    clock.sample('group:g', loop, 0);
    clock.endBuild();
    clock.beginBuild();
    clock.endBuild();
    expect(clock.hasActive()).toBe(false);
    clock.beginBuild();
    expect(clock.sample('group:g', loop, 9000).time).toBe(0);
    clock.endBuild();
  });

  it('changes the frame signature exactly when a running clock reaches a new frame', () => {
    const clock = new FreeRunClock();
    expect(clock.frameSignature(0)).toBe('');
    clock.beginBuild();
    clock.sample('comp:a', { start: 0, end: 4, frameRate: 25 }, 0);
    clock.sample('comp:b', { start: 0, end: 4, frameRate: 10 }, 0);
    clock.endBuild();
    const at0 = clock.frameSignature(0);
    expect(clock.frameSignature(39)).toBe(at0);
    const at40 = clock.frameSignature(40);
    expect(at40).not.toBe(at0);
    expect(clock.frameSignature(79)).toBe(at40);
  });
});
