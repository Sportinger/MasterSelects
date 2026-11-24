import { afterEach, describe, expect, it } from 'vitest';

import { scrubSettleState } from '../../src/services/scrubSettleState';
import { shouldResolvePausedSettlePolicy } from '../../src/services/layerBuilder/videoSyncPausedSettle';

const FPS = 25;

function provider(frameTime: number | null, options: { decodePending?: boolean } = {}) {
  return {
    currentTime: frameTime ?? 0,
    isFullMode: () => true,
    getFrameRate: () => FPS,
    hasFrame: () => frameTime !== null,
    isDecodePending: () => options.decodePending ?? false,
    getCurrentFrame: () => frameTime === null
      ? null
      : { timestamp: Math.round(frameTime * 1_000_000), duration: 1_000_000 / FPS },
  };
}

describe('shouldResolvePausedSettlePolicy', () => {
  afterEach(() => scrubSettleState.clear());

  it('keeps the scrub release frame until the paused playback provider shows the target', () => {
    scrubSettleState.begin('clip', 22.4, 800, 'scrub-stop');
    const now = performance.now();

    expect(shouldResolvePausedSettlePolicy('clip', provider(null), 22.4, now)).toBe(false);
    expect(shouldResolvePausedSettlePolicy('clip', provider(21.12), 22.4, now)).toBe(false);
    expect(shouldResolvePausedSettlePolicy('clip', provider(22.4, { decodePending: true }), 22.4, now)).toBe(false);
    expect(shouldResolvePausedSettlePolicy('clip', provider(22.4), 22.4, now)).toBe(true);
  });

  it('ends the settle when a frame step moves the playhead off the release frame', () => {
    // Regression: ProRes paused stepping after a scrub kept presenting the scrub
    // session's 22.40 s frame at 22.36 s, because only the playback provider is
    // sought while paused and the settle was never resolved.
    scrubSettleState.begin('clip', 22.4, 800, 'scrub-stop');
    const now = performance.now();

    expect(shouldResolvePausedSettlePolicy('clip', provider(22.4), 22.36, now)).toBe(true);
    // A target inside the same source frame is still the release frame.
    expect(shouldResolvePausedSettlePolicy('clip', provider(21.0), 22.41, now)).toBe(false);
  });

  it('ends a settle after its deadline and ignores clips without one', () => {
    scrubSettleState.begin('clip', 22.4, 800, 'manual-seek');
    const deadline = scrubSettleState.get('clip')!.deadlineAt;

    expect(shouldResolvePausedSettlePolicy('clip', provider(null), 22.4, deadline - 1)).toBe(false);
    expect(shouldResolvePausedSettlePolicy('clip', provider(null), 22.4, deadline)).toBe(true);
    expect(shouldResolvePausedSettlePolicy('other', provider(22.4), 22.4)).toBe(false);
  });
});
