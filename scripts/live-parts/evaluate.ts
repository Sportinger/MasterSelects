// Teaches the parts of each show and counts what the recogniser makes of every take.

import { PartRecognizer, type PartState } from '../../src/services/livePitch/parts/partRecognizer';
import { encodePartNotes, PartRecorder, type PartFrame } from '../../src/services/livePitch/parts/partNotes';
import type { Take } from './corpus';

export type HeardTake = Take & { frames: PartFrame[] };

export function teach(frames: readonly PartFrame[]): string {
  const recorder = new PartRecorder();
  for (const frame of frames) recorder.push(frame);
  return encodePartNotes(recorder.finish());
}

interface Outcome {
  kind: string;
  /** Seconds until the right part was recognised, null = missed. */
  seconds: number | null;
  /** Seconds a wrong part (or any part in foreign music) played. */
  wrong: number;
  /** Share of the take after the recognition in which the right part stayed on. */
  kept: number;
  /** Median distance between the sent and the true position, in share of the part. */
  off: number;
  /** Highest match of a part that does not play, as a share of what starts it. */
  closest: number;
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? NaN;
const percentile = (values: number[], share: number) => values.toSorted((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))] ?? NaN;

const silence: PartFrame = { events: Array.from({ length: 88 }, (_, key) => ({ type: 'off' as const, note: key + 21, velocity: 0 })), notes: [] };

/** No note of the take before may sound on into the next one. */
function startAfresh(recognizer: PartRecognizer): void {
  for (let i = 0; i < 10; i += 1) recognizer.push(silence);
  recognizer.reset();
}

function listen(recognizer: PartRecognizer, take: HeardTake): Outcome {
  startAfresh(recognizer);
  let seconds: number | null = null;
  let wrong = 0;
  let on = 0;
  let after = 0;
  let closest = 0;
  const off: number[] = [];
  const playing = (state: PartState) => state.playing;
  const sounding = take.frames.findLastIndex((frame) => frame.events.length > 0);
  take.frames.forEach((frame, i) => {
    const states = recognizer.push(frame);
    if (!states || i > sounding) return;
    const heard = states.findIndex(playing);
    states.forEach((state, part) => { if (part !== take.part) closest = Math.max(closest, state.match); });
    if (heard >= 0 && heard !== take.part) wrong += 0.1;
    if (heard === take.part && heard >= 0) {
      seconds ??= (i + 1) / 50;
      on += 1;
      off.push(Math.abs(states[heard].position - (take.from + (1 - take.from) * (i / sounding))));
    }
    if (seconds !== null) after += 1;
  });
  return { kind: take.kind, seconds, wrong, kept: after ? on / after : 0, off: median(off), closest };
}

const trimmed = (take: HeardTake) => take.frames.slice(0, take.frames.findLastIndex((frame) => frame.events.length > 0));

/** Without a pause from one take into the next: seconds until the first part is off and until the second is on. */
function change(recognizer: PartRecognizer, from: HeardTake, to: HeardTake): { off: number; on: number; wrong: boolean } {
  startAfresh(recognizer);
  const first = trimmed(from).slice(0, Math.floor(from.frames.length * 0.6));
  const second = trimmed(to);
  let off = 0;
  let on = NaN;
  let wrong = false;
  [...first, silence, ...second].forEach((frame, i) => {
    const heard = recognizer.push(frame)?.findIndex((state) => state.playing);
    if (heard === undefined || i <= first.length) return;
    const seconds = (i - first.length) / 50;
    if (heard === from.part) off = seconds;
    else if (heard === to.part && heard >= 0 && Number.isNaN(on)) on = seconds;
    else if (heard >= 0 && heard !== to.part) wrong = true;
  });
  return { off, on, wrong };
}

/** The part twice in a row: share of the second time it stayed on. */
function repeat(recognizer: PartRecognizer, take: HeardTake): number {
  startAfresh(recognizer);
  const once = trimmed(take);
  let on = 0;
  let all = 0;
  [...once, silence, ...once].forEach((frame, i) => {
    const states = recognizer.push(frame);
    if (!states || i < once.length) return;
    all += 1;
    if (states[take.part].playing) on += 1;
  });
  return on / all;
}

