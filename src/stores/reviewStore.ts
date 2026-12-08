import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { PlacedComment, Stroke } from '../collab/comments/reviewComments';

interface ReviewStore {
  /** Comments of the open project, with their present place. */
  comments: PlacedComment[];
  /** The one whose drawing is shown. */ selected: string | null;
  /** The pen is on: the preview takes strokes. */ drawing: boolean;
  /** Drawing of the comment being written. */ strokes: Stroke[];
}
export const useReviewStore = create<ReviewStore>()(subscribeWithSelector((): ReviewStore => ({ comments: [], selected: null, drawing: false, strokes: [] })));
