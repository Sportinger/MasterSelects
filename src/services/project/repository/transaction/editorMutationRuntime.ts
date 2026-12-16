import { resetFlashBoardJournalMembership } from './editorFlashBoardJournal';
import { RepositoryError, type JsonValue } from '../contracts';
import type { RepositorySession } from '../RepositorySession';
import type { TransactionToken } from './ProjectTransactionCoordinator';
import type { StoreMutationBoundary } from './storeMutationBoundary';
import { installStoreMutationBoundary, getRepositoryStore, withRepositoryHydration } from './storeMutationBoundary';
import { isStandIn } from '../../../mediaRuntime/remoteFile';
import { changesOf, changesStoredEntity, prepareDomainMutation, finishDomainMutation, type PreparedDomainMutation } from './domainMutationAdapter';
import { prepareTimelineMutation } from './domainAdapters/timelineAdapter';
import { prepareMediaMutation } from './domainAdapters/mediaAdapter';
import { prepareOtherDomainMutation } from './domainAdapters/otherDomainsAdapter';
import type { TimelineStore } from '../../../../stores/timeline/types';
import type { MediaState } from '../../../../stores/mediaStore/types';
import { assertExclusiveTimelineMutationAllowed } from '../../../../stores/timeline/exclusiveMutationLease';
import { publishEditorContentProjection, readEditorContentPublication } from './editorPublication';
import { domainJson } from '../domains/jsonBoundary';
import { isSourceIdentityDeferred } from '../artifacts/deferredSourceIdentity';
import { queueSourceIdentity } from '../artifacts/queueSourceIdentity';
import { getEditorGestureToken, installEditorGestureEvents } from './editorGestureOwnership';
import { canonicalJson } from '../segments/canonical';
import { projectTimelineMutationToComposition } from './editorCompositionProjection';
import { projectTimelineMutationForTransaction, restoreOffscreenCompositionProjections, type CompositionProjectionRecords } from './editorCompositionRollback';
import { refreshEditorHistoryAvailability } from './editorHistory';
import { playheadState } from '../../../layerBuilder/PlayheadState';
import { TimelineGesturePreview, type GesturePreviewRejection } from './TimelineGesturePreview';
import { revertFieldWrite } from './editorRollbackMerge';
import { Logger } from '../../../logger';
import { reportUnscopedEditorWrite } from './editorUnscopedWrites';
import { isEditRejection } from '../../../editRejection';

const log = Logger.create('EditorMutation');

/**
 * One write of a transaction: the field values before it (`patch`) and after it, for a per-item rollback. A
 * timeline write names the composition whose timeline store it changed: after a composition switch that store
 * holds another composition, and the write must not be reverted into it.
 */
