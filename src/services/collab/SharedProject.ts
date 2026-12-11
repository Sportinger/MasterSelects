import { isCommentKey } from '../../collab/comments/commentKeys';
import {
  CollabClient,
  containOperation,
  type CollabClientEvents,
  type CollabClientState,
  type ContainedOperations,
  type ProjectClient,
  type OutboxEntry,
  type RetainedOperation,
} from '../../collab/client/CollabClient';
import { aggregateWrites, readAggregate, rootKey, sameContent, type EntityReader } from '../../collab/operations/aggregate';
import {
  writePath,
  type LostStep,
  type OverwrittenValue,
  type RejectionCode,
} from '../../collab/operations/applyOperation';
import { deriveOperation } from '../../collab/operations/deriveOperation';
import { overlapsBefore, planUndo, walkOverlaps } from '../../collab/operations/undoOperation';
import type { OperationAuthor, OperationBody, SubmitRefusal } from '../../collab/protocol';
import type { ConfirmedOperation } from '../../collab/replica/Replica';
import { TabMirror } from '../../collab/tabs/TabMirror';
import type { StoredReferences, TabState } from '../../collab/tabs/tabProtocol';
import { Logger } from '../logger';
import type {
  CheckoutResult,
  EntityDTO,
  EntityKey,
  JsonValue,
  RecordReference,
  SharedRevisionPosition,
} from '../project/repository/contracts';
import type {
  LogicalEntityChange,
  ProjectTransactionCoordinator,
  SharedProjectBinding,
  SharedRevision,
} from '../project/repository/transaction/ProjectTransactionCoordinator';
import { isAgentRevisionSource, isSystemRevisionSource } from '../project/repository/transaction/historyNavigationPlan';
import { UndoStack, type TypingPlace } from './UndoStack';
import { compactedOwnSteps, openSharedText, splitTyping } from './text/collabText';
import type { TextSessions } from '../../collab/text/textSessions';
import { msg, t } from '../../i18n';

const log = Logger.create('SharedProject');

/** Something an edit did not do as typed. Never resolved silently: the author always gets one of these. */
export type CollabNotice =
  | { kind: 'rejected'; label: string; code: RejectionCode | SubmitRefusal; entities: EntityKey[]; body: OperationBody }
  | { kind: 'lost'; label: string; steps: LostStep[]; body: OperationBody }
  /** Someone replaced a value this person had just set; `value` is the own one, to bring back. */
  | {
      kind: 'overwritten';
      label: string;
      by: OperationAuthor;
      /** Their assistant did it. */ agent?: boolean;
      values: OverwrittenValue[];
    }
  /** What the own value belonged to was deleted meanwhile. */
  | { kind: 'restore-failed'; label: string }
  | { kind: 'undo-kept'; label: string; steps: LostStep[] }
  | { kind: 'undo-blocked'; label: string; entities: EntityKey[] }
  /** This editor stays behind the others until the page reloads. */
  | { kind: 'not-shown' };

/** A replaced field can be put back. What someone deleted comes back through their undo. */
export const canRestore = (value: OverwrittenValue): boolean => typeof value.path.at(-1) === 'string';

export interface SharedProjectHooks {
  /** Shows changed entities in the editor. Never called for what the person's own edit already shows. */
  project(changes: readonly LogicalEntityChange[]): void;
  notice(notice: CollabNotice): void;
  /** Leaves out what an edit only picked up from the live preview of someone else's unfinished edit. */
  ownPart?(body: OperationBody): OperationBody;
  /** `project` failed; its changes wait in the coordinator. */
  unshown?(): void;
  /** False while the editor cannot take changes of others; call `coordinator.releaseShared()` afterwards. */
  ready?(): boolean;
}

