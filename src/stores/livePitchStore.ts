// Live Notes analyses: durable settings (persisted, no runtime handles) and a
// throttled runtime status per analysis for the panel. The audio graph,
// worker and virtual MIDI device live in livePitchManager.

import { create } from 'zustand';
import { createJSONStorage, persist, subscribeWithSelector, type PersistStorage } from 'zustand/middleware';
import { DEFAULT_LIVE_PITCH_DEADLINE_MS } from '../services/livePitch/jitMpeCalibration';
import {
  DEFAULT_LIVE_PITCH_OUTPUTS,
  type LivePitchAnalysisSettings,
  type LivePitchSourceKind,
} from '../services/livePitch/livePitchTypes';
import { freePartSlot, newPartName, type TaughtPart, type TaughtPartDraft, type TaughtPartStatus } from '../services/livePitch/parts/taughtParts';
import { Logger } from '../services/logger';
import type { LiveVoicesFrame } from '../services/livePitch/voices/liveVoicesTypes';

const log = Logger.create('LivePitchStore');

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
  /** Taught parts: which one plays and how well each matches. */
  taught: TaughtPartStatus[];
  /** While a part is being taught: what was heard so far. */
  teaching: { seconds: number; notes: number } | null;
  /** Result of the last teaching that needs the user's attention. */
  teachingNote: string | null;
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
  taught: [],
  teaching: null,
  teachingNote: null,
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
  updateAnalysis: (id: string, patch: Partial<Omit<LivePitchAnalysisSettings, 'id' | 'taughtParts'>>) => void;
  /** Null when the analysis is gone or all slots are taken. */
  addTaughtPart: (id: string, draft: TaughtPartDraft) => TaughtPart | null;
  renameTaughtPart: (id: string, partId: string, name: string) => void;
  removeTaughtPart: (id: string, partId: string) => void;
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
  return { ...analysis, split: analysis.split ?? 'off', taughtParts: analysis.taughtParts ?? [], outputs: { ...DEFAULT_LIVE_PITCH_OUTPUTS, ...analysis.outputs } };
}

function withParts(
  analyses: readonly LivePitchAnalysisSettings[],
  id: string,
  change: (parts: TaughtPart[]) => TaughtPart[],
): LivePitchAnalysisSettings[] {
  return analyses.map((analysis) => (analysis.id === id ? { ...analysis, taughtParts: change(analysis.taughtParts) } : analysis));
}

const STORAGE_KEY = 'masterselects-live-notes';
type SavedState = Pick<LivePitchStoreState, 'analyses'>;

/** The analyses last read from or written to the browser's storage. */
let storedAnalyses: LivePitchAnalysisSettings[] | null = null;
let lastWriteFailed = false;

/** True when the browser refused the last write (storage full): the changes are gone after a reload. */
export function didSavingLivePitchSettingsFail(): boolean {
  return lastWriteFailed;
}

/**
 * Writes only when the analyses changed. The runtime status changes many times per second: writing
 * the taught parts each time would cost time, and a second tab would overwrite what this one saved.
 */
function createSettingsStorage(): PersistStorage<SavedState> | undefined {
  const json = createJSONStorage<SavedState>(() => localStorage);
  return json && {
    ...json,
    setItem: (name, value) => {
      if (value.state.analyses === storedAnalyses) return;
      storedAnalyses = value.state.analyses;
      try {
        json.setItem(name, value);
        lastWriteFailed = false;
      } catch (error) {
        lastWriteFailed = true;
        log.error('Live Notes settings could not be saved', error);
      }
    },
  };
}

function createId(kind = 'live-notes'): string {
  return `${kind}-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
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
            taughtParts: [],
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
        addTaughtPart: (id, draft) => {
          const parts = get().analyses.find((analysis) => analysis.id === id)?.taughtParts;
          const slot = parts ? freePartSlot(parts) : -1;
          if (!parts || slot < 0) return null;
          const part: TaughtPart = { id: createId('part'), name: newPartName(parts, slot), slot, ...draft };
          set((state) => ({ analyses: withParts(state.analyses, id, (list) => [...list, part]) }));
          return part;
        },
        renameTaughtPart: (id, partId, name) =>
          set((state) => ({
            analyses: withParts(state.analyses, id, (parts) => parts.map((part) => (part.id === partId ? { ...part, name } : part))),
          })),
        removeTaughtPart: (id, partId) =>
          set((state) => ({ analyses: withParts(state.analyses, id, (parts) => parts.filter((part) => part.id !== partId)) })),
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
        name: STORAGE_KEY,
        storage: createSettingsStorage(),
        partialize: (state) => ({ analyses: state.analyses }),
        merge: (saved, current) => {
          const stored = (saved as Partial<SavedState> | undefined)?.analyses;
          const analyses = (stored ?? current.analyses).map(withAllOutputs);
          if (stored) storedAnalyses = analyses;
          return { ...current, analyses };
        },
      },
    ),
  ),
);

// Another tab of the editor changed the settings: take them over, or the next change here would drop its parts.
globalThis.addEventListener?.('storage', (event: Event) => {
  if (!(event instanceof StorageEvent)) return;
  if (event.key === STORAGE_KEY && event.newValue) void useLivePitchStore.persist.rehydrate();
});