/** The same notes an octave higher (another synthesizer preset). */
function octaveUp(take: HeardTake): HeardTake {
  const up = (frame: PartFrame): PartFrame => ({ events: frame.events.map((event) => ({ ...event, note: Math.min(108, event.note + 12) })), notes: [] });
  return { ...take, kind: 'octave', frames: take.frames.map(up) };
}

export function evaluate(takes: readonly HeardTake[], verbose: boolean): void {
  const outcomes: Outcome[] = [];
  const changes: ReturnType<typeof change>[] = [];
  const repeats: number[] = [];
  for (const show of new Set(takes.map((take) => take.show))) {
    const own = takes.filter((take) => take.show === show);
    const recognizer = new PartRecognizer();
    const taught = own.filter((take) => take.kind === 'teach').toSorted((a, b) => a.part - b.part);
    recognizer.setParts(taught.map((take) => ({ id: String(take.part), notes: teach(take.frames) })));
    const replays = own.filter((take) => take.kind === 'slow');
    const foreign = own.filter((take) => take.kind === 'foreign');
    replays.forEach((take, i) => {
      changes.push(change(recognizer, take, replays[(i + 1) % replays.length]), change(recognizer, take, foreign[i % foreign.length]));
      repeats.push(repeat(recognizer, take));
    });
    for (const take of [...own, ...own.filter(({ kind }) => kind === 'same').map(octaveUp)]) {
      if (take.kind === 'teach') continue;
      const outcome = listen(recognizer, take);
      outcomes.push(outcome);
      const bad = outcome.wrong > 0 || (take.part >= 0 && (outcome.seconds === null || outcome.kept < 0.85 || outcome.off > 0.08));
      if (verbose && bad) console.log(`  ${show}, ${take.kind}, ${take.name}: after ${outcome.seconds} s, wrong ${outcome.wrong.toFixed(1)} s, kept ${outcome.kept.toFixed(2)}, off ${outcome.off.toFixed(2)}`);
    }
  }
  console.log('condition   takes  right  missed  confused  median s  95 % s  kept (worst 5 %)  off');
  const row = (label: string, list: Outcome[]) => {
    const times = list.flatMap(({ seconds }) => seconds ?? []);
    console.log([label.padEnd(11), list.length, times.length, list.length - times.length, list.filter(({ wrong }) => wrong > 0).length,
      median(times).toFixed(1), percentile(times, 0.95).toFixed(1), percentile(list.filter(({ seconds }) => seconds !== null).map(({ kept }) => kept), 0.05).toFixed(2), median(list.map(({ off }) => off)).toFixed(3)].join('\t'));
  };
  const replays = outcomes.filter(({ kind }) => kind !== 'foreign' && kind !== 'octave');
  for (const kind of new Set(replays.map((outcome) => outcome.kind))) row(kind, replays.filter((outcome) => outcome.kind === kind));
  row('all', replays);
  row('octave', outcomes.filter(({ kind }) => kind === 'octave'));
  const on = changes.flatMap((item) => (Number.isNaN(item.on) ? [] : item.on));
  console.log(`changes without a pause: ${changes.filter(({ wrong }) => wrong).length} of ${changes.length} wrong; off after ${median(changes.map(({ off }) => off)).toFixed(1)} s (95 %: ${percentile(changes.map(({ off }) => off), 0.95).toFixed(1)}), `
    + `next part on in ${on.length} of ${changes.length / 2} after ${median(on).toFixed(1)} s (95 %: ${percentile(on, 0.95).toFixed(1)}); part played twice: on for ${median(repeats).toFixed(2)} (lowest ${Math.min(...repeats).toFixed(2)}) of the second time`);
  const foreign = outcomes.filter(({ kind }) => kind === 'foreign');
  console.log(`never taught: ${foreign.filter(({ wrong }) => wrong > 0).length} false alarms in ${foreign.length} takes, closest ${foreign.map(({ closest }) => closest.toFixed(2)).toSorted().toReversed().slice(0, 4).join(' ')}`);
}
