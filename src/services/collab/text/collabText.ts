/**
 * Typing together in a shared project (part `text`): loads Yjs where a room runs the text rules, connects one
 * project's text sessions, and carries carets through presence. The rules themselves are in src/collab/text/.
 */
import type { ProjectClient } from '../../../collab/client/CollabClient';
import {
  COLLAB_RULES_VERSION,
  COLLAB_SUPPORTED_RULES,
  COLLAB_TEXT_RULES_VERSION,
  type OperationBody,
  type OperationPath,
  type TextStep,
} from '../../../collab/protocol';
import type { ConfirmedOperation } from '../../../collab/replica/Replica';
import { sharedTextField } from '../../../collab/text/sharedText';
import { loadTextEngine, textEngine } from '../../../collab/text/textEngine';
import type { TextCursor, TextSessions } from '../../../collab/text/textSessions';
import type { EntityKey } from '../../project/repository/contracts';
import { Logger } from '../../logger';

const log = Logger.create('SharedText');
type SessionsModule = typeof import('../../../collab/text/textSessions');
let sessionsModule: SessionsModule | null = null;

/** Rules a newly shared room gets: the text rules while the part `text` is on. */
export const rulesForNewRoom = (textOn: boolean): number => (textOn ? COLLAB_TEXT_RULES_VERSION : COLLAB_RULES_VERSION);
export const usesSharedText = (rules: number): boolean => rules >= COLLAB_TEXT_RULES_VERSION;

/**
 * Joins a room whose rules are unknown until it answers: first with the rules a new room would get here, then once
 * with each other version this editor knows. `otherRules`: the room turned an attempt away for its rules; any other
 * failure ends the join. An invitation is used up by the first attempt only (the person is a member from then on).
 */
export async function joinWithRules<T>(
  preferred: number,
  attempt: (rules: number) => Promise<T>,
  otherRules: (error: unknown) => boolean,
  known: readonly number[] = COLLAB_SUPPORTED_RULES,
): Promise<T & { rules: number }> {
  const order = [preferred, ...known.filter(rules => rules !== preferred)];
  for (const [index, rules] of order.entries()) {
    try {
      return { ...(await attempt(rules)), rules };
    } catch (error) {
      if (!otherRules(error) || index === order.length - 1) throw error;
      log.info(`The room does not run rules ${rules}; trying ${order[index + 1]}`);
    }
  }
  throw new Error('No rules to join with');
}
/** Loads Yjs and the text sessions. Must finish before a room with the text rules opens or is joined. */
export async function loadSharedText(): Promise<void> {
  await loadTextEngine();
  sessionsModule ??= await import('../../../collab/text/textSessions');
}
export const sharedTextLoaded = (): boolean => sessionsModule !== null && textEngine() !== null;

/** What the sessions need from a project. */
export interface SharedTextProject {
  readonly client: ProjectClient;
  /** Sends typing as its own operation; it never enters the project's UndoStack. */
  submitTyping(body: OperationBody): void;
}
export const typingBody = (steps: TextStep[], label: string): OperationBody => ({
  rules: COLLAB_TEXT_RULES_VERSION,
  label,
  source: 'user',
  createdAt: Date.now(),
  steps,
});

/** The project's text sessions, or null in a room without the text rules. */
export function openSharedText(project: SharedTextProject): TextSessions | null {
  if (!usesSharedText(project.client.rules)) return null;
  if (!sessionsModule) {
    // Typing then counts as a plain value (the later one wins); merging needs the module.
    log.error('This room types together, but shared text was not loaded first; text edits replace each other');
    return null;
  }
  return new sessionsModule.TextSessions({
    visible: { get: key => project.client.replica.entities.get(key) },
    confirmed: () => project.client.replica.confirmedEntities(),
    pending: () => project.client.pending.map(entry => entry.body),
    submit: (step, label) => project.submitTyping(typingBody([step], label)),
    log: message => log.warn(message),
  });
}

/** Own `text` steps that the shared order just placed after a size snapshot: the sessions type them in again. */
export function compactedOwnSteps(operations: readonly ConfirmedOperation[]): TextStep[] {
  return operations.flatMap(operation =>
    operation.own && operation.body && operation.outcome.status === 'applied' &&
    operation.outcome.lost.some(step => step.reason === 'compacted')
      ? operation.body.steps.filter((step): step is TextStep => step.kind === 'text')
      : [],
  );
}

/** Splits an edit into its typing (merged, own undo) and everything else (the project's UndoStack). */
export function splitTyping(body: OperationBody): { typing: OperationBody | null; rest: OperationBody | null } {
  const typing = body.steps.filter((step): step is TextStep => step.kind === 'text');
  if (!typing.length) return { typing: null, rest: body };
  const rest = body.steps.filter(step => step.kind !== 'text');
  const { overlaps: _overlaps, ...plain } = body;
  return { typing: { ...plain, steps: typing }, rest: rest.length ? { ...body, steps: rest } : null };
}

/** One shared text field of one object: where a caret, a selection or an undo applies. */
export interface TextPlace {
  entity: EntityKey;
  path: OperationPath;
}
/** What the active shared project offers to text fields (SharedProject). */
export interface SharedTextOwner {
  readonly textSessions: TextSessions | null;
  undoTyping(place: TextPlace, direction: 'undo' | 'redo'): boolean;
}
type ActiveOwner = () => SharedTextOwner | null;
let activeOwner: ActiveOwner = () => null;
const activeSessions = (): TextSessions | null => activeOwner()?.textSessions ?? null;
export function connectSharedText(owner: ActiveOwner): void {
  activeOwner = owner;
}
/** The field, when people type in it together right now (a room with the text rules); null otherwise. */
export function sharedTextPlace(entity: EntityKey, path: OperationPath): TextPlace | null {
  return activeSessions() && sharedTextField(entity, path) ? { entity, path } : null;
}
const samePlace = (cursor: TextPlace, place: TextPlace): boolean =>
  cursor.entity === place.entity && JSON.stringify(cursor.path) === JSON.stringify(place.path);

/** Carets of this tab in shared text, sent with presence. */
let caret: TextCursor | null = null;
/** The caret or selection of this person in a shared text field changed (null: the field lost focus). */
export function shareTextCaret(entity: EntityKey, path: OperationPath, anchor: number, head: number): void;
export function shareTextCaret(entity: null): void;
export function shareTextCaret(entity: EntityKey | null, path?: OperationPath, anchor = 0, head = anchor): void {
  caret = entity && path ? (activeSessions()?.cursor(entity, path, anchor, head) ?? null) : null;
}
/** Presence fields of this tab. */
export const ownTextCaret = (): { text?: TextCursor } => (caret ? { text: caret } : {});
/** Where another person's caret is in the text this device shows, or null (another epoch, another field). */
export function resolveTextCaret(cursor: TextCursor | undefined): { anchor: number; head: number } | null {
  return cursor ? (activeSessions()?.resolve(cursor) ?? null) : null;
}
/** This person's own caret in the field as the text is now, after others typed before it; null when elsewhere. */
export const ownTextCaretIn = (place: TextPlace): { anchor: number; head: number } | null =>
  caret && samePlace(caret, place) ? resolveTextCaret(caret) : null;
/** This person's last typing in the field taken back or restored; others' typing stays. False when there is none. */
export function undoSharedText(entity: EntityKey, path: OperationPath, direction: 'undo' | 'redo' = 'undo'): boolean {
  return activeOwner()?.undoTyping({ entity, path }, direction) ?? false;
}
