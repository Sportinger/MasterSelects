// Runtime owner of the Live Notes analyses: per analysis one source stream,
// one capture worklet node (in a shared low-latency AudioContext), one
// analysis worker, a beat worker while a beat output is on, and one virtual MIDI device. Settings live in
// livePitchStore; runtime handles stay here (never in a store).

import beatModelUrl from './model/beat-this-live.onnx?url';
import voicesModelUrl from './model/swift-f0.onnx?url';
import modelUrl from './model/jit-mpe-s1.onnx?url';
import { Logger } from '../logger';
import { useMIDIStore } from '../../stores/midiStore';
import { didSavingLivePitchSettingsFail, useLivePitchStore, IDLE_LIVE_PITCH_STATUS } from '../../stores/livePitchStore';
import { useTimelineStore } from '../../stores/timeline';
import { dispatchMIDIInputMessage } from '../midi/midiInputDispatcher';
import { createLiveCaptureNode, type LiveCaptureNode } from './capture/liveCaptureWorklet';
import { JIT_MPE_FRAME_MS, resolveDeadlineHead } from './jitMpeCalibration';
import { LiveNotesMidiDevice, type LiveNotesLearnControl } from './liveNotesMidiDevice';
import { openLivePitchSource, type LivePitchSourceHandle } from './livePitchSources';
import { LiveParts } from './parts/liveParts';
import { needsBeatModel, needsVoices } from './livePitchTypes';
import type { LiveSplitMode, LiveVoicesFrame, LiveVoicesWorkerMessage, LiveVoicesWorkerRequest } from './voices/liveVoicesTypes';
import type { LiveRhythmFrame } from './rhythm/liveRhythmAnalyzer';
import type {
  LiveBeatWorkerMessage,
  LiveBeatWorkerRequest,
  LivePitchAnalysisSettings,
  LivePitchFrameResult,
  LivePitchWorkerMessage,
  LivePitchWorkerRequest,
} from './livePitchTypes';
import { t, msg } from '../../i18n';

const log = Logger.create('LivePitch');
/** Frames kept for the piano roll (5 s). */
export const LIVE_PITCH_ROLL_FRAMES = 250;
/** Store updates every n-th frame (12.5 Hz) keep React work small. */
const STATUS_EVERY_FRAMES = 4;

export interface LivePitchRoll {
  /** [frames * 88] velocity of held notes (0 = off), oldest first after `head`. */
  velocities: Uint8Array;
  onsets: Uint8Array;
  head: number;
  version: number;
}

/** What the card's rhythm strip draws. */
export interface LiveRhythmView {
  /** Last bar of kick, snare, hat: 3 x 16 strengths 0..255. */
  grid: Uint8Array;
  /** Column playing now, -1 without a beat. */
  step: number;
  version: number;
}

interface LivePitchSession {
  id: string;
  generation: number;
  source: LivePitchSourceHandle | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  capture: LiveCaptureNode | null;
  worker: Worker | null;
  beatWorker: Worker | null;
  voicesWorker: Worker | null;
  voicesSplit: LiveSplitMode;
  voices: LiveVoicesFrame | null;
  device: LiveNotesMidiDevice;
  parts: LiveParts;
  roll: LivePitchRoll;
  rhythm: LiveRhythmView;
  bpm: number;
  beatConfidence: number;
  computeSum: number;
  computeCount: number;
  frames: number;
  onsets: number;
  pendingOnset: boolean;
}

function settingsOf(id: string): LivePitchAnalysisSettings | undefined {
  return useLivePitchStore.getState().analyses.find((analysis) => analysis.id === id);
}

function setStatus(id: string, patch: Parameters<ReturnType<typeof useLivePitchStore.getState>['setRuntime']>[1]): void {
  useLivePitchStore.getState().setRuntime(id, patch);
}

export class LivePitchManager {
  private context: AudioContext | null = null;
  private readonly sessions = new Map<string, LivePitchSession>();
  private generation = 0;
  private unsubscribe: (() => void) | null = null;

