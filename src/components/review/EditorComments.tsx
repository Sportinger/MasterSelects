import { useEffect, useState } from 'react';
import { addComment, deleteComment, resolveComment, showComment, watchComments } from '../../services/collab/comments';
import { useCollabStore } from '../../stores/collabStore';
import { useReviewStore } from '../../stores/reviewStore';
import { useTimelineStore } from '../../stores/timeline';
import { CommentComposer } from './CommentComposer';
import { CommentThreads } from './CommentThreads';
import { t } from '../../i18n';

/** Review comments of the open composition, in the Annotations panel. */
export function EditorComments({ compositionId, place }: { compositionId: string; place: string }) {
  const { comments, selected, drawing, strokes } = useReviewStore(), member = useCollabStore(state => state.member), [error, setError] = useState<string | null>(null);
  useEffect(watchComments, []);
  const run = async (action: () => Promise<void>) => { try { await action(); setError(null); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } };
  const edits = !member || member.role === 'edit' || member.role === 'manage', here = comments.filter(comment => comment.composition === compositionId);
  return (
    <section aria-label={t('Comments')}>
      {(edits || member?.role === 'comment') && <CommentComposer drawing={drawing} hasStrokes={strokes.length > 0} place={place} onDraw={next => useReviewStore.setState({ drawing: next, selected: null })} onStart={() => { const timeline = useTimelineStore.getState(); if (timeline.isPlaying) timeline.pause(); }} onClear={() => useReviewStore.setState({ strokes: [] })}
        onSend={text => void run(async () => { await addComment(text, strokes); useReviewStore.setState({ strokes: [], drawing: false }); })} />}
      {error && <p role="alert">{error}</p>}
      <CommentThreads comments={here} selected={selected} mayWrite={edits || member?.role === 'comment'} mayChange={comment => edits || comment.member === member?.memberId} onShow={comment => { void showComment(comment.key); }}
        onReply={(comment, text) => void run(() => addComment(text, [], comment))} onResolve={(comment, resolved) => void run(() => resolveComment(comment, resolved))} onDelete={comment => void run(() => deleteComment(comment))} />
    </section>
  );
}
