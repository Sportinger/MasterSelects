import { describe, expect, it } from 'vitest';
import { formatAudioParamLabel } from '../../src/utils/audioParamLabel';

describe('formatAudioParamLabel', () => {
  it('keeps units in one piece', () => {
    expect(formatAudioParamLabel('thresholdDb')).toBe('Threshold dB');
    expect(formatAudioParamLabel('kneeDb')).toBe('Knee dB');
    expect(formatAudioParamLabel('makeupGainDb')).toBe('Makeup Gain dB');
    expect(formatAudioParamLabel('truePeakCeilingDb')).toBe('True Peak Ceiling dB');
    expect(formatAudioParamLabel('targetRmsDb')).toBe('Target RMS dB');
    expect(formatAudioParamLabel('targetLufs')).toBe('Target LUFS');
    expect(formatAudioParamLabel('lowFrequencyHz')).toBe('Low Frequency Hz');
    expect(formatAudioParamLabel('attackMs')).toBe('Attack ms');
  });

  it('capitalizes plain names', () => {
    expect(formatAudioParamLabel('roomSize')).toBe('Room Size');
    expect(formatAudioParamLabel('mix')).toBe('Mix');
  });
});
