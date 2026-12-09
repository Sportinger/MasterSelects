import { COLLAB_RULES_VERSION, type CollabMember } from '../../collab/protocol';
import { orderHere } from '../../collab/sequencer/orderHere';
import { TabHub } from '../../collab/tabs/TabHub';
import type { TabEntry, TabHubMessage, TabMirrorMessage, TabState } from '../../collab/tabs/tabProtocol';
import { collabIdle, useCollabStore } from '../../stores/collabStore';
import { Logger } from '../logger';
import type { BlobReference, JsonValue, RecordReference } from '../project/repository/contracts';
import type { RepositorySession, TabWorkspace } from '../project/repository/RepositorySession';
import type { StorageRequest } from '../project/repository/storageWorkerProtocol';
import { tabRecovery, type TabHost, type TabMethod, type WriterSeat } from '../project/repository/tabs/tabSeats';
import {
  adoptEditorStoredField,
  getEditorRepositoryWorkspace,
  queueEditorRepositoryView,
  watchEditorStoredFields,
} from '../project/repository/transaction/editorMutationRuntime';
import {
  connectRelay,
  connectTabs,
  editorHooks,
  getActiveProject,
  heardPresence,
  noteShared,
  projectChanged,
  readSharing,
  runForTab,
  setActiveProject,
  start,
  untilNoOpenEdits,
} from './editorCollab';
import { getCollabName } from './roomSocket';
import { SharedProject } from './SharedProject';
import { loadSharedText, sharedTextLoaded, usesSharedText } from './text/collabText';
import { isStagePage } from './stage/stageProtocol';

const log = Logger.create('TabCollab');
/** A reloading tab comes back within this time. */
const ALONE_MS = 3000;
type Shared = Pick<
  ReturnType<typeof useCollabStore.getState>,
  'roomId' | 'deviceId' | 'connection' | 'member' | 'waiting' | 'room' | 'lanRoom' | 'relayed' | 'transfers'
>;
type HubMessage =
  TabHubMessage | { type: 'stored-field'; key: string; value: JsonValue } | { type: 'sharing'; state: Shared };
type Dependencies = { references?: RecordReference[]; blobs?: BlobReference[] };
/** What the first tab has selected is not a starting point for the second one. */
const PRIVATE_VIEWS = /^(timeline\/[^/]+\/(selectedClipIds|selectedKeyframeIds)|media\/selectedIds)$/u;

/** Lets several tabs of this browser edit the open project together, each with its own layout. */
const following = new WeakMap<RepositorySession, () => () => void>();
export function startTabs(session: RepositorySession): () => void {
  // Opening another project failed and this one comes back.
  if (session.follower) return following.get(session)?.() ?? follow(session);
  if (!session.writerSeat) return () => {};
  const stopServing = serve(session, session.writerSeat);
  // A project shared since it was opened leaves its room here too.
  return () => {
    stopServing();
    const active = getActiveProject();
    if (active?.session === session) active.stop();
  };
}

/** Edits leave in a microtask: a stored field changed by the same edit arrives before it. */
function inOrder<T>(send: (message: T) => void): (message: T) => void {
  let queue: T[] = [];
  return message => {
    if (!queue.length)
      queueMicrotask(() => {
        const ready = queue;
        queue = [];
        ready.forEach(send);
      });
    queue.push(message);
  };
}

