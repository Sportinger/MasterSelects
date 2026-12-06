import type { TimelineClip } from '../../types/timeline';
import type { Keyframe } from '../../types/keyframes';

/**
 * Joins neighbouring multicam program pieces that are one uninterrupted shot: same camera track,
 * same source file, the second starts where the first ends on the timeline and in the source, and
 * both carry the same look (transform, effects, masks, grade incl. the active grade version). Switching
 * a segment to the camera that is already on air on either side then leaves no cut behind.
 *
 * Keyframed pieces join too when `clipKeyframes` is given: the second piece's keyframes move onto the
 * joined piece, shifted by its start (a per-clip tracked mask continues). Before 2026-11-17 any keyframe
 * blocked the join, so once pieces carried masks no cut ever healed. `keyframedClipIds` keeps the old
 * behaviour for callers that cannot move keyframes.
 */
export function mergeContinuousProgramPieces(
  clips: readonly TimelineClip[],
  options: {
    trackIds: ReadonlySet<string>; groupId: string; keyframedClipIds?: ReadonlySet<string>; tolerance?: number;
    clipKeyframes?: ReadonlyMap<string, readonly Keyframe[]>;
  },
): { clips: TimelineClip[]; removed: TimelineClip[]; kept: Map<string, string>; keyframes?: Map<string, Keyframe[]> } {
  const tolerance = options.tolerance ?? 0.02;
  const removed: TimelineClip[] = [];
  const kept = new Map<string, string>();
  // Camera tracks hold only program pieces. Pieces of a copied composition lost their group link, so
  // they never joined; an unlinked piece counts, a piece linked to another group does not (2026-11-17).
  const isPiece = (clip: TimelineClip) => options.trackIds.has(clip.trackId)
    && (clip.linkedGroupId === undefined || clip.linkedGroupId === options.groupId)
    && clip.source?.type === 'video' && !options.keyframedClipIds?.has(clip.id);
  const byTrack = new Map<string, TimelineClip[]>();
  for (const clip of clips) if (isPiece(clip)) byTrack.set(clip.trackId, [...(byTrack.get(clip.trackId) ?? []), clip]);

  const replacements = new Map<string, TimelineClip>();
  const keyframes = options.clipKeyframes ? new Map<string, Keyframe[]>() : undefined;
  const keysOf = (id: string) => keyframes?.get(id) ?? [...(options.clipKeyframes?.get(id) ?? [])];
  for (const pieces of byTrack.values()) {
    const sorted = pieces.toSorted((a, b) => a.startTime - b.startTime);
    let current = sorted[0];
    for (const next of sorted.slice(1)) {
      if (current && continues(current, next, tolerance)) {
        const duration = next.startTime + next.duration - current.startTime;
        if (keyframes) {
          const shift = next.startTime - current.startTime;
          const moved = keysOf(next.id).map(key => ({ ...key, clipId: current!.id, time: key.time + shift }));
          if (moved.length > 0 || keyframes.has(current.id)) keyframes.set(current.id, [...keysOf(current.id), ...moved].toSorted((x, y) => x.time - y.time));
          keyframes.delete(next.id);
        }
        current = { ...current, duration, outPoint: current.inPoint + duration };
        replacements.set(current.id, current);
        removed.push(next);
        kept.set(next.id, current.id);
      } else {
        current = next;
      }
    }
  }
  if (removed.length === 0) return { clips: [...clips], removed, kept, keyframes };
  const removedIds = new Set(removed.map(clip => clip.id));
  return { clips: clips.filter(clip => !removedIds.has(clip.id)).map(clip => replacements.get(clip.id) ?? clip), removed, kept, keyframes };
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
    // Clips following a camera grade share it, but each piece picks its own version of it (a projection
    // look next to a normal one is a real cut); a local grade must match exactly.
    grade: clip.colorGradeMode === 'remote' ? clip.colorCorrection?.activeVersionId ?? null : clip.colorCorrection ?? null,
    speed: (clip as { speed?: number }).speed ?? 1, reversed: (clip as { reversed?: boolean }).reversed ?? false,
  });
  return look(a) === look(b);
}
