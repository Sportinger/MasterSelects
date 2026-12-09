import { expect, it } from 'vitest';
import { sampleAudioEnvelope, type AudioEnvelopeSampling } from '../../src/services/parameterSources/audioEnvelopeSampling';
import type { TimelineLoudnessEnvelope } from '../../src/services/audio/timelineLoudnessEnvelopeCache';
import { ArtifactStore, MemoryArtifactStorageAdapter } from '../../src/artifacts';
import { AudioArtifactStore } from '../../src/services/audio/AudioArtifactStore';
import { LoudnessEnvelopeGenerator } from '../../src/services/audio/LoudnessEnvelopeGenerator';
import { readTimelineLoudnessEnvelope } from '../../src/services/audio/timelineLoudnessEnvelopeCache';

const envelope: TimelineLoudnessEnvelope = { sampleRate: 100, duration: 1, curves: [
  { metric: 'rms-dbfs', windowDuration: .2, hopDuration: .1, pointCount: 3, values: new Float32Array([-60, -30, 0]) },
] };
const options: AudioEnvelopeSampling = { metric: 'rms-dbfs', sourceTime: .05, interpolation: 'linear', floorDb: -60, ceilingDb: 0 };
it('samples explicit source time with normalized levels and a fixed interpolation policy', () => {
  expect(sampleAudioEnvelope(envelope, options)).toBeCloseTo(.25);
  expect(sampleAudioEnvelope(envelope, { ...options, interpolation: 'nearest' })).toBe(.5);
  expect(sampleAudioEnvelope(envelope, { ...options, sourceTime: .15 })).toBeCloseTo(.75);
  expect(sampleAudioEnvelope(envelope, options)).toBeCloseTo(.25);
});
it('uses silence outside the source and rejects unavailable metrics or corrupt data', () => {
  for (const sourceTime of [-.1, 1, 2]) expect(sampleAudioEnvelope(envelope, { ...options, sourceTime })).toBe(0);
  expect(() => sampleAudioEnvelope(envelope, { ...options, metric: 'momentary-lufs' })).toThrow('no mixed');
  expect(() => sampleAudioEnvelope(envelope, { ...options, ceilingDb: -60 })).toThrow('normalization');
  const invalid = structuredClone(envelope); invalid.curves[0].values[0] = NaN;
  expect(() => sampleAudioEnvelope(invalid, options)).toThrow('invalid level');
});
it('matches the analysis generator rounding of hop duration to sample boundaries', () => {
  const rounded = structuredClone(envelope); rounded.curves[0].hopDuration = .106;
  expect(sampleAudioEnvelope(rounded, { ...options, sourceTime: .11 })).toBe(.5);
});
it('reads every offered level from a real analysis, whose mono mix is stored as channel 0', async () => {
  const sampleRate = 8000, samples = Float32Array.from({ length: sampleRate * 4 },
    (_, index) => (index < sampleRate * 2 ? .001 : .5) * Math.sin(index * 2 * Math.PI * 440 / sampleRate));
  const store = new AudioArtifactStore(new ArtifactStore(new MemoryArtifactStorageAdapter()));
  const { manifest } = await new LoudnessEnvelopeGenerator({ artifactStore: store }).generate({ mediaFileId: 'm', sourceFingerprint: 'f',
    buffer: { numberOfChannels: 1, sampleRate, length: samples.length, duration: 4, getChannelData: () => samples } as unknown as AudioBuffer });
  const real = await readTimelineLoudnessEnvelope(manifest, store);
  for (const metric of ['rms-dbfs', 'momentary-lufs', 'short-term-lufs'] as const) {
    expect(sampleAudioEnvelope(real, { ...options, metric, sourceTime: 3 })).toBeGreaterThan(.7);
  }
  expect(sampleAudioEnvelope(real, { ...options, sourceTime: 1 })).toBeLessThan(.05);
});
it('does not take one channel of a per-channel analysis for the mix', () => {
  const [curve] = envelope.curves, channels = { ...envelope, curves: [0, 1].map(channelIndex => ({ ...curve, channelIndex })) };
  expect(() => sampleAudioEnvelope(channels, options)).toThrow('no mixed');
});
