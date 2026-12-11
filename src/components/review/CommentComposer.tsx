import { useState, type KeyboardEvent } from 'react';
import './Review.css';
import { t, tx } from '../../i18n';

interface CommentComposerProps { drawing: boolean; hasStrokes: boolean; place: string; onDraw: (drawing: boolean) => void; onClear: () => void; /** Keeps the moment the person reacts to. */ onStart?: () => void; onSend: (text: string) => void }

/** Writes a comment at the present moment, with a drawing on the picture if wanted. */
export function CommentComposer({ drawing, hasStrokes, place, onDraw, onClear, onStart, onSend }: CommentComposerProps) {
  const [text, setText] = useState(''), ready = !!text.trim() || hasStrokes;
  const send = () => { if (ready) { onSend(text); setText(''); } };
  const keys = (event: KeyboardEvent) => { event.stopPropagation(); if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(); } };
  return (
    <form className="comment-composer" onPointerUpCapture={event => (event.target as HTMLElement).closest('button')?.blur()} onSubmit={event => { event.preventDefault(); send(); }}>
      <textarea rows={2} value={text} maxLength={4000} placeholder={t('Comment at {place}', { place })} aria-label={t('Comment')} onKeyDown={keys} onChange={event => { if (!text) onStart?.(); setText(event.target.value); }} />
      <div>
        <button type="button" aria-pressed={drawing} onClick={() => { if (!drawing) onStart?.(); onDraw(!drawing); }}>{drawing ? t('Stop drawing') : t('Draw on picture')}</button>
        {hasStrokes && <button type="button" onClick={onClear}>{t('Clear drawing')}</button>}
        <button type="submit" className="comment-send" disabled={!ready}>{tx('verb', 'Comment')}</button>
      </div>
    </form>
  );
}