const OUTBOX_BLOCK = 32;
const outboxJournal = (block: number): string => `collab/outbox/${block}`;
interface OutboxBlock {
  entries: Omit<OutboxEntry, 'body'>[];
}
interface OutboxIndex {
  first: number;
  next: number;
}
const OUTBOX_INDEX = 'collab/outbox',
  retainedJournal = (slot: number): string => `collab/retained/${slot}`;
const RETAINED_BLOCK = 50,
  RETAINED_SLOTS = 48;
const retainedSlot = (entry: { ordinal: number }): number =>
  Math.floor(entry.ordinal / RETAINED_BLOCK) % RETAINED_SLOTS;
/**
 * `device`: the project is shared; this tab speaks for the device. `local`: not shared, only several tabs; nothing
 * about it reaches the files. `mirror`: another tab writes the files and speaks for this one.
 */
/** What an older version brings back: the project itself, not comments or the proofs and results derived from sources. */
const versionedKey = (key: EntityKey): boolean => !isCommentKey(rootKey(key)) && !key.startsWith('source-identity:') && !key.startsWith('result:');

export type SharingMode = 'device' | 'local' | 'mirror';
export interface StoredOutbox {
  outbox: OutboxEntry[];
  nextOrdinal: number;
  retained?: RetainedOperation[];
}

/** Own unconfirmed operations as stored, without those the stored history already contains. */
export async function readOutbox(
  readJournal: (id: string) => Promise<JsonValue | null>,
  confirmedOrdinal: number,
): Promise<StoredOutbox> {
  const retained: RetainedOperation[] = [];
  const slots = await Promise.all(
    Array.from({ length: RETAINED_SLOTS }, (_, slot) => readJournal(retainedJournal(slot))),
  );
  for (const slot of slots) {
    const stored = slot as unknown as { entries: Omit<RetainedOperation, 'body'>[] } | null;
    for (const entry of stored?.entries ?? [])
      retained.push({ ...entry, body: JSON.parse(entry.payload) as OperationBody });
  }
  retained.sort((a, b) => a.sequence - b.sequence);
  const index = (await readJournal(OUTBOX_INDEX)) as unknown as OutboxIndex | null;
  if (!index) return { outbox: [], nextOrdinal: confirmedOrdinal + 1, retained };
  const outbox: OutboxEntry[] = [];
  for (
    let block = Math.floor(index.first / OUTBOX_BLOCK);
    block <= Math.floor((index.next - 1) / OUTBOX_BLOCK);
    block++
  ) {
    const stored = (await readJournal(outboxJournal(block))) as unknown as OutboxBlock | null;
    for (const entry of stored?.entries ?? [])
      if (entry.ordinal > confirmedOrdinal && entry.ordinal >= index.first)
        outbox.push({ ...entry, body: JSON.parse(entry.payload) as OperationBody });
  }
  return {
    outbox,
    nextOrdinal: Math.max(index.next, confirmedOrdinal + 1, (outbox.at(-1)?.ordinal ?? 0) + 1),
    retained,
  };
}