interface RollbackMutation { domain: string; patch: Record<string, unknown>; after: Record<string, unknown>; compositionId?: string | null; }
interface ActionScope {
  token: TransactionToken | null; owns: boolean; label: string; domain: string;
  /** Set on a write that forms its own revision with this source: its transaction begins with its first content. */
  own?: string;
  /** The own-revision scope this scope runs inside: it never joins an outer transaction. */
  owner?: ActionScope;
  /** Background result: when the project cannot take writes, it updates the editor without saving instead of throwing. */
  tolerant?: boolean;
}
type LogicalEntityChange = import('./ProjectTransactionCoordinator').LogicalEntityChange;
/** `token`: the transaction the write went into; a gesture the action joined is not kept on its scope. */
interface PreparedMutation { prepared: PreparedDomainMutation | null; scope: ActionScope; token?: TransactionToken | null; direct: boolean; plan: import('./domainMutationAdapter').DomainMutationPlan; }
interface EditorRuntime {
  session: RepositorySession | null; explicit: TransactionToken | null; scopes: ActionScope[];
  rollbacks: Map<symbol, RollbackMutation[]>; workspace: Record<string, unknown>;
  viewChain: Promise<void>; journalValues: Map<string, JsonValue>;
  sourceJobs: Map<string, { controller: AbortController; file: Blob; session: RepositorySession; complete?: boolean }>;
  sessionListeners: Set<() => void>;
  pendingViews: Map<string, JsonValue>; viewScheduled: boolean; viewError: unknown;
  viewWriting: boolean; workspaceTimer: ReturnType<typeof setInterval> | null;
  /** Modal multi-step operation whose awaited mutations publish as one revision. */
  batch?: TransactionToken | null;
  gestureTokens?: Set<symbol>;
  gesturePreviews?: TimelineGesturePreview;
  /** Gestures whose rejected preview was already logged: one message per gesture, not per pointer sample. */
  gestureRejections?: Set<symbol>;
  /** Per open transaction: its projections of each composition's timeline, for a cancel after a composition switch. */
  compositionProjections?: Map<symbol, CompositionProjectionRecords>;
}
const runtime: EditorRuntime = import.meta.hot?.data?.editorRepositoryRuntime ?? {
  session: null, explicit: null, scopes: [], rollbacks: new Map(), workspace: {}, viewChain: Promise.resolve(), journalValues: new Map(), sourceJobs: new Map(), sessionListeners: new Set(), pendingViews: new Map(), viewScheduled: false, viewError: null, viewWriting: false, workspaceTimer: null,
};
runtime.gestureTokens ??= new Set();
// After a code update with no gesture open, use the current preview class (an old instance keeps old rules).
if (!(runtime.gesturePreviews instanceof TimelineGesturePreview) && !runtime.gestureTokens.size) runtime.gesturePreviews = new TimelineGesturePreview();
runtime.gesturePreviews ??= new TimelineGesturePreview();
runtime.gestureRejections ??= new Set();
runtime.compositionProjections ??= new Map();
function forgetTransaction(token: TransactionToken): void {
  runtime.gesturePreviews!.delete(token); runtime.gestureTokens!.delete(token.owner); runtime.gestureRejections!.delete(token.owner);
  runtime.compositionProjections!.delete(token.owner);
}
function activeCompositionId(): string | null | undefined {
  return (getRepositoryStore('media')?.getState() as MediaState | undefined)?.activeCompositionId;
}
/** The projection records of an open transaction (created on its first timeline projection). */
function projectionsOf(token: TransactionToken | null | undefined): CompositionProjectionRecords | undefined {
  if (!token || !runtime.rollbacks.has(token.owner)) return undefined;
  let records = runtime.compositionProjections!.get(token.owner);
  if (!records) { records = new Map(); runtime.compositionProjections!.set(token.owner, records); }
  return records;
}
/** A drag write that cannot stay a live preview is encoded in full from then on; say why, once per gesture. */
function reportGesturePreviewRejection(token: TransactionToken, rejection: GesturePreviewRejection | false): void {
  if (runtime.gestureRejections!.has(token.owner)) return;
  runtime.gestureRejections!.add(token.owner);
  const { reason, structural } = rejection || { reason: 'rejected by an outdated preview module', structural: false };
  const message = `Gesture preview off for the rest of this drag (${reason}); later samples encode the whole clip`;
  if (structural) log.info(message); else log.warn(message);
}
export function getEditorRepositorySession(): RepositorySession | null { return runtime.session; }
export function getEditorTransactionToken(): TransactionToken | null {
  const top = runtime.scopes.at(-1);
  if (top?.token) return top.token;
  const own = top && ownScopeOf(top);
  // Inside a write that forms its own revision nothing outer (explicit, gesture, batch) is the transaction.
  if (own) return own.token;
  return runtime.explicit ?? getEditorGestureToken() ?? activeEditorBatch();
}
function ownScopeOf(scope: ActionScope): ActionScope | undefined { return scope.own !== undefined ? scope : scope.owner; }
function activeEditorBatch(): TransactionToken | null { return runtime.batch && ownsEditorTransaction(runtime.batch) ? runtime.batch : null; }
export function subscribeEditorRepositorySession(listener: () => void): () => void { runtime.sessionListeners.add(listener); return () => runtime.sessionListeners.delete(listener); }
export function getEditorRepositoryWorkspace(): JsonValue { return domainJson(runtime.workspace); }
export function installEditorRepositorySession(session: RepositorySession, options: { workspace?: JsonValue } = {}): () => void {
  if (runtime.session && runtime.session !== session && runtime.rollbacks.size) throw new RepositoryError('ownership', 'Finish editor transactions before installing another project');
  if (sourceRetryTimer) clearTimeout(sourceRetryTimer); sourceRetryTimer = null;
  runtime.session = session; runtime.workspace = structuredClone(options.workspace ?? {}) as Record<string, unknown>;
  for (const job of runtime.sourceJobs.values()) job.controller.abort(); runtime.sourceJobs.clear();
  runtime.explicit = null; runtime.scopes = []; runtime.rollbacks.clear(); runtime.compositionProjections!.clear(); runtime.journalValues.clear(); resetFlashBoardJournalMembership();
  runtime.pendingViews.clear(); runtime.viewError = null; unsavedWarnings.clear();
  // An absent default view needs no write on every reopen. Later motion still publishes.
  const initialMedia = getRepositoryStore('media')?.getState() as MediaState | undefined;
  const initialTimeline = getRepositoryStore('timeline')?.getState() as TimelineStore | undefined;
  if (initialMedia?.activeCompositionId && initialTimeline) {
    const key = `timeline/${initialMedia.activeCompositionId}/playheadPosition`;
    if (!(key in runtime.workspace)) runtime.workspace[key] = initialTimeline.playheadPosition;
  }
  if (runtime.workspaceTimer) clearInterval(runtime.workspaceTimer);
  runtime.workspaceTimer = setInterval(() => {
    if (runtime.session !== session || readEditorContentPublication().blocked) return;
    const media = getRepositoryStore('media')?.getState() as MediaState | undefined;
    const timeline = getRepositoryStore('timeline')?.getState() as TimelineStore | undefined;
    if (media?.activeCompositionId && timeline) queueEditorRepositoryView(`timeline/${media.activeCompositionId}/playheadPosition`, playheadState.isUsingInternalPosition ? playheadState.position : timeline.playheadPosition);
  }, 1000);
  installStoreMutationBoundary(boundary);
  installEditorGestureEvents();
  scheduleEditorSourceIdentities();
  publishEditorContentProjection(session.coordinator.getStatus());
  for (const listener of runtime.sessionListeners) listener();
  void refreshEditorHistoryAvailability().catch(() => {});
  const unsubscribe = session.coordinator.subscribe(status => {
    if (runtime.session !== session || readEditorContentPublication().blocked) return;
    publishEditorContentProjection(status);
    void refreshEditorHistoryAvailability().catch(() => {});
  });
  return () => {
    unsubscribe();
    if (runtime.session !== session) return;
    if (runtime.rollbacks.size) throw new RepositoryError('ownership', 'Editor transaction remains open during session cleanup');
    if (sourceRetryTimer) clearTimeout(sourceRetryTimer); sourceRetryTimer = null;
    runtime.session = null; installStoreMutationBoundary(null);
    if (runtime.workspaceTimer) clearInterval(runtime.workspaceTimer); runtime.workspaceTimer = null;
    for (const job of runtime.sourceJobs.values()) job.controller.abort(); runtime.sourceJobs.clear();
    for (const listener of runtime.sessionListeners) listener();
  };
}
function session(): RepositorySession { if (!runtime.session) throw new RepositoryError('ownership', 'No editor repository session'); return runtime.session; }
export function beginEditorTransaction(label: string, source = 'user'): TransactionToken {
  const token = session().coordinator.begin(label, source); runtime.rollbacks.set(token.owner, []);
  if (source === 'gesture') runtime.gestureTokens!.add(token.owner);
  return token;
}
export function ownsEditorTransaction(token: TransactionToken): boolean { return runtime.session?.coordinator.owns(token) === true; }
/** Authorization is deliberately synchronous. Awaited callbacks must re-enter with their pinned token. */
export function runEditorTransaction<T>(token: TransactionToken, action: () => T): T {
  if (!ownsEditorTransaction(token)) throw new RepositoryError('ownership', 'Editor transaction belongs to a stale project session');
  // The innermost context decides: entering a transaction inside a store action (a background job result written
  // by a proxy action that started during a sheet's await, a captured tool binding) must not fall back to the
  // enclosing action's token. The marker sits on the same stack as the action scopes.
  const prior = runtime.explicit; runtime.explicit = token;
  const marker: ActionScope = { token, owns: false, label: 'explicit transaction', domain: '' };
  runtime.scopes.push(marker);
  try { return action(); } finally {
    runtime.explicit = prior;
    const index = runtime.scopes.lastIndexOf(marker);
    if (index >= 0) runtime.scopes.splice(index, 1);
  }
}
/**
 * Records one write (field values before and after it). A write that continues this transaction's previous
 * write of the same domain (nobody else wrote those fields in between) extends that entry, so a long drag or
 * sheet stays one entry per field. A write after another transaction changed the field starts a new entry: the
 * cancel then reverts each of this transaction's writes on its own, per item, and keeps the other's committed
 * change instead of restoring the whole field from before this transaction's first write.
 */
