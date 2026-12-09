/**
 * This device's side of shared text: one Yjs document per text field someone here edits. It turns finished
 * inputs into `text` steps, keeps undo per person (Y.UndoManager, apart from the project's UndoStack), turns
 * caret and selection into positions that survive others' typing, and lays input on again after a size snapshot.
 * Loaded on demand (it imports Yjs); collab code reaches it through services/collab/text/collabText.ts.
 */
import * as Y from 'yjs';
import type { EntityKey } from '../../services/project/repository/contracts';
import { readAggregate, type EntityReader } from '../operations/aggregate';
import type { OperationBody, OperationPath, TextStep } from '../protocol';
import { readAt, validState } from './applyTextStep';
import { readSharedTextState, seedEpoch, sharedTextField, type SharedTextField, type SharedTextState } from './sharedText';
import { textEdits, mapIndex, type TextEdit } from './textDiff';
import type { TextStepMaker } from '../operations/deriveOperation';
import { yjsTextEngine as engine, fromBase64, isIncomplete, seedDoc, textOf, toBase64, TEXT_TYPE } from './yjsTextEngine';

export interface TextSessionHost {
  /** What this device shows: the confirmed state with its own unconfirmed operations on top. */
  visible: EntityReader;
  /** The state all members agree on. A new epoch is seeded only from it, never from text typed here. */
  confirmed(): EntityReader;
  /** Own unconfirmed operations, oldest first. They hold typing a snapshot may have left out, also after a reload. */
  pending(): readonly OperationBody[];
  /** Sends typing that is no editor edit: undo, redo, input laid on again. */
  submit(step: TextStep, label: string): void;
  log(message: string): void;
}
/** A caret or selection of one person, kept in presence. Positions are Yjs relative positions (base64). */
export interface TextCursor {
  entity: EntityKey;
  path: OperationPath;
  epoch: string;
  anchor: string;
  head: string;
}
export const RELAY_LABEL = 'Typing kept over a text snapshot';
const LOCAL = 'local typing';

/** A copy of a stored state in a document with its own client id, ready for typing. */
function docOf(state: string): Y.Doc {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, fromBase64(state));
  return doc;
}

class FieldSession {
  readonly entity: EntityKey;
  readonly field: SharedTextField;
  epoch = '';
  doc = new Y.Doc();
  undo!: Y.UndoManager;
  /** Own updates of the current epoch, for laying them on again should a snapshot leave them out. */
  own: Uint8Array[] = [];
  private collected: Uint8Array[] = [];
  constructor(entity: EntityKey, field: SharedTextField) {
    this.entity = entity;
    this.field = field;
  }
  get text(): Y.Text {
    return this.doc.getText(TEXT_TYPE);
  }
  /** Starts over on another document; the undo history of the old one ends with it. */
  reset(epoch: string, doc: Y.Doc): void {
    this.undo?.destroy();
    this.doc.destroy();
    this.epoch = epoch;
    this.doc = doc;
    this.own = [];
    this.collected = [];
    // One group per uninterrupted run of typing in this field, not per time: the project's UndoStack holds one step
    // for such a run (UndoStack.typed), and TextSessions.interrupt ends the run.
    this.undo = new Y.UndoManager(this.text, { trackedOrigins: new Set([LOCAL]), captureTimeout: Number.POSITIVE_INFINITY });
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === LOCAL || origin === this.undo) this.collected.push(update);
    });
  }
  /** The typing made since the last call, as one step. */
  take(): TextStep | null {
    if (!this.collected.length) return null;
    const update = this.collected.length === 1 ? this.collected[0]! : Y.mergeUpdates(this.collected);
    this.collected = [];
    this.own.push(update);
    return { kind: 'text', entity: this.entity, path: this.field.text, epoch: this.epoch, update: toBase64(update) };
  }
  /** Applies edits given in positions of the current text, as one local transaction. */
  type(edits: readonly TextEdit[]): void {
    this.doc.transact(() => {
      for (const edit of edits.toReversed()) {
        if (edit.remove) this.text.delete(edit.at, edit.remove);
        if (edit.insert) this.text.insert(edit.at, edit.insert);
      }
    }, LOCAL);
  }
}

export class TextSessions {
  private readonly host: TextSessionHost;
  private readonly sessions = new Map<string, FieldSession>();
  constructor(host: TextSessionHost) {
    this.host = host;
  }

