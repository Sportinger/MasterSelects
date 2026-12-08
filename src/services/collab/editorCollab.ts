import { CollabClient } from '../../collab/client/CollabClient';
import type { CollabRole } from '../../collab/protocol';
import { RoomClient, type RoomView } from '../../collab/room/RoomClient';
import type { ManageMessage, RoomMode } from '../../collab/room/roomProtocol';
import { COLLAB_IDLE, useCollabStore, type CollabConnection } from '../../stores/collabStore';
import { isExclusiveTimelineMutationLeaseActive } from '../../stores/timeline/exclusiveMutationLease';
import type { TimelineStore } from '../../stores/timeline/types';
import { Logger } from '../logger';
import type { EntityDTO, EntityKey, JsonValue, RepositoryRecord, RevisionMetadata, RevisionPayload, SharedRevisionPosition } from '../project/repository/contracts';
import { RepositoryError } from '../project/repository/contracts';
import { PROJECT_ENTITY_KEY } from '../project/repository/domains/projectDomains';
import type { RepositorySession } from '../project/repository/RepositorySession';
import { getEditorRepositorySession, isEditorCancelling } from '../project/repository/transaction/editorMutationRuntime';
import { readEditorContentPublication } from '../project/repository/transaction/editorPublication';
import { getRepositoryStore } from '../project/repository/transaction/storeMutationBoundary';
import { projectSharedChanges } from './editorProjection';
import { describeNotice } from './noticeText';
import { PeerLinks } from './peerLinks';
import { createInvitation, openRoom, RoomSocket, type Invitation } from './roomSocket';
import type { OverwrittenValue } from '../../collab/operations/applyOperation';
import { readOutbox, SharedProject, type StoredOutbox } from './SharedProject';

const log = Logger.create('EditorCollab');
const ROOM_JOURNAL = 'collab/room', INVITE_DAYS = 30, INVITE_USES = 100, JOIN_WAIT_MS = 60_000, READY_POLL_MS = 100;
/** Binds this copy of a project to its room. A duplicate has another repository id and is an independent project. */
interface RoomRecord { repositoryId: string; roomId: string; deviceId: string; start: SharedRevisionPosition }
const roomJournal = (record: RoomRecord): { id: string; value: JsonValue } => ({ id: ROOM_JOURNAL, value: record as unknown as JsonValue });

let active: { session: RepositorySession; record: RoomRecord; room: RoomClient; project: SharedProject; stop(): void } | null = null;

/** Reads what a shared project needs while it opens; `start` then connects it with the installed editor. */
export async function prepareSharedEditor(session: RepositorySession): Promise<{ session: RepositorySession; start(): () => void } | null> {
  const readJournal = (id: string) => session.client.request<JsonValue | null>({ type: 'journal-read', id });
  const record = await readJournal(ROOM_JOURNAL) as unknown as RoomRecord | null;
  if (!record || record.repositoryId !== session.descriptor.repositoryId) return null;
  const position = await readPosition(session) ?? record.start, stored = await readOutbox(readJournal, position.ownOrdinal);
  return { session, start: () => start(session, record, position, stored) };
}
async function readPosition(session: RepositorySession): Promise<SharedRevisionPosition | null> {
  const { revisionId } = session.coordinator.getProjection();
  if (!revisionId) return null;
  const revision = await session.client.request<RevisionMetadata | null>({ type: 'revision', revisionId });
  if (!revision) return null;
  const stored = await session.client.request<RepositoryRecord>({ type: 'record', reference: revision.reference });
  return (stored.payload as unknown as RevisionPayload).shared ?? null;
}

function canTakeChanges(): boolean {
  const timeline = getRepositoryStore('timeline')?.getState() as TimelineStore | undefined;
  return !readEditorContentPublication().blocked && !isEditorCancelling() && !timeline?.isExporting && !isExclusiveTimelineMutationLeaseActive();
}
function start(session: RepositorySession, record: RoomRecord, position: SharedRevisionPosition, stored: StoredOutbox): () => void {
  active?.stop();
  const { coordinator } = session, { setState } = useCollabStore;
  let waitTimer: ReturnType<typeof setInterval> | null = null, connection: CollabConnection = 'offline';
  const ready = (): boolean => {
    if (canTakeChanges()) return true;
    waitTimer ??= setInterval(() => { if (canTakeChanges()) { clearInterval(waitTimer!); waitTimer = null; coordinator.releaseShared(); } }, READY_POLL_MS);
    return false;
  };
  const showConnection = (next: CollabConnection): void => { connection = next; setState({ connection: next }); };
  setState({ ...COLLAB_IDLE, roomId: record.roomId, waiting: stored.outbox.length,
    messages: session.opening.descriptorRepaired ? [{ id: crypto.randomUUID(), text: 'The project file was repaired', detail: 'An interrupted write had damaged project.msrepo.json. Your edits are complete.' }] : [] });
  const project = new SharedProject(coordinator, record.deviceId, position, stored, {
    project: changes => projectSharedChanges(changes, coordinator.getEntities()), ready,
    notice: notice => { const message = describeNotice(notice); setState(state => ({ messages: [...state.messages, { id: crypto.randomUUID(), ...message }].slice(-20) })); },
  }, {
    outbox: entries => setState({ waiting: entries.length }),
    status: status => { if (connection !== 'refused') showConnection(status.state === 'denied' ? 'refused' : status.state); },
  });
  let links!: PeerLinks;
  const room: RoomClient = new RoomClient(project.client, (events, signal) => links = new PeerLinks(events, signal, { relayed: relayed => setState({ relayed }), used: bytes => room.relayUsed(bytes) }), {
    changed: (view: RoomView) => setState({ room: view, member: view.members.find(member => member.memberId === view.peers.find(peer => peer.deviceId === record.deviceId)?.memberId) ?? useCollabStore.getState().member }),
    refused: code => {
      if (code !== 'cloud') { showConnection('refused'); log.warn(`The room turned this device away (${code})`); return; }
      setState(state => ({ messages: [...state.messages, { id: crypto.randomUUID(), text: 'The always-on cloud room is not available for this account.' }] }));
    },
  });
  const socket = new RoomSocket(record.roomId, room);
  const stop = (): void => {
    if (active?.session !== session) return;
    active = null; if (waitTimer) clearInterval(waitTimer);
    links.dispose(); socket.close(); room.close(); project.close(); setState(COLLAB_IDLE);
  };
  active = { session, record, room, project, stop };
  return stop;
}