/** One open project that other people edit too: connects the repository, the replica and the editor. */
export class SharedProject<Client extends ProjectClient = CollabClient> implements SharedProjectBinding {
  client!: Client;
  private mode: SharingMode;
  private events: CollabClientEvents;
  private readonly coordinator: ProjectTransactionCoordinator;
  private hooks: SharedProjectHooks;
  private readonly undoStack = new UndoStack();
  /** Typing together in text fields (rooms with the text rules); its undo is per field, apart from `undoStack`. */
  textSessions: TextSessions | null = null;
  private ownOrdinal: number;
  /** Contained operations at the last published revision. */
  private devices: Map<string, string>;
  private nextOrdinal = 1;
  /** Operations per stored outbox block. */
  private readonly storedBlocks = new Map<number, string[]>();
  /** What the author was already told about an own operation. */
  private readonly reported = new Map<string, string>();
  /** Record references of own results. They describe this disk, so operations do not carry them. */
  private readonly references = new Map<EntityKey, RecordReference[]>();
  private constructor(
    coordinator: ProjectTransactionCoordinator,
    mode: SharingMode,
    position: { ownOrdinal: number; devices: ContainedOperations },
    hooks: SharedProjectHooks,
    events: CollabClientEvents,
  ) {
    this.coordinator = coordinator;
    this.mode = mode;
    this.hooks = hooks;
    this.events = events;
    this.ownOrdinal = position.ownOrdinal;
    this.devices = new Map(position.devices);
    for (const step of walkOverlaps(
      coordinator.getEntities(),
      coordinator
        .recentSteps()
        .map(({ revisionId, source, changes }) => ({ operationId: revisionId, source, writes: changes })),
    ))
      this.undoStack.edited(step.operationId, step.source, step.writes, step.overlaps);
  }
  /** This tab writes the files and speaks for the device. */
  static open(
    coordinator: ProjectTransactionCoordinator,
    deviceId: string,
    position: SharedRevisionPosition,
    /** `rules`: of the room (RoomRecord.rules). */
    stored: StoredOutbox & { rules?: number },
    hooks: SharedProjectHooks,
    events: CollabClientEvents = {},
    mode: 'device' | 'local' = 'device',
  ): SharedProject {
    const project = new SharedProject(coordinator, mode, position, hooks, events);
    project.connectDevice(deviceId, {
      sequence: position.sequence,
      lineage: position.lineage,
      devices: position.devices,
      entities: coordinator.getEntities(),
      ...stored,
    });
    project.bind();
    return project;
  }
  /** Works through the tab that writes the files. */
  static mirror(
    coordinator: ProjectTransactionCoordinator,
    state: TabState,
    hooks: SharedProjectHooks,
    events: CollabClientEvents = {},
  ): SharedProject<TabMirror> {
    const project = new SharedProject<TabMirror>(
      coordinator,
      'mirror',
      { ownOrdinal: 0, devices: state.devices },
      hooks,
      events,
    );
    project.client = new TabMirror(state, project.clientEvents());
    project.bind();
    return project;
  }
  /** The writing tab is gone and this one takes its place. `missing`: what the files lack of the confirmed state. */
  static takeOver(
    project: SharedProject<TabMirror>,
    mode: 'device' | 'local',
    deviceId: string,
    retained: readonly RetainedOperation[],
    missing: readonly LogicalEntityChange[],
    hooks: SharedProjectHooks,
    events: CollabClientEvents = {},
  ): SharedProject {
    const next = project as unknown as SharedProject,
      state = project.client.handover(),
      known = new Set(state.retained.map(entry => entry.operationId));
    project.client.disconnect();
    next.mode = mode;
    next.hooks = hooks;
    next.events = events;
    next.connectDevice(deviceId, {
      ...state,
      retained: [
        ...retained.filter(entry => !known.has(entry.operationId) && entry.sequence <= state.sequence),
        ...state.retained,
      ],
    });
    if (missing.length)
      next.publish(
        {
          revisionId: crypto.randomUUID(),
          label: msg('Edits of a closed tab'),
          source: 'background',
          createdAt: Date.now(),
          changes: missing.map(change => next.withReferences(change)),
        },
        state.sequence,
      );
    next.storedBlocks.clear();
    next.storeOutbox(state.outbox, state.nextOrdinal);
    // What still waited for this editor keeps waiting under the new hooks.
    next.show([]);
    return next;
  }
  private connectDevice(deviceId: string, state: CollabClientState): void {
    this.nextOrdinal = state.nextOrdinal;
    for (const entry of state.retained ?? []) this.storedRetained.set(retainedSlot(entry), entry.operationId);
    this.client = new CollabClient(deviceId, state, this.clientEvents()) as ProjectClient as Client;
  }
  private bind(): void {
    const { pending: outbox, replica } = this.client;
    this.textSessions = openSharedText(this);
    this.coordinator.bindShared(this);
    if (this.mode !== 'mirror')
      for (const step of walkOverlaps(
        replica.entities,
        outbox.map(({ operationId, body }) => ({
          operationId,
          source: body.source,
          writes: replica.pendingWrites(operationId) ?? [],
        })),
      ))
        this.undoStack.edited(step.operationId, step.source, step.writes, step.overlaps);
    // Edits made before the last close, or in another tab, that are not confirmed yet.
    this.show([
      ...new Set(
        outbox.flatMap(entry => (replica.pendingWrites(entry.operationId) ?? []).map(write => write.entityKey)),
      ),
    ]);
  }
  private clientEvents(): CollabClientEvents {
    const { events } = this;
    return {
      ...events,
      confirmed: (operations, visible) => {
        this.confirmed(operations);
        this.show(visible.map(write => write.entityKey));
        this.textSessions?.refresh(compactedOwnSteps(operations));
        events.confirmed?.(operations, visible);
      },
      changed: visible => {
        this.show(visible.map(write => write.entityKey));
        this.textSessions?.refresh();
        events.changed?.(visible);
      },
      references: references => {
        for (const [key, value] of references) this.references.set(key, value);
      },
      refused: (entry, code, visible) => {
        this.undoStack.removed(entry.operationId);
        this.storedBlocks.clear();
        this.storeOutbox(this.client.pending, this.nextOrdinal);
        this.show(visible.map(write => write.entityKey));
        this.textSessions?.refresh();
        if (this.client.isMine(entry.operationId))
          this.hooks.notice({ kind: 'rejected', label: entry.body.label, code, entities: [], body: entry.body });
        events.refused?.(entry, code, visible);
      },
      reset: (sequence, visible, confirmed) => {
        this.devices = new Map(this.client.order.devices);
        this.publish(
          {
            revisionId: crypto.randomUUID(),
            label: msg('Catch up with the shared project'),
            source: 'background',
            createdAt: Date.now(),
            changes: confirmed.map(write => this.withReferences(write)),
          },
          sequence,
        );
        this.show(visible.map(write => write.entityKey));
        this.textSessions?.refresh();
        events.reset?.(sequence, visible, confirmed);
      },
      retained: entries => {
        this.storeRetained(entries);
        events.retained?.(entries);
      },
      absorbed: entries => {
        this.ownOrdinal = entries.at(-1)!.ordinal;
        events.absorbed?.(entries);
      },
      outbox: (entries, nextOrdinal) => {
        this.storeOutbox(entries, nextOrdinal);
        events.outbox?.(entries, nextOrdinal);
      },
    };
  }
  /** Records the next step of the shared history. The files of a project that is not shared say nothing about tabs. */
  private publish(revision: Omit<SharedRevision, 'shared'>, sequence: number, undoes?: string): void {
    const { author: _author, ...plain } = revision;
    this.coordinator.publishSharedRevision(
      this.mode === 'device'
        ? { ...revision, shared: { ...this.position(sequence), ...(undoes ? { undoes } : {}) } }
        : plain,
    );
  }
  /** An undo here, or another tab edited through this one. */
  showEdited(writes: readonly LogicalEntityChange[]): void {
    this.show(writes.map(write => write.entityKey));
  }
  close(): void {
    this.client.disconnect();
    this.coordinator.bindShared(null);
    this.textSessions?.dispose();
  }

