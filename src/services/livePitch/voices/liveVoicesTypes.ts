// Bass, melody, split parts and instruments of one Live Notes analysis.

/** Splitting by the local live stems server: off, 1 s of context or 2 s. */
export type LiveSplitMode = 'off' | 'fast' | 'better';
export type LiveSplitState = 'off' | 'connecting' | 'loading' | 'on' | 'offline';

export const LIVE_PARTS = ['drums', 'bass', 'vocals', 'rest'] as const;
export type LivePart = (typeof LIVE_PARTS)[number];
export const LIVE_INSTRUMENTS = ['piano', 'guitar', 'synth', 'strings', 'winds', 'voice'] as const;
export type LiveInstrument = (typeof LIVE_INSTRUMENTS)[number];

export interface LiveVoice {
  /** Sounding note (MIDI number), null between notes. */
  note: number | null;
  /** 0..1, 0 between notes. */
  strength: number;
}

export interface LiveVoicesFrame {
  bass: LiveVoice;
  melody: LiveVoice;
  /** 0..1 per part, null while nothing is split. */
  parts: Record<LivePart, number> | null;
  /** 0..1 how sure the instrument sounds (voice: from the split vocals), null while nothing is split. */
  instruments: Record<LiveInstrument, number> | null;
  split: LiveSplitState;
  /** Time the graphics card needs per step. */
  passMs: number;
}

/** Main -> voices worker. */
export type LiveVoicesWorkerRequest =
  | { type: 'init'; modelUrl: string; port: MessagePort }
  | { type: 'configure'; split: LiveSplitMode }
  | { type: 'dispose' };

/** Voices worker -> main. */
export type LiveVoicesWorkerMessage =
  | { type: 'voices'; frame: LiveVoicesFrame }
  | { type: 'error'; message: string };