function rememberRollback(token: TransactionToken, domain: string, patch: Record<string, unknown>, after: Record<string, unknown>): void {
  if (!Object.keys(patch).length) return;
  const rollbacks = runtime.rollbacks.get(token.owner);
  if (!rollbacks) return;
  const compositionId = domain === 'timeline' ? activeCompositionId() ?? null : undefined;
  const last = rollbacks.findLast(item => item.domain === domain);
  const continues = last && last.compositionId === compositionId
    && Object.keys(patch).every(key => !(key in last.after) || Object.is(last.after[key], patch[key]));
  if (!last || !continues) { rollbacks.push({ domain, patch, after, ...(compositionId !== undefined ? { compositionId } : {}) }); return; }
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in last.patch)) last.patch[key] = value;
    last.after[key] = after[key];
  }
}
/**
 * A preview whose composition is no longer in the timeline store: its live values left with the store swap
 * (a switch that did not flush it first, such as a project activation), and the composition's saved records and
 * projection still hold the values from before the gesture. Nothing is written; the gesture's other edits stay.
 */
function settleStalePreview(token: TransactionToken, ending: 'save' | 'cancel' | 'write'): boolean {
  const target = runtime.gesturePreviews!.compositionOf(token);
  if (target === undefined || target === activeCompositionId()) return false;
  runtime.gesturePreviews!.delete(token);
  if (ending === 'cancel') log.info(`Gesture preview of composition ${target} was replaced by a composition switch; it keeps its values from before the gesture`);
  else log.warn(`Gesture preview of composition ${target} was replaced by a composition switch before it was saved; its live values are dropped`);
  return true;
}
function flushGesturePreview(token: TransactionToken, ending: 'save' | 'write' = 'write'): void {
  if (settleStalePreview(token, ending)) return;
  const timeline = getRepositoryStore('timeline')?.getState() as TimelineStore | undefined;
  const media = getRepositoryStore('media')?.getState() as MediaState | undefined;
  const baseline = timeline && runtime.gesturePreviews!.baseline(token, timeline, media?.activeCompositionId);
  if (baseline && timeline) {
    const coordinator = session().coordinator;
    const plan = prepareTimelineMutation(baseline, { clips: timeline.clips, clipKeyframes: timeline.clipKeyframes }, {
      entities: coordinator.getEntities(), activeComposition: media?.compositions.find(comp => comp.id === media.activeCompositionId),
    });
    finishDomainMutation(coordinator, prepareDomainMutation(coordinator, token, plan));
    projectTimelineMutationForTransaction(projectionsOf(token), baseline, timeline);
    rememberRollback(token, 'timeline', { clips: baseline.clips, clipKeyframes: baseline.clipKeyframes },
      { clips: timeline.clips, clipKeyframes: timeline.clipKeyframes });
    runtime.gesturePreviews!.delete(token);
  }
}
/** What open drags changed so far, encoded for people who watch. Writes nothing and reserves nothing. */
export function readEditorGestureChanges(): LogicalEntityChange[] {
  const active = activeCompositionId(), timeline = getRepositoryStore('timeline')?.getState() as TimelineStore | undefined;
  if (!runtime.session || !active || !timeline) return [];
  const entities = runtime.session.coordinator.getEntities(), media = getRepositoryStore('media')?.getState() as MediaState | undefined;
  return runtime.gesturePreviews!.tokensFor(active).flatMap(token => {
    const baseline = runtime.gesturePreviews!.baseline(token, timeline, active);
    if (!baseline) return [];
    const { aggregates } = prepareTimelineMutation(baseline, { clips: timeline.clips, clipKeyframes: timeline.clipKeyframes }, { entities, activeComposition: media?.compositions.find(comp => comp.id === active) });
    return aggregates.flatMap(aggregate => changesOf(aggregate, entities));
  });
}
/**
 * Called before the timeline store is replaced by another composition (tab navigation): every open gesture's
 * live preview of the visible composition becomes a normal write of that gesture's transaction, so its release
 * saves what the user saw and its cancel can restore the composition it no longer shows.
 */
