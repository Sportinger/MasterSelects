// Live Notes tool handlers (see definitions/livePitch.ts).

import { IDLE_LIVE_PITCH_STATUS, useLivePitchStore } from '../../../stores/livePitchStore';
import { LIVE_NOTES_CC } from '../../livePitch/liveNotesMidiDevice';
import type {
  LivePitchAnalysisSettings,
  LivePitchOutputs,
  LivePitchSourceKind,
} from '../../livePitch/livePitchTypes';
import type { ToolResult } from '../types';

const SOURCES: readonly LivePitchSourceKind[] = ['input', 'tab', 'track', 'master'];
const OUTPUT_KEYS: ReadonlyArray<keyof LivePitchOutputs> = [
  'notes', 'level', 'onset', 'count', 'range', 'pitchClass', 'chroma', 'drums', 'bands', 'beat', 'tempo', 'pattern', 'voices', 'parts', 'instruments', 'taught',
];

async function manager() {
  const { livePitchManager } = await import('../../livePitch/livePitchManager');
  livePitchManager.init();
  return livePitchManager;
}

function describe(analysis: LivePitchAnalysisSettings) {
  const status = useLivePitchStore.getState().runtime[analysis.id] ?? IDLE_LIVE_PITCH_STATUS;
  return {
    ...analysis,
    taughtParts: analysis.taughtParts.map(({ id, name, slot, seconds }) => ({
      name,
      seconds,
      playingCC: LIVE_NOTES_CC.taughtPlayingBase + slot,
      positionCC: LIVE_NOTES_CC.taughtPositionBase + slot,
      playing: status.taught.some((part) => part.id === id && part.playing),
    })),
    state: status.state,
    error: status.error,
    sourceLabel: status.sourceLabel,
    channels: status.channels,
    notes: status.notes,
    levelDb: Math.round(status.levelDb * 10) / 10,
    bpm: Math.round(status.bpm * 10) / 10,
    beatConfidence: Math.round(status.beatConfidence * 100) / 100,
    latencyMs: Math.round(status.latencyMs),
    computeMs: Math.round(status.computeMs * 100) / 100,
    frames: status.frames,
    onsets: status.onsets,
  };
}

/** Validated settings patch from tool arguments; throws on invalid values. */
function settingsPatch(args: Record<string, unknown>): Partial<LivePitchAnalysisSettings> {
  const patch: Partial<LivePitchAnalysisSettings> = {};
  if (typeof args.label === 'string' && args.label.trim()) patch.label = args.label.trim();
  if (typeof args.deviceId === 'string') patch.deviceId = args.deviceId;
  if (typeof args.trackId === 'string') patch.trackId = args.trackId;
  if (args.channel !== undefined) {
    const channel = Number(args.channel);
    if (!Number.isInteger(channel) || channel < -1 || channel > 31) throw new Error('channel must be -1 or 0..31');
    patch.channel = channel;
  }
  if (args.deadlineMs !== undefined) {
    const deadline = Number(args.deadlineMs);
    if (!Number.isFinite(deadline) || deadline < 0 || deadline > 200) throw new Error('deadlineMs must be 0..200');
    patch.deadlineMs = deadline;
  }
  if (args.midiChannel !== undefined) {
    const midiChannel = Number(args.midiChannel);
    if (!Number.isInteger(midiChannel) || midiChannel < 1 || midiChannel > 16) throw new Error('midiChannel must be 1..16');
    patch.midiChannel = midiChannel;
  }
  if (args.sensitivity !== undefined) {
    const sensitivity = Number(args.sensitivity);
    if (!Number.isFinite(sensitivity) || sensitivity < -2 || sensitivity > 2) throw new Error('sensitivity must be -2..2');
    patch.sensitivity = sensitivity;
  }
  return patch;
}

function mergeOutputs(current: LivePitchOutputs, value: unknown): LivePitchOutputs {
  if (!value || typeof value !== 'object') return current;
  const next = { ...current };
  for (const key of OUTPUT_KEYS) {
    const flag = (value as Record<string, unknown>)[key];
    if (typeof flag === 'boolean') next[key] = flag;
  }
  return next;
}

function findAnalysis(args: Record<string, unknown>): LivePitchAnalysisSettings | null {
  const id = typeof args.analysisId === 'string' ? args.analysisId : '';
  return useLivePitchStore.getState().analyses.find((analysis) => analysis.id === id) ?? null;
}

const fail = (error: unknown): ToolResult => ({
  success: false,
  error: error instanceof Error ? error.message : String(error),
});

export async function handleListLiveNoteAnalyses(): Promise<ToolResult> {
  return { success: true, data: { analyses: useLivePitchStore.getState().analyses.map(describe) } };
}

export async function handleCreateLiveNoteAnalysis(args: Record<string, unknown>): Promise<ToolResult> {
  const source = args.source as LivePitchSourceKind;
  if (!SOURCES.includes(source)) return fail(`source must be one of ${SOURCES.join(', ')}`);
  try {
    const store = useLivePitchStore.getState();
    const patch = settingsPatch(args);
    const created = store.addAnalysis(source, patch);
    if (args.outputs) store.updateAnalysis(created.id, { outputs: mergeOutputs(created.outputs, args.outputs) });
    const runtime = await manager();
    if (args.start === true) {
      if (source === 'tab') return fail('Tab analyses need a click: start them in the Live Notes panel.');
      await runtime.start(created.id);
    }
    const analysis = findAnalysis({ analysisId: created.id });
    return { success: true, data: analysis ? describe(analysis) : { id: created.id } };
  } catch (error) {
    return fail(error);
  }
}

export async function handleUpdateLiveNoteAnalysis(args: Record<string, unknown>): Promise<ToolResult> {
  const analysis = findAnalysis(args);
  if (!analysis) return fail('Unknown analysisId');
  try {
    const patch = settingsPatch(args);
    if (args.outputs) patch.outputs = mergeOutputs(analysis.outputs, args.outputs);
    useLivePitchStore.getState().updateAnalysis(analysis.id, patch);
    await manager();
    return { success: true, data: describe(findAnalysis(args)!) };
  } catch (error) {
    return fail(error);
  }
}

export async function handleStartLiveNoteAnalysis(args: Record<string, unknown>): Promise<ToolResult> {
  const analysis = findAnalysis(args);
  if (!analysis) return fail('Unknown analysisId');
  if (analysis.source === 'tab') return fail('Tab analyses need a click: start them in the Live Notes panel.');
  try {
    await (await manager()).start(analysis.id);
    return { success: true, data: describe(analysis) };
  } catch (error) {
    return fail(error);
  }
}

export async function handleStopLiveNoteAnalysis(args: Record<string, unknown>): Promise<ToolResult> {
  const analysis = findAnalysis(args);
  if (!analysis) return fail('Unknown analysisId');
  (await manager()).stop(analysis.id);
  return { success: true, data: describe(analysis) };
}
