import { commentKey, isCommentKey } from '../../collab/comments/commentKeys';
import {
  anchorAt,
  commentWrites,
  readComments,
  storedComment,
  type PlacedComment,
  type ReviewComment,
  type Stroke,
} from '../../collab/comments/reviewComments';
import { hasCollabFeature, useCollabStore } from '../../stores/collabStore';
import { useMediaStore } from '../../stores/mediaStore';
import { useReviewStore } from '../../stores/reviewStore';
import { useTimelineStore } from '../../stores/timeline';
import type { EntityKey } from '../project/repository/contracts';
import {
  getEditorRepositorySession,
  subscribeEditorRepositorySession,
} from '../project/repository/transaction/editorMutationRuntime';
import { getCollabName } from './roomSocket';
import { msg } from '../../i18n';

const READ_MS = 200;
const edit = async (label: string, changes: ReturnType<typeof commentWrites>): Promise<void> =>
  (await import('./contentEdit')).editProjectContent(label, changes);
const myId = (): string => useCollabStore.getState().member?.memberId ?? 'local';
let users = 0,
  stop: (() => void) | null = null;

/** Keeps the comment list in step with the project while something shows it. */
export function watchComments(): () => void {
  if (!users++) stop = watch();
  return () => {
    if (!--users) {
      stop?.();
      stop = null;
    }
  };
}
function watch(): () => void {
  let session = getEditorRepositorySession(),
    known: Set<string> | null = null,
    last = '',
    timer: ReturnType<typeof setTimeout> | null = null,
    unsubscribe: (() => void) | undefined;
  const read = (): void => {
    timer = null;
    const comments = session && hasCollabFeature('review') ? readComments(session.coordinator.getEntities()) : [],
      text = JSON.stringify(comments);
    if (text !== last) {
      last = text;
      useReviewStore.setState({ comments });
    }
    const fresh =
      known &&
      comments.filter(comment => !known!.has(comment.key) && comment.member !== myId() && comment.member !== 'local');
    known = new Set(comments.map(comment => comment.key));
    if (fresh?.length) {
      const { key, name, text: said } = fresh.at(-1)!;
      useCollabStore.setState(state => ({
        messages: [
          ...state.messages,
          {
            id: crypto.randomUUID(),
            text: `${name || 'Someone'} commented`,
            detail: said.slice(0, 120) || 'Drawing',
            comment: key,
          },
        ],
      }));
    }
  };
  const later = (): void => {
    timer ??= setTimeout(read, READ_MS);
  };
  const connect = (): void => {
    const next = getEditorRepositorySession();
    if (next === session && unsubscribe) return;
    unsubscribe?.();
    session = next;
    known = null;
    useReviewStore.setState({ selected: null, drawing: false, strokes: [] });
    unsubscribe = session?.coordinator.subscribe(later);
    later();
  };
  connect();
  const ended = subscribeEditorRepositorySession(connect);
  return () => {
    ended();
    unsubscribe?.();
    if (timer) clearTimeout(timer);
  };
}

/** At the playhead of the open composition, or as an answer. */
export async function addComment(text: string, strokes: readonly Stroke[], replyTo?: PlacedComment): Promise<void> {
  const session = getEditorRepositorySession(),
    composition = replyTo?.composition ?? useMediaStore.getState().activeCompositionId;
  if (!session || !composition || !hasCollabFeature('review')) return;
  const entities = session.coordinator.getEntities(),
    time = replyTo?.at ?? useTimelineStore.getState().playheadPosition,
    id = crypto.randomUUID(),
    key = commentKey(myId(), id);
  const anchor = replyTo ? replyTo.anchor : anchorAt(entities, composition, time);
  const comment: ReviewComment = {
    id,
    name: getCollabName(),
    text: text.trim(),
    createdAt: Date.now(),
    composition,
    time,
    ...(anchor ? { anchor } : {}),
    ...(strokes.length ? { strokes: [...strokes] } : {}),
    ...(replyTo ? { replyTo: replyTo.replyTo ?? replyTo.key } : {}),
  };
  await edit(msg('Comment'), commentWrites(entities, key, comment));
}
export async function resolveComment(comment: PlacedComment, resolved: boolean): Promise<void> {
  const session = getEditorRepositorySession();
  if (session)
    await edit(
      resolved ? msg('Resolve comment') : msg('Reopen comment'),
      commentWrites(session.coordinator.getEntities(), comment.key, { ...storedComment(comment), resolved }),
    );
}
export async function deleteComment(comment: PlacedComment): Promise<void> {
  const session = getEditorRepositorySession();
  if (session) await edit(msg('Delete comment'), commentWrites(session.coordinator.getEntities(), comment.key, null));
}
/** Goes to the moment a comment is about and shows its drawing. */
export async function showComment(key: EntityKey): Promise<void> {
  const comment = isCommentKey(key)
      ? useReviewStore.getState().comments.find(candidate => candidate.key === key)
      : undefined,
    media = useMediaStore.getState();
  if (!comment) return;
  if (
    comment.composition !== media.activeCompositionId &&
    media.compositions.some(comp => comp.id === comment.composition)
  )
    await media.openCompositionTab(comment.composition);
  const timeline = useTimelineStore.getState();
  if (timeline.isPlaying) timeline.pause();
  timeline.setPlayheadPosition(comment.at);
  useReviewStore.setState({ selected: key, drawing: false });
}
