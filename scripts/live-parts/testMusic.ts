// Music with known notes for measuring taught parts in Live Notes: a small
// seeded composer (keys, chord progressions, melodies with repeated motifs,
// several accompaniments), a few public domain pieces, and "performances" that
// change tempo, velocities, timing, instrument and notes. Rendered with the GM
// instruments of public/instruments/gm.

import { gmNote, RATE } from '../live-drum-net/trainingAudio';

export interface ScoreNote {
  /** Beats. */
  start: number;
  length: number;
  note: number;
  /** 0..1 */
  velocity: number;
}

export interface Score {
  name: string;
  bpm: number;
  beats: number;
  notes: ScoreNote[];
}

export function seededRandom(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
/** Scale degrees, one chord per bar. */
export const PROGRESSIONS = [[0, 4, 5, 3], [0, 5, 3, 4], [5, 3, 0, 4], [0, 3, 0, 4], [1, 4, 0, 0], [0, 2, 3, 4]];
/** Melody rhythms of one bar in beats. */
const RHYTHMS = [
  [1, 1, 1, 1], [0.5, 0.5, 1, 0.5, 0.5, 1], [1.5, 0.5, 1, 1], [2, 1, 1], [0.5, 0.5, 0.5, 0.5, 1, 1], [1, 0.5, 0.5, 2],
  [0.75, 0.75, 0.5, 1, 1], [0.5, 1, 0.5, 1, 1], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [3, 1],
];
export const ACCOMPANIMENTS = ['none', 'block', 'alberti', 'arpeggio', 'bass', 'pad'] as const;
export type Accompaniment = (typeof ACCOMPANIMENTS)[number];

export interface ComposeOptions {
  seed: number;
  /** Pitch class of the tonic. */
  key?: number;
  minor?: boolean;
  progression?: readonly number[];
  accompaniment?: Accompaniment;
  bars?: number;
  bpm?: number;
}

export function compose(options: ComposeOptions): Score {
  const random = seededRandom(options.seed + 1000);
  const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)];
  const key = options.key ?? Math.floor(random() * 12);
  const scale = options.minor ?? random() < 0.4 ? MINOR : MAJOR;
  const progression = options.progression ?? pick(PROGRESSIONS);
  const accompaniment = options.accompaniment ?? pick(ACCOMPANIMENTS);
  const bars = options.bars ?? 8;
  const bpm = options.bpm ?? 80 + Math.floor(random() * 50);
  const pitch = (degree: number, base: number) => base + key + 12 * Math.floor(degree / 7) + scale[((degree % 7) + 7) % 7];
  const notes: ScoreNote[] = [];
  const add = (start: number, length: number, note: number, velocity: number) => notes.push({ start, length: length * 0.95, note, velocity });

  // Two motifs (rhythm and contour relative to the chord), used as A A' B A' like most tunes.
  const motif = () => {
    let degree = pick([0, 2, 4, 7]);
    return pick(RHYTHMS).map((length, i) => {
      if (i > 0) degree += pick([-3, -2, -1, -1, 0, 1, 1, 2, 3]);
      return { length, degree: Math.max(-3, Math.min(10, degree)) };
    });
  };
  const motifs = [motif(), motif(), motif(), motif()];
  const form = [0, 1, 0, 2, 3, 1, 0, 2];
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = progression[bar % progression.length];
    let at = bar * 4;
    for (const { length, degree } of motifs[form[bar % form.length]]) {
      const strong = at % 2 === 0;
      const chordTones = [0, 2, 4, 7, 9];
      const relative = strong ? chordTones.toSorted((a, b) => Math.abs(a - degree) - Math.abs(b - degree))[0] : degree;
      add(at, length, pitch(chord + relative - (chord >= 4 ? 7 : 0), 60), 0.8);
      at += length;
    }
    const triad = [0, 2, 4].map((step) => pitch(chord + step - (chord >= 3 ? 7 : 0), 48));
    const start = bar * 4;
    if (accompaniment === 'block') for (const beat of [0, 2]) triad.forEach((note) => add(start + beat, 2, note, 0.5));
    if (accompaniment === 'pad') [triad[0] - 12, ...triad].forEach((note) => add(start, 4, note, 0.45));
    if (accompaniment === 'bass') for (const beat of [0, 1.5, 2, 3]) add(start + beat, 0.9, triad[0] - 12, 0.6);
    if (accompaniment === 'alberti') {
      for (let i = 0; i < 8; i += 1) add(start + i / 2, 0.5, triad[[0, 2, 1, 2][i % 4]], 0.5);
    }
    if (accompaniment === 'arpeggio') {
      [triad[0] - 12, triad[2] - 12, triad[0], triad[1], triad[2], triad[1], triad[0], triad[2] - 12]
        .forEach((note, i) => add(start + i / 2, 1.2, note, 0.5));
    }
  }
  return { name: `composed ${options.seed} ${accompaniment}`, bpm, beats: bars * 4, notes };
}

