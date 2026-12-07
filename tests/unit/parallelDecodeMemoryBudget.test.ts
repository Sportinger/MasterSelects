import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_DECODE_MARGIN_FRAMES,
  BUFFER_AHEAD_FRAMES,
  DECODED_FRAME_BUDGET_BYTES,
  createDecodeSchedulingPlan,
  getBackgroundDecodeMargin,
  getDecodePoolLimit,
  shouldDeferLookahead,
} from '../../src/engine/parallelDecode/scheduling';

describe('parallel decode memory budget', () => {
  it('keeps the full look-ahead for a single 1080p clip', () => {
    expect(getBackgroundDecodeMargin(1920, 1080, 1)).toBe(BACKGROUND_DECODE_MARGIN_FRAMES);
  });

  it('keeps clips within the shared budget while a margin is granted', () => {
    const margin = getBackgroundDecodeMargin(1920, 1080, 6);
    expect(margin).toBeGreaterThan(0);
    expect((margin + BUFFER_AHEAD_FRAMES) * 1920 * 1080 * 1.5 * 6).toBeLessThanOrEqual(DECODED_FRAME_BUDGET_BYTES);
  });

  it('gives every software-decoded clip of a busy scene its own decoder and keeps hardware sessions scarce', () => {
    expect(getDecodePoolLimit(Array(15).fill('prefer-software'))).toBeGreaterThan(15);
    expect(getDecodePoolLimit(['prefer-software', 'prefer-hardware'])).toBe(8);
  });

  it('leases a decoder for look-ahead only when the buffered frames run low', () => {
    expect(shouldDeferLookahead(false, 159, 100)).toBe(true);
    expect(shouldDeferLookahead(false, 120, 100)).toBe(false);
    expect(shouldDeferLookahead(true, 159, 100)).toBe(false);
  });

  it('drops the background margin when many clips play at once, never the base look-ahead', () => {
    const maxBackgroundMargin = getBackgroundDecodeMargin(1920, 1080, 17);
    expect(maxBackgroundMargin).toBe(0);
    const plan = createDecodeSchedulingPlan({ sampleIndex: 100, targetSampleIndex: 90, frameBufferSize: 20, frameInBuffer: true, maxBackgroundMargin });
    expect(plan.decodeTarget).toBe(90 + BUFFER_AHEAD_FRAMES);
  });
});
