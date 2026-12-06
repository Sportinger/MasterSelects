// Trains the drum classifier of Live Notes (src/services/livePitch/rhythm) on
// random mixes and writes drumNetWeights.ts. From the repository root:
//   npx esbuild scripts/live-drum-net/train.ts --bundle --platform=node --format=esm --outfile=/tmp/live-drum-net.mjs
//   node /tmp/live-drum-net.mjs [--mixes 1600] [--epochs 14] [--jobs 4] [--decide 0.016] [--synth-only] [--out FILE]
// Takes about ten minutes; --synth-only leaves the sampled drums out to check how
// well the result carries over to a kit it never heard.

import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DRUM_INPUTS, DrumFeatures } from '../../src/services/livePitch/rhythm/drumFeatures';
import { RHYTHM_RATE, RHYTHM_STEP, RhythmSpectrum } from '../../src/services/livePitch/rhythm/rhythmSpectrum';
import { renderTrainingMix, type Event } from './trainingAudio';

const CLASSES = 3;
const HIDDEN = [64, 24];
const IGNORE = [0.002, 0.07] as const;
/** Share of the uneventful frames that are kept. */
const KEEP = 0.22;

const option = (name: string, fallback: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
};

/** Seconds after a drum's start within which it is to be reported (two frames); the frames around that do not count. */
const decide = Number(option('decide', '0.016'));
const HIT = [decide, decide + 0.014] as const;

function labelsAt(time: number, events: readonly Event[]): { labels: number[]; eventful: boolean } {
  const labels = [0, 0, 0];
  let eventful = false;
  for (const event of events) {
    const age = time - event.time;
    if (age < IGNORE[0] || age > IGNORE[1]) continue;
    const inside = age >= HIT[0] && age <= HIT[1];
    eventful ||= inside;
    for (let c = 0; c < CLASSES; c += 1) {
      if (event.labels[c] === 1) labels[c] = inside ? 1 : labels[c] === 1 ? 1 : -1;
      else if (event.labels[c] === -1 && labels[c] === 0) labels[c] = -1;
    }
  }
  // A hat under a snare is masked: either answer is fine.
  if (labels[1] !== 0 && labels[2] !== 0) labels[2] = -1;
  return { labels, eventful };
}

function collect(from: number, to: number, synthDrumsOnly: boolean): { inputs: Float32Array; labels: Int8Array } {
  const rows: Float32Array[] = [];
  const all: number[] = [];
  for (let seed = from; seed < to; seed += 1) {
    const { audio, events } = renderTrainingMix(seed, { synthDrumsOnly });
    const spectrum = new RhythmSpectrum();
    const features = new DrumFeatures();
    for (let f = 0; (f + 1) * RHYTHM_STEP <= audio.length; f += 1) {
      features.push(spectrum.push(audio, f * RHYTHM_STEP));
      if (f < 40) continue;
      const { labels, eventful } = labelsAt(((f + 1) * RHYTHM_STEP) / RHYTHM_RATE, events);
      if (!eventful && Math.random() > KEEP) continue;
      const row = new Float32Array(DRUM_INPUTS);
      features.write(row);
      rows.push(row);
      all.push(...labels);
    }
  }
  const inputs = new Float32Array(rows.length * DRUM_INPUTS);
  rows.forEach((row, i) => inputs.set(row, i * DRUM_INPUTS));
  return { inputs, labels: Int8Array.from(all) };
}

interface Layer {
  inputs: number;
  outputs: number;
  /** Weights, then biases. */
  values: Float32Array;
  gradient: Float32Array;
  m: Float32Array;
  v: Float32Array;
  out: Float32Array;
  delta: Float32Array;
}

function createLayer(inputs: number, outputs: number): Layer {
  const size = inputs * outputs + outputs;
  const limit = Math.sqrt(6 / (inputs + outputs));
  return {
    inputs,
    outputs,
    values: Float32Array.from({ length: size }, (_, i) => (i < inputs * outputs ? (Math.random() * 2 - 1) * limit : 0)),
    gradient: new Float32Array(size),
    m: new Float32Array(size),
    v: new Float32Array(size),
    out: new Float32Array(outputs),
    delta: new Float32Array(outputs),
  };
}

function forward(layers: Layer[], input: Float32Array): Float32Array {
  let x = input;
  layers.forEach((layer, index) => {
    const { inputs, outputs, values, out } = layer;
    for (let o = 0; o < outputs; o += 1) {
      let sum = values[inputs * outputs + o];
      for (let i = 0, w = o * inputs; i < inputs; i += 1, w += 1) sum += values[w] * x[i];
      out[o] = index === layers.length - 1 ? 1 / (1 + Math.exp(-sum)) : Math.max(0, sum);
    }
    x = out;
  });
  return x;
}