export function flushEditorGesturePreviews(reason: string): void {
  const active = activeCompositionId();
  if (!runtime.session || !active) return;
  for (const token of runtime.gesturePreviews!.tokensFor(active)) {
    if (!ownsEditorTransaction(token)) { runtime.gesturePreviews!.delete(token); continue; }
    flushGesturePreview(token);
    log.info(`${reason} during an open gesture: its live preview of composition ${active} was written into the gesture`);
  }
}
export function commitEditorTransaction(token: TransactionToken): ReturnType<RepositorySession['coordinator']['commit']> {
  flushGesturePreview(token, 'save');
  const result = session().coordinator.commit(token); runtime.rollbacks.delete(token.owner);
  forgetTransaction(token);
  publishEditorContentProjection(session().coordinator.getStatus()); return result;
}
/**
 * Runs a modal multi-step operation (e.g. relinking hundreds of files) as one undoable revision and one save.
 * Mutations captured while it runs join it even across awaits; nested batches join the outer one.
 */
export async function runEditorBatch<T>(label: string, action: () => Promise<T>): Promise<T> {
  if (!runtime.session || activeEditorBatch()) return action();
  const token = beginEditorTransaction(label, 'user'); runtime.batch = token;
  try {
    const value = await action();
    if (runtime.batch === token) runtime.batch = null;
    if (ownsEditorTransaction(token)) commitEditorTransaction(token);
    return value;
  } catch (error) {
    if (runtime.batch === token) runtime.batch = null;
    if (ownsEditorTransaction(token)) cancelEditorTransaction(token);
    throw error;
  }
}
/**
 * Lets an already open transaction capture mutations across awaits while `action` runs, like
 * runEditorBatch, without committing it: the caller keeps ownership. Used by multi-step tool
 * batches that promise one undo step and one saved revision.
 */
