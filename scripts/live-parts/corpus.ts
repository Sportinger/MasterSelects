// The takes of the taught parts benchmark: "shows" of six taught parts, each
// replayed under changed conditions, and music that was never taught.

import { ACCOMPANIMENTS, compose, FOREIGN_PIECES, perform, PROGRESSIONS, seededRandom, TAUGHT_PIECES, type Performance, type Score } from './testMusic';

export interface Take {
  show: string;
  /** 'teach', a condition of CONDITIONS or 'foreign'. */
  kind: string;
  /** Index of the part; -1 for music that was never taught. */
  part: number;
  name: string;
  /** Where the take starts in the part, 0..1. */
  from: number;
  render: () => Float32Array;
}

export const CONDITIONS: Record<string, Performance> = {
  same: {},
  slow: { tempo: 0.85, velocities: true },
  fast: { tempo: 1.15, velocities: true },
  rhodes: { instrument: '0004.json', tempo: 1.05, velocities: true },
  synth: { instrument: '0081.json', tempo: 0.95 },
  strings: { instrument: '0048.json' },
  errors: { wrong: 0.08, missing: 0.1, jitter: 0.025, tempo: 1.08, velocities: true },
  middle: { tempo: 0.92, velocities: true },
  pedal: { pedal: true, tempo: 0.95, velocities: true },
};

interface Show {
  name: string;
  taught: Score[];
  foreign: Score[];
}

/** Six parts: four in one key, two of these over the same chords; foreign music in that key, some over these chords too. */
function composedShow(seed: number): Show {
  const random = seededRandom(seed + 77);
  const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)];
  const key = Math.floor(random() * 12);
  const minor = random() < 0.4;
  const base = seed * 100;
  const chords = pick(PROGRESSIONS);
  const bpm = 85 + Math.floor(random() * 40);
  const same = { key, minor, bpm };
  return {
    name: `show ${seed}`,
    taught: [
      compose({ seed: base, ...same, progression: chords }),
      compose({ seed: base + 1, ...same, progression: chords }),
      compose({ seed: base + 2, ...same }),
      compose({ seed: base + 3, ...same, accompaniment: 'none' }),
      compose({ seed: base + 4 }),
      compose({ seed: base + 5 }),
    ],
    foreign: [
      compose({ seed: base + 10, ...same, progression: chords, bars: 16 }),
      compose({ seed: base + 11, ...same, accompaniment: 'none', bars: 16 }),
      compose({ seed: base + 12, ...same, accompaniment: pick(ACCOMPANIMENTS), bars: 16 }),
      compose({ seed: base + 13, bars: 16 }),
    ],
  };
}

export function buildCorpus(shows: number[], pieces: boolean): Take[] {
  const list: Show[] = shows.map(composedShow);
  if (pieces) list.push({ name: 'pieces', taught: TAUGHT_PIECES, foreign: FOREIGN_PIECES });
  return list.flatMap(({ name: show, taught, foreign }) => [
    ...taught.flatMap((score, part) => [
      { show, kind: 'teach', part, name: score.name, from: 0, render: () => perform(score, { seed: part + 1 }) },
      ...Object.entries(CONDITIONS).map(([kind, options], i) => {
        const from = kind === 'middle' ? Math.floor(score.beats * 0.4) : 0;
        return { show, kind, part, name: score.name, from: from / score.beats, render: () => perform(score, { ...options, from, seed: part * 20 + i + 50 }) };
      }),
    ]),
    ...foreign.map((score, i) => ({ show, kind: 'foreign', part: -1, name: score.name, from: 0, render: () => perform(score, { seed: i + 500, velocities: true }) })),
  ]);
}
