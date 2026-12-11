import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import type { Stroke } from '../collab/comments/reviewComments';
import { CommentComposer } from '../components/review/CommentComposer';
import { CommentThreads } from '../components/review/CommentThreads';
import { SketchLayer } from '../components/review/SketchLayer';
import { useCollabStore } from '../stores/collabStore';
import { fetchSharingStatus, getCollabName, readInvitation, setCollabName, type Invitation } from '../services/collab/roomSocket';
import { ReviewSession } from './reviewSession';
import '../components/collab/Collab.css';
import { t, tx } from '../i18n';

/** Opened by a view or comment link: the live preview of a shared project, drawing and comments. No account, no editor. */
export function ReviewPage() {
  const [invitation] = useState(() => readInvitation(window.location.href)), [name, setName] = useState(getCollabName), [session, setSession] = useState<ReviewSession | null>(null);
  // Without internet the last answer of the server counts.
  const [asked, setAsked] = useState(false), offered = useCollabStore(state => state.features.includes('review') && (!invitation?.lan || state.features.includes('network')));
  useEffect(() => { void fetchSharingStatus().then(() => setAsked(true)); }, []);
  useEffect(() => () => session?.close(), [session]);
  if (!invitation) return <main className="review-page"><div className="review-note">{t('This link is not complete. The part behind # is missing or cut off. Ask for the whole link and open it again.')}</div></main>;
  if (asked && !offered) return <main className="review-page"><div className="review-note">{t('Review links are not available yet.')}</div></main>;
  if (session) return <Review session={session} />;
  const enter = (event: FormEvent, to: Invitation) => { event.preventDefault(); setCollabName(name); setSession(new ReviewSession(to)); };
  return (
    <main className="collab-backdrop">
      <section className="collab-dialog">
        <header><h1>{t('Watch and comment')}</h1></header>
        <p>{t('You see the live preview of the person editing. Your comments go into the project.')}</p>
        <form onSubmit={event => enter(event, invitation)}>
          <label>{t('Your name, as others see it')}<input value={name} maxLength={60} required onChange={event => setName(event.target.value)} /></label>
          <button type="submit" className="collab-primary" disabled={!asked || !name.trim()}>{tx('verb', 'Enter')}</button>
        </form>
      </section>
    </main>
  );
}

function Review({ session }: { session: ReviewSession }) {
  const view = useSyncExternalStore(session.subscribe, session.getView), { member, picture, watched, screens } = view;
  const video = useRef<HTMLVideoElement>(null), moment = useRef<ReturnType<ReviewSession['moment']>>(null);
  const [drawing, setDrawing] = useState(false), [strokes, setStrokes] = useState<Stroke[]>([]), [selected, setSelected] = useState<string | null>(null), [sound, setSound] = useState(false), [aspect, setAspect] = useState(16 / 9), [, tick] = useState(0);
  const stream = picture?.state === 'live' ? picture.stream : null, comments = view.comments, composition = session.moment()?.composition;
  useEffect(() => { const element = video.current; if (element && element.srcObject !== stream) { element.srcObject = stream; if (stream) void element.play().catch(() => setSound(false)); } }, [stream]);
  useEffect(() => { const timer = setInterval(() => tick(value => value + 1), 250); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (!view.waiting) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [view.waiting]);
  const draw = (next: Stroke[]) => { setStrokes(next); session.draw(next); };
  // Drawing needs a still picture; afterwards it is live again.
  const pen = (on: boolean) => { setDrawing(on); setSelected(null); if (on) video.current?.pause(); else void video.current?.play().catch(() => {}); };
  const send = (text: string) => { const at = moment.current ?? session.moment(); if (at) session.comment(text, strokes, at); moment.current = null; draw([]); pen(false); };
  const now = moment.current ?? session.moment(), chosen = comments.find(comment => comment.key === selected), there = chosen && now && chosen.composition === now.composition && Math.abs(chosen.at - now.time) < 0.1;
  const note = view.state === 'refused' ? t('This invitation no longer works.') : view.state !== 'live' ? t('Looking for someone who has the project open…')
    : picture?.state === 'unreachable' ? t('Your networks allow no direct line, so the live picture cannot be shown. Comments still work.') : !watched ? t('Nobody is editing right now.') : picture?.state === 'live' ? null : t('Connecting the picture…');
  return (
    <main className="review-page">
      <header>
        <h1>{view.project || t('Shared project')}</h1>
        {view.waiting > 0 && <span role="status">{t('Sending…')}</span>}
        {screens.length > 1 && <select aria-label={t('Watch')} value={watched ?? ''} onChange={event => session.watch(event.target.value)}>{screens.map(screen => <option key={screen.deviceId} value={screen.deviceId}>{screen.name || t('Editor')}</option>)}</select>}
        {stream && <button type="button" onClick={event => { if (event.detail) event.currentTarget.blur(); setSound(value => !value); }}>{sound ? t('Mute') : t('Sound on')}</button>}
      </header>
      <section className="review-stage">
        <div className="review-picture" style={{ '--aspect': aspect } as React.CSSProperties}>
          <video ref={video} autoPlay playsInline muted={!sound} onResize={event => { const { videoWidth, videoHeight } = event.currentTarget; if (videoWidth) setAspect(videoWidth / videoHeight); }} />
          {!note && <SketchLayer strokes={drawing || !there ? strokes : chosen.strokes ?? []} onChange={drawing ? draw : undefined} />}
        </div>
        {note && <div className="review-note" role="status">{note}{picture?.state === 'unreachable' && watched && <button type="button" onClick={() => session.watch(watched)}>{t('Try again')}</button>}</div>}
      </section>
      <aside className="review-side">
        {view.problem && <p className="review-problem" role="alert">{t(view.problem)}</p>}
        {member && member.role !== 'view' && now && <CommentComposer drawing={drawing} hasStrokes={strokes.length > 0} place={`${now.time.toFixed(1)} s`} onStart={() => { moment.current ??= session.moment(); }} onDraw={pen} onClear={() => draw([])} onSend={send} />}
        <CommentThreads comments={composition ? comments.filter(comment => comment.composition === composition) : comments} selected={selected} mayWrite={!!member && member.role !== 'view'} mayChange={session.mayChange} onShow={comment => setSelected(comment.key)}
          onReply={(comment, text) => session.comment(text, [], { composition: comment.composition, time: comment.at }, comment)} onResolve={(comment, resolved) => session.resolve(comment, resolved)} onDelete={comment => session.remove(comment)} />
      </aside>
    </main>
  );
}
