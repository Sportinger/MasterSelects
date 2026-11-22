import { describe, expect, it } from 'vitest';
import {
  getLibavThreadUsage, libavThreadsUnavailableReason, planLibavThreads, reserveLibavThreads,
} from '../../src/services/mediaRuntime/codec/libavThreads';

const idle = { total: 0, background: 0 };

describe('libav frame-thread budget', () => {
  it('gives a playback session eight threads and an export twelve on a 24-core machine', () => {
    expect(planLibavThreads('interactive', 24, idle)).toBe(8);
    expect(planLibavThreads('ram-preview', 24, idle)).toBe(8);
    expect(planLibavThreads('export', 24, idle)).toBe(12);
    expect(planLibavThreads('background', 24, idle)).toBe(4);
  });
  it('leaves one core to the page and stays single-threaded where threads cannot help', () => {
    expect(planLibavThreads('interactive', 4, idle)).toBe(3);
    expect(planLibavThreads('export', 8, idle)).toBe(7);
    expect(planLibavThreads('interactive', 2, idle)).toBe(1);
    expect(planLibavThreads('interactive', 1, idle)).toBe(1);
    expect(planLibavThreads('interactive', Number.NaN, idle)).toBe(1);
  });
  it('keeps thumbnails from taking the cores a playback session needs', () => {
    // 23 budgeted threads: background sessions share 11 of them.
    expect(planLibavThreads('background', 24, { total: 8, background: 8 })).toBe(3);
    expect(planLibavThreads('background', 24, { total: 10, background: 10 })).toBe(1);
    expect(planLibavThreads('interactive', 24, { total: 11, background: 11 })).toBe(8);
  });
  it('still gives a foreground session two threads when the budget is spent', () => {
    expect(planLibavThreads('interactive', 24, { total: 20, background: 0 })).toBe(3);
    expect(planLibavThreads('interactive', 24, { total: 40, background: 0 })).toBe(2);
    expect(planLibavThreads('background', 24, { total: 40, background: 0 })).toBe(1);
  });
  it('returns reserved threads exactly once and holds none for a single-thread session', () => {
    const before = getLibavThreadUsage();
    const playback = reserveLibavThreads('interactive', 24);
    const thumbnail = reserveLibavThreads('background', 24);
    const single = reserveLibavThreads('interactive', 2);
    expect(single.threads).toBe(1);
    expect(getLibavThreadUsage()).toEqual({
      total: before.total + playback.threads + thumbnail.threads,
      background: before.background + thumbnail.threads,
    });
    playback.release(); playback.release(); thumbnail.release(); single.release();
    expect(getLibavThreadUsage()).toEqual(before);
  });
  it('names why the threaded build cannot run', () => {
    expect(libavThreadsUnavailableReason({ crossOriginIsolated: true, hasSharedArrayBuffer: true })).toBeNull();
    expect(libavThreadsUnavailableReason({ crossOriginIsolated: false, hasSharedArrayBuffer: true })).toMatch(/cross-origin isolated/);
    expect(libavThreadsUnavailableReason({ crossOriginIsolated: true, hasSharedArrayBuffer: false })).toMatch(/SharedArrayBuffer/);
  });
});
