// Synthesized drum loops with known hit times for the Live Notes rhythm tests:
// electronic and acoustic-like kits, optional pad, bass line and plucked chords.
// Deterministic (seeded noise), 44.1 kHz mono.

export const RHYTHM_TEST_RATE = 44_100;

export type TestDrum = 'kick' | 'snare' | 'hat';
export interface TestHit {
  drum: TestDrum;
  time: number;
}

export type TestKit = 'electronic' | 'acoustic' | 'clap';

export interface RhythmClipOptions {
  bpm: number;
  bars: number;
  kit?: TestKit;
  /** 16 steps per bar, 'x' = hit. */
  kick?: string;
  snare?: string;
  hat?: string;
  pad?: number;
  bass?: number;
  pluck?: number;
  /** Peak level of the finished clip in dBFS. */
  levelDb?: number;
  seed?: number;
  /** Silence before the first bar in seconds. */
  leadIn?: number;
}

export interface RhythmClip {
  audio: Float32Array;
  hits: TestHit[];
  beats: number[];
}

export function seededNoise(seed: number): () => number {
  let state = (seed * 2654435761) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return (state / 0xffffffff) * 2 - 1;
  };
}

type Biquad = (x: number) => number;

function biquad(type: 'lowpass' | 'highpass' | 'bandpass', hz: number, q = 0.707): Biquad {
  const w = (2 * Math.PI * hz) / RHYTHM_TEST_RATE;
  const alpha = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  const a0 = 1 + alpha;
  let b0 = alpha;
  let b1 = 0;
  let b2 = -alpha;
  if (type === 'lowpass') [b0, b1, b2] = [(1 - c) / 2, 1 - c, (1 - c) / 2];
  if (type === 'highpass') [b0, b1, b2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2];
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - alpha) * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

function render(seconds: number, sample: (t: number, i: number) => number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RHYTHM_TEST_RATE));
  for (let i = 0; i < out.length; i += 1) out[i] = sample(i / RHYTHM_TEST_RATE, i);
  return out;
}

function makeKick(from: number, to: number, sweep: number, decay: number, click: number, noise: () => number): Float32Array {
  let phase = 0;
  const clickFilter = biquad('bandpass', 3000, 0.8);
  return render(decay * 5, (t) => {
    phase += (2 * Math.PI * (to + (from - to) * Math.exp(-t / sweep))) / RHYTHM_TEST_RATE;
    return Math.sin(phase) * Math.exp(-t / decay) * Math.min(1, t / 0.001) + click * clickFilter(noise() * Math.exp(-t / 0.003));
  });
}

function makeSnare(body: number, decay: number, noise: () => number): Float32Array {
  const high = biquad('highpass', 900);
  const low = biquad('lowpass', 9500);
  return render(decay * 6, (t) => body * Math.exp(-t / 0.06) * (Math.sin(2 * Math.PI * 190 * t) + 0.6 * Math.sin(2 * Math.PI * 331 * t))
    + 0.55 * low(high(noise())) * Math.exp(-t / decay));
}

function makeClap(noise: () => number): Float32Array {
  const band = biquad('bandpass', 1500, 0.7);
  return render(0.5, (t) => {
    const burst = t < 0.03 ? Math.exp(-(t % 0.01) / 0.004) : Math.exp(-(t - 0.03) / 0.07);
    return 1.1 * band(noise()) * burst;
  });
}

function makeHat(hz: number, decay: number, noise: () => number): Float32Array {
  const a = biquad('highpass', hz);
  const b = biquad('highpass', hz);
  return render(decay * 6, (t) => 0.5 * b(a(noise())) * Math.exp(-t / decay));
}

function add(target: Float32Array, source: Float32Array, time: number, gain: number): void {
  const start = Math.round(time * RHYTHM_TEST_RATE);
  for (let i = 0; i < source.length && start + i < target.length; i += 1) target[start + i] += source[i] * gain;
}

const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 65]];
const midiHz = (note: number) => 440 * 2 ** ((note - 69) / 12);

function saw(hz: number, t: number): number {
  const p = (hz * t) % 1;
  return 2 * p - 1;
}

/** Slowly swelling, slightly detuned saw chords, one per bar. */
function addPad(out: Float32Array, start: number, bar: number, bars: number, gain: number): void {
  for (let b = 0; b < bars; b += 1) {
    const filter = biquad('lowpass', 1800);
    const chord = CHORDS[b % CHORDS.length];
    add(out, render(bar * 1.05, (t) => {
      let v = 0;
      for (const note of chord) v += saw(midiHz(note), t) + saw(midiHz(note) * 1.004, t);
      return filter(v / 8) * Math.min(1, t / 0.15) * Math.min(1, (bar * 1.05 - t) / 0.15);
    }), start + b * bar, gain);
  }
}

