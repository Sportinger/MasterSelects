// Beat model without its transport: 882-sample hops in, beat and downbeat
// probabilities out, four frames at a time.

import { BEAT_STEP_FRAMES, type BeatThisLiveRunner } from './beatThisLiveRunner';
import { BEAT_MELS, BeatMel } from './rhythm/beatMel';
import type { BeatModelFrame } from './rhythm/liveRhythmAnalyzer';

/** -66 dBFS: below this a hop is silence. */
const SILENCE_POWER = 2.5e-7;

const probability = (logit: number) => 1 / (1 + Math.exp(-logit));

export class LiveBeatEngine {
  private readonly runner: Pick<BeatThisLiveRunner, 'run' | 'reset'>;
  private readonly mel = new BeatMel();
  private readonly input = new Float32Array(BEAT_STEP_FRAMES * BEAT_MELS);
  private silent: boolean[] = [];

  constructor(runner: Pick<BeatThisLiveRunner, 'run' | 'reset'>) {
    this.runner = runner;
  }

  reset(): void {
    this.mel.reset();
    this.runner.reset();
    this.silent = [];
  }

  /** Frames once every four hops, otherwise an empty list. */
  async pushHop(hop: Float32Array): Promise<BeatModelFrame[]> {
    const slot = this.silent.length;
    this.mel.push(hop, this.input.subarray(slot * BEAT_MELS, (slot + 1) * BEAT_MELS));
    let power = 0;
    for (let i = 0; i < hop.length; i += 1) power += hop[i] * hop[i];
    this.silent.push(power / hop.length < SILENCE_POWER);
    if (this.silent.length < BEAT_STEP_FRAMES) return [];
    const silent = this.silent;
    this.silent = [];
    const logits = await this.runner.run(this.input);
    return silent.map((quiet, i) => ({ beat: probability(logits[2 * i]), downbeat: probability(logits[2 * i + 1]), silent: quiet }));
  }
}
