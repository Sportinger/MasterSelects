import { useEffect } from 'react';
import { watchComments } from '../../services/collab/comments';
import { useMediaStore } from '../../stores/mediaStore';
import { usePresenceStore } from '../../stores/presenceStore';
import { useReviewStore } from '../../stores/reviewStore';
import { useTimelineStore } from '../../stores/timeline';
import { SketchLayer } from './SketchLayer';

/** Drawings on the preview: the own one, the selected comment's, and what others draw right now. */
export function PreviewSketches({ compositionId, width, height }: { compositionId: string | null; width: number; height: number }) {
  const { comments, selected, drawing, strokes } = useReviewStore(), active = useMediaStore(state => state.activeCompositionId === compositionId);
  const live = usePresenceStore(state => state.quiet ? null : state.people.find(person => person.state.sketch?.length && person.state.sketchOn === compositionId)?.state.sketch);
  const comment = comments.find(candidate => candidate.key === selected && candidate.composition === compositionId);
  // The drawing belongs to one moment.
  const there = useTimelineStore(state => !!comment && !state.isPlaying && Math.abs(state.playheadPosition - comment.at) < 0.05);
  useEffect(watchComments, []);
  if (!active) return null;
  const shown = [...(there ? comment?.strokes ?? [] : []), ...(live ?? []), ...strokes];
  if (!shown.length && !drawing) return null;
  return <div className="preview-sketches" style={{ width, height }}><SketchLayer strokes={drawing ? strokes : shown} onChange={drawing ? next => useReviewStore.setState({ strokes: next }) : undefined} /></div>;
}
