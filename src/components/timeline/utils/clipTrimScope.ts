import type { TimelineClip } from '../../../types/timeline';
import type { MovingClipEdge } from '../../../stores/timeline/helpers/clipTrackRoom';

/**
 * Every clip edge that one trim gesture moves by the same time: the grabbed clip, the
 * selected clips that line up with it, the opposite edge of a rolled multicam cut, and
 * the linked partners that are trimmed along.
 */
export function collectTrimGestureEdges(
  clip: TimelineClip,
  edge: 'left' | 'right',
  clipMap: ReadonlyMap<string, TimelineClip>,
  scope: { followerClipIds?: readonly string[]; rollClipIds?: readonly string[]; includeLinked: boolean },
): MovingClipEdge[] {
  const edges = new Map<string, MovingClipEdge>([[clip.id, { clip, edge }]]);
  const add = (clipId: string | undefined, clipEdge: 'left' | 'right') => {
    const member = clipId ? clipMap.get(clipId) : undefined;
    if (member && !edges.has(member.id)) edges.set(member.id, { clip: member, edge: clipEdge });
  };
  for (const clipId of scope.followerClipIds ?? []) add(clipId, edge);
  for (const clipId of scope.rollClipIds ?? []) add(clipId, edge === 'left' ? 'right' : 'left');
  if (scope.includeLinked) {
    for (const member of [...edges.values()]) add(clipMap.get(member.clip.id)?.linkedClipId, member.edge);
  }
  return [...edges.values()];
}
