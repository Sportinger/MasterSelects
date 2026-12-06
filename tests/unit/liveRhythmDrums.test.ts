// @vitest-environment node
// Drum hits and band levels on synthesized loops whose hits are known.

import { describe, expect, it } from 'vitest';
import { BandLevelMeter } from '../../src/services/livePitch/rhythm/bandLevels';
import { DRUMS, DrumHitDetector, type Drum } from '../../src/services/livePitch/rhythm/drumHitDetector';
import { RHYTHM_RATE, RHYTHM_STEP, RhythmSpectrum } from '../../src/services/livePitch/rhythm/rhythmSpectrum';
import { renderRhythmClip, silence, type RhythmClip, type RhythmClipOptions } from '../helpers/rhythmTestAudio';

const ROCK = { kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' };
const FOUR = { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.' };
const LOOPS: RhythmClipOptions[] = [
  { bpm: 90, bars: 4, kit: 'electronic', ...ROCK },
  { bpm: 120, bars: 5, kit: 'acoustic', ...ROCK },
  { bpm: 128, bars: 5, kit: 'clap', ...FOUR },
  { bpm: 174, bars: 7, kit: 'electronic', ...ROCK },
];

interface Count { found: number; expected: number; extra: number }

function detect({ audio, hits }: RhythmClip): Record<Drum, Count> {
  const spectrum = new RhythmSpectrum();
  const detector = new DrumHitDetector();
  const found: Record<Drum, number[]> = { kick: [], snare: [], hat: [] };
  for (let f = 0; (f + 1) * RHYTHM_STEP <= audio.length; f += 1) {
    const result = detector.push(spectrum.push(audio, f * RHYTHM_STEP));
    for (const drum of DRUMS) if (result.hits[drum]) found[drum].push(((f + 1) * RHYTHM_STEP) / RHYTHM_RATE);
  }
  const near = (time: number, hit: number) => time - hit > -0.005 && time - hit < 0.05;
  const snares = hits.filter((hit) => hit.drum === 'snare');
  return Object.fromEntries(DRUMS.map((drum) => {
    const all = hits.filter((hit) => hit.drum === drum);
    // A hat under a snare may or may not show.
    const expected = all.filter((hit) => drum !== 'hat' || !snares.some((snare) => Math.abs(snare.time - hit.time) < 0.01));
    return [drum, {
      found: expected.filter((hit) => found[drum].some((time) => near(time, hit.time))).length,
      expected: expected.length,
      extra: found[drum].filter((time) => !all.some((hit) => near(time, hit.time))).length,
    }];
  })) as Record<Drum, Count>;
}

describe('DrumHitDetector', () => {
  it.each([-3, -36])('finds every drum of dry loops at 90, 120, 128 and 174 BPM, peak %i dBFS', (levelDb) => {
    for (const loop of LOOPS) {
      const counts = detect(renderRhythmClip({ ...loop, levelDb }));
      for (const drum of DRUMS) {
        expect(counts[drum].found, `${loop.bpm} BPM ${drum}`).toBe(counts[drum].expected);
        expect(counts[drum].extra, `${loop.bpm} BPM extra ${drum}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('holds up under a pad, a bass line and plucked chords', () => {
    const total = { found: 0, expected: 0, extra: 0 };
    for (const loop of LOOPS) {
      for (const count of Object.values(detect(renderRhythmClip({ ...loop, pad: 0.4, bass: 0.35, pluck: 0.35, levelDb: -20 })))) {
        total.found += count.found;
        total.expected += count.expected;
        total.extra += count.extra;
      }
    }
    expect(total.found / total.expected).toBeGreaterThan(0.95);
    expect(total.extra / total.expected).toBeLessThan(0.12);
  });

  it('stays quiet in silence and almost quiet under a pad without drums', () => {
    const extra = (clip: RhythmClip) => Object.values(detect(clip)).reduce((sum, count) => sum + count.extra, 0);
    expect(extra(silence(2))).toBe(0);
    expect(extra(renderRhythmClip({ bpm: 100, bars: 4, pad: 0.6 }))).toBeLessThanOrEqual(1);
  });
});

describe('BandLevelMeter', () => {
  function run(clip: RhythmClip): Array<{ bass: number; mids: number; highs: number }> {
    const spectrum = new RhythmSpectrum();
    const meter = new BandLevelMeter();
    const rows = [];
    for (let f = 0; (f + 1) * RHYTHM_STEP <= clip.audio.length; f += 1) {
      meter.push(spectrum.push(clip.audio, f * RHYTHM_STEP));
      rows.push(meter.levels());
    }
    return rows;
  }

  it('uses the same range for a quiet and a loud source', () => {
    const [loud, quiet] = [-3, -30].map((levelDb) => run(renderRhythmClip({ bpm: 120, bars: 4, ...FOUR, bass: 0.3, levelDb })).slice(300));
    for (const band of ['bass', 'mids', 'highs'] as const) {
      const peaks = [loud, quiet].map((rows) => Math.max(...rows.map((row) => row[band])));
      expect(peaks[0]).toBeGreaterThan(0.8);
      expect(Math.abs(peaks[0] - peaks[1])).toBeLessThan(0.1);
    }
    expect(Math.min(...loud.map((row) => row.highs))).toBeLessThan(0.3);
  });

  it('reads 0 in silence', () => {
    expect(run(silence(1)).at(-1)).toEqual({ bass: 0, mids: 0, highs: 0 });
  });
});
