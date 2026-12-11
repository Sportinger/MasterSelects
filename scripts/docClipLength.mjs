// The length of a doc clip against the clip budget of the docs sync (docs-site/scripts/lib/media.mjs, 12 s):
// estimated from the recipe before any browser starts, and checked on the encoded clip.
import { BUDGETS } from '../docs-site/scripts/lib/media.mjs';

export const CLIP_SECONDS = BUDGETS.clipSeconds;
// The sync's own slack: a clip of 12.05 s still passes there.
const SLACK = 0.05;

// A glide without "ms" takes 450 to 1200 ms by its distance (docClipPointer); an estimate takes the middle.
const GLIDE = 800;
// Recorded steps run a little slower than their pauses and glides add up to (page work between them).
const SPEED = 1.1;

/** Milliseconds one recorded step takes, roughly as docClipPointer plays it; 0 for editor and setup steps. */
function stepMs(step) {
  if (step.pause !== undefined) return step.pause;
  const glide = step.ms ?? GLIDE;
  if (step.move ?? step.hover) return glide;
  if (step.click ?? step.dblclick ?? step.rightclick) return glide + 300;
  if (step.dragFrom !== undefined || (step.drag !== undefined && step.by)) {
    const targets = step.by ? 1 : [step.to].flat().length;
    return GLIDE + 120 + 160 + 140 + 80 + targets * (glide + 120) + (step.holdAtEnd ?? step.holdMs ?? 250);
  }
  if (step.drag !== undefined) {
    const numeric = [step.to].flat().every(value => typeof value === 'number');
    const values = [step.to].flat().length;
    return numeric ? GLIDE + 300 + values * (glide + 220) : GLIDE + 420 + values * (glide + 120) + 250;
  }
  if (step.key) return [step.key].flat().length * (step.hold ?? 650);
  if (step.type !== undefined) return String(step.type).length * (step.delay ?? 120);
  return 0;
}

/**
 * The expected length in seconds of a clip from its recipe, with how it was reckoned: { seconds, exact, basis }.
 * Undefined for stills and for clips whose length the recipe does not say (an effect clip of a whole source).
 */
export function expectedLength(clip, kind) {
  if (clip.at !== undefined || kind === 'editor-compare') return undefined;
  if (kind === 'operation') {
    const steps = clip.steps ?? [];
    // Measured on the 25 recorded clips of 12.12.: the real length is 0.95 to 1.18 times the sum of the steps.
    const seconds = SPEED * (400 + steps.reduce((sum, step) => sum + stepMs(step), 0)) / 1000;
    const editor = steps.filter(step => step.pause === undefined && stepMs(step) === 0).length;
    return { seconds, exact: false, basis: `from the pauses and moves of its ${steps.length} steps${editor ? `, without the time of its ${editor} editor steps` : ''}` };
  }
  if (!clip.range) return undefined;
  const [start, end] = clip.range;
  // Every exported clip loops: its last `loop` seconds crossfade into the start, and it gets that much shorter.
  const loop = clip.loop ?? 0.5;
  return { seconds: end - start - loop, exact: true, basis: `range ${start}–${end}${loop ? ` minus a ${loop} s loop crossfade` : ''}` };
}

const over = seconds => seconds > CLIP_SECONDS + SLACK;
const accepted = clip => (clip.overBudget ? ` Accepted: ${clip.overBudget}` : '');
const shorten = kind => (kind === 'operation' ? 'shorter "pause" and "ms" values in its steps' : 'a shorter "range"');

/**
 * Before recording: { fail, message } when the recipe asks for a clip over the budget; undefined otherwise.
 * An exact length (a range) fails at once unless the clip says why with "overBudget": "<reason>"; an estimate
 * (recorded steps) only warns, because the pointer's real speed decides.
 */
export function lengthPrecheck(clip, kind) {
  const expected = expectedLength(clip, kind);
  if (!expected || !over(expected.seconds)) return undefined;
  const text = `${expected.exact ? '' : 'about '}${expected.seconds.toFixed(1)} s (${expected.basis}), over the clip budget of ${CLIP_SECONDS} s`;
  if (clip.overBudget) return { fail: false, message: `${clip.name}: ${text}.${accepted(clip)}` };
  return expected.exact
    ? { fail: true, message: `${text}; shorten it with ${shorten(kind)}, or say why it needs the length: "overBudget": "<reason>"` }
    : { fail: false, message: `${clip.name}: WARNING expected ${text}; the encoded clip will fail the check unless it is shorter (${shorten(kind)}) or says "overBudget": "<reason>".` };
}

/** After encoding: the problem with a finished clip's length (seconds), or undefined; with "overBudget" a note. */
export function lengthProblem(clip, kind, seconds) {
  if (clip.at !== undefined || kind === 'editor-compare' || !over(seconds)) return undefined;
  const text = `${seconds.toFixed(1)} s long, over the clip budget of ${CLIP_SECONDS} s (the docs sync warns)`;
  if (clip.overBudget) return { fail: false, message: `${clip.name}: ${text}.${accepted(clip)}` };
  return { fail: true, message: `${text}; shorten it with ${shorten(kind)}, or say why it needs the length: "overBudget": "<reason>"` };
}
