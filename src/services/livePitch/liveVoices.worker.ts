/// <reference lib="webworker" />
// Bass and melody of one Live Notes analysis. Takes the analysis worker's blocks
// over a MessagePort. Without splitting both voices are read from the sound
// itself (one clean input per instrument works best); with splitting the local
// stems server separates it first.

import * as ort from 'onnxruntime-web/wasm';
import { StemsClient, type StemsStep } from './voices/stemsClient';
import { AutoLevel, VoiceTracker } from './voices/voiceTracker';
import { VOICE_WINDOW, VoicePitchDetector, type Voice } from './voices/voicePitch';
import { LIVE_PARTS, type LivePart, type LiveVoice, type LiveVoicesWorkerMessage, type LiveVoicesWorkerRequest } from './voices/liveVoicesTypes';

ort.env.wasm.proxy = false;
ort.env.wasm.numThreads = 1;

const scope = self as unknown as DedicatedWorkerGlobalScope;
/** Without splitting: one reading per 20 ms hop. */
const READ_EVERY = 882;

let port: MessagePort | null = null;
let session: ort.InferenceSession | null = null;
let detector: VoicePitchDetector | null = null;
let busy = false;
let fresh = 0;
let pending: (() => Promise<void>) | null = null;
const ring = new Float32Array(VOICE_WINDOW);
const trackers = { bass: new VoiceTracker(), melody: new VoiceTracker() };
const levels = { bass: new AutoLevel(), melody: new AutoLevel() };
const partLevels = Object.fromEntries(LIVE_PARTS.map((part) => [part, new AutoLevel()])) as Record<LivePart, AutoLevel>;
let lastRead = 0;

const post = (message: LiveVoicesWorkerMessage) => scope.postMessage(message);
const fail = (error: unknown) => post({ type: 'error', message: `Bass and melody: ${error instanceof Error ? error.message : String(error)}` });
const stems = new StemsClient((step) => schedule(() => read(step.bass, step.melody, step)), (message) => post({ type: 'error', message }));

async function readVoice(voice: Voice, window: Float32Array, seconds: number): Promise<LiveVoice> {
  const reading = await detector!.detect(voice, window);
  const note = trackers[voice].push(reading.pitch);
  const level = levels[voice].push(reading.rms, seconds);
  return { note, strength: note === null ? 0 : level };
}

async function read(bassWindow: Float32Array, melodyWindow: Float32Array, step: StemsStep | null): Promise<void> {
  const now = performance.now();
  const seconds = Math.min(0.2, (now - lastRead) / 1000);
  lastRead = now;
  const bass = await readVoice('bass', bassWindow, seconds);
  const melody = await readVoice('melody', melodyWindow, seconds);
  const parts = step && Object.fromEntries(LIVE_PARTS.map((part) => [part, partLevels[part].push(step.rms[part], seconds)])) as Record<LivePart, number> | null;
  post({ type: 'voices', frame: { bass, melody, parts, instruments: step ? stems.instruments : null, split: stems.state, passMs: step?.passMs ?? 0 } });
}

/** One reading at a time; when readings pile up only the newest is kept. */
function schedule(task: () => Promise<void>): void {
  if (!detector) return;
  pending = task;
  if (!busy) void drain();
}

async function drain(): Promise<void> {
  busy = true;
  try {
    while (pending) {
      const task = pending;
      pending = null;
      await task();
    }
  } catch (error) {
    fail(error);
  } finally {
    busy = false;
  }
}

function takeBlock(samples: Float32Array): void {
  stems.send(samples);
  ring.copyWithin(0, samples.length);
  ring.set(samples, ring.length - samples.length);
  fresh += samples.length;
  if (fresh < READ_EVERY) return;
  fresh = 0;
  if (stems.state === 'on') return;
  const window = ring.slice();
  schedule(() => read(window, window, null));
}

async function init(modelUrl: string): Promise<void> {
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`model download failed: HTTP ${response.status}`);
  session = await ort.InferenceSession.create(await response.arrayBuffer(), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  detector = new VoicePitchDetector(ort, session);
}

scope.onmessage = ({ data }: MessageEvent<LiveVoicesWorkerRequest>) => {
  if (data.type === 'init') {
    port = data.port;
    port.onmessage = ({ data: samples }: MessageEvent<Float32Array>) => takeBlock(samples);
    init(data.modelUrl).catch(fail);
  } else if (data.type === 'configure') {
    stems.setMode(data.split);
  } else {
    stems.setMode('off');
    port?.close();
    pending = null;
    detector = null;
    void session?.release();
    scope.close();
  }
};