  /** For deriveOperation: a finished input in a shared text field as a `text` step. */
  readonly maker: TextStepMaker = (entity, path, before, after) => {
    const field = sharedTextField(entity, path),
      session = field && this.session(entity, field);
    if (!session) return null;
    const key = sessionKey(entity, path);
    if (this.lastTyped !== key) session.undo.stopCapturing();
    this.lastTyped = key;
    const current = textOf(session.doc);
    let { edits } = textEdits(before, after);
    // Others typed while this input was made: its edits move with the text they were made in.
    if (current !== before) {
      const seen = textEdits(before, current).edits;
      edits = edits.map(edit => {
        const at = mapIndex(edit.at, seen);
        return { at, remove: Math.max(0, mapIndex(edit.at + edit.remove, seen) - at), insert: edit.insert };
      });
    }
    session.type(edits);
    return session.take();
  };

  private lastTyped: string | null = null;
  /** Something other than typing happened here (another edit, undo): the next typing starts a new undo group. */
  interrupt(): void {
    this.lastTyped = null;
  }
  /** Takes back this person's last typing in the field; others' typing stays. False when there is none. */
  undo(entity: EntityKey, path: OperationPath, direction: 'undo' | 'redo' = 'undo'): boolean {
    const field = sharedTextField(entity, path),
      session = field && this.session(entity, field);
    if (!session) return false;
    this.interrupt();
    if (direction === 'undo') session.undo.undo();
    else session.undo.redo();
    const step = session.take();
    if (step) this.host.submit(step, direction === 'undo' ? 'Undo typing' : 'Redo typing');
    return step !== null;
  }
  canUndo(entity: EntityKey, path: OperationPath, direction: 'undo' | 'redo' = 'undo'): boolean {
    const session = this.sessions.get(sessionKey(entity, path));
    return !!session && (direction === 'undo' ? session.undo.canUndo() : session.undo.canRedo());
  }

