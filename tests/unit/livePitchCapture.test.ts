import { describe, expect, it } from 'vitest';
import { LiveCaptureCore, type LiveCaptureBlock } from '../../src/services/livePitch/capture/liveCaptureCore';
import { buildLiveCaptureWorkletSource } from '../../src/services/livePitch/capture/liveCaptureWorklet';
import { RealFft } from '../../src/services/livePitch/dsp/realFft';

function sine(rate: number, hz: number, seconds: number, amplitude = 0.5): Float32Array {
  return Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / rate));
}

function feed(core: LiveCaptureCore, channels: Float32Array[], quantum = 128): void {
  for (let start = 0; start < channels[0].length; start += quantum) {
    core.process(channels.map((channel) => channel.subarray(start, Math.min(channel.length, start + quantum))));
  }
}

function concat(blocks: LiveCaptureBlock[]): Float32Array {
  const out = new Float32Array(blocks.length * 882);
  blocks.forEach((block, i) => out.set(block.samples, i * 882));
  return out;
}

function peakFrequency(signal: Float32Array, rate: number): number {
  const fft = new RealFft(16384);
  const mag = new Float64Array(8193);
  fft.magnitude(signal, mag, undefined, signal.length - 16384, 16384);
  let best = 1;
  for (let k = 2; k < mag.length; k += 1) if (mag[k] > mag[best]) best = k;
  return (best * rate) / 16384;
}

describe('LiveCaptureCore', () => {
  it('resamples 48 kHz to 44.1 kHz in exact 882-sample blocks without shifting the pitch', () => {
    const core = new LiveCaptureCore(48000);
    const blocks: LiveCaptureBlock[] = [];
    core.onBlock = (block) => blocks.push({ ...block, samples: Float32Array.from(block.samples) });
    feed(core, [sine(48000, 440, 1)]);
    // 1 s at 48 kHz gives 44100 output samples: 50 hops (the output trails by two input samples).
    expect(blocks.length).toBe(50);
    blocks.forEach((block) => expect(block.samples.length).toBe(882));
    const out = concat(blocks);
    expect(peakFrequency(out, 44100)).toBeCloseTo(440, -1);
    const rms = Math.sqrt(out.subarray(4410).reduce((sum, v) => sum + v * v, 0) / (out.length - 4410));
    expect(rms).toBeCloseTo(0.5 / Math.SQRT2, 2);
    expect(blocks[10].peak).toBeGreaterThan(0.49);
    expect(blocks[10].sumSquares).toBeGreaterThan(0);
  });

  it('passes 44.1 kHz through unchanged apart from the two-sample lag', () => {
    const core = new LiveCaptureCore(44100);
    const blocks: LiveCaptureBlock[] = [];
    core.onBlock = (block) => blocks.push({ ...block, samples: Float32Array.from(block.samples) });
    const input = sine(44100, 1000, 0.2);
    feed(core, [input]);
    const out = concat(blocks);
    for (let i = 100; i < 1000; i += 37) expect(out[i]).toBeCloseTo(input[i - 2], 5);
  });

  it('picks one channel or sums all channels to mono', () => {
    const left = sine(44100, 220, 0.1, 0.4);
    const right = new Float32Array(left.length);
    const pick = (channel: number) => {
      const core = new LiveCaptureCore(44100, { channel });
      const blocks: LiveCaptureBlock[] = [];
      core.onBlock = (block) => blocks.push({ ...block });
      feed(core, [left, right]);
      return Math.max(...blocks.map((block) => block.peak));
    };
    expect(pick(0)).toBeCloseTo(0.4, 2);
    expect(pick(1)).toBe(0);
    expect(pick(-1)).toBeCloseTo(0.2, 2);
    // A channel the source does not have falls back to the mono sum.
    expect(pick(5)).toBeCloseTo(0.2, 2);
  });

  it('reports an onset for a sudden attack, not for a steady tone', () => {
    const core = new LiveCaptureCore(48000);
    const onsets: number[] = [];
    let samples = 0;
    core.onBlock = () => {
      samples += 882;
    };
    core.onOnset = () => onsets.push(samples);
    const quiet = new Float32Array(24000);
    const tone = sine(48000, 330, 0.5, 0.3);
    feed(core, [quiet]);
    feed(core, [tone]);
    expect(onsets.length).toBe(1);
    // Detected within the first block after the attack at 0.5 s (22050 output samples).
    expect(onsets[0]).toBeGreaterThanOrEqual(22050 - 882);
    expect(onsets[0]).toBeLessThanOrEqual(22050 + 882);
  });

  it('builds a self-contained worklet source', () => {
    const source = buildLiveCaptureWorkletSource();
    expect(source).toContain("registerProcessor('masterselects-live-pitch-capture'");
    // The class body must not depend on module scope: evaluate it alone and run it.
    const Core = new Function(`return (${LiveCaptureCore.toString()});`)() as typeof LiveCaptureCore;
    const core = new Core(48000);
    let blocks = 0;
    core.onBlock = () => {
      blocks += 1;
    };
    feed(core, [sine(48000, 440, 0.1)]);
    expect(blocks).toBe(5);
  });
});