function serve(session: RepositorySession, seat: WriterSeat): () => void {
  const tabs = new Map<string, (message: HubMessage) => void>();
  let hub: TabHub | null = null,
    aloneTimer: ReturnType<typeof setTimeout> | null = null,
    stopped = false;
  const broadcast = (message: HubMessage): void => {
    for (const tab of tabs.keys()) seat.send(tab, message);
  };
  const sharing = (): HubMessage => {
    const { roomId, deviceId, connection, member, waiting, room, lanRoom, relayed, transfers } =
      useCollabStore.getState();
    return {
      type: 'sharing',
      state: { roomId, deviceId, connection, member, waiting, room, lanRoom, relayed, transfers },
    };
  };
  /** Not shared and nobody else here: the project goes back to its plain history. */
  const endAlone = (): void => {
    if (aloneTimer) clearTimeout(aloneTimer);
    aloneTimer = setTimeout(() => {
      const active = getActiveProject();
      if (stopped || tabs.size || !active || active.session !== session || active.record) return;
      if (
        session.coordinator.hasOpenEdits() ||
        session.coordinator.hasWaitingChanges() ||
        active.project.client.pending.length
      ) {
        endAlone();
        return;
      }
      active.stop();
    }, ALONE_MS);
  };
  const connect = (entries = new Map<string, TabEntry[]>()): void => {
    hub?.dispose();
    hub = null;
    const active = getActiveProject();
    if (stopped || !active || active.session !== session) return;
    const project = active.project as unknown as SharedProject;
    hub = new TabHub(
      project.client,
      writes => project.showEdited(writes),
      (id, state) => heardPresence(project.client.member?.memberId ?? '', id, state),
    );
    for (const [tab, send] of tabs) {
      hub.add(tab, send);
      hub.receive(tab, { type: 'join', entries: entries.get(tab) ?? [] });
    }
  };
  connectTabs(connect);
  connectRelay((id, state) => hub?.relay(getActiveProject()?.project.client.member?.memberId ?? '', id, state));
  const host: TabHost = {
    join(tab, data) {
      void (async () => {
        if (!getActiveProject()) {
          await untilNoOpenEdits(session);
          if (stopped) return;
          if (!getActiveProject()) startLocal(session);
        }
        const send = inOrder<HubMessage>(message => seat.send(tab, message));
        tabs.set(tab, send);
        if (!hub) connect(new Map([[tab, (data as TabEntry[] | null) ?? []]]));
        else {
          hub.add(tab, send);
          hub.receive(tab, { type: 'join', entries: (data as TabEntry[] | null) ?? [] });
        }
        send(sharing());
      })().catch(error => log.error('Another tab could not join the project', error));
    },
    left(tab) {
      tabs.delete(tab);
      hub?.remove(tab);
      if (!tabs.size) endAlone();
    },
    message(tab, data) {
      hub?.receive(tab, data as TabMirrorMessage);
    },
    call: (method, args) => answer(session, method, args),
  };
  watchEditorStoredFields((key, value) => broadcast({ type: 'stored-field', key, value }));
  const unsubscribe = useCollabStore.subscribe(
    state => state,
    (next, previous) => {
      if (
        tabs.size &&
        (['roomId', 'connection', 'member', 'waiting', 'room', 'lanRoom', 'relayed', 'transfers'] as const).some(
          key => next[key] !== previous[key],
        )
      )
        for (const send of tabs.values()) send(sharing());
    },
  );
  if (getActiveProject()) {
    connect();
    endAlone();
  }
  seat.setHost(host);
  return () => {
    stopped = true;
    if (aloneTimer) clearTimeout(aloneTimer);
    unsubscribe();
    watchEditorStoredFields(null);
    connectTabs(() => {});
    connectRelay(null);
    seat.setHost(null);
    hub?.dispose();
    hub = null;
    const active = getActiveProject();
    if (active?.session === session && !active.record) active.stop();
  };
}

async function answer(session: RepositorySession, method: TabMethod, args: unknown[]): Promise<unknown> {
  const { coordinator } = session;
  switch (method) {
    case 'storage':
      return session.client.request(args[0] as StorageRequest);
    case 'journal':
      return coordinator.flush(
        coordinator.appendJournal(args[0] as string, args[1] as JsonValue, args[2] as Dependencies),
      );
    case 'metadata': {
      const [key, value, dependencies] = args as [string, JsonValue, Dependencies];
      // A named version means what all tabs show; only this tab knows its place in the files.
      const here = key.startsWith('named-version:')
        ? { ...(value as Record<string, JsonValue>), revisionId: coordinator.getStatus().revisionId }
        : value;
      return coordinator.flush(coordinator.publishMetadata(key, here, dependencies));
    }
    case 'view':
      queueEditorRepositoryView(args[0] as string, args[1] as JsonValue);
      return null;
    case 'flush':
      return coordinator.flush();
    case 'workspace': {
      const workspace = getEditorRepositoryWorkspace() as Record<string, JsonValue>;
      return {
        workspace: Object.fromEntries(Object.entries(workspace).filter(([key]) => !PRIVATE_VIEWS.test(key))),
        revisionId: coordinator.getStatus().revisionId,
      } satisfies TabWorkspace;
    }
    case 'collab':
      return runForTab(args);
  }
}