  current(key: EntityKey): EntityDTO | null {
    const entity = this.client.replica.entities.get(key) ?? null,
      references = this.references.get(key);
    return entity && references && !entity.references.length ? { ...entity, references } : entity;
  }
  /** `reader`: the state the person saw, which can lack changes others made to the objects held during this edit. */
  commit(
    edit: { label: string; source: string; changes: readonly LogicalEntityChange[] },
    reader: EntityReader = this.coordinator.getEntities(),
  ): void {
    const references: StoredReferences = edit.changes.flatMap(({ entityKey, after }) =>
      after?.references.length ? [[entityKey, [...after.references]]] : [],
    );
    for (const [key, value] of references) this.references.set(key, value);
    if (references.length) this.client.sendReferences(references);
    if (!this.mayEdit(edit.changes.map(change => change.entityKey))) {
      this.hooks.notice({
        kind: 'rejected',
        label: edit.label,
        code: 'role',
        entities: [],
        body: { rules: this.client.rules, label: edit.label, source: edit.source, createdAt: Date.now(), steps: [] },
      });
      return;
    }
    const derived = deriveOperation(edit.changes, reader, {
      label: edit.label,
      source: edit.source,
      createdAt: Date.now(),
      rules: this.client.rules,
      ...(this.textSessions ? { text: this.textSessions.maker } : {}),
    });
    if (!derived) return;
    const { typing, rest } = splitTyping(this.hooks.ownPart?.(derived.body) ?? derived.body),
      body = rest ?? { ...derived.body, steps: [] };
    // Typing first: it is already in its text session, and sending can hand in answers of the room, which must find
    // it among the own operations (else the session drops it as not placed, and its undo with it).
    const typed = typing !== null && this.submitTyping(typing);
    if (body.steps.length) this.submitEdit(edit, body, derived.intentful, !typing);
    // The project's Undo reaches the typing first, as before: it was the last thing done in the field.
    if (typed)
      for (const step of typing.steps) if (step.kind === 'text') this.undoStack.typed({ entity: step.entity, path: step.path });
  }
  /** `interrupts`: the edit ends a run of typing (an edit that comes with the typing itself does not). */
  private submitEdit(edit: { label: string; source: string }, body: OperationBody, intentful: boolean, interrupts = true): void {
    if (!intentful)
      log.info(`"${edit.label}" is shared as plain clip values: its timeline intent could not be expressed exactly`);
    const operationId = crypto.randomUUID(),
      outcome = this.client.submit(operationId, body, this.scope());
    if (outcome.status === 'applied' && interrupts) this.textSessions?.interrupt();
    if (outcome.status === 'applied')
      this.undoStack.edited(
        operationId,
        edit.source,
        outcome.writes,
        overlapsBefore(this.client.replica.entities, outcome.writes),
      );
    this.report(operationId, body, outcome);
  }
  /**
   * Typing in shared text: merged with the others' typing and taken back by its text session (per field and
   * person). True when it applied here; a person's input is then marked in `undoStack` by `commit`.
   */
  submitTyping(body: OperationBody): boolean {
    const operationId = crypto.randomUUID(),
      outcome = this.client.submit(operationId, body, this.scope(), writes => this.showEdited(writes));
    this.lastTyping = operationId;
    this.report(operationId, body, outcome);
    return outcome.status === 'applied';
  }
  private lastTyping = '';
  /** Ctrl+Z inside a shared text field: this person's last typing there, apart from the project's other steps. */
  undoTyping(place: TypingPlace, direction: 'undo' | 'redo'): boolean {
    if (!this.textSessions?.undo(place.entity, place.path, direction)) return false;
    this.undoStack.movedTyping(direction, place);
    return true;
  }
  /** Puts back own values someone replaced. An ordinary edit: the timeline rules apply and it can be undone. */
  restoreValues(values: readonly OverwrittenValue[], label: string): void {
    const entities = this.client.replica.entities,
      changes: LogicalEntityChange[] = [];
    for (const entity of new Set(values.map(value => value.entity))) {
      const current = readAggregate(entities, entity),
        own = values.filter(value => value.entity === entity && canRestore(value));
      if (!current || !own.length) continue;
      changes.push(
        ...aggregateWrites(entities, entity, {
          ...current,
          value: own.reduce((result, { path, value }) => writePath(result, path, value), current.value),
        }),
      );
    }
    if (!changes.length) {
      this.hooks.notice({ kind: 'restore-failed', label });
      return;
    }
    const after = new Map(changes.map(change => [change.entityKey, change.after]));
    this.commit(
      { label, source: 'user', changes },
      { get: key => (after.has(key) ? (after.get(key) ?? undefined) : entities.get(key)) },
    );
    this.show(changes.map(change => change.entityKey));
  }
  /**
   * Sets the project back to an older version as one ordinary edit: the timeline rules apply, the others
   * get it like any edit and Undo takes it back. Comments and derived source data stay as they are now.
   * Returns how many entities changed.
   */
  restoreVersion(target: ReadonlyMap<EntityKey, EntityDTO>, label: string): number {
    const entities = this.client.replica.entities, changes: LogicalEntityChange[] = [];
    for (const entityKey of new Set([...entities.keys(), ...target.keys()])) {
      if (!versionedKey(entityKey)) continue;
      const before = entities.get(entityKey) ?? null, after = target.get(entityKey) ?? null;
      if (!sameContent(before, after)) changes.push({ entityKey, before, after });
    }
    if (!changes.length) return 0;
    if (!this.mayEdit(changes.map(change => change.entityKey))) throw new Error(t('Only people who may edit this project can keep an older version.'));
    const after = new Map(changes.map(change => [change.entityKey, change.after]));
    this.commit({ label, source: 'user', changes }, { get: key => after.has(key) ? after.get(key) ?? undefined : entities.get(key) });
    this.show(changes.map(change => change.entityKey));
    return changes.length;
  }
  repeat(body: OperationBody): boolean {
    if (!this.mayEdit(body.steps.map(step => step.entity))) return false;
    const operationId = crypto.randomUUID(),
      outcome = this.client.submit(operationId, { ...body, createdAt: Date.now() }, this.scope(), writes =>
        this.showEdited(writes),
      );
    if (outcome.status !== 'applied') return outcome.status === 'redundant';
    this.undoStack.edited(
      operationId,
      body.source,
      outcome.writes,
      overlapsBefore(this.client.replica.entities, outcome.writes),
    );
    this.report(operationId, body, outcome);
    return true;
  }
  /** Known once the room answered; until then edits wait in the outbox. */
  private mayEdit(entities: readonly EntityKey[]): boolean {
    const { member } = this.client;
    return (
      !member ||
      member.role === 'edit' ||
      member.role === 'manage' ||
      (member.role === 'comment' && entities.every(key => isCommentKey(key, member.memberId)))
    );
  }
  private scope(): 'edit' | 'comment' {
    return this.client.member?.role === 'comment' ? 'comment' : 'edit';
  }
  ready(): boolean {
    return this.hooks.ready?.() ?? true;
  }
  settled(changes: readonly LogicalEntityChange[]): void {
    try {
      this.hooks.project(changes);
    } catch (error) {
      this.coordinator.holdUnshown(changes);
      log.error('Changes of others could not be shown; trying again', error);
      this.hooks.unshown?.();
    }
  }