export async function captureEditorTransactionAcrossAwaits<T>(token: TransactionToken, action: () => Promise<T>): Promise<T> {
  if (!runtime.session || activeEditorBatch() || !ownsEditorTransaction(token)) return action();
  runtime.batch = token;
  try { return await action(); } finally { if (runtime.batch === token) runtime.batch = null; }
}
let cancelling = 0;
/** True while a cancel restores the stores: changes of other members wait, or the rollback would overwrite them. */
export function isEditorCancelling(): boolean { return cancelling > 0; }
export function cancelEditorTransaction(token: TransactionToken): void {
  const { coordinator } = session();
  cancelling++;
  try { rollBackEditorTransaction(token); } finally { cancelling--; }
  if (!cancelling) coordinator.releaseShared();
}
function rollBackEditorTransaction(token: TransactionToken): void {
  session().coordinator.cancel(token);
  const all = runtime.rollbacks.get(token.owner) ?? [];
  const timelineBefore = getRepositoryStore('timeline')?.getState() as TimelineStore | undefined;
  // Timeline writes of a composition another one replaced in the store since: reverting them here would write
  // that composition's clips into the visible one. Its projection is restored below instead.
  const active = activeCompositionId() ?? null;
  const mutations = all.filter(mutation => mutation.domain !== 'timeline' || mutation.compositionId === undefined || mutation.compositionId === active);
  settleStalePreview(token, 'cancel');
  withRepositoryHydration(() => {
    // Per item: what other transactions changed in the same fields meanwhile (committed revisions) stays.
    for (const mutation of mutations.toReversed()) {
      const store = getRepositoryStore(mutation.domain);
      const state = store?.getState() as Record<string, unknown> | undefined;
      if (!store || !state) continue;
      store.setState(Object.fromEntries(Object.entries(mutation.patch).map(([key, before]) => [key,
        revertFieldWrite(state[key], before, mutation.after[key], `${mutation.domain}.${key}`)])));
    }
    const current = getRepositoryStore('timeline')?.getState() as TimelineStore | undefined;
    const media = getRepositoryStore('media')?.getState() as MediaState | undefined;
    const baseline = current && runtime.gesturePreviews!.baseline(token, current, media?.activeCompositionId);
    if (baseline) getRepositoryStore('timeline')?.setState({ clips: baseline.clips, clipKeyframes: baseline.clipKeyframes });
  });
  const restored = getRepositoryStore('timeline')?.getState() as TimelineStore | undefined;
  if (timelineBefore && restored && (runtime.gestureTokens!.has(token.owner) || mutations.some(mutation => mutation.domain === 'timeline'))) projectTimelineMutationToComposition(timelineBefore, restored);
  const offscreen = restoreOffscreenCompositionProjections(runtime.compositionProjections!.get(token.owner));
  if (offscreen.length) log.info(`Cancel after a composition switch restored the edited composition(s) ${offscreen.join(', ')} off-screen`);
  forgetTransaction(token);
  runtime.rollbacks.delete(token.owner); publishEditorContentProjection(session().coordinator.getStatus());
}
function beginScope(domain: string, label: string): ActionScope {
  const top = runtime.scopes.at(-1);
  if (top?.token) return { token: top.token, owns: false, label, domain };
  const owner = top && ownScopeOf(top);
  if (owner) return { token: owner.token, owns: false, label, domain, owner };
  // An active batch (runEditorBatch / captured tool batch) owns mutations made after its awaits too.
  const parent = runtime.explicit ?? getEditorGestureToken() ?? activeEditorBatch();
  return { token: parent, owns: false, label, domain };
}
function ensureScopeToken(scope: ActionScope): TransactionToken {
  if (scope.token) return scope.token;
  const own = ownScopeOf(scope);
  // A gesture or batch that opened inside this action after it began (its startBatch opened the tap's input gesture)
  // owns the action's own later writes, as it owns those of the actions nested in it. A second transaction would
  // touch the clips the gesture already holds ("belongs to another transaction": a split with a transition, live
  // test 3.9.0). Not kept on the scope: once that gesture ends, a later write of the action begins its own transaction.
  const joined = own ? null : runtime.explicit ?? getEditorGestureToken() ?? activeEditorBatch();
  if (joined) return joined;
  const outer = own ?? runtime.scopes[0] ?? scope;
  if (!outer.token) { outer.token = beginEditorTransaction(outer.label, outer.own ?? outer.domain); outer.owns = true; }
  scope.token = outer.token; return outer.token;
}
/** Why the project cannot take a content write right now (read-only, worker failure, Undo/Redo activation, handoff), or null. */
function contentWriteBlock(domain: string): string | null {
  try { boundary.assertAllowed(domain); session().coordinator.assertMutable(); return null; }
  catch (error) { return error instanceof Error ? error.message : String(error); }
}
const unsavedWarnings = new Set<string>();
function warnUnsaved(label: string, reason: string): void {
  const key = `${label}\u0000${reason}`;
  if (unsavedWarnings.has(key)) return;
  unsavedWarnings.add(key);
  log.warn(`${label}: the result is shown but not saved in the project (${reason})`);
}
/**
 * Runs a synchronous write that forms its own revision with `source`, whatever transaction, gesture or batch is
 * open around it. Its transaction begins only with its first content change, so a write of runtime state only
 * (job progress, loading flags) never opens, commits or announces a revision. With `tolerateUnavailable`
 * (background results) a content change the project cannot take now (read-only project, storage failure,
 * Undo/Redo activation, project handoff) still updates the editor, is not saved and is logged, and a failed
 * commit is rolled back and logged instead of throwing into the job that reported it.
 */
export function runEditorOwnRevision<T>(label: string, source: string, action: () => T, options: { tolerateUnavailable?: boolean } = {}): T {
  if (!runtime.session) return action();
  const scope: ActionScope = { token: null, owns: false, label, domain: source, own: source, tolerant: options.tolerateUnavailable === true };
  runtime.scopes.push(scope);
  const leave = () => { const index = runtime.scopes.lastIndexOf(scope); if (index >= 0) runtime.scopes.splice(index, 1); };
  let value: T;
  try { value = action(); }
  catch (error) {
    leave();
    if (scope.owns && scope.token && ownsEditorTransaction(scope.token)) cancelEditorTransaction(scope.token);
    throw error;
  }
  leave();
  if (scope.owns && scope.token && ownsEditorTransaction(scope.token)) {
    try { commitEditorTransaction(scope.token); }
    catch (error) {
      if (ownsEditorTransaction(scope.token)) cancelEditorTransaction(scope.token);
      if (!scope.tolerant) throw error;
      log.warn(`${label}: the result could not be saved and was rolled back`, error);
    }
  }
  return value;
}
/**
 * Runs the store writes of one user command that lives outside the stores (a service such as a color grade command)
 * as one editor action: one revision named `label`, or part of the transaction already open, like a store action.
 * Several direct setState calls would otherwise each land as their own revision and their own Undo step.
 */
