// Random drum mixes with known hit times for the Live Notes drum classifier:
// synthesized kicks, snares, claps and hats with random parameters, the GM kit
// and GM instruments of public/instruments/gm (FluidR3, MIT) with random tuning,
// synth basses, pads, vocal-like noise, then random EQ, saturation and level.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const RATE = 44_100;

type Random = () => number;
function createRandom(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Which classes a sound teaches: 1 = hit, 0 = no hit, -1 = leave out. */
export type Labels = readonly [kick: number, snare: number, hat: number];
export interface Event {
  time: number;
  labels: Labels;
}
export interface Mix {
  audio: Float32Array;
  events: Event[];
}

export interface MixOptions {
  /** Leave the sampled GM drums out (to test how well synthesized drums generalise). */
  synthDrumsOnly?: boolean;
}

interface Zone { loKey: number; hiKey: number; rootKey: number; loopStart: number; loopEnd: number; sampleRate?: number; pcm: string; envelope: { attack: number; decay: number; sustain: number; release: number } }
interface Asset { sampleRate: number; isDrum: boolean; zones: Zone[] }

const assets = new Map<string, Asset>();
const samples = new Map<Zone, Float32Array>();

function asset(file: string): Asset {
  let value = assets.get(file);
  if (!value) {
    value = JSON.parse(readFileSync(resolve('public/instruments/gm', file), 'utf8')) as Asset;
    assets.set(file, value);
  }
  return value;
}

function pcm(zone: Zone): Float32Array {
  let value = samples.get(zone);
  if (!value) {
    const bytes = Buffer.from(zone.pcm, 'base64');
    value = Float32Array.from({ length: bytes.length >> 1 }, (_, i) => bytes.readInt16LE(i * 2) / 32768);
    samples.set(zone, value);
  }
  return value;
}

/** One GM note; `detune` in semitones, unit peak. */
export function gmNote(file: string, note: number, seconds: number, detune = 0): Float32Array {
  const { zones, isDrum, sampleRate } = asset(file);
  const zone = zones.find((z) => note >= z.loKey && note <= z.hiKey) ?? zones[zones.length - 1];
  const source = pcm(zone);
  const step = ((zone.sampleRate ?? sampleRate) / RATE) * 2 ** (((isDrum ? 0 : note - zone.rootKey) + detune) / 12);
  const release = isDrum ? 0 : Math.min(0.15, zone.envelope.release);
  const out = new Float32Array(Math.round((seconds + release) * RATE));
  const loops = !isDrum && zone.loopStart >= 0;
  let peak = 1e-6;
  for (let i = 0, p = 0; i < out.length; i += 1, p += step) {
    const q = loops && p >= zone.loopEnd ? zone.loopStart + ((p - zone.loopStart) % (zone.loopEnd - zone.loopStart)) : p;
    const k = Math.floor(q);
    if (k + 1 >= source.length) break;
    const t = i / RATE;
    const end = t > seconds ? Math.exp((-5 * (t - seconds)) / release) : 1;
    out[i] = (source[k] + (source[k + 1] - source[k]) * (q - k)) * Math.min(1, t / Math.max(0.001, zone.envelope.attack)) * end;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < out.length; i += 1) out[i] /= peak;
  return out;
}

type Filter = (x: number) => number;
function biquad(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Filter {
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}
function pass(type: 'low' | 'high' | 'band', hz: number, q = 0.707): Filter {
  const w = (2 * Math.PI * Math.min(hz, 20_000)) / RATE;
  const alpha = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  if (type === 'low') return biquad((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + alpha, -2 * c, 1 - alpha);
  if (type === 'high') return biquad((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + alpha, -2 * c, 1 - alpha);
  return biquad(alpha, 0, -alpha, 1 + alpha, -2 * c, 1 - alpha);
}
function bell(hz: number, db: number, q: number): Filter {
  const a = 10 ** (db / 40);
  const w = (2 * Math.PI * hz) / RATE;
  const alpha = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  return biquad(1 + alpha * a, -2 * c, 1 - alpha * a, 1 + alpha / a, -2 * c, 1 - alpha / a);
}

function tone(seconds: number, sample: (t: number) => number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  let peak = 1e-6;
  for (let i = 0; i < out.length; i += 1) {
    out[i] = sample(i / RATE);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < out.length; i += 1) out[i] /= peak;
  return out;
}

function createScene(seed: number) {
  const random = createRandom(seed);
  const between = (from: number, to: number) => from + (to - from) * random();
  const log = (from: number, to: number) => from * (to / from) ** random();
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const chance = (p: number) => random() < p;
  const noise = () => random() * 2 - 1;

  const synthKick = () => {
    const to = between(42, 75);
    const from = to * log(1.6, 7);
    const sweep = log(0.008, 0.05);
    const decay = log(0.05, 0.3);
    const click = chance(0.25) ? 0 : log(0.05, 1.2);
    const clickBand = pass('band', log(1200, 6000), 0.7);
    const clickDecay = log(0.001, 0.006);
    const drive = between(0.5, 3);
    const attack = log(0.0005, 0.004);
    let phase = 0;
    return tone(decay * 5, (t) => {
      phase += (2 * Math.PI * (to + (from - to) * Math.exp(-t / sweep))) / RATE;
      return Math.tanh(drive * Math.sin(phase) * Math.exp(-t / decay) * Math.min(1, t / attack)) + click * clickBand(noise() * Math.exp(-t / clickDecay));
    });
  };
  /** Random tone colour of one drum: rooms, microphones and mixes differ more than the drums. */
  const colour = (sound: Float32Array) => {
    const filters = [bell(log(150, 900), between(-6, 6), between(0.4, 1.5)), bell(log(1200, 10_000), between(-8, 8), between(0.4, 1.5))];
    const room = chance(0.4) ? log(0.02, 0.2) : 0;
    const roomDecay = log(0.05, 0.25);
    let energy = 0;
    return tone(sound.length / RATE, (t) => {
      let v = sound[Math.round(t * RATE)] ?? 0;
      for (const filter of filters) v = filter(v);
      energy = Math.max(Math.abs(v), energy * Math.exp(-1 / (roomDecay * RATE)));
      return v + (room ? room * energy * noise() : 0);
    });
  };
  const synthSnare = () => {
    const f = between(140, 270);
    const body = chance(0.12) ? 0.1 : log(0.2, 2);
    const bodyDecay = log(0.025, 0.14);
    const decay = log(0.035, 0.2);
    const high = pass('high', log(200, 2200));
    const low = pass('low', log(3000, 18_000));
    const modes = [1, between(1.5, 1.9), between(2.2, 2.9), between(3.1, 4.4)].map((ratio, i) => ({ hz: f * ratio, gain: between(0.2, 1) / (i + 1), decay: bodyDecay / (1 + i * 0.6) }));
    const thump = chance(0.5) ? between(0, 0.4) : 0;
    return tone(decay * 5, (t) => {
      let shell = thump * Math.sin(2 * Math.PI * 110 * t) * Math.exp(-t / 0.03);
      for (const mode of modes) shell += mode.gain * Math.sin(2 * Math.PI * mode.hz * (t + 0.001 * Math.exp(-t / 0.01))) * Math.exp(-t / mode.decay);
      return body * shell + 1.2 * low(high(noise())) * Math.exp(-t / decay);
    });
  };
  const synthClap = () => {
    const band = pass('band', log(900, 2600), between(0.5, 1.2));
    const gap = between(0.007, 0.013);
    const bursts = Math.floor(between(1, 4));
    const decay = log(0.03, 0.14);
    return tone(decay * 5 + 0.05, (t) => band(noise()) * (t < gap * bursts ? Math.exp(-(t % gap) / 0.004) : Math.exp(-(t - gap * bursts) / decay)));
  };
  /** From a thin electronic hat to a real cymbal: dozens of partials, a stick and some clang in the mids. */
  const synthHat = (decay: number) => {
    const real = chance(0.6);
    const hz = real ? log(1500, 7000) : log(4500, 9500);
    const a = pass('high', hz);
    const b = chance(0.6) ? pass('high', hz * between(0.7, 1.1)) : (x: number) => x;
    const metal = between(0, 1.2);
    const partials = Array.from({ length: real ? 36 : 6 }, () => ({ hz: real ? log(350, 14_000) : log(3000, 9000), phase: random() * 6.28 }));
    const clang = real ? log(0.05, 0.8) : 0;
    const clangPartials = Array.from({ length: 6 }, () => log(250, 1600));
    const stick = real ? pass('band', log(500, 3000), 0.8) : null;
    const stickGain = log(0.1, 1);
    const clangDecay = Math.min(decay, log(0.01, 0.06));
    return tone(decay * 5, (t) => {
      let m = 0;
      for (const p of partials) m += Math.sin(2 * Math.PI * p.hz * t + p.phase);
      let v = b(a(noise() + (metal * m) / Math.sqrt(partials.length))) * Math.exp(-t / decay);
      if (stick) v += stickGain * stick(noise() * Math.exp(-t / 0.003));
      if (clang) for (const c of clangPartials) v += (clang / 6) * Math.sin(2 * Math.PI * c * t) * Math.exp(-t / clangDecay);
      return v;
    });
  };
  /** Acoustic bass drum: skin modes and a dull beater. */
  const skinKick = () => {
    const f = between(48, 95);
    const decay = log(0.035, 0.14);
    const beater = pass('low', log(700, 5000));
    const beaterGain = log(0.3, 3);
    const modes = [1, between(1.5, 1.7), between(2, 2.4), between(2.8, 3.6)].map((ratio, i) => ({ hz: f * ratio, gain: i ? between(0, 0.6) : 1, decay: decay / (1 + i * 1.5) }));
    return tone(decay * 5, (t) => {
      let v = beaterGain * beater(noise() * Math.exp(-t / 0.004));
      for (const mode of modes) v += mode.gain * Math.sin(2 * Math.PI * mode.hz * (t + 0.004 * (1 - Math.exp(-t / 0.015)))) * Math.exp(-t / mode.decay);
      return v;
    });
  };

  const seconds = 9;
  const bar = 240 / between(68, 180);
  const length = Math.round(seconds * RATE);
  return { between, log, pick, chance, noise, colour, skinKick, synthKick, synthSnare, synthClap, synthHat, bar, length };
}

const KICK: Labels = [1, 0, 0];
const SNARE: Labels = [0, 1, 0];
const HAT: Labels = [0, 0, 1];
const TONAL: Labels = [0, 0, 0];
const MELODIC = ['0000', '0004', '0011', '0012', '0016', '0019', '0025', '0027', '0040', '0048', '0052', '0056', '0060', '0065', '0073', '0081', '0089'];
const BASSES = ['0032', '0033', '0038'];

export function renderTrainingMix(seed: number, { synthDrumsOnly = false }: MixOptions = {}): Mix {
  const scene = createScene(seed);
  const { between, log, pick, chance, noise, bar, length } = scene;
  const audio = new Float32Array(length);
  const events: Event[] = [];
  const seconds = length / RATE;
  const add = (sound: Float32Array, time: number, gain: number, labels: Labels) => {
    const start = Math.round(time * RATE);
    if (start < 0 || start >= length) return;
    for (let i = 0; i < sound.length && start + i < length; i += 1) audio[start + i] += sound[i] * gain;
    events.push({ time, labels });
  };
  const sampled = !synthDrumsOnly && chance(0.4);
  const tune = between(-5, 5);
  const withDrums = chance(0.88);
  const swing = chance(0.25) ? between(0, 0.33) : 0;
  const human = between(0, 0.008);
  const step = bar / 16;

  if (withDrums) {
    const { colour } = scene;
    let kick = sampled ? gmNote('drums/0000.json', 36, 0.4, tune) : chance(0.4) ? scene.skinKick() : scene.synthKick();
    if (sampled && chance(0.4)) kick = layer(kick, scene.synthKick(), between(0.2, 1));
    kick = colour(kick);
    const snare = colour(sampled ? gmNote('drums/0000.json', pick([38, 38, 40, 40, 39, 37]), 0.6, between(-4, 5)) : chance(0.3) ? scene.synthClap() : scene.synthSnare());
    const closed = colour(sampled ? gmNote('drums/0000.json', pick([42, 42, 42, 44, 51, 59, 54, 70, 82]), 0.5, between(-3, 4)) : scene.synthHat(log(0.012, 0.09)));
    const open = colour(sampled ? gmNote('drums/0000.json', 46, 0.5, between(-3, 4)) : scene.synthHat(log(0.1, 0.3)));
    const kickGain = log(0.55, 1.1);
    const snareGain = log(0.35, 1);
    const hatGain = log(0.06, 0.45);
    const density = { kick: between(0.05, 0.3), snare: between(0.02, 0.12), hat: between(0.1, 0.9) };
    const four = chance(0.35);
    const pattern = Array.from({ length: 16 }, (_, i) => ({
      kick: four ? i % 4 === 0 || chance(0.04) : i === 0 || chance(i % 2 ? density.kick * 0.5 : density.kick),
      snare: i % 8 === 4 || chance(density.snare),
      hat: chance(i % 2 ? density.hat * 0.45 : density.hat),
    }));
    const parts = { kick: chance(0.92), snare: chance(0.85), hat: chance(0.85) };
    for (let n = 0, time = between(0, 0.5); time < seconds; n += 1, time += step) {
      const at = () => time + (n % 2 ? swing * step : 0) + human * noise();
      const slot = pattern[n % 16];
      const ghost = (p: number) => (chance(p) ? between(0.3, 0.6) : between(0.75, 1.1));
      if (parts.kick && slot.kick) add(kick, at(), kickGain * ghost(0.08), KICK);
      if (parts.snare && slot.snare) add(snare, at(), snareGain * ghost(0.12), SNARE);
      if (parts.hat && slot.hat) add(chance(0.1) ? open : closed, at(), hatGain * ghost(0.2), HAT);
      if (n % 64 === 0 && sampled && chance(0.5)) add(gmNote('drums/0000.json', pick([49, 57]), 2), at(), between(0.15, 0.5), [0, -1, -1]);
      if (sampled && chance(0.015)) add(gmNote('drums/0000.json', pick([41, 43, 45, 47, 48, 50, 60, 61, 63, 64, 56, 75]), 0.6), at(), between(0.2, 0.7), [-1, -1, 0]);
    }
  }

  const root = Math.floor(between(0, 12));
  const scale = [0, 3, 5, 7, 10, 12, 15];
  if (chance(0.75)) {
    const synth = chance(0.5);
    const file = `${pick(BASSES)}.json`;
    const gain = log(0.15, 0.9);
    const attack = log(0.001, 0.02);
    const cutoff = log(120, 2500);
    const shape = between(0, 1);
    const each = pick([1, 2, 2, 4]);
    const play = between(0.35, 0.95);
    for (let time = between(0, 0.5); time < seconds; time += each * step) {
      if (!chance(play)) continue;
      const note = 28 + ((root + pick(scale)) % 17);
      const duration = each * step * between(0.4, 1.05);
      const hz = 440 * 2 ** ((note - 69) / 12);
      const filter = pass('low', cutoff, between(0.7, 2));
      const sound = synth
        ? tone(duration, (t) => filter(shape * (2 * ((hz * t) % 1) - 1) + (1 - shape) * Math.sin(2 * Math.PI * hz * t)) * Math.min(1, t / attack) * Math.min(1, (duration - t) / 0.01))
        : gmNote(file, note, duration);
      add(sound, time + human * noise(), gain * between(0.7, 1.1), TONAL);
    }
  }
  const layers = Math.floor(between(0, 3.6));
  for (let l = 0; l < layers; l += 1) {
    const file = `${pick(MELODIC)}.json`;
    const chordSize = Math.floor(between(1, 5));
    const each = pick([1, 2, 3, 4, 8, 16]);
    const gain = log(0.05, 0.45) / Math.sqrt(chordSize);
    const play = between(0.3, 1);
    const octave = pick([48, 60, 60, 72]);
    for (let time = between(0, 0.5); time < seconds; time += each * step) {
      if (!chance(play)) continue;
      const at = time + human * noise();
      for (let c = 0; c < chordSize; c += 1) {
        add(gmNote(file, octave + root + pick(scale), Math.min(2, each * step * between(0.5, 1))), at, gain, TONAL);
      }
    }
  }
  // Consonant-like noise bursts and breaths, which are no drums.
  if (chance(0.3)) {
    const gain = log(0.02, 0.2);
    for (let time = between(0, 1); time < seconds; time += log(0.15, 1.2)) {
      const band = pass('band', log(1800, 8000), between(0.6, 2));
      const duration = log(0.05, 0.2);
      add(tone(duration, (t) => band(noise()) * Math.sin((Math.PI * t) / duration)), time, gain, TONAL);
    }
  }

  const master: Filter[] = [];
  for (let i = 0; i < 3; i += 1) master.push(bell(log(60, 12_000), between(-7, 7), between(0.4, 1.2)));
  if (chance(0.4)) master.push(pass('low', log(9000, 19_000)));
  if (chance(0.3)) master.push(pass('high', log(20, 60)));
  let peak = 1e-6;
  for (let i = 0; i < length; i += 1) {
    let v = audio[i];
    for (const filter of master) v = filter(v);
    audio[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  const drive = chance(0.5) ? log(0.3, 3) : 0.1;
  const level = 10 ** (between(-34, -1) / 20);
  const hiss = 10 ** (between(-100, -62) / 20);
  for (let i = 0; i < length; i += 1) audio[i] = level * ((Math.tanh((drive * audio[i]) / peak) / Math.tanh(drive)) + hiss * noise());
  return { audio, events };
}

function layer(a: Float32Array, b: Float32Array, gain: number): Float32Array {
  const out = new Float32Array(Math.max(a.length, b.length));
  for (let i = 0; i < out.length; i += 1) out[i] = ((a[i] ?? 0) + gain * (b[i] ?? 0)) / (1 + gain);
  return out;
}