export function restoreOwnValues(values: readonly OverwrittenValue[]): void { active?.project.restoreValues(values, 'Use my value'); }

/** Opens a room for the current project; from then on it can be edited together. */
export async function shareProject(): Promise<void> {
  const session = getEditorRepositorySession();
  if (!session?.opening.writable) throw new RepositoryError('ownership', 'Open a project you can edit before sharing it.');
  if (session.location.kind === 'opfs' && session.location.path.startsWith('repository-scratch/')) throw new RepositoryError('ownership', 'Save the project before sharing it.');
  if (active?.session === session) return;
  const record: RoomRecord = { repositoryId: session.descriptor.repositoryId, roomId: crypto.randomUUID(), deviceId: crypto.randomUUID(),
    start: { sequence: 0, ownOrdinal: 0, lineage: [{ term: crypto.randomUUID(), at: 0 }], devices: [] } };
  await openRoom(record.roomId);
  // From here older editors refuse the project: they would change it without telling the others.
  await session.client.request({ type: 'require-capability', capability: 'shared-v1' });
  if (getEditorRepositorySession() !== session) throw new RepositoryError('cancelled', 'Another project was opened meanwhile.');
  const { id, value } = roomJournal(record);
  start(session, record, record.start, { outbox: [], nextOrdinal: 1 });
  await session.coordinator.flush(session.coordinator.appendJournal(id, value));
}
export async function inviteToProject(role: CollabRole): Promise<string> {
  if (!active) throw new Error('Share the project first.');
  const { link, secretHash } = await createInvitation(active.record.roomId);
  active.room.manage({ type: 'invite-create', invite: { inviteId: crypto.randomUUID(), secretHash, role, expiresAt: Date.now() + INVITE_DAYS * 86_400_000, usesLeft: INVITE_USES } });
  return link;
}
export function manageRoom(message: ManageMessage): void { active?.room.manage(message); }
export function setRoomMode(mode: RoomMode): void { active?.room.setMode(mode); }

/** Fetches the shared state and opens it as an own copy on this device. */
export async function joinProject({ roomId, secret }: Invitation, signal?: AbortSignal): Promise<void> {
  if (active?.record.roomId === roomId) return;
  const deviceId = crypto.randomUUID(), state = await fetchState(roomId, secret, deviceId, signal);
  const { projectFileService } = await import('../projectFileService');
  const name = (state.entities.get(PROJECT_ENTITY_KEY)?.value as { name?: unknown } | undefined)?.name;
  const label = (typeof name === 'string' ? name : '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'Shared project';
  await projectFileService.createSharedProject(`${label} (${deviceId.slice(0, 6)})`, state.entities, repositoryId => roomJournal({ repositoryId, roomId, deviceId, start: state.position }));
}
function fetchState(roomId: string, secret: string, deviceId: string, signal?: AbortSignal): Promise<{ entities: ReadonlyMap<EntityKey, EntityDTO>; position: SharedRevisionPosition }> {
  return new Promise((resolve, reject) => {
    const finish = (error: Error | null): void => {
      clearTimeout(timer); signal?.removeEventListener('abort', cancel);
      const { lineage, devices } = client.order, entities = client.replica.confirmedEntities(), { sequence } = client.replica;
      queueMicrotask(() => { links.dispose(); socket.close(); room.close(); });
      if (error) reject(error); else resolve({ entities, position: { sequence, ownOrdinal: 0, lineage: [...lineage], devices: devices.map(([device, operation]) => [device, operation]) } });
    };
    const cancel = (): void => finish(new DOMException('Joining was cancelled', 'AbortError'));
    const client = new CollabClient(deviceId, { sequence: 0, entities: new Map(), outbox: [], nextOrdinal: 1 }, { status: status => { if (status.state === 'live') finish(null); else if (status.state === 'denied') finish(new Error(status.code === 'rules' || status.code === 'protocol' ? 'This project needs another MasterSelects version. Reload the page and try again.' : 'This invitation no longer works.')); } });
    let links!: PeerLinks;
    const room: RoomClient = new RoomClient(client, (events, signal) => links = new PeerLinks(events, signal, { used: bytes => room.relayUsed(bytes) }), { refused: () => finish(new Error('This invitation no longer works. Editing also needs an account: sign in and open the link again.')) });
    const socket = new RoomSocket(roomId, room, secret);
    const timer = setTimeout(() => finish(new Error('Nobody who has this project open could be reached. Ask them to open it and try again.')), JOIN_WAIT_MS);
    signal?.addEventListener('abort', cancel);
  });
}
