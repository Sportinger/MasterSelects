import { describe, expect, it } from 'vitest';
import { quantizeWaveformLodRequest, quantizeWaveformWidth } from '../../src/components/timeline/utils/waveformLod';

describe('waveform zoom quantization', () => {
  it('rounds widths up to quarter-octave steps that are stable under repetition', () => {
    for (let width = 1; width < 20_000; width += 7) {
      const step = quantizeWaveformWidth(width);
      expect(step).toBeGreaterThanOrEqual(width);
      expect(step).toBeLessThanOrEqual(Math.ceil(width * 1.19) + 1);
      expect(quantizeWaveformWidth(step)).toBe(step);
    }
  });

  it('lets small zoom steps share one computed width and keeps the time scale consistent', () => {
    const a = quantizeWaveformLodRequest(600, 30);
    const b = quantizeWaveformLodRequest(605, 30 * 605 / 600);
    expect(a.width).toBe(b.width);
    expect(a.pixelsPerSecond).toBeCloseTo(b.pixelsPerSecond, 6);
    expect(a.pixelsPerSecond / a.width).toBeCloseTo(30 / 600, 9);
  });
});
