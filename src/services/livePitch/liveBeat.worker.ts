/// <reference lib="webworker" />
// Beat model of one Live Notes analysis, apart from the note and drum worker so
// that its 80 ms steps never hold up a hit. Takes 882-sample hops from that
// worker over a MessagePort and answers with beat and downbeat probabilities.

import * as ort from 'onnxruntime-web/wasm';
import { BeatThisLiveRunner } from './beatThisLiveRunner';
import { LiveBeatEngine } from './liveBeatEngine';
import type { BeatModelFrame } from './rhythm/liveRhythmAnalyzer';
import type { LiveBeatPortMessage, LiveBeatWorkerMessage, LiveBeatWorkerRequest } from './livePitchTypes';

ort.env.wasm.proxy = false;
ort.env.wasm.numThreads = 1;

const scope = self as unknown as DedicatedWorkerGlobalScope;
let port: MessagePort | null = null;
let runner: BeatThisLiveRunner | null = null;
let engine: LiveBeatEngine | null = null;
const queue: Array<{ samples: Float32Array; stepCount: number }> = [];
let draining = false;
/** Hops kept when the model falls behind (1 s); while it loads, older hops are dropped the same way. */
const MAX_BACKLOG = 50;

function post(message: LiveBeatWorkerMessage): void {
  scope.postMessage(message);
}

function answer(frames: BeatModelFrame[], stepCount: number): void {
  port?.postMessage({ type: 'beat', frames, stepCount } satisfies LiveBeatPortMessage);
}

function fail(error: unknown): void {
  post({ type: 'error', message: `Beat tracking: ${error instanceof Error ? error.message : String(error)}` });
}

async function drain(): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    while (queue.length) {
      if (queue.length > MAX_BACKLOG) {
        // Answer dropped hops with "no beat", so the clock stays in step with the sound.
        const dropped = queue.splice(0, queue.length - 1);
        engine?.reset();
        answer(dropped.map(() => ({ beat: 0, downbeat: 0, silent: false })), dropped[dropped.length - 1].stepCount);
      }
      if (!engine) break;
      const { samples, stepCount } = queue.shift()!;
      const frames = await engine.pushHop(samples);
      if (frames.length) answer(frames, stepCount);
    }
  } catch (error) {
    fail(error);
  } finally {
    draining = false;
  }
}

async function init(modelUrl: string): Promise<void> {
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`model download failed: HTTP ${response.status}`);
  const session = await ort.InferenceSession.create(await response.arrayBuffer(), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  runner = new BeatThisLiveRunner(ort, session);
  engine = new LiveBeatEngine(runner);
  void drain();
}

scope.onmessage = (event: MessageEvent<LiveBeatWorkerRequest>) => {
  const data = event.data;
  if (data.type === 'init') {
    port = data.port;
    port.onmessage = ({ data: message }: MessageEvent<LiveBeatPortMessage>) => {
      if (message.type !== 'hop') return;
      queue.push(message);
      void drain();
    };
    init(data.modelUrl).catch(fail);
  } else {
    port?.close();
    port = null;
    queue.length = 0;
    engine = null;
    void runner?.dispose();
    scope.close();
  }
};
