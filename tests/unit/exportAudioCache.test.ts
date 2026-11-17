import { beforeEach, describe, expect, it } from 'vitest';
import { useTimelineStore } from '../../src/stores/timeline';
import { computeExportAudioFingerprint } from '../../src/engine/audio/exportAudioCache';
import { createMockClip } from '../helpers/mockData';

const mixFile = new File([], 'T1_MIX_LR.wav', { lastModified: 1 });
const camFile = new File([], 'Totale.MXF', { lastModified: 1 });
const settings = { sampleRate: 48000, bitrate: 192000, normalize: false };
const audioTrack = { id: 'a1', name: 'Mix', type: 'audio', visible: true, muted: false, solo: false, locked: false, height: 40 };
const videoTrack = { id: 'v1', name: 'Video', type: 'video', visible: true, muted: false, solo: false, locked: false, height: 40 };

function setTimeline(audioGain: number, videoName: string) {
  useTimelineStore.setState({
    tracks: [audioTrack, videoTrack] as never,
    clips: [
      createMockClip({ id: 'mix', trackId: 'a1', startTime: 0, duration: 100, file: mixFile, source: { type: 'audio' } as never, volume: audioGain } as never),
      createMockClip({ id: 'cam', trackId: 'v1', startTime: 0, duration: 100, name: videoName, file: camFile }),
    ],
    clipKeyframes: new Map(),
  });
}

describe('export audio reuse fingerprint', () => {
  beforeEach(() => setTimeline(1, 'Totale'));

  it('stays the same for video-only edits and changes with the audio', async () => {
    const base = await computeExportAudioFingerprint(0, 100, settings);
    setTimeline(1, 'Totale renamed');
    expect(await computeExportAudioFingerprint(0, 100, settings)).toBe(base);
    setTimeline(0.5, 'Totale renamed');
    expect(await computeExportAudioFingerprint(0, 100, settings)).not.toBe(base);
    setTimeline(1, 'Totale');
    expect(await computeExportAudioFingerprint(0, 90, settings)).not.toBe(base);
    expect(await computeExportAudioFingerprint(0, 100, { ...settings, bitrate: 128000 })).not.toBe(base);
  });
});