  availability(): { canUndo: boolean; canRedo: boolean } {
    return { canUndo: this.undoStack.canUndo, canRedo: this.undoStack.canRedo };
  }
  async navigate(direction: 'undo' | 'redo'): Promise<CheckoutResult | null> {
    const step = this.undoStack.take(direction);
    if (!step) return null;
    this.textSessions?.interrupt();
    if (step.typing) {
      // Nothing left to take back there (the text was replaced meanwhile): the next step is tried instead.
      if (!this.textSessions?.undo(step.typing.entity, step.typing.path, direction)) return this.navigate(direction);
      this.undoStack.reversedTyping(direction, step.typing);
      return { status: 'applied', revisionId: this.lastTyping };
    }
    const label = direction === 'undo' ? msg('Undo') : msg('Redo'),
      last = step.operations.at(-1)!;
    const plan = planUndo(this.client.replica.entities, step.operations, {
      label,
      source: step.source,
      createdAt: Date.now(),
      undoes: last.operationId,
    });
    if (plan.status === 'blocked') {
      if (step.refused) return this.navigate(direction);
      this.undoStack.restore(direction, step);
      this.hooks.notice({ kind: 'undo-blocked', label, entities: plan.entities });
      return { status: 'failed', revisionId: last.operationId, error: plan.code };
    }
    if (plan.kept.length) this.hooks.notice({ kind: 'undo-kept', label, steps: plan.kept });
    if (plan.status === 'nothing') return { status: 'cancelled', revisionId: last.operationId };
    const operationId = crypto.randomUUID(),
      outcome = this.client.submit(operationId, plan.body, this.scope(), writes => this.showEdited(writes));
    this.reported.set(operationId, JSON.stringify(plan.kept));
    if (outcome.status !== 'applied') return { status: 'failed', revisionId: last.operationId, error: outcome.status };
    this.undoStack.reversed(
      direction,
      step.source,
      operationId,
      outcome.writes,
      overlapsBefore(this.client.replica.entities, outcome.writes),
    );
    return { status: 'applied', revisionId: operationId };
  }

