import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_DECODE_MARGIN_FRAMES,
  BUFFER_AHEAD_FRAMES,
  DECODED_FRAME_BUDGET_BYTES,
  createDecodeSchedulingPlan,
  getBackgroundDecodeMargin,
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

  it('drops the background margin when many clips play at once, never the base look-ahead', () => {
    const maxBackgroundMargin = getBackgroundDecodeMargin(1920, 1080, 17);
    expect(maxBackgroundMargin).toBe(0);
    const plan = createDecodeSchedulingPlan({ sampleIndex: 100, targetSampleIndex: 90, frameBufferSize: 20, frameInBuffer: true, maxBackgroundMargin });
    expect(plan.decodeTarget).toBe(90 + BUFFER_AHEAD_FRAMES);
  });
});
