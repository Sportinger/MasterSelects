import type { TimelineClip } from '../../types/timeline';

/**
 * Joins neighbouring multicam program pieces that are one uninterrupted shot: same camera track,
 * same source file, the second starts where the first ends on the timeline and in the source, and
 * both carry the same look (transform, effects, masks, grade) and no keyframes. Switching a segment
 * to the camera that is already on air on either side then leaves no cut behind.
 */
export function mergeContinuousProgramPieces(
  clips: readonly TimelineClip[],
  options: { trackIds: ReadonlySet<string>; groupId: string; keyframedClipIds?: ReadonlySet<string>; tolerance?: number },
): { clips: TimelineClip[]; removed: TimelineClip[]; kept: Map<string, string> } {
  const tolerance = options.tolerance ?? 0.02;
  const removed: TimelineClip[] = [];
  const kept = new Map<string, string>();
  const isPiece = (clip: TimelineClip) => options.trackIds.has(clip.trackId) && clip.linkedGroupId === options.groupId
    && clip.source?.type === 'video' && !options.keyframedClipIds?.has(clip.id);
  const byTrack = new Map<string, TimelineClip[]>();
  for (const clip of clips) if (isPiece(clip)) byTrack.set(clip.trackId, [...(byTrack.get(clip.trackId) ?? []), clip]);

  const replacements = new Map<string, TimelineClip>();
  for (const pieces of byTrack.values()) {
    const sorted = pieces.toSorted((a, b) => a.startTime - b.startTime);
    let current = sorted[0];
    for (const next of sorted.slice(1)) {
      if (current && continues(current, next, tolerance)) {
        const duration = next.startTime + next.duration - current.startTime;
        current = { ...current, duration, outPoint: current.inPoint + duration };
        replacements.set(current.id, current);
        removed.push(next);
        kept.set(next.id, current.id);
      } else {
        current = next;
      }
    }
  }
  if (removed.length === 0) return { clips: [...clips], removed, kept };
  const removedIds = new Set(removed.map(clip => clip.id));
  return { clips: clips.filter(clip => !removedIds.has(clip.id)).map(clip => replacements.get(clip.id) ?? clip), removed, kept };
}

function continues(a: TimelineClip, b: TimelineClip, tolerance: number): boolean {
  const sourceA = a.source?.mediaFileId ?? a.mediaFileId;
  const sourceB = b.source?.mediaFileId ?? b.mediaFileId;
  if (!sourceA || sourceA !== sourceB) return false;
  if (Math.abs(a.startTime + a.duration - b.startTime) > tolerance) return false;
  if (Math.abs(a.inPoint + a.duration - b.inPoint) > tolerance) return false;
  return sameLook(a, b);
}

/** JSON with sorted object keys: two equal transforms written in a different key order are one look. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) => (inner && typeof inner === 'object' && !Array.isArray(inner)
    ? Object.fromEntries(Object.entries(inner as Record<string, unknown>).toSorted(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)))
    : inner));
}

function sameLook(a: TimelineClip, b: TimelineClip): boolean {
  // Key order differs between pieces built by a switch and pieces restored from the project (2026-11-16).
  const look = (clip: TimelineClip) => stableJson({
    transform: clip.transform, effects: clip.effects, masks: clip.masks ?? null,
    gradeMode: clip.colorGradeMode ?? null,
    // Clips following a camera grade share it; a local grade must match exactly.
    grade: clip.colorGradeMode === 'remote' ? null : clip.colorCorrection ?? null,
    speed: (clip as { speed?: number }).speed ?? 1, reversed: (clip as { reversed?: boolean }).reversed ?? false,
  });
  return look(a) === look(b);
}
