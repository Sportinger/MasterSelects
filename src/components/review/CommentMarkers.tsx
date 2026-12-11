import { showComment } from '../../services/collab/comments';
import { useMediaStore } from '../../stores/mediaStore';
import { useReviewStore } from '../../stores/reviewStore';
import './Review.css';
import { t, tx } from '../../i18n';

/** Open comments on the timeline ruler. They move with their clip. */
export function CommentMarkers({ toLeft, from }: { toLeft: (time: number) => number; from: number }) {
  const comments = useReviewStore(state => state.comments), composition = useMediaStore(state => state.activeCompositionId);
  return <>{comments.filter(comment => comment.composition === composition && !comment.resolved && !comment.replyTo && !comment.lost && toLeft(comment.at) >= from - 1).map(comment => (
    <button key={comment.key} type="button" className="comment-marker" style={{ left: toLeft(comment.at) }} title={t('{name}: {text}', { name: comment.name || tx('comment', 'Note'), text: comment.text || tx('comment', 'Drawing') })} aria-label={t('Comment: {text}', { text: comment.text || tx('comment', 'Drawing') })}
      onPointerDown={event => event.stopPropagation()} onClick={event => { if (event.detail) event.currentTarget.blur(); void showComment(comment.key); }} />
  ))}</>;
}
