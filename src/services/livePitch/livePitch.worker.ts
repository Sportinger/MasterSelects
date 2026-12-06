/// <reference lib="webworker" />
// Live Notes analysis worker: one per analysis. Receives hops from the
// capture worklet over a transferred MessagePort, runs LivePitchEngine with
// JIT-MPE on ONNX Runtime's single-threaded WASM backend and posts one frame
// result per hop (and every onset at once) to the main thread. Blocks arrive as
// thirds of a hop: the rhythm analysis takes each at once, before the notes, so a
// drum hit waits neither for the hop nor for the note network.

import * as ort from 'onnxruntime-web/wasm';
import { JitMpeOrtRunner } from './jitMpeOrtRunner';
import { JIT_MPE_HOP } from './dsp/jitMpeFrontend';
import { LivePitchEngine } from './livePitchEngine';
import { LiveRhythmAnalyzer } from './rhythm/liveRhythmAnalyzer';
import { RHYTHM_STEP } from './rhythm/rhythmSpectrum';
import type {
  LiveBeatPortMessage,
  LivePitchCaptureMessage,
  LivePitchWorkerMessage,
  LivePitchWorkerRequest,
} from './livePitchTypes';

ort.env.wasm.proxy = false;
ort.env.wasm.numThreads = 1;

const scope = self as unknown as DedicatedWorkerGlobalScope;
/** Hops kept when the analysis falls behind; older ones are dropped with a state reset. */
const MAX_BACKLOG = 25;

let engine: LivePitchEngine | null = null;
let runner: JitMpeOrtRunner | null = null;
let capturePort: MessagePort | null = null;
let settings = { deadlineMs: 50, sensitivity: 0 };
const queue: Float32Array[] = [];
let draining = false;
const rhythm = new LiveRhythmAnalyzer();
let beatPort: MessagePort | null = null;
let voicesPort: MessagePort | null = null;
let hop = new Float32Array(JIT_MPE_HOP);
let hopFill = 0;

function post(message: LivePitchWorkerMessage): void {
  scope.postMessage(message);
}

/** Note-Offs of a reset as a frame without audio, so held notes end on the MIDI side too. */
function postRelease(): void {
  if (!engine) return;
  const events = engine.reset();
  if (!events.length) return;
  post({
    type: 'frame',
    result: {
      frame: -1, publishedRow: -1, deadlineMs: engine.deadline.deadlineMs, delayFrames: 0, events, notes: [],
      summary: { count: 0, lowest: null, highest: null, chroma: new Array(12).fill(0), dominantPitchClass: null },
      silent: true, levelDb: -180, peakDb: -180, computeMs: 0, backlog: 0,
    },
  });
}

function fail(error: unknown): void {
  post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
}

async function init(modelUrl: string): Promise<void> {
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`JIT-MPE model download failed: HTTP ${response.status}`);
  const session = await ort.InferenceSession.create(await response.arrayBuffer(), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  runner = new JitMpeOrtRunner(ort, session);
  engine = new LivePitchEngine(runner, settings);
  post({ type: 'ready', backend: 'onnxruntime-web wasm, 1 thread' });
  void drain();
}

async function drain(): Promise<void> {
  if (draining || !engine) return;
  draining = true;
  try {
    while (queue.length && engine) {
      if (queue.length > MAX_BACKLOG) {
        queue.splice(0, queue.length - 1);
        postRelease();
        post({ type: 'error', message: 'Analysis fell behind; its state was reset.' });
      }
      const hop = queue.shift()!;
      const result = await engine.pushHop(hop, queue.length);
      post({ type: 'frame', result });
    }
  } catch (error) {
    fail(error);
  } finally {
    draining = false;
  }
}

function takeBlock(samples: Float32Array): void {
  for (let offset = 0; offset + RHYTHM_STEP <= samples.length; offset += RHYTHM_STEP) {
    const frame = rhythm.push(samples, offset);
    if (voicesPort) {
      const block = samples.slice(offset, offset + RHYTHM_STEP);
      voicesPort.postMessage(block, [block.buffer]);
    }
    hop.set(samples.subarray(offset, offset + RHYTHM_STEP), hopFill);
    hopFill += RHYTHM_STEP;
    const full = hopFill === JIT_MPE_HOP;
    if (full || frame.urgent || frame.grid) post({ type: 'rhythm', rhythm: frame });
    if (!full) continue;
    if (beatPort) {
      const copy = hop.slice();
      beatPort.postMessage({ type: 'hop', samples: copy, stepCount: rhythm.stepCount } satisfies LiveBeatPortMessage, [copy.buffer]);
    }
    queue.push(hop);
    hop = new Float32Array(JIT_MPE_HOP);
    hopFill = 0;
  }
  void drain();
}

function attachBeat(port: MessagePort | null): void {
  beatPort?.close();
  beatPort = port;
  rhythm.resetBeat();
  if (!port) return;
  port.onmessage = ({ data }: MessageEvent<LiveBeatPortMessage>) => {
    if (data.type === 'beat') rhythm.pushBeatFrames(data.frames, data.stepCount);
  };
}

function attach(port: MessagePort): void {
  capturePort?.close();
  capturePort = port;
  port.onmessage = (event: MessageEvent<LivePitchCaptureMessage>) => {
    const data = event.data;
    if (data.type === 'block') {
      takeBlock(data.samples);
    } else if (data.type === 'onset') {
      post({ type: 'onset', onset: { strengthDb: data.strengthDb, levelDb: data.levelDb } });
    } else if (data.type === 'format') {
      post({ type: 'format', inputRate: data.inputRate, channels: data.channels });
    }
  };
}

scope.onmessage = (event: MessageEvent<LivePitchWorkerRequest>) => {
  const data = event.data;
  switch (data.type) {
    case 'init':
      init(data.modelUrl).catch(fail);
      break;
    case 'attach':
      attach(data.port);
      break;
    case 'attachBeat':
      attachBeat(data.port);
      break;
    case 'attachVoices':
      voicesPort?.close();
      voicesPort = data.port;
      break;
    case 'configure':
      settings = { deadlineMs: data.deadlineMs, sensitivity: data.sensitivity };
      engine?.configure(settings);
      break;
    case 'reset':
      queue.length = 0;
      hopFill = 0;
      rhythm.reset();
      postRelease();
      break;
    case 'dispose':
      capturePort?.close();
      capturePort = null;
      beatPort?.close();
      beatPort = null;
      voicesPort?.close();
      voicesPort = null;
      queue.length = 0;
      void runner?.dispose();
      runner = null;
      engine = null;
      scope.close();
      break;
  }
};
