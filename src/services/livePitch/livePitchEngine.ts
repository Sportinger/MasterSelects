// One Live Notes analysis without its transport: 882-sample hops in, frame
// results out. Runs the JIT-MPE frontend, one model step, the calibrated
// decision of the head chosen for the deadline and the note tracker.
//
// Deadline semantics live: when hop n has been analysed, head d estimates
// row n - d. Publishing that row at once means the notes lag the audio by
// d * 20 ms (plus the hop) but are as accurate as the paper's deadline D
// allows; d comes from the paper's head selection for D.

import { JitMpeFrontend, JIT_MPE_BANDS, JIT_MPE_HOP, JIT_MPE_LOWEST_MIDI, JIT_MPE_NOTES } from './dsp/jitMpeFrontend';
import { buildBiasMatrix, headScores, resolveDeadlineHead, type DeadlineHead } from './jitMpeCalibration';
import { JIT_MPE_HEADS, type JitMpeModelRunner } from './jitMpeOrtRunner';
import { LiveNoteTracker, noteLevelsFromFeatures, summarizeNotes } from './liveNoteTracker';
import type { LivePitchFrameResult, LivePitchNote } from './livePitchTypes';

/** Rows kept for velocity and silence of delayed heads (largest delay 8 + margin). */
const ROW_HISTORY = 12;
const LEVEL_RELEASE_PER_HOP_DB = 20 * 0.02 / 0.3; // 20 dB per 300 ms fall

export interface LivePitchEngineOptions {
  deadlineMs: number;
  sensitivity: number;
}

export function toDb(value: number): number {
  return value > 1e-9 ? 20 * Math.log10(value) : -180;
}

export class LivePitchEngine {
  private readonly frontend = new JitMpeFrontend();
  private readonly tracker = new LiveNoteTracker();
  private readonly bias = buildBiasMatrix();
  private readonly levelRows: Float32Array[] = [];
  private readonly silentRows: boolean[] = [];
  private readonly scores = new Float32Array(JIT_MPE_NOTES);
  private readonly attackLevels = new Float32Array(JIT_MPE_NOTES);
  private readonly rises = new Float32Array(JIT_MPE_NOTES);
  private readonly features = new Float32Array(2 * JIT_MPE_BANDS);
  private head: DeadlineHead;
  private smoothedLevelDb = -180;
  private readonly runner: JitMpeModelRunner;

  constructor(runner: JitMpeModelRunner, options: LivePitchEngineOptions) {
    this.runner = runner;
    this.head = resolveDeadlineHead(options.deadlineMs);
    this.tracker.setOptions({ sensitivity: options.sensitivity });
    for (let i = 0; i < ROW_HISTORY; i += 1) {
      this.levelRows.push(new Float32Array(JIT_MPE_NOTES));
      this.silentRows.push(true);
    }
  }

  get deadline(): DeadlineHead {
    return this.head;
  }

  configure(options: Partial<LivePitchEngineOptions>): void {
    if (options.deadlineMs !== undefined) this.head = resolveDeadlineHead(options.deadlineMs);
    if (options.sensitivity !== undefined) this.tracker.setOptions({ sensitivity: options.sensitivity });
  }

  reset(): ReturnType<LiveNoteTracker['releaseAll']> {
    this.frontend.reset();
    this.runner.reset();
    this.levelRows.forEach((row) => row.fill(0));
    this.silentRows.fill(true);
    this.smoothedLevelDb = -180;
    return this.tracker.releaseAll();
  }

  releaseAll(): ReturnType<LiveNoteTracker['releaseAll']> {
    return this.tracker.releaseAll();
  }

  async pushHop(hop: Float32Array, backlog = 0): Promise<LivePitchFrameResult> {
    if (hop.length !== JIT_MPE_HOP) throw new Error(`hop must have ${JIT_MPE_HOP} samples`);
    const started = performance.now();
    const { silent } = this.frontend.push(hop, this.features);
    const frame = this.frontend.frameCount - 1;
    const slot = frame % ROW_HISTORY;
    noteLevelsFromFeatures(this.features.subarray(0, JIT_MPE_BANDS), this.levelRows[slot]);
    this.silentRows[slot] = silent;

    const logits = await this.runner.run(this.features);

    // Delayed heads only exist once enough rows were seen; before that head 0 speaks.
    const useDelayed = frame >= this.head.delayFrames;
    const headIndex = useDelayed ? this.head.headIndex : 0;
    const delay = useDelayed ? this.head.delayFrames : 0;
    const row = frame - delay;
    const rowSlot = row % ROW_HISTORY;
    headScores(logits, this.bias, headIndex, JIT_MPE_HEADS, this.scores);
    const previous = this.levelRows[(row - 1 + ROW_HISTORY) % ROW_HISTORY];
    for (let note = 0; note < JIT_MPE_NOTES; note += 1) {
      let level = 0;
      for (let r = row; r <= frame; r += 1) level = Math.max(level, this.levelRows[r % ROW_HISTORY][note]);
      this.attackLevels[note] = level;
      this.rises[note] = row > 0 ? this.levelRows[rowSlot][note] - previous[note] : 0;
    }
    const events = this.tracker.step({
      scores: this.scores,
      silent: this.silentRows[rowSlot],
      levels: this.attackLevels,
      rises: this.rises,
    });

    const held = this.tracker.activeNotes();
    const notes: LivePitchNote[] = held.map((note) => ({
      note,
      velocity: this.tracker.velocityOf(note),
      hz: this.frontend.fineFrequency(note - JIT_MPE_LOWEST_MIDI),
    }));

    let peak = 0;
    let sumSquares = 0;
    for (let i = 0; i < hop.length; i += 1) {
      const v = hop[i];
      sumSquares += v * v;
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
    const rmsDb = toDb(Math.sqrt(sumSquares / hop.length));
    this.smoothedLevelDb = Math.max(rmsDb, this.smoothedLevelDb - LEVEL_RELEASE_PER_HOP_DB);

    return {
      frame,
      publishedRow: row,
      deadlineMs: this.head.deadlineMs,
      delayFrames: delay,
      events,
      notes,
      summary: summarizeNotes(held, this.attackLevels),
      silent,
      levelDb: this.smoothedLevelDb,
      peakDb: toDb(peak),
      computeMs: performance.now() - started,
      backlog,
    };
  }
}