export function runEditorAction<T>(domain: string, label: string, action: () => T): T {
  if (!runtime.session) return action();
  const scope = beginScope(domain, label);
  runtime.scopes.push(scope);
  const leave = () => { if (runtime.scopes.at(-1) !== scope) throw new RepositoryError('ownership', 'Editor action scope stack was corrupted'); runtime.scopes.pop(); };
  let value: T;
  try { value = action(); }
  catch (error) { leave(); endScope(scope, error); throw error; }
  leave(); endScope(scope);
  return value;
}
function endScope(scope: ActionScope, error?: unknown): void {
  if (!scope.owns || !scope.token) return;
  if (error) cancelEditorTransaction(scope.token); else {
    try { commitEditorTransaction(scope.token); }
    catch (failure) { if (ownsEditorTransaction(scope.token)) cancelEditorTransaction(scope.token); throw failure; }
  }
}
const boundary: StoreMutationBoundary = {
  assertAllowed() {
    assertExclusiveTimelineMutationAllowed();
    if (readEditorContentPublication().blocked) throw new RepositoryError('ownership', 'Editor content projection is being activated');
  },
  beginAction(domain, label) { const scope = beginScope(domain, label); runtime.scopes.push(scope); return scope; },
  prepare(domain, before, patch, replacing, entries) {
    const current = session(), entities = current.coordinator.getEntities();
    const gestureToken = getEditorTransactionToken();
    const patchFields = Object.keys(patch as object);
    const isTimelineContent = patchFields.some(key => key === 'clips' || key === 'clipKeyframes');
    if (domain === 'timeline' && isTimelineContent && gestureToken && runtime.gestureTokens!.has(gestureToken.owner)) {
      const media = getRepositoryStore('media')?.getState() as MediaState | undefined;
      boundary.assertAllowed(domain);
      // A preview after an encoded write of the same composition would restore its baseline over that write on
      // cancel. Writes of another composition (flushed before a switch) leave this one's preview path open.
      const active = media?.activeCompositionId ?? null;
      const alreadyEncoded = runtime.rollbacks.get(gestureToken.owner)?.some(item => item.domain === 'timeline'
        && item.compositionId === active && ('clips' in item.patch || 'clipKeyframes' in item.patch));
      if (alreadyEncoded && !replacing && !runtime.gesturePreviews!.compositionOf(gestureToken)) {
        reportGesturePreviewRejection(gestureToken, { reason: `the gesture already wrote composition ${active} in full`, structural: true });
      }
      if (!replacing && !alreadyEncoded) {
        const staged = runtime.gesturePreviews!.stage(current.coordinator, gestureToken, media?.activeCompositionId,
          before as TimelineStore, patch as Partial<TimelineStore>);
        if (staged === true) return { gesturePreview: true };
        reportGesturePreviewRejection(gestureToken, staged);
      }
      // A structural edit interleaved with a drag must see its current authored content.
      flushGesturePreview(gestureToken);
    }
    const changes = replacing ? patch : patch;
    const plan = domain === 'timeline' ? prepareTimelineMutation(before as TimelineStore, changes as Partial<TimelineStore>, {
      entities, activeComposition: (getRepositoryStore('media')?.getState() as MediaState | undefined)?.compositions.find(comp => comp.id === (getRepositoryStore('media')?.getState() as MediaState).activeCompositionId),
    }) : domain === 'media' ? prepareMediaMutation(before as MediaState, changes as Partial<MediaState>, entities)
      : prepareOtherDomainMutation(domain, before, changes, entities);
    const existing = runtime.scopes.at(-1);
    const scope = existing ?? beginScope(domain, `Modify ${domain}`);
    // Compared with what the write would store: the repository's own additions (a verified source proof) are no
    // change, so a runtime-only write (a thumbnail, a status) to verified media stays runtime-only.
    const hasContent = plan.aggregates.some(aggregate => [...new Set([...aggregate.before.keys(), ...aggregate.after.keys()])]
      .some(key => changesStoredEntity(aggregate, key, entities)));
    if (hasContent && !existing && !scope.token) reportUnscopedEditorWrite(domain, Object.keys(patch as object), entries);
    const own = hasContent && !scope.token ? ownScopeOf(scope) : undefined;
    const blocked = own?.tolerant ? contentWriteBlock(domain) : null;
    if (own && blocked) {
      // A background result while the project cannot take writes: the editor shows it, nothing is saved.
      warnUnsaved(own.label, blocked);
      return { prepared: null, scope, direct: !existing, plan: { ...plan, journals: [], views: [] }, before };
    }
    if (hasContent) boundary.assertAllowed(domain);
    let prepared: PreparedDomainMutation | null = null, token = scope.token;
    try { if (hasContent) { token = ensureScopeToken(scope); prepared = prepareDomainMutation(current.coordinator, token, plan); } }
    catch (error) {
      const owner = scope.owns ? scope : runtime.scopes.find(candidate => candidate.owns && candidate.token === scope.token);
      if (owner?.token && ownsEditorTransaction(owner.token)) cancelEditorTransaction(owner.token);
      if (owner) {
        const abandoned = owner.token;
        for (const candidate of [...runtime.scopes, scope]) if (candidate.token === abandoned) { candidate.owns = false; candidate.token = null; }
      }
      throw error;
    }
    // Field values before and after the write (immutable setters retain old handles); a cancel reverts per item.
    const old = before as Record<string, unknown>, changed = patch as Record<string, unknown>;
    const rollback = Object.fromEntries(Object.keys(changed).filter(key => old[key] !== changed[key]).map(key => [key, old[key]]));
    const written = Object.fromEntries(Object.keys(rollback).map(key => [key, changed[key]]));
    if (token) rememberRollback(token, domain, rollback, written);
    return { prepared, scope, token, direct: !existing, plan, before };
  },
  finish(_domain, value, after) {
    if ((value as { gesturePreview?: boolean })?.gesturePreview) return;
    const preparation = value as PreparedMutation & { before: unknown };
    if (preparation.prepared) finishDomainMutation(session().coordinator, preparation.prepared);
    if (_domain === 'timeline' && preparation.prepared) projectTimelineMutationForTransaction(projectionsOf(preparation.token ?? preparation.scope.token), preparation.before as TimelineStore, after as TimelineStore);
    for (const { id, value } of preparation.plan.journals) {
      if (JSON.stringify(runtime.journalValues.get(id)) === JSON.stringify(value)) continue;
      // Journals here carry conversation and job state only (content was refused in prepare). The store
      // already holds the change: a tab that may not write (read-only, handoff) keeps showing it unsaved,
      // like a view, instead of throwing into the component that switched a chat. The next write retries.
      try { session().coordinator.appendJournal(id, value); }
      catch (error) {
        if (!isEditRejection(error)) throw error;
        warnUnsaved(`Journal ${id.split('/').slice(0, 2).join('/')}`, error.message);
        resetFlashBoardJournalMembership();
        continue;
      }
      runtime.journalValues.set(id, structuredClone(value));
    }
    for (const view of preparation.plan.views) {
      queueEditorRepositoryView(view.key, view.value);
    }
    if (preparation.direct) endScope(preparation.scope);
    if (_domain === 'media') scheduleEditorSourceIdentities();
  },
  failed(_domain, value) {
    const preparation = value as PreparedMutation | undefined;
    if (preparation?.direct && preparation.scope.token && ownsEditorTransaction(preparation.scope.token)) cancelEditorTransaction(preparation.scope.token);
  },
  endAction(value, error) {
    const scope = value as ActionScope;
    if (runtime.scopes.at(-1) !== scope) throw new RepositoryError('ownership', 'Editor action scope stack was corrupted');
    runtime.scopes.pop(); endScope(scope, error);
  },
};
function isEmptyJsonObject(value: unknown): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0;
}
/** The codec view decoding would use for this key: its own view, else the imported project codec. */
function storedCodecView(key: string): unknown {
  if (key in runtime.workspace) return runtime.workspace[key];
  const codec = /^codec\/(fields|resolvers|nested|cache)\/(.+)$/u.exec(key);
  const imported = runtime.workspace['project-codec'];
  if (!codec || !imported || typeof imported !== 'object' || Array.isArray(imported)) return undefined;
  const category = (imported as Record<string, unknown>)[codec[1]];
  return category && typeof category === 'object' ? (category as Record<string, unknown>)[codec[2]] : undefined;
}
let watchStoredFields: ((key: string, value: JsonValue) => void) | null = null;
/** Hears how stored fields are read (`codec/…`) the moment it changes, to keep other tabs of this browser equal. */
export function watchEditorStoredFields(listener: ((key: string, value: JsonValue) => void) | null): void { watchStoredFields = listener; }
/** Takes such a field over from the tab that writes the files. */
export function adoptEditorStoredField(key: string, value: JsonValue): void { runtime.workspace[key] = value; }
export function queueEditorRepositoryView(key: string, value: JsonValue): void {
  if (!runtime.session) return;
  if (key in runtime.workspace && canonicalJson(runtime.workspace[key] as JsonValue) === canonicalJson(value)) return;
  // An empty codec view only clears a stored one (encodedPatch replaceWorkspace); none stored, nothing to write.
  if (key.startsWith('codec/') && isEmptyJsonObject(value) && (storedCodecView(key) === undefined || isEmptyJsonObject(storedCodecView(key)))) return;
  if (!runtime.session.opening.writable) { runtime.workspace[key] = structuredClone(value); return; }
  if (!runtime.pendingViews.has(key) && runtime.pendingViews.size >= 256) throw new RepositoryError('budget', 'Too many pending editor view areas');
  runtime.workspace[key] = structuredClone(value); runtime.pendingViews.set(key, value);
  if (key.startsWith('codec/')) watchStoredFields?.(key, value);
  if (runtime.viewScheduled) return;
  runtime.viewScheduled = true; queueMicrotask(drainViews);
}
function drainViews(): void {
  runtime.viewScheduled = false;
  if (runtime.viewWriting) return;
  const pinned = runtime.session;
  const views = [...runtime.pendingViews]; runtime.pendingViews.clear();
  if (!pinned || !views.length) return;
  runtime.viewWriting = true;
  runtime.viewChain = runtime.viewChain.then(async () => {
    for (const [key, value] of views) {
      if (runtime.session !== pinned) throw new RepositoryError('ownership', 'View publication crossed a project session switch');
      await pinned.updateView(key, value);
    }
  }).catch(error => { runtime.viewError = error; for (const [key, value] of views) if (!runtime.pendingViews.has(key)) runtime.pendingViews.set(key, value); })
    .finally(() => { runtime.viewWriting = false; if (!runtime.viewError && runtime.pendingViews.size) drainViews(); });
}
export async function flushEditorRepositoryViews(): Promise<void> {
  drainViews(); await runtime.viewChain;
  if (runtime.pendingViews.size) { runtime.viewError = null; drainViews(); await runtime.viewChain; }
  while (runtime.viewWriting) await runtime.viewChain;
  if (runtime.viewError) throw runtime.viewError;
}
let sourceRetryDelay = 2000;
let sourceRetryTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSourceRetry(): void {
  if (sourceRetryTimer || !runtime.session) return;
  const pinned = runtime.session;
  sourceRetryTimer = setTimeout(() => { sourceRetryTimer = null; if (runtime.session === pinned) scheduleEditorSourceIdentities(); }, sourceRetryDelay);
  sourceRetryDelay = Math.min(sourceRetryDelay * 2, 30000);
}
let sourceIdentityHolds = 0;
/**
 * Full-content hashing waits while media are reconnected: both read the same, often external, disk, and up
 * to 32 parallel whole-file hashes slowed relinking hundreds of files to about one file per two seconds.
 */