  private confirmed(operations: readonly ConfirmedOperation[]): void {
    for (const operation of operations) {
      const { outcome, body } = operation,
        mine = operation.own && this.client.isMine(operation.operationId);
      containOperation(this.devices, operation.author.deviceId, operation.operationId);
      const entry = this.client.pending.find(candidate => candidate.operationId === operation.operationId);
      if (entry) this.ownOrdinal = Math.max(this.ownOrdinal, entry.ordinal);
      if (outcome.status === 'applied') {
        if (mine) this.undoStack.confirmed(operation.operationId, outcome.writes);
        this.publish(
          {
            revisionId: operation.operationId,
            label: body!.label,
            source: body!.source,
            createdAt: operation.acceptedAt,
            author: operation.author,
            changes: outcome.writes.map(write => this.withReferences(write)),
          },
          operation.sequence,
          body!.undoes,
        );
      } else if (mine) this.undoStack.removed(operation.operationId);
      if (mine && body) {
        this.report(operation.operationId, body, outcome);
        this.reported.delete(operation.operationId);
      }
      if (
        !mine &&
        operation.author.deviceId !== this.client.deviceId &&
        outcome.status === 'applied' &&
        outcome.overwritten.length &&
        !isSystemRevisionSource(body!.source)
      ) {
        const mine = outcome.overwritten.filter(value => this.setByMe(value));
        if (mine.length)
          this.hooks.notice({
            kind: 'overwritten',
            label: body!.label,
            by: operation.author,
            ...(isAgentRevisionSource(body!.source) ? { agent: true } : {}),
            values: mine,
          });
      }
    }
    for (const operation of operations)
      if (operation.own && this.client.isMine(operation.operationId)) this.rememberOwn(operation);
  }
  private position(sequence: number): SharedRevisionPosition {
    return {
      sequence,
      ownOrdinal: this.ownOrdinal,
      lineage: [...this.client.order.lineage],
      devices: [...this.devices],
    };
  }
  private readonly recentOwn: { body: OperationBody; at: number }[] = [];
  private rememberOwn(operation: ConfirmedOperation): void {
    if (!operation.body) return;
    this.recentOwn.push({ body: operation.body, at: operation.sequence });
    if (this.recentOwn.length > 100) this.recentOwn.shift();
  }
  /** An unseen value that was replaced is mine when one of my recent operations wrote that place. */
  private setByMe(value: OverwrittenValue): boolean {
    const path = JSON.stringify(value.path);
    return this.recentOwn.some(({ body }) =>
      body.steps.some(
        step =>
          step.entity === value.entity &&
          (step.kind === 'place'
            ? value.path.length === 1 &&
              (step.value as unknown as Record<string, unknown>)[value.path[0] as string] === value.value
            : !value.path.length ||
              ('path' in step &&
                JSON.stringify(step.kind === 'insert' ? [...step.path, { id: step.id }] : step.path).startsWith(
                  path.slice(0, -1),
                ))),
      ),
    );
  }
  private withReferences(write: LogicalEntityChange): LogicalEntityChange {
    const references = this.references.get(write.entityKey);
    return write.after && references && !write.after.references.length
      ? { ...write, after: { ...write.after, references } }
      : write;
  }
  private report(operationId: string, body: OperationBody, outcome: ConfirmedOperation['outcome']): void {
    if (isSystemRevisionSource(body.source)) return;
    // Typing laid over a text snapshot is typed in again by the text session (collabText.ts), nothing is lost.
    if (outcome.status === 'applied') outcome = { ...outcome, lost: outcome.lost.filter(step => step.reason !== 'compacted') };
    const told = JSON.stringify(outcome.status === 'applied' ? outcome.lost : outcome.status);
    if (this.reported.get(operationId) === told) return;
    this.reported.set(operationId, told);
    if (outcome.status === 'rejected')
      this.hooks.notice({ kind: 'rejected', label: body.label, code: outcome.code, entities: outcome.entities, body });
    else if (outcome.status === 'applied' && outcome.lost.length)
      this.hooks.notice(
        body.undoes
          ? { kind: 'undo-kept', label: body.label, steps: outcome.lost }
          : { kind: 'lost', label: body.label, steps: outcome.lost, body },
      );
  }
  private show(keys: readonly EntityKey[]): void {
    const changes = this.coordinator.applyShared(keys);
    if (changes.length) this.settled(changes);
  }

