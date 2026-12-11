import { useState } from 'react';
import type { PlacedComment } from '../../collab/comments/reviewComments';
import './Review.css';
import { t, tx } from '../../i18n';

interface CommentThreadsProps {
  comments: readonly PlacedComment[]; selected: string | null;
  /** May this person change it? */ mayChange: (comment: PlacedComment) => boolean; mayWrite: boolean;
  onShow: (comment: PlacedComment) => void; onReply: (comment: PlacedComment, text: string) => void;
  onResolve: (comment: PlacedComment, resolved: boolean) => void; onDelete: (comment: PlacedComment) => void;
}
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;

/** Comments with their answers, in timeline order. Used in the editor and on the review page. */
export function CommentThreads({ comments, selected, mayChange, mayWrite, onShow, onReply, onResolve, onDelete }: CommentThreadsProps) {
  const [reply, setReply] = useState(''), [done, setDone] = useState(false);
  const keys = new Set(comments.map(comment => comment.key)), threads = comments.filter(comment => !comment.replyTo || !keys.has(comment.replyTo)), resolved = threads.filter(comment => comment.resolved).length;
  return (
    <div className="comment-threads" onPointerUpCapture={event => (event.target as HTMLElement).closest('button')?.blur()}>
      {threads.filter(comment => done || !comment.resolved).map(comment => (
        <article key={comment.key} data-selected={comment.key === selected} data-resolved={comment.resolved === true}>
          <button type="button" className="comment-main" onClick={() => onShow(comment)}>
            <span><strong>{comment.name || tx('comment', 'Note')}</strong><time>{comment.lost ? t('Clip removed') : clock(comment.at)}</time></span>
            <span>{comment.text || tx('comment', 'Drawing')}</span>
          </button>
          {comments.filter(answer => answer.replyTo === comment.key).toSorted((a, b) => a.createdAt - b.createdAt).map(answer => (
            <p key={answer.key}><strong>{answer.name || tx('comment', 'Note')}</strong> {answer.text}{mayChange(answer) && <button type="button" aria-label={t('Delete answer')} onClick={() => onDelete(answer)}>×</button>}</p>
          ))}
          {comment.key === selected && (
            <div className="comment-actions">
              {mayWrite && <form onSubmit={event => { event.preventDefault(); if (reply.trim()) { onReply(comment, reply); setReply(''); } }}><input value={reply} maxLength={4000} placeholder={t('Answer')} aria-label={t('Answer')} onChange={event => setReply(event.target.value)} /></form>}
              {mayChange(comment) && <><button type="button" onClick={() => onResolve(comment, !comment.resolved)}>{comment.resolved ? t('Reopen') : tx('comment', 'Resolve')}</button><button type="button" onClick={() => onDelete(comment)}>{t('Delete')}</button></>}
            </div>
          )}
        </article>
      ))}
      {resolved > 0 && <button type="button" className="comment-resolved" onClick={() => setDone(value => !value)}>{done ? t('Hide resolved') : t('Show {count} resolved', { count: resolved })}</button>}
    </div>
  );
}