const localMember = (): CollabMember => ({
  memberId: 'local',
  name: getCollabName() || 'You',
  kind: 'person',
  role: 'manage',
});
/** Several tabs edit a project that is not shared: this tab puts the edits in order. */
function startLocal(
  session: RepositorySession,
  open?: (hooks: ReturnType<typeof editorHooks>['hooks']) => SharedProject,
): void {
  const editor = editorHooks(session),
    member = localMember();
  const project = open
    ? open(editor.hooks)
    : SharedProject.open(
        session.coordinator,
        crypto.randomUUID(),
        { sequence: 0, ownOrdinal: 0, lineage: [{ term: crypto.randomUUID(), at: 0 }], devices: [] },
        { outbox: [], nextOrdinal: 1 },
        editor.hooks,
        {},
        'local',
      );
  orderHere(project.client, [member], member.memberId).connect();
  const stop = (): void => {
    if (getActiveProject()?.project !== project) return;
    setActiveProject(null);
    editor.stop();
    projectChanged();
    project.close();
  };
  setActiveProject({ session, project, record: null, room: null, stop });
  projectChanged();
}

function follow(session: RepositorySession): () => void {
  const { rules } = (session.follower!.first as { state: TabState }).state;
  if (!usesSharedText(rules ?? COLLAB_RULES_VERSION) || sharedTextLoaded()) return followNow(session);
  // This tab applies the typing of the others at once, so Yjs has to be there before it mirrors anything.
  let stop: (() => void) | null = null,
    cancelled = false;
  void loadSharedText().then(
    () => {
      if (!cancelled) stop = followNow(session);
    },
    error => log.error('Shared text could not be loaded; this tab does not follow the project', error),
  );
  return () => {
    cancelled = true;
    stop?.();
  };
}
function followNow(session: RepositorySession): () => void {
  let stopServing: (() => void) | null = null,
    stopped = false;
  const seat = session.follower!,
    editor = editorHooks(session, () => !stopped);
  const mirror = SharedProject.mirror(session.coordinator, (seat.first as { state: TabState }).state, editor.hooks, {
    presence: heardPresence,
  });
  /** The project leaves the editor. Until its session closes, edits of the other tabs wait. */
  const stopFollowing = (): void => {
    if (getActiveProject()?.project !== mirror) return;
    setActiveProject(null);
    editor.stop();
    useCollabStore.setState(collabIdle);
  };
  const show = (): (() => void) => {
    stopped = false;
    setActiveProject({ session, project: mirror, record: null, room: null, stop: stopFollowing });
    if (!isStagePage())
      watchEditorStoredFields((key, value) => {
        void seat
          .call('view', [key, value])
          .catch(error => log.debug('A stored field did not reach the writing tab', error));
      });
    session.coordinator.releaseShared();
    return () => {
      stopped = true;
      watchEditorStoredFields(null);
      if (stopServing) {
        stopServing();
        getActiveProject()?.stop();
      } else stopFollowing();
    };
  };
  following.set(session, show);
  mirror.client.connect(inOrder<TabMirrorMessage>(message => seat.post(message)));
  let resume: (() => void) | null = null;
  seat.start({
    message(data) {
      const message = data as HubMessage;
      if (message.type === 'stored-field') adoptEditorStoredField(message.key, message.value);
      else if (message.type === 'sharing') {
        if (!stopped) useCollabStore.setState(message.state);
      } else mirror.client.receive(message);
    },
    rejoin: () => mirror.client.ownEntries(),
    async takeOver() {
      if (stopped) return false;
      const missing = await session.takeOverWriting(() => mirror.client.replica.confirmedEntities());
      if (!missing) return false;
      const sharing = await readSharing(session);
      if (stopped) return false;
      if (sharing) noteShared(session);
      resume = () => {
        mirror.client.forgetPeople();
        setActiveProject(null);
        editor.stop();
        if (sharing)
          start(session, sharing.record, (hooks, events) =>
            SharedProject.takeOver(mirror, 'device', sharing.record.deviceId, sharing.retained, missing, hooks, events),
          );
        else {
          useCollabStore.setState(collabIdle);
          startLocal(session, hooks =>
            SharedProject.takeOver(mirror, 'local', mirror.client.deviceId, [], missing, hooks),
          );
        }
      };
      return true;
    },
    left: () => stopped,
    lost() {
      tabRecovery.lost?.(mirror.client.ownEntries().length > 0);
    },
    promoted(next) {
      session.writerSeat = next;
      resume?.();
      stopServing = serve(session, next);
    },
  });
  return show();
}
