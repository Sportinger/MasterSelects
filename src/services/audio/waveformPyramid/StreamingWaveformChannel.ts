import type { WaveformChannelStats } from './waveformPyramidAnalysisTypes';

/** Carries bucket boundaries across transferred PCM blocks. Raw sums remain
 * doubles until a bucket is complete, matching the existing RMS calculation.
 */
export class StreamingWaveformChannel {
  readonly stats: WaveformChannelStats;
  private bucketIndex = 0;
  private count = 0;
  private min = Infinity;
  private max = -Infinity;
  private peak = 0;
  private squareSum = 0;
  private readonly length: number;
  private readonly bucketSize: number;

  constructor(length: number, bucketSize: number, channelIndex: number) {
    this.length = length;
    this.bucketSize = bucketSize;
    const buckets = Math.ceil(length / bucketSize);
    this.stats = { channelIndex, min: new Float32Array(buckets), max: new Float32Array(buckets),
      rms: new Float32Array(buckets), peak: new Float32Array(buckets) };
  }

  append(samples: Float32Array, offset: number): void {
    const { stats, length, bucketSize } = this;
    // Locals: this loop runs for every sample of hours of audio.
    let { count, min, max, peak, squareSum } = this;
    for (let index = 0; index < samples.length; index++) {
      const sample = samples[index];
      const value = Number.isFinite(sample) ? sample : 0;
      min = Math.min(min, value);
      max = Math.max(max, value);
      peak = Math.max(peak, Math.abs(value));
      squareSum += value * value;
      count++;
      if (count === bucketSize || offset + index + 1 === length) {
        const bucket = this.bucketIndex++;
        stats.min[bucket] = min;
        stats.max[bucket] = max;
        stats.rms[bucket] = Math.sqrt(squareSum / count);
        stats.peak[bucket] = peak;
        count = 0; min = Infinity; max = -Infinity;
        peak = 0; squareSum = 0;
      }
    }
    this.count = count; this.min = min; this.max = max;
    this.peak = peak; this.squareSum = squareSum;
  }
}
