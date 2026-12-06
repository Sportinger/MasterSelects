// Live Notes analyses: durable settings (persisted, no runtime handles) and a
// throttled runtime status per analysis for the panel. The audio graph,
// worker and virtual MIDI device live in livePitchManager.

import { create } from 'zustand';
import { persist, subscribeWithSelector } from 'zustand/middleware';
import { DEFAULT_LIVE_PITCH_DEADLINE_MS } from '../services/livePitch/jitMpeCalibration';
import {
  DEFAULT_LIVE_PITCH_OUTPUTS,
  type LivePitchAnalysisSettings,
  type LivePitchSourceKind,
} from '../services/livePitch/livePitchTypes';
import type { LiveVoicesFrame } from '../services/livePitch/voices/liveVoicesTypes';

export type LivePitchRunState = 'stopped' | 'starting' | 'running' | 'error';

export interface LivePitchRuntimeStatus {
  state: LivePitchRunState;
  error: string | null;
  sourceLabel: string;
  /** Channels arriving at the capture worklet (0 until known). */
  channels: number;
  inputRate: number;
  backend: string;
  levelDb: number;
  peakDb: number;
  /** Held notes (MIDI numbers). */
  notes: number[];
  lowest: number | null;
  highest: number | null;
  dominantPitchClass: number | null;
  /** Tempo of the beat tracking, 0 without a beat. */
  bpm: number;
  /** 0..1: how regular the beats are. */
  beatConfidence: number;
  /** Bass, melody, split parts and instruments; null while switched off. */
  voices: LiveVoicesFrame | null;
  /** Mean frontend + network time per hop (ms). */
  computeMs: number;
  /** Estimated audio-to-MIDI latency (ms): head delay + hop + compute + input buffering. */
  latencyMs: number;
  deadlineMs: number;
  frames: number;
  onsets: number;
}

export const IDLE_LIVE_PITCH_STATUS: LivePitchRuntimeStatus = {
  state: 'stopped',
  error: null,
  sourceLabel: '',
  channels: 0,
  inputRate: 0,
  backend: '',
  levelDb: -180,
  peakDb: -180,
  notes: [],
  lowest: null,
  highest: null,
  dominantPitchClass: null,
  bpm: 0,
  beatConfidence: 0,
  voices: null,
  computeMs: 0,
  latencyMs: 0,
  deadlineMs: DEFAULT_LIVE_PITCH_DEADLINE_MS,
  frames: 0,
  onsets: 0,
};

interface LivePitchStoreState {
  analyses: LivePitchAnalysisSettings[];
  runtime: Record<string, LivePitchRuntimeStatus>;
  addAnalysis: (source: LivePitchSourceKind, patch?: Partial<LivePitchAnalysisSettings>) => LivePitchAnalysisSettings;
  updateAnalysis: (id: string, patch: Partial<Omit<LivePitchAnalysisSettings, 'id'>>) => void;
  removeAnalysis: (id: string) => void;
  setRuntime: (id: string, patch: Partial<LivePitchRuntimeStatus>) => void;
  clearRuntime: (id: string) => void;
}

/** Next free MIDI channel counting down from 16 (hardware controllers usually sit on 1). */
export function nextFreeMidiChannel(analyses: readonly LivePitchAnalysisSettings[]): number {
  const used = new Set(analyses.map((analysis) => analysis.midiChannel));
  for (let channel = 16; channel >= 1; channel -= 1) if (!used.has(channel)) return channel;
  return 16;
}

function nextLabel(analyses: readonly LivePitchAnalysisSettings[]): string {
  const used = new Set(analyses.map((analysis) => analysis.label));
  for (let n = 1; ; n += 1) if (!used.has(`Live Notes ${n}`)) return `Live Notes ${n}`;
}

/** Saved analyses from before a setting or an output existed get its default. */
function withAllOutputs(analysis: LivePitchAnalysisSettings): LivePitchAnalysisSettings {
  return { ...analysis, split: analysis.split ?? 'off', outputs: { ...DEFAULT_LIVE_PITCH_OUTPUTS, ...analysis.outputs } };
}

function createId(): string {
  return `live-notes-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
}

export const useLivePitchStore = create<LivePitchStoreState>()(
  subscribeWithSelector(
    persist(
      (set, get) => ({
        analyses: [],
        runtime: {},
        addAnalysis: (source, patch = {}) => {
          const analyses = get().analyses;
          const analysis: LivePitchAnalysisSettings = {
            id: createId(),
            label: nextLabel(analyses),
            source,
            deviceId: '',
            trackId: '',
            channel: -1,
            deadlineMs: DEFAULT_LIVE_PITCH_DEADLINE_MS,
            midiChannel: nextFreeMidiChannel(analyses),
            sensitivity: 0,
            split: 'off',
            outputs: { ...DEFAULT_LIVE_PITCH_OUTPUTS },
            ...patch,
          };
          set({ analyses: [...analyses, analysis] });
          return analysis;
        },
        updateAnalysis: (id, patch) =>
          set((state) => ({
            analyses: state.analyses.map((analysis) => (analysis.id === id ? { ...analysis, ...patch, id } : analysis)),
          })),
        removeAnalysis: (id) =>
          set((state) => {
            const runtime = { ...state.runtime };
            delete runtime[id];
            return { analyses: state.analyses.filter((analysis) => analysis.id !== id), runtime };
          }),
        setRuntime: (id, patch) =>
          set((state) => ({
            runtime: { ...state.runtime, [id]: { ...(state.runtime[id] ?? IDLE_LIVE_PITCH_STATUS), ...patch } },
          })),
        clearRuntime: (id) =>
          set((state) => {
            if (!state.runtime[id]) return {};
            const runtime = { ...state.runtime };
            delete runtime[id];
            return { runtime };
          }),
      }),
      {
        name: 'masterselects-live-notes',
        partialize: (state) => ({ analyses: state.analyses }),
        merge: (saved, current) => ({
          ...current,
          analyses: ((saved as Partial<LivePitchStoreState> | undefined)?.analyses ?? current.analyses).map(withAllOutputs),
        }),
      },
    ),
  ),
);