  /** Mirror the analyses as virtual MIDI devices and keep running sessions in sync with edits. */
  init(): void {
    if (this.unsubscribe) return;
    const sync = (analyses: LivePitchAnalysisSettings[]) => {
      useMIDIStore.getState().setVirtualDevices(analyses.map((analysis) => ({
        id: analysis.id,
        name: analysis.label,
        manufacturer: `MasterSelects Live Notes, MIDI ch ${analysis.midiChannel}`,
        virtual: true,
      })));
      for (const analysis of analyses) this.applySettings(analysis);
      for (const id of [...this.sessions.keys()]) {
        if (!analyses.some((analysis) => analysis.id === id)) this.stop(id);
      }
    };
    sync(useLivePitchStore.getState().analyses);
    this.unsubscribe = useLivePitchStore.subscribe((state) => state.analyses, sync);
  }

  dispose(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    for (const id of [...this.sessions.keys()]) this.stop(id);
    void this.context?.close();
    this.context = null;
  }

  isRunning(id: string): boolean {
    return this.sessions.has(id);
  }

  getRoll(id: string): LivePitchRoll | null {
    return this.sessions.get(id)?.roll ?? null;
  }

  getRhythm(id: string): LiveRhythmView | null {
    return this.sessions.get(id)?.rhythm ?? null;
  }

  heldNotes(id: string): number[] {
    return this.sessions.get(id)?.device.heldNotes() ?? [];
  }

  /** Send one control of the analysis's virtual device on purpose (for MIDI learn). */
  sendLearn(id: string, control: LiveNotesLearnControl): boolean {
    const session = this.sessions.get(id);
    const settings = settingsOf(id);
    const device = session?.device ?? (settings ? this.createDevice(settings) : null);
    if (!device) return false;
    device.sendLearn(control);
    return true;
  }

  /** Records the next notes as a new part until finishTeaching. */
  startTeaching(id: string): void {
    const session = this.sessions.get(id);
    if (!session) return;
    session.parts.startTeaching();
    setStatus(id, { teaching: session.parts.teaching, teachingNote: null });
  }

  finishTeaching(id: string): void {
    const session = this.sessions.get(id);
    if (session) this.saveTaughtPart(session);
  }

  cancelTeaching(id: string): void {
    this.sessions.get(id)?.parts.cancelTeaching();
    setStatus(id, { teaching: null });
  }

  private saveTaughtPart({ id, parts }: LivePitchSession): void {
    const result = parts.finishTeaching();
    if (!result || !settingsOf(id)) return;
    let note: string | null = null;
    if ('problem' in result) {
      note = result.problem;
    } else {
      const part = useLivePitchStore.getState().addTaughtPart(id, result.draft);
      if (!part) note = t('Not saved: all eight parts are taken. Delete one first.');
      else if (didSavingLivePitchSettingsFail()) note = t('{name} works now but is gone after a reload: the browser storage is full.', { name: part.name });
      else if (result.similar) note = t('{name} is much like {other}: they may not be told apart.', { name: part.name, other: result.similar });
    }
    setStatus(id, { teaching: null, teachingNote: note });
  }

  private createDevice(settings: LivePitchAnalysisSettings): LiveNotesMidiDevice {
    return new LiveNotesMidiDevice({
      channel: settings.midiChannel,
      outputs: settings.outputs,
      send: (data) => dispatchMIDIInputMessage(data),
      isLearning: () => useMIDIStore.getState().learnTarget !== null,
    });
  }

  private ensureContext(): AudioContext {
    if (!this.context || this.context.state === 'closed') {
      this.context = new AudioContext({ latencyHint: 'interactive' });
    }
    if (this.context.state === 'suspended') void this.context.resume();
    return this.context;
  }

