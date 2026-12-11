import { Logger } from '../../../logger';
import { createWriterHandover, HANDOVER_LOST_NOTICE, type HandoverChannel, type HandoverMessage, type WriterHandover } from './writerHandover';
import type { RepositorySession } from '../RepositorySession';
import { flushEditorRepository, getActiveRepositorySession, openEditorRepository, repositoryWorkspaceId, subscribeRepositoryLifecycle } from './editorRepositoryLifecycle';
import { tabRecovery } from '../tabs/tabSeats';
import { claimMovedProject, isOpenedElsewhere } from './movedProject';
import { t } from '../../../../i18n';

const log = Logger.create('WriterHandover');
const FOLLOWERS_MS = 5000;
const CHANNEL_NAME = 'ms.repository.writer-handover';
const tabId: string = (import.meta.hot?.data?.writerHandoverTabId as string | undefined) ?? crypto.randomUUID();
let handover: WriterHandover | null = null;
let cleanup: (() => void) | null = null;

function broadcastChannel(): HandoverChannel {
  if (typeof BroadcastChannel === 'undefined') {
    log.warn('BroadcastChannel unavailable: a writing tab cannot be asked to hand over; only a free writer lock can be taken');
    return { post() {}, subscribe: () => () => {} };
  }
  const channel = new BroadcastChannel(CHANNEL_NAME);
  const listeners = new Set<(message: HandoverMessage) => void>();
  channel.onmessage = event => { for (const listener of listeners) listener(event.data as HandoverMessage); };
  return {
    post(message) { channel.postMessage(message); },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); if (!listeners.size) channel.close(); };
    },
  };
}

/** Reopens the active project in place; the storage worker acquires the writer lock if it is free. `handingOver`: read-only, and the lock is free afterwards. */
export async function reopenActiveProject(handingOver = false): Promise<boolean> {
  const session = getActiveRepositorySession();
  if (!session) throw new Error(t('No project is open in this tab.'));
  const { prepareRepositoryOpen } = await import('./repositoryLocations');
  await openEditorRepository(async onProgress => {
    const prepared = await prepareRepositoryOpen(session.location, repositoryWorkspaceId, onProgress);
    return handingOver ? { ...prepared, options: { ...prepared.options, handingOver } } : prepared;
  });
  return getActiveRepositorySession()?.opening.writable === true;
}

async function isWriterLockHeld(repositoryId: string): Promise<boolean | null> {
  if (typeof navigator === 'undefined' || typeof navigator.locks?.query !== 'function') return null;
  const snapshot = await navigator.locks.query();
  return (snapshot.held ?? []).some(lock => lock.name === `ms.repository.writer:${repositoryId}`);
}

/**
 * Writer side: announce every saved revision (all queued operations confirmed), so read-only
 * tabs of the same project notice that their projection is out of date.
 */
function watchSavedRevisions(target: WriterHandover): () => void {
  let watched: { session: RepositorySession; stop: () => void } | null = null;
  const sync = () => {
    const session = getActiveRepositorySession();
    const writable = session?.opening.writable === true ? session : null;
    if (watched?.session === writable) return;
    watched?.stop(); watched = null;
    if (!writable) return;
    let announced = writable.coordinator.getStatus().revisionId;
    watched = { session: writable, stop: writable.coordinator.subscribe(status => {
      if (!status.revisionId || status.revisionId === announced || status.confirmedSequence < status.appliedSequence) return;
      announced = status.revisionId;
      target.announceCommit(status.revisionId);
    }) };
  };
  sync();
  const unsubscribe = subscribeRepositoryLifecycle(sync);
  return () => { unsubscribe(); watched?.stop(); watched = null; };
}

export function getEditorWriterHandover(): WriterHandover {
  if (handover) return handover;
  const created = createWriterHandover({
    tabId,
    channel: broadcastChannel(),
    getRepository() {
      const session = getActiveRepositorySession();
      return session ? { repositoryId: session.descriptor.repositoryId, writable: session.opening.writable, following: !!session.follower } : null;
    },
    async releaseWriter() {
      log.info('Another tab requested write access; saving and switching this tab to read-only');
      const session = getActiveRepositorySession();
      await flushEditorRepository();
      // The tabs that edit through this one hand in their last changes and become read-only first.
      for (const until = Date.now() + FOLLOWERS_MS; session?.writerSeat?.followers && Date.now() < until;) await new Promise(resolve => setTimeout(resolve, 50));
      await reopenActiveProject(true);
    },
    reopenForWriting: () => reopenActiveProject(),
    getRevision: () => getActiveRepositorySession()?.coordinator.getStatus().revisionId ?? null,
    async reloadReadOnly() {
      log.info('Reloading this read-only tab to show the latest revision saved by the editing tab');
      await reopenActiveProject();
    },
    isWriterLockHeld,
    isVisible: () => typeof document === 'undefined' || document.visibilityState === 'visible',
    now: () => Date.now(),
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    clearTimeout: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
    warn: (message, data) => log.warn(message, data),
  });
  const unsubscribe = subscribeRepositoryLifecycle(() => created.refresh());
  tabRecovery.lost = unsavedEdits => { void created.leaveEditing(unsavedEdits ? HANDOVER_LOST_NOTICE : undefined); };
  const stopWatching = watchSavedRevisions(created);
  handover = created;
  cleanup = () => { tabRecovery.lost = null; unsubscribe(); stopWatching(); created.dispose(); if (handover === created) handover = null; cleanup = null; };
  return created;
}

/** Keeps this tab answering handover requests for as long as the editor runs. */
export function installEditorWriterHandover(): () => void {
  getEditorWriterHandover();
  return () => cleanup?.();
}

/** A project opened read-only because it was last edited in another folder: no tab can hand it over. */
async function continueMovedProject(session: RepositorySession): Promise<boolean> {
  let problem: string | null;
  try {
    problem = await claimMovedProject(session);
    if (!problem && await reopenActiveProject()) return true;
  } catch (error) { problem = error instanceof Error ? error.message : String(error); }
  getEditorWriterHandover().reportFailure(problem ?? t('The project could not be opened for editing here.'));
  return false;
}

/**
 * The toolbar action. Folder permission is requested first, while the click
 * still counts as a user gesture; only then is the writing tab asked to hand over.
 */
export async function takeOverEditing(): Promise<boolean> {
  const current = getEditorWriterHandover();
  const session = getActiveRepositorySession();
  if (session?.location.kind === 'fsa') {
    const handle = session.location.handle as FileSystemDirectoryHandle & { requestPermission?(options: { mode: 'readwrite' }): Promise<PermissionState> };
    // Resolves without a prompt when access is already granted.
    const permission = handle.requestPermission ? await handle.requestPermission({ mode: 'readwrite' }).catch(() => 'denied' as const) : 'denied';
    if (permission !== 'granted') { current.reportFailure(t('Folder access was not granted, so this tab cannot write the project.')); return false; }
  }
  if (session && isOpenedElsewhere(session)) return continueMovedProject(session);
  return current.requestTakeover();
}

if (import.meta.hot) {
  import.meta.hot.dispose(data => { data.writerHandoverTabId = tabId; cleanup?.(); });
}