export async function withSourceIdentitiesPaused<T>(action: () => Promise<T>): Promise<T> {
  if (sourceIdentityHolds++ === 0) {
    for (const [id, job] of runtime.sourceJobs) if (!job.complete) { job.controller.abort(); runtime.sourceJobs.delete(id); }
  }
  try { return await action(); }
  finally { if (--sourceIdentityHolds === 0) scheduleEditorSourceIdentities(); }
}
export function scheduleEditorSourceIdentities(): void {
  const pinned = runtime.session; if (!pinned) return;
  if (sourceIdentityHolds) return;
  if (!pinned.opening.writable) return;
  if (readEditorContentPublication().blocked) { scheduleSourceRetry(); return; }
  const state = getRepositoryStore('media')?.getState() as MediaState | undefined;
  for (const [id, job] of runtime.sourceJobs) {
    if (job.session !== pinned || state?.files.find(file => file.id === id)?.file !== job.file) { job.controller.abort(); runtime.sourceJobs.delete(id); }
  }
  for (const file of state?.files ?? []) {
    const verified = pinned.coordinator.getEntities().get(`source-identity:${file.id}`)?.value as { identityStatus?: string; byteLength?: number } | undefined;
    const priorJob = runtime.sourceJobs.get(file.id);
    if (isStandIn(file.file) || isSourceIdentityDeferred(file.file)) continue;
    if (verified?.identityStatus === 'verified' && priorJob?.complete && priorJob.file === file.file) continue;
    // Linked restore checks the stored proof before attaching the File. A replacement
    // clears that proof unless its complete fingerprint matches.
    if (verified?.identityStatus === 'verified' && file.file instanceof Blob && verified.byteLength === file.file.size && priorJob?.file !== file.file) {
      priorJob?.controller.abort();
      runtime.sourceJobs.set(file.id, { controller: new AbortController(), file: file.file, session: pinned, complete: true });
      continue;
    }
    if (priorJob?.complete) runtime.sourceJobs.delete(file.id);
    if ([...runtime.sourceJobs.values()].filter(job => !job.complete).length >= 32) { scheduleSourceRetry(); break; }
    if (!(file.file instanceof Blob) || file.file.size === 0 || runtime.sourceJobs.get(file.id)?.file === file.file) continue;
    const controller = new AbortController(), blob = file.file;
    runtime.sourceJobs.set(file.id, { controller, file: blob, session: pinned });
    const isCurrent = () => runtime.session === pinned && !controller.signal.aborted &&
      (getRepositoryStore('media')?.getState() as MediaState | undefined)?.files.find(item => item.id === file.id)?.file === blob;
    // Failure remains explicit in source identity (unverified); a job may never borrow a fast fingerprint.
    void queueSourceIdentity(pinned, file.id, blob, isCurrent, controller.signal, file.fileHash).then(identity => {
      if (identity) { sourceRetryDelay = 2000; const job = runtime.sourceJobs.get(file.id); if (job?.controller === controller) job.complete = true; scheduleSourceRetry(); return; }
      if (runtime.sourceJobs.get(file.id)?.controller === controller) runtime.sourceJobs.delete(file.id);
      if (runtime.session === pinned && !controller.signal.aborted) scheduleSourceRetry();
    }).catch(() => {
      if (runtime.sourceJobs.get(file.id)?.controller === controller) runtime.sourceJobs.delete(file.id);
      if (runtime.session === pinned && !controller.signal.aborted) scheduleSourceRetry();
    });
  }
}
export function readEditorJournal(id: string): JsonValue | null { return runtime.journalValues.get(id) ?? null; }
export function bindEditorSourceJob(sourceId: string, sourceVersion: string, readVersion?: () => string | null): {
  repositoryId: string; sessionEpoch: string; isCurrent(): boolean; run<T>(action: () => T): T;
} {
  const pinned = session();
  const version = readVersion ?? (() => {
    const id = sourceId.startsWith('media:') ? sourceId.slice(6) : sourceId;
    const identity = pinned.coordinator.getEntities().get(`source-identity:${id}`)?.value as { identityStatus?: string; contentHash?: string } | undefined;
    return identity?.identityStatus === 'verified' && identity.contentHash ? `sha256:${identity.contentHash.replace(/^sha256:/u, '')}` : null;
  });
  const isCurrent = () => runtime.session === pinned && pinned.coordinator.sessionEpoch === epoch && version() === sourceVersion;
  const epoch = pinned.coordinator.sessionEpoch;
  return { repositoryId: pinned.descriptor.repositoryId, sessionEpoch: epoch, isCurrent,
    run(action) {
      if (!isCurrent()) throw new RepositoryError('ownership', `Source job ${sourceId} belongs to an obsolete source or project session`);
      const token = beginEditorTransaction(`Complete ${sourceId}`, 'background');
      try { const result = runEditorTransaction(token, action); commitEditorTransaction(token); return result; }
      catch (error) { if (ownsEditorTransaction(token)) cancelEditorTransaction(token); throw error; }
    } };
}
if (import.meta.hot) {
  import.meta.hot.dispose(data => { data.editorRepositoryRuntime = runtime; }); import.meta.hot.accept();
}