const PITCHES: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
/** "c4:1 e4+g4:0.5 r:1": note names with octave, '#' for sharps, '+' for chords, length in beats. */
function line(text: string, velocity: number): { notes: ScoreNote[]; beats: number } {
  const notes: ScoreNote[] = [];
  let at = 0;
  for (const token of text.trim().split(/\s+/)) {
    const [names, value = '1'] = token.split(':');
    const length = Number(value);
    if (names !== 'r') {
      for (const name of names.split('+')) {
        const match = /^([a-g])(#?)(\d)$/.exec(name);
        if (!match) throw new Error(`Bad note ${name}`);
        notes.push({ start: at, length: length * 0.95, note: 12 * (Number(match[3]) + 1) + PITCHES[match[1]] + (match[2] ? 1 : 0), velocity });
      }
    }
    at += length;
  }
  return { notes, beats: at };
}

function piece(name: string, bpm: number, transpose: number, melody: string, accompaniment = ''): Score {
  const upper = line(melody, 0.8);
  const lower = accompaniment ? line(accompaniment, 0.5) : { notes: [], beats: 0 };
  return {
    name,
    bpm,
    beats: Math.max(upper.beats, lower.beats),
    notes: [...upper.notes, ...lower.notes].map((note) => ({ ...note, note: note.note + transpose })),
  };
}

/** Broken chords of Bach's Prelude in C (BWV 846): five notes per half bar. */
function prelude(): Score {
  const chords = ['c4 e4 g4 c5 e5', 'c4 d4 a4 d5 f5', 'b3 d4 g4 d5 f5', 'c4 e4 g4 c5 e5', 'c4 e4 a4 e5 a5', 'c4 d4 f#4 a4 d5',
    'b3 d4 g4 d5 g5', 'b3 c4 e4 g4 c5', 'a3 c4 e4 g4 c5', 'd3 a3 d4 f#4 c5', 'g3 b3 d4 g4 b4'];
  const text = chords.flatMap((chord) => {
    const n = chord.split(' ');
    const half = [n[0], n[1], n[2], n[3], n[4], n[2], n[3], n[4]].map((note) => `${note}:0.25`);
    return [...half, ...half];
  });
  return piece('Bach prelude', 72, 0, text.join(' '));
}

const moonlight = ['g#3 c#4 e4', 'g#3 c#4 e4', 'a3 c#4 e4', 'g#3 c4 d#4', 'g#3 c#4 e4'];

/** Taught in the fixed test: three of them in C major. */
export const TAUGHT_PIECES: Score[] = [
  piece('Ode to Joy', 110, 0,
    'e4 e4 f4 g4 g4 f4 e4 d4 c4 c4 d4 e4 e4:1.5 d4:0.5 d4:2 e4 e4 f4 g4 g4 f4 e4 d4 c4 c4 d4 e4 d4:1.5 c4:0.5 c4:2',
    'c3+g3:4 g2+f3:4 c3+e3:4 g2+g3:4 c3+g3:4 g2+f3:4 c3+e3:4 g2+f3:2 c3+e3:2'),
  piece('Twinkle', 105, 0,
    'c4 c4 g4 g4 a4 a4 g4:2 f4 f4 e4 e4 d4 d4 c4:2 g4 g4 f4 f4 e4 e4 d4:2 g4 g4 f4 f4 e4 e4 d4:2',
    'c3+e3:4 f3+a3:2 c3+e3:2 b2+d3:2 c3+e3:2 g2+f3:2 c3+e3:2 c3+e3:2 g2+d3:2 c3+e3:2 g2+d3:2 c3+e3:2 g2+d3:2 c3+e3:2 g2+d3:2'),
  prelude(),
  piece('Fuer Elise', 70, 0,
    'e5:0.25 d#5:0.25 e5:0.25 d#5:0.25 e5:0.25 b4:0.25 d5:0.25 c5:0.25 a4:0.5 r:0.25 c4:0.25 e4:0.25 a4:0.25 b4:0.5 r:0.25 e4:0.25 g#4:0.25 b4:0.25 c5:0.5 r:0.25 e4:0.25 '
    + 'e5:0.25 d#5:0.25 e5:0.25 d#5:0.25 e5:0.25 b4:0.25 d5:0.25 c5:0.25 a4:0.5 r:0.25 c4:0.25 e4:0.25 a4:0.25 b4:0.5 r:0.25 e4:0.25 c5:0.25 b4:0.25 a4:1',
    'r:2 a2:0.25 e3:0.25 a3:0.25 r:0.75 e2:0.25 e3:0.25 g#3:0.25 r:0.75 a2:0.25 e3:0.25 a3:0.25 r:2.25 a2:0.25 e3:0.25 a3:0.25 r:0.75 e2:0.25 e3:0.25 g#3:0.25 r:0.75 a2:0.25 e3:0.25 a3:0.5'),
  piece('Gymnopedie', 80, 0,
    'r:3 r:3 r:3 r:3 r:1 f#5 a5 g5 f#5 c#5 b4 c#5 d5 a4:3 f#4:3 r:3',
    Array.from({ length: 6 }, () => 'g2 b3+d4+f#4:2 d2 a3+c#4+f#4:2').join(' ')),
  piece('Moonlight', 56, 0, moonlight.flatMap((chord) =>
    Array.from({ length: 4 }, () => chord.split(' ').map((note) => `${note}:0.3333`)).flat()).join(' '), 'c#2+c#3:4 b1+b2:4 a1+a2:2 f#1+f#2:2 g#1+g#2:4 c#2+c#3:4'),
];

/** Never taught: the same keys, some with the same chords. */
export const FOREIGN_PIECES: Score[] = [
  piece('Frere Jacques', 110, 0, 'c4 d4 e4 c4 c4 d4 e4 c4 e4 f4 g4:2 e4 f4 g4:2 g4:0.5 a4:0.5 g4:0.5 f4:0.5 e4 c4 g4:0.5 a4:0.5 g4:0.5 f4:0.5 e4 c4 c4 g3 c4:2 c4 g3 c4:2',
    Array.from({ length: 8 }, () => 'c3+g3:2 c3+e3:2').join(' ')),
  piece('Amazing Grace', 90, 5, 'g3 c4:2 e4:0.5 c4:0.5 e4:2 d4 c4:2 a3 g3:2 g3 c4:2 e4:0.5 c4:0.5 e4:2 d4 g4:5 e4 g4:2 e4:0.5 c4:0.5 e4:2 d4 c4:2 a3 g3:2 g3 c4:2 e4:0.5 c4:0.5 e4:2 d4 c4:5'),
  piece('Greensleeves', 120, 0, 'a4 c5:2 d5 e5:1.5 f5:0.5 e5 d5:2 b4 g4:1.5 a4:0.5 b4 c5:2 a4 a4:1.5 g#4:0.5 a4 b4:2 g#4 e4:2 a4 c5:2 d5 e5:1.5 f5:0.5 e5 d5:2 b4 g4:1.5 a4:0.5 b4 c5:1.5 b4:0.5 a4 g#4:1.5 f#4:0.5 g#4 a4:5',
    'r:1 a2+e3:3 c3+g3:3 g2+d3:3 g2+b2:3 a2+c3:3 a2+e3:3 e2+b2:3 e2+g#2:3 a2+e3:3 c3+g3:3 g2+d3:3 g2+b2:3 a2+e3:3 e2+b2:3 a2+e3:6'),
  piece('Canon in C', 76, 0, 'e5:2 d5:2 c5:2 b4:2 a4:2 g4:2 a4:2 b4:2 c5+e5:1 b4+d5:1 a4+c5:1 g4+b4:1 f4+a4:1 e4+g4:1 f4+a4:1 d4+b4:1 c4:0.5 e4:0.5 g4:0.5 f4:0.5 e4:0.5 c4:0.5 e4:0.5 d4:0.5 c4:0.5 a3:0.5 c4:0.5 g4:0.5 f4:0.5 a4:0.5 g4:0.5 f4:0.5',
    Array.from({ length: 3 }, () => 'c3:1 e3:1 g2:1 b2:1 a2:1 c3:1 e2:1 g2:1').join(' ')),
  piece('Scale practice', 100, 0, Array.from({ length: 3 }, () => 'c4 d4 e4 f4 g4 a4 b4 c5 b4 a4 g4 f4 e4 d4').join(' ').replace(/(\S+)/g, '$1:0.5')),
];

export interface Performance {
  /** Factor on the written tempo. */
  tempo?: number;
  /** GM asset of public/instruments/gm. */
  instrument?: string;
  seed?: number;
  /** Random velocities instead of the written ones. */
  velocities?: boolean;
  /** Standard deviation of the timing in seconds. */
  jitter?: number;
  /** Share of wrong notes (one or two semitones off) and of missing notes. */
  wrong?: number;
  missing?: number;
  /** Beat to start at. */
  from?: number;
  /** Beat to stop at. */
  to?: number;
  /** Notes sound on until the next half bar, like a piano pedal. */
  pedal?: boolean;
}

/** One played version, unit peak about -9 dBFS; starts and ends with the first and last note. */
export function perform(score: Score, options: Performance = {}): Float32Array {
  const random = seededRandom(options.seed ?? 7);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const { instrument = '0000.json', from = 0, to = score.beats, jitter = 0.012, wrong = 0, missing = 0 } = options;
  const beat = 60 / (score.bpm * (options.tempo ?? 1));
  const out = new Float32Array(Math.ceil(((to - from) * beat + 0.8) * RATE));
  for (const written of score.notes) {
    if (written.start < from || written.start >= to) continue;
    const dice = random();
    if (dice < missing) continue;
    const note = written.note + (dice > 1 - wrong ? (random() < 0.5 ? -1 : 1) * (random() < 0.5 ? 1 : 2) : 0);
    const at = Math.max(0, Math.round(((written.start - from) * beat + gauss() * jitter) * RATE));
    const pedal = Math.ceil((written.start + 0.01) / 2) * 2 - written.start;
    const seconds = (options.pedal ? Math.max(written.length, pedal) : written.length) * beat;
    const velocity = options.velocities ? 0.3 + 0.7 * random() : written.velocity * (0.9 + 0.2 * random());
    const sound = gmNote(instrument, note, seconds);
    for (let i = 0; i < sound.length && at + i < out.length; i += 1) out[at + i] += sound[i] * velocity * velocity;
  }
  let peak = 1e-6;
  for (const value of out) peak = Math.max(peak, Math.abs(value));
  return out.map((value) => (value / peak) * 0.35);
}