  private readonly storedRetained = new Map<number, string>();
  /** A ring of blocks by local count: one confirmation rewrites one block. */
  private storeRetained(entries: readonly RetainedOperation[]): void {
    if (this.mode !== 'device') return;
    const slots = new Map<number, Omit<RetainedOperation, 'body'>[]>();
    for (const { body: _body, ...entry } of entries) {
      const slot = retainedSlot(entry),
        list = slots.get(slot);
      if (list) list.push(entry);
      else slots.set(slot, [entry]);
    }
    for (const slot of new Set([...this.storedRetained.keys(), ...slots.keys()])) {
      const list = slots.get(slot) ?? [],
        signature = `${list.length ? list.at(-1)!.operationId : ''}`;
      if (this.storedRetained.get(slot) === signature) continue;
      this.storedRetained.set(slot, signature);
      this.coordinator.appendJournal(retainedJournal(slot), { entries: list } as unknown as JsonValue);
    }
  }
  /** Writes only the block that changed, so hours of offline work do not rewrite the whole outbox per edit. */
  private storeOutbox(entries: readonly OutboxEntry[], nextOrdinal: number): void {
    this.nextOrdinal = nextOrdinal;
    if (this.mode !== 'device') return;
    const blocks = new Map<number, Omit<OutboxEntry, 'body'>[]>();
    for (const { body: _body, ...entry } of entries) {
      const block = Math.floor(entry.ordinal / OUTBOX_BLOCK),
        list = blocks.get(block);
      if (list) list.push(entry);
      else blocks.set(block, [entry]);
    }
    for (const [block, list] of blocks) {
      // Entries leave from the front, where the index hides them; only other changes need a write.
      const ids = list.map(entry => entry.operationId),
        stored = this.storedBlocks.get(block);
      if (stored && ids.every((id, index) => stored[stored.length - ids.length + index] === id)) continue;
      this.storedBlocks.set(block, ids);
      this.coordinator.appendJournal(outboxJournal(block), { entries: list } as unknown as JsonValue);
    }
    for (const block of this.storedBlocks.keys()) if (!blocks.has(block)) this.storedBlocks.delete(block);
    this.coordinator.appendJournal(OUTBOX_INDEX, { first: entries[0]?.ordinal ?? nextOrdinal, next: nextOrdinal });
  }
}
