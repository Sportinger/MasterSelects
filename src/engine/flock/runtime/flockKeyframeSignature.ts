import type { Keyframe } from '../../../types/keyframes';
import type { FlockProgram } from '../../../services/flock/compiler/flockProgramTypes';

/** Content of one keyframe as far as the simulation is concerned. */
export function flockKeyframeEntrySignature(keyframe: Keyframe): string {
  return `${keyframe.time}:${keyframe.value}:${keyframe.easing}:${keyframe.handleIn?.x ?? ''},${keyframe.handleIn?.y ?? ''}:${keyframe.handleOut?.x ?? ''},${keyframe.handleOut?.y ?? ''}`;
}

/** Signatures of the keyframes that drive the simulation (behavior and topology), by property. */
export function flockBehaviorKeyframeSignatures(program: FlockProgram, keyframes: readonly Keyframe[]): Map<string, string[]> {
  const behavior = new Set<string>(program.behaviorProperties);
  const result = new Map<string, string[]>();
  for (const keyframe of keyframes.toSorted((a, b) => a.time - b.time)) {
    if (!behavior.has(keyframe.property)) continue;
    const list = result.get(keyframe.property) ?? [];
    list.push(flockKeyframeEntrySignature(keyframe));
    result.set(keyframe.property, list);
  }
  return result;
}

/**
 * One comparable key for the simulation keyframes. Compare simulation inputs by this, never by
 * array identity: the layer builder hands every frame a fresh array (F7).
 */
export function flockBehaviorKeyframeKey(program: FlockProgram, keyframes: readonly Keyframe[]): string {
  return JSON.stringify([...flockBehaviorKeyframeSignatures(program, keyframes).entries()]
    .toSorted(([left], [right]) => left.localeCompare(right)));
}