  /** Caret (`anchor` = `head`) or selection in the current text, for presence. */
  cursor(entity: EntityKey, path: OperationPath, anchor: number, head: number): TextCursor | null {
    const field = sharedTextField(entity, path),
      session = field && this.session(entity, field);
    if (!session) return null;
    const position = (index: number) =>
      toBase64(Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(session.text, index)));
    return { entity, path, epoch: session.epoch, anchor: position(anchor), head: position(head) };
  }
  /** Another person's caret in the text as it is here, or null when it belongs to another epoch or is unreadable. */
  resolve(cursor: TextCursor): { anchor: number; head: number } | null {
    const field = sharedTextField(cursor.entity, cursor.path),
      session = field && this.session(cursor.entity, field);
    if (!session || session.epoch !== cursor.epoch) return null;
    const index = (position: string): number | null => {
      try {
        const absolute = Y.createAbsolutePositionFromRelativePosition(
          Y.decodeRelativePosition(fromBase64(position)),
          session.doc,
        );
        return absolute && absolute.type === session.text ? absolute.index : null;
      } catch {
        return null;
      }
    };
    const anchor = index(cursor.anchor),
      head = index(cursor.head);
    return anchor === null || head === null ? null : { anchor, head };
  }

  /**
   * The shown state changed: every open field follows it. `lost`: own `text` steps the shared order just placed
   * after a size snapshot. Fields with own unplaced typing are opened, so such typing is laid on again even when
   * nobody here has the field open (after a reload with typing made offline).
   */
  refresh(lost: readonly TextStep[] = []): void {
    this.lost = lost;
    try {
      for (const step of [...this.host.pending().flatMap(body => body.steps), ...lost]) {
        if (step.kind !== 'text') continue;
        const field = sharedTextField(step.entity, step.path),
          key = sessionKey(step.entity, step.path);
        if (!field || this.sessions.has(key)) continue;
        const session = new FieldSession(step.entity, field);
        // Starts in the epoch the typing was made in, so a snapshot since then is noticed and the typing kept.
        session.reset(step.epoch, new Y.Doc());
        this.sessions.set(key, session);
      }
      for (const session of [...this.sessions.values()]) this.sync(session);
    } finally {
      this.lost = [];
    }
  }
  private lost: readonly TextStep[] = [];
  dispose(): void {
    for (const session of this.sessions.values()) session.reset('', new Y.Doc());
    this.sessions.clear();
  }

  private session(entity: EntityKey, field: SharedTextField): FieldSession | null {
    const key = sessionKey(entity, field.text);
    let session = this.sessions.get(key);
    if (!session) {
      session = new FieldSession(entity, field);
      this.sessions.set(key, session);
    }
    return this.sync(session) ? session : null;
  }

  /** Brings a session to what this device shows. False when the field is gone. */
  private sync(session: FieldSession): boolean {
    const { entity, field } = session,
      value = readAggregate(this.host.visible, entity)?.value,
      text = value === undefined ? undefined : readAt(value, field.text);
    if (typeof text !== 'string') {
      session.reset('', new Y.Doc());
      this.sessions.delete(sessionKey(entity, field.text));
      return false;
    }
    const stored = readSharedTextState(readAt(value!, field.state)),
      valid = validState(engine, stored, text);
    if (!valid) {
      // No merge state yet, or a stale one: seed from the agreed text, as the shared order will.
      const agreed = readAggregate(this.host.confirmed(), entity)?.value,
        confirmedText = agreed === undefined ? undefined : readAt(agreed, field.text),
        seedText = typeof confirmedText === 'string' ? confirmedText : text,
        epoch = seedEpoch(stored?.epoch ?? null, seedText);
      if (session.epoch !== epoch || textOf(session.doc) !== seedText) {
        const seed = seedDoc(seedText);
        session.reset(epoch, docOf(toBase64(Y.encodeStateAsUpdate(seed))));
        seed.destroy();
      }
      return true;
    }
    if (valid.epoch !== session.epoch) {
      const old = session.epoch,
        own = old ? [...session.own, ...this.pendingUpdates(entity, field, old)] : [];
      // An empty document stood for typing of an older epoch that is waiting to be laid on again.
      const placeholder = !session.doc.store.clients.size;
      session.reset(valid.epoch, docOf(valid.state));
      if (old && valid.compacted?.from === old) this.layOnAgain(session, valid, own);
      else if (old && !placeholder)
        this.host.log(`Shared text of ${entity} started over (${old} -> ${valid.epoch}); its undo history ends`);
      return true;
    }
    // Holding the same Yjs state already (the usual case while typing): nothing to merge.
    const known = Y.decodeStateVector(Y.encodeStateVector(session.doc));
    if (known.size === valid.vector.length && valid.vector.every(([client, clock]) => known.get(client) === clock) && textOf(session.doc) === text)
      return true;
    Y.applyUpdate(session.doc, fromBase64(valid.state), 'shared');
    if (textOf(session.doc) !== text || isIncomplete(session.doc)) {
      // This device's typing was not placed (refused, or lost against a replaced text): follow the shared text.
      this.host.log(`Shared text of ${entity} holds typing that was not placed; it follows the shared text again`);
      session.reset(valid.epoch, docOf(valid.state));
    }
    return true;
  }

  private pendingUpdates(entity: EntityKey, field: SharedTextField, epoch: string): Uint8Array[] {
    return [...this.host.pending().flatMap(body => body.steps), ...this.lost]
      .flatMap(step =>
        step.kind === 'text' && step.entity === entity && step.epoch === epoch && sharedTextField(entity, step.path) === field
          ? [fromBase64(step.update)]
          : [],
      );
  }

  /**
   * A size snapshot started a new epoch while own typing of the old one was not placed yet: that typing is laid
   * onto the new epoch as fresh typing. Positions go through the snapshot's seed, whose character i is item (0, i).
   */
  private layOnAgain(session: FieldSession, state: SharedTextState, own: readonly Uint8Array[]): void {
    const alreadyLaid = this.host
      .pending()
      .some(body => body.label === RELAY_LABEL && body.steps.some(step => step.kind === 'text' && step.epoch === state.epoch && step.entity === session.entity));
    if (alreadyLaid || !own.length) return;
    if (!state.compacted?.previous) {
      this.host.log(`Typing in ${session.entity} came after the text snapshot kept its old state; it is lost`);
      return;
    }
    const previous = docOf(state.compacted.previous),
      base = textOf(previous);
    for (const update of own)
      try {
        Y.applyUpdate(previous, update);
      } catch {
        this.host.log(`Typing in ${session.entity} could not be read again after a text snapshot`);
      }
    const typed = textOf(previous);
    previous.destroy();
    if (typed === base) return;
    const { edits, coarse } = textEdits(base, typed);
    if (coarse) this.host.log(`Typing in ${session.entity} is laid on again as one block: it differs too much`);
    const index = (at: number): number => {
      if (!base.length) return at === 0 ? 0 : session.text.length;
      const position = Y.createRelativePositionFromJSON({
        item: { client: 0, clock: Math.min(at, base.length - 1) },
        assoc: at < base.length ? 0 : -1,
      });
      return Y.createAbsolutePositionFromRelativePosition(position, session.doc)?.index ?? session.text.length;
    };
    session.doc.transact(() => {
      for (const edit of edits.toReversed()) {
        // Only characters of the snapshot that are still there are removed; text others typed meanwhile stays.
        for (let at = edit.at + edit.remove - 1; at >= edit.at; at--) {
          const where = index(at),
            item = Y.createRelativePositionFromTypeIndex(session.text, where).item;
          if (item?.client === 0 && item.clock === at) session.text.delete(where, 1);
        }
        if (edit.insert) session.text.insert(index(edit.at), edit.insert);
      }
    }, LOCAL);
    const step = session.take();
    if (step) this.host.submit(step, RELAY_LABEL);
  }
}

const sessionKey = (entity: EntityKey, path: OperationPath): string => `${entity}\n${JSON.stringify(path)}`;