  async start(id: string): Promise<void> {
    const settings = settingsOf(id);
    if (!settings) throw new Error(`Unknown Live Notes analysis ${id}`);
    if (this.sessions.has(id)) return;
    // Created synchronously inside the user's click, so the context may start.
    const context = this.ensureContext();
    const generation = ++this.generation;
    const session: LivePitchSession = {
      id,
      generation,
      source: null,
      sourceNode: null,
      capture: null,
      worker: null,
      beatWorker: null,
      voicesWorker: null,
      voicesSplit: 'off',
      voices: null,
      device: this.createDevice(settings),
      parts: new LiveParts(),
      roll: {
        velocities: new Uint8Array(LIVE_PITCH_ROLL_FRAMES * 88),
        onsets: new Uint8Array(LIVE_PITCH_ROLL_FRAMES),
        head: 0,
        version: 0,
      },
      rhythm: { grid: new Uint8Array(48), step: -1, version: 0 },
      bpm: 0,
      beatConfidence: 0,
      computeSum: 0,
      computeCount: 0,
      frames: 0,
      onsets: 0,
      pendingOnset: false,
    };
    session.parts.setParts(settings.taughtParts);
    this.sessions.set(id, session);
    setStatus(id, { ...IDLE_LIVE_PITCH_STATUS, state: 'starting', deadlineMs: resolveDeadlineHead(settings.deadlineMs).deadlineMs });
    const alive = () => this.sessions.get(id)?.generation === generation;
    try {
      const trackName = useTimelineStore.getState().tracks.find((track) => track.id === settings.trackId)?.name;
      const source = await openLivePitchSource(settings, trackName);
      if (!alive()) {
        source.release();
        return;
      }
      session.source = source;
      source.stream.getAudioTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          if (!alive()) return;
          this.stop(id);
          setStatus(id, { state: 'error', error: msg('The source ended (sharing stopped or device removed).') });
        });
      });

      const worker = new Worker(new URL('./livePitch.worker.ts', import.meta.url), { type: 'module', name: `live-notes-${id}` });
      session.worker = worker;
      worker.onmessage = (event: MessageEvent<LivePitchWorkerMessage>) => {
        if (alive()) this.handleWorkerMessage(session, event.data);
      };
      worker.onerror = (event) => {
        if (!alive()) return;
        setStatus(id, { state: 'error', error: event.message || msg('Analysis worker failed.') });
      };
      const channel = new MessageChannel();
      this.post(worker, { type: 'init', modelUrl: new URL(modelUrl, globalThis.location?.href).href });
      this.post(worker, { type: 'configure', deadlineMs: settings.deadlineMs, sensitivity: settings.sensitivity });
      worker.postMessage({ type: 'attach', port: channel.port2 } satisfies LivePitchWorkerRequest, [channel.port2]);

      this.syncBeatWorker(session, settingsOf(id) ?? settings);
      this.syncVoicesWorker(session, settingsOf(id) ?? settings);

      session.sourceNode = context.createMediaStreamSource(source.stream);
      session.capture = await createLiveCaptureNode(context, settings.channel, channel.port1);
      if (!alive()) return;
      session.sourceNode.connect(session.capture.node);
      setStatus(id, {
        sourceLabel: source.label,
        channels: source.channelCount,
        inputRate: context.sampleRate,
      });
      log.info('Live Notes analysis started', { id, source: settings.source, label: source.label });
    } catch (error) {
      if (!alive()) return;
      this.stop(id);
      const message = error instanceof Error ? error.message : String(error);
      setStatus(id, { state: 'error', error: message });
      log.warn('Live Notes analysis failed to start', { id, message });
      throw error;
    }
  }

  stop(id: string): void {
    const session = this.sessions.get(id);
    if (!session) return;
    this.sessions.delete(id);
    // What was played so far is not lost when the source stops.
    this.saveTaughtPart(session);
    session.device.releaseAll();
    session.capture?.dispose();
    try {
      session.sourceNode?.disconnect();
    } catch {
      // Already disconnected.
    }
    session.source?.release();
    this.stopBeatWorker(session);
    this.stopVoicesWorker(session);
    if (session.worker) {
      this.post(session.worker, { type: 'dispose' });
      const worker = session.worker;
      globalThis.setTimeout(() => worker.terminate(), 500);
    }
    if (settingsOf(id)) setStatus(id, { state: 'stopped', notes: [], levelDb: -180, peakDb: -180, bpm: 0, beatConfidence: 0, voices: null, taught: [], teaching: null });
  }

  /** The beat model costs about a tenth of a CPU core: it runs only while an output needs it. */
  private syncBeatWorker(session: LivePitchSession, settings: LivePitchAnalysisSettings): void {
    const needed = needsBeatModel(settings.outputs);
    if (!session.worker || needed === (session.beatWorker !== null)) return;
    if (!needed) {
      this.stopBeatWorker(session);
      this.post(session.worker, { type: 'attachBeat', port: null });
      return;
    }
    const worker = new Worker(new URL('./liveBeat.worker.ts', import.meta.url), { type: 'module', name: `live-beat-${session.id}` });
    session.beatWorker = worker;
    const report = (message: string) => {
      if (session.beatWorker !== worker) return;
      setStatus(session.id, { error: message });
      log.warn('Live Notes beat worker reported an error', { id: session.id, message });
    };
    worker.onmessage = (event: MessageEvent<LiveBeatWorkerMessage>) => report(event.data.message);
    worker.onerror = (event) => report(event.message || msg('Beat worker failed.'));
    const { port1, port2 } = new MessageChannel();
    const url = new URL(beatModelUrl, globalThis.location?.href).href;
    worker.postMessage({ type: 'init', modelUrl: url, port: port2 } satisfies LiveBeatWorkerRequest, [port2]);
    session.worker.postMessage({ type: 'attachBeat', port: port1 } satisfies LivePitchWorkerRequest, [port1]);
  }

  private stopBeatWorker(session: LivePitchSession): void {
    const worker = session.beatWorker;
    if (!worker) return;
    session.beatWorker = null;
    worker.postMessage({ type: 'dispose' } satisfies LiveBeatWorkerRequest);
    globalThis.setTimeout(() => worker.terminate(), 500);
  }

  /** Bass and melody run in their own worker; it also talks to the live stems server. */
  private syncVoicesWorker(session: LivePitchSession, settings: LivePitchAnalysisSettings): void {
    if (!session.worker) return;
    if (!needsVoices(settings.outputs)) {
      if (!session.voicesWorker) return;
      this.stopVoicesWorker(session);
      this.post(session.worker, { type: 'attachVoices', port: null });
      setStatus(session.id, { voices: null });
      return;
    }
    if (!session.voicesWorker) {
      const worker = new Worker(new URL('./liveVoices.worker.ts', import.meta.url), { type: 'module', name: `live-voices-${session.id}` });
      session.voicesWorker = worker;
      const report = (message: string) => {
        if (session.voicesWorker !== worker) return;
        setStatus(session.id, { error: message });
        log.warn('Live Notes voices worker reported an error', { id: session.id, message });
      };
      worker.onmessage = ({ data }: MessageEvent<LiveVoicesWorkerMessage>) => {
        if (data.type === 'error') report(data.message);
        else if (session.voicesWorker === worker) {
          session.voices = data.frame;
          session.device.handleVoices(data.frame);
        }
      };
      worker.onerror = (event) => report(event.message || msg('Bass and melody worker failed.'));
      const { port1, port2 } = new MessageChannel();
      const url = new URL(voicesModelUrl, globalThis.location?.href).href;
      worker.postMessage({ type: 'init', modelUrl: url, port: port2 } satisfies LiveVoicesWorkerRequest, [port2]);
      session.worker.postMessage({ type: 'attachVoices', port: port1 } satisfies LivePitchWorkerRequest, [port1]);
    }
    if (settings.split === session.voicesSplit) return;
    session.voicesSplit = settings.split;
    session.voicesWorker.postMessage({ type: 'configure', split: settings.split } satisfies LiveVoicesWorkerRequest);
  }

  private stopVoicesWorker(session: LivePitchSession): void {
    const worker = session.voicesWorker;
    if (!worker) return;
    session.voicesWorker = null;
    session.voicesSplit = 'off';
    session.voices = null;
    worker.postMessage({ type: 'dispose' } satisfies LiveVoicesWorkerRequest);
    globalThis.setTimeout(() => worker.terminate(), 500);
  }

  /** Push changed settings into a running session (channel, deadline, MIDI, outputs). */
  private applySettings(settings: LivePitchAnalysisSettings): void {
    const session = this.sessions.get(settings.id);
    if (!session) return;
    session.device.setChannel(settings.midiChannel);
    session.device.setOutputs(settings.outputs);
    session.parts.setParts(settings.taughtParts);
    session.capture?.setChannel(settings.channel);
    this.syncBeatWorker(session, settings);
    this.syncVoicesWorker(session, settings);
    if (session.worker) {
      this.post(session.worker, { type: 'configure', deadlineMs: settings.deadlineMs, sensitivity: settings.sensitivity });
    }
  }

  private post(worker: Worker, message: LivePitchWorkerRequest): void {
    worker.postMessage(message);
  }

  private handleWorkerMessage(session: LivePitchSession, message: LivePitchWorkerMessage): void {
    const { id } = session;
    switch (message.type) {
      case 'ready':
        setStatus(id, { state: 'running', error: null, backend: message.backend });
        break;
      case 'format':
        setStatus(id, { channels: message.channels, inputRate: message.inputRate });
        break;
      case 'rhythm':
        this.handleRhythm(session, message.rhythm);
        break;
      case 'onset':
        session.device.handleOnset(message.onset);
        session.onsets += 1;
        session.pendingOnset = true;
        break;
      case 'error':
        setStatus(id, { error: message.message });
        log.warn('Live Notes worker reported an error', { id, message: message.message });
        break;
      case 'frame':
        this.handleFrame(session, message.result);
        break;
    }
  }

  private handleRhythm(session: LivePitchSession, frame: LiveRhythmFrame): void {
    session.device.handleRhythm(frame);
    session.bpm = frame.bpm;
    session.beatConfidence = frame.confidence;
    if (!frame.grid) return;
    session.rhythm.grid = frame.grid;
    session.rhythm.step = frame.step;
    session.rhythm.version += 1;
  }

  private handleParts({ id, parts, device }: LivePitchSession, result: LivePitchFrameResult): void {
    const states = parts.push(result);
    const taught = settingsOf(id)?.taughtParts;
    if (states && taught) {
      device.handleTaught(taught.map(({ id: partId, slot }) => {
        const state = states.find((candidate) => candidate.id === partId);
        return { slot, playing: state?.playing ?? false, position: state?.position ?? 0 };
      }));
    }
    if (parts.full) this.finishTeaching(id);
  }

  private handleFrame(session: LivePitchSession, result: LivePitchFrameResult): void {
    session.device.handleFrame(result);
    this.handleParts(session, result);
    if (result.frame < 0) return;
    const { roll } = session;
    const row = roll.head;
    roll.velocities.fill(0, row * 88, row * 88 + 88);
    for (const note of result.notes) roll.velocities[row * 88 + note.note - 21] = Math.max(1, note.velocity);
    roll.onsets[row] = session.pendingOnset ? 1 : 0;
    session.pendingOnset = false;
    roll.head = (row + 1) % LIVE_PITCH_ROLL_FRAMES;
    roll.version += 1;
    session.frames += 1;
    session.computeSum += result.computeMs;
    session.computeCount += 1;
    if (session.frames % STATUS_EVERY_FRAMES !== 0) return;
    const computeMs = session.computeSum / Math.max(1, session.computeCount);
    session.computeSum = 0;
    session.computeCount = 0;
    const baseLatencyMs = (this.context?.baseLatency ?? 0) * 1000;
    setStatus(session.id, {
      levelDb: result.levelDb,
      peakDb: result.peakDb,
      notes: result.notes.map((note) => note.note),
      lowest: result.summary.lowest,
      highest: result.summary.highest,
      dominantPitchClass: result.summary.dominantPitchClass,
      bpm: session.bpm,
      beatConfidence: session.beatConfidence,
      voices: session.voices,
      taught: session.parts.states(),
      teaching: session.parts.teaching,
      computeMs,
      deadlineMs: result.deadlineMs,
      // Head delay + one hop of buffering + compute + the context's input buffering.
      latencyMs: result.delayFrames * JIT_MPE_FRAME_MS + JIT_MPE_FRAME_MS + computeMs + baseLatencyMs,
      frames: session.frames,
      onsets: session.onsets,
    });
  }
}

const hotData = import.meta.hot?.data as { livePitchManager?: LivePitchManager } | undefined;
export const livePitchManager: LivePitchManager = hotData?.livePitchManager ?? new LivePitchManager();

if (import.meta.hot) {
  import.meta.hot.dispose((data: { livePitchManager?: LivePitchManager }) => {
    data.livePitchManager = livePitchManager;
  });
}