/** Saw bass in eighths with gaps. */
function addBass(out: Float32Array, start: number, bar: number, bars: number, gain: number): void {
  const length = bar / 8;
  for (let b = 0; b < bars; b += 1) {
    const root = CHORDS[b % CHORDS.length][0] - 24;
    for (let step = 0; step < 8; step += 1) {
      if (step === 2 || step === 5) continue;
      const hz = midiHz(root + (step === 6 ? 7 : 0));
      const filter = biquad('lowpass', 500);
      add(out, render(length * 0.95, (t) => filter(saw(hz, t)) * Math.min(1, t / 0.006) * Math.min(1, (length * 0.95 - t) / 0.02)),
        start + b * bar + step * length, gain);
    }
  }
}

/** Plucked off-beat chords (tonal attacks that are not drums). */
function addPlucks(out: Float32Array, start: number, bar: number, bars: number, gain: number): void {
  for (let b = 0; b < bars; b += 1) {
    const chord = CHORDS[b % CHORDS.length];
    for (const step of [3, 6, 11, 14]) {
      add(out, render(0.6, (t) => {
        let v = 0;
        for (const note of chord) {
          for (let h = 1; h <= 8; h += 1) v += (Math.sin(2 * Math.PI * midiHz(note + 12) * h * t) / h) * Math.exp((-t * h) / 0.35);
        }
        return (v / 6) * Math.min(1, t / 0.002);
      }), start + b * bar + (step * bar) / 16, gain);
    }
  }
}

export function normalize(audio: Float32Array, levelDb: number): Float32Array {
  let peak = 0;
  for (const v of audio) peak = Math.max(peak, Math.abs(v));
  const gain = peak > 0 ? 10 ** (levelDb / 20) / peak : 1;
  return audio.map((v) => v * gain);
}

export function renderRhythmClip(options: RhythmClipOptions): RhythmClip {
  const { bpm, bars, kit = 'electronic', seed = 1, leadIn = 0 } = options;
  const noise = seededNoise(seed);
  const bar = 240 / bpm;
  const audio = new Float32Array(Math.round((leadIn + bars * bar) * RHYTHM_TEST_RATE));
  const sounds: Record<TestDrum, Float32Array> = {
    kick: kit === 'acoustic' ? makeKick(150, 72, 0.02, 0.08, 1.2, noise) : makeKick(260, 50, 0.025, 0.14, 0.35, noise),
    snare: kit === 'clap' ? makeClap(noise) : makeSnare(kit === 'acoustic' ? 0.5 : 0.35, kit === 'acoustic' ? 0.09 : 0.06, noise),
    hat: makeHat(kit === 'acoustic' ? 6500 : 8000, kit === 'acoustic' ? 0.05 : 0.025, noise),
  };
  const gains: Record<TestDrum, number> = { kick: 0.9, snare: 0.7, hat: 0.45 };
  const patterns: Record<TestDrum, string> = { kick: options.kick ?? '', snare: options.snare ?? '', hat: options.hat ?? '' };
  const hits: TestHit[] = [];
  const beats: number[] = [];
  for (let b = 0; b < bars; b += 1) {
    for (let step = 0; step < 16; step += 1) {
      const time = leadIn + b * bar + (step * bar) / 16;
      if (step % 4 === 0) beats.push(time);
      for (const drum of ['kick', 'snare', 'hat'] as const) {
        if (patterns[drum][step] !== 'x') continue;
        add(audio, sounds[drum], time, gains[drum] * (1 + 0.15 * noise()));
        hits.push({ drum, time });
      }
    }
  }
  if (options.pad) addPad(audio, leadIn, bar, bars, options.pad);
  if (options.bass) addBass(audio, leadIn, bar, bars, options.bass);
  if (options.pluck) addPlucks(audio, leadIn, bar, bars, options.pluck);
  return { audio: normalize(audio, options.levelDb ?? -3), hits, beats };
}

/** Join clips; hit and beat times shift accordingly. */
export function joinRhythmClips(clips: RhythmClip[]): RhythmClip {
  const audio = new Float32Array(clips.reduce((sum, clip) => sum + clip.audio.length, 0));
  const hits: TestHit[] = [];
  const beats: number[] = [];
  let offset = 0;
  for (const clip of clips) {
    audio.set(clip.audio, offset);
    const time = offset / RHYTHM_TEST_RATE;
    hits.push(...clip.hits.map((hit) => ({ ...hit, time: hit.time + time })));
    beats.push(...clip.beats.map((beat) => beat + time));
    offset += clip.audio.length;
  }
  return { audio, hits, beats };
}

export function silence(seconds: number): RhythmClip {
  return { audio: new Float32Array(Math.round(seconds * RHYTHM_TEST_RATE)), hits: [], beats: [] };
}