function backward(layers: Layer[], input: Float32Array, labels: Int8Array, row: number): number {
  const last = layers[layers.length - 1];
  let loss = 0;
  for (let c = 0; c < CLASSES; c += 1) {
    const label = labels[row * CLASSES + c];
    last.delta[c] = label < 0 ? 0 : last.out[c] - label;
    if (label >= 0) loss -= Math.log(Math.max(1e-7, label ? last.out[c] : 1 - last.out[c]));
  }
  for (let l = layers.length - 1; l >= 0; l -= 1) {
    const { inputs, outputs, values, gradient, delta } = layers[l];
    const x = l > 0 ? layers[l - 1].out : input;
    const below = l > 0 ? layers[l - 1].delta : null;
    below?.fill(0);
    for (let o = 0; o < outputs; o += 1) {
      const d = delta[o];
      if (d === 0) continue;
      gradient[inputs * outputs + o] += d;
      for (let i = 0, w = o * inputs; i < inputs; i += 1, w += 1) {
        gradient[w] += d * x[i];
        if (below && x[i] > 0) below[i] += d * values[w];
      }
    }
  }
  return loss;
}

function train(inputs: Float32Array, labels: Int8Array, epochs: number): Layer[] {
  const sizes = [DRUM_INPUTS, ...HIDDEN, CLASSES];
  const layers = sizes.slice(1).map((outputs, i) => createLayer(sizes[i], outputs));
  const count = labels.length / CLASSES;
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  const batch = 128;
  const steps = Math.ceil(count / batch) * epochs;
  let t = 0;
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    for (let i = count - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    let loss = 0;
    for (let start = 0; start < count; start += batch) {
      const end = Math.min(count, start + batch);
      for (let i = start; i < end; i += 1) {
        const row = order[i];
        const x = inputs.subarray(row * DRUM_INPUTS, (row + 1) * DRUM_INPUTS);
        forward(layers, x);
        loss += backward(layers, x, labels, row);
      }
      t += 1;
      const rate = 0.0015 * 0.5 * (1 + Math.cos((Math.PI * t) / steps)) + 2e-5;
      const c1 = 1 - 0.9 ** t;
      const c2 = 1 - 0.999 ** t;
      for (const { values, gradient, m, v } of layers) {
        for (let i = 0; i < values.length; i += 1) {
          const g = gradient[i] / (end - start) + 2e-5 * values[i];
          gradient[i] = 0;
          m[i] = 0.9 * m[i] + 0.1 * g;
          v[i] = 0.999 * v[i] + 0.001 * g * g;
          values[i] -= (rate * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8);
        }
      }
    }
    console.log(`epoch ${epoch + 1}/${epochs}: loss ${(loss / count).toFixed(4)}`);
  }
  return layers;
}

function writeWeights(layers: Layer[], file: string): void {
  const lines = layers.map(({ inputs, outputs, values }) => {
    const scale = values.reduce((max, v) => Math.max(max, Math.abs(v)), 0) / 32767;
    const bytes = Buffer.alloc(values.length * 2);
    values.forEach((v, i) => bytes.writeInt16LE(Math.round(v / scale), i * 2));
    return `  decodeDrumNetLayer(${inputs}, ${outputs}, ${scale.toExponential(6)}, '${bytes.toString('base64')}'),`;
  });
  writeFileSync(file, `// Generated by scripts/live-drum-net/train.ts: do not edit. Trained on synthesized\n`
    + `// mixes and the FluidR3 samples (MIT) in public/instruments/gm.\n\n`
    + `import { decodeDrumNetLayer, type DrumNetLayer } from './drumNet';\n\n`
    + `export const DRUM_NET_LAYERS: readonly DrumNetLayer[] = [\n${lines.join('\n')}\n];\n`);
}

async function main(): Promise<void> {
  const synthOnly = process.argv.includes('--synth-only');
  if (process.argv[2] === 'collect') {
    const { inputs, labels } = collect(Number(process.argv[3]), Number(process.argv[4]), synthOnly);
    process.send!({ inputs, labels }, () => process.exit(0));
    return;
  }
  const mixes = Number(option('mixes', '1600'));
  const jobs = Number(option('jobs', '4'));
  const chunk = Math.ceil(mixes / jobs / 8);
  const parts: Array<{ inputs: Float32Array; labels: Int8Array }> = [];
  const starts = Array.from({ length: Math.ceil(mixes / chunk) }, (_, i) => i * chunk);
  await Promise.all(Array.from({ length: jobs }, async () => {
    for (let start = starts.shift(); start !== undefined; start = starts.shift()) {
      const args = ['collect', String(1000 + start), String(1000 + Math.min(mixes, start + chunk)), ...(synthOnly ? ['--synth-only'] : [])];
      const child = fork(fileURLToPath(import.meta.url), args, { serialization: 'advanced' });
      parts.push(await new Promise((done, fail) => {
        child.once('message', done);
        child.once('error', fail);
        child.once('exit', (code) => code && fail(new Error(`feature job ended with ${code}`)));
      }));
    }
  }));
  const inputs = new Float32Array(parts.reduce((sum, part) => sum + part.inputs.length, 0));
  const labels = new Int8Array(inputs.length / DRUM_INPUTS * CLASSES);
  let row = 0;
  for (const part of parts) {
    inputs.set(part.inputs, row * DRUM_INPUTS);
    labels.set(part.labels, row * CLASSES);
    row += part.labels.length / CLASSES;
  }
  console.log(`${row} frames from ${mixes} mixes`);
  writeWeights(train(inputs, labels, Number(option('epochs', '14'))), option('out', 'src/services/livePitch/rhythm/drumNetWeights.ts'));
}

void main();
