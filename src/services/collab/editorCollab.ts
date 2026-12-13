import { type CollabClientEvents, type ProjectClient, type RetainedOperation } from '../../collab/client/CollabClient';
import { COLLAB_RULES_VERSION, COLLAB_TEXT_RULES_VERSION, type CollabRole, type OperationBody } from '../../collab/protocol';
import { RoomClient, type RoomView } from '../../collab/room/RoomClient';
import type { DialRoom } from './roomLine';
import { useMediaStore } from '../../stores/mediaStore';
import { isStandIn } from '../mediaRuntime/remoteFile';
import { connectChat, hearChat, isChatSignal, sendChat } from './chat';
import { countProjectShared } from './collabAnalytics';
import { mediaNeedsRelink } from '../project/relinkMedia';
import { noteSharedRoom } from '../account/sharedRooms';
import { isPhoneSizedTouchDevice, readPhoneEntryEnvironment } from '../../routing/phoneEntry';
import { RemotePicture } from './stage/remotePicture';
import { showRendering, withdrawRenderConsent } from './stage/renderConsent';
import { StageHost } from './stage/stageHost';
import { createRoomKey, RoomSeal } from '../../collab/room/seal';
import type { ManageMessage, RoomMode } from '../../collab/room/roomProtocol';
import { useEditReviewStore } from '../../stores/editReviewStore';
import {
  collabIdle,
  hasCollabFeature,
  useCollabStore,
  type CollabConnection,
  type Rendering,
} from '../../stores/collabStore';
import { isExclusiveTimelineMutationLeaseActive } from '../../stores/timeline/exclusiveMutationLease';
import type { TimelineStore } from '../../stores/timeline/types';
import { Logger } from '../logger';
import type { JsonValue, RepositoryRecord, RevisionMetadata, RevisionPayload, SharedRevisionPosition } from '../project/repository/contracts';
import { RepositoryError, SHARED_CAPABILITY } from '../project/repository/contracts';
import type { RepositorySession } from '../project/repository/RepositorySession';
import {
  getEditorRepositorySession,
  getEditorRepositoryWorkspace,
  isEditorCancelling,
} from '../project/repository/transaction/editorMutationRuntime';
import { readEditorContentPublication } from '../project/repository/transaction/editorPublication';
import { getRepositoryStore } from '../project/repository/transaction/storeMutationBoundary';
import { projectSharedChanges } from './editorProjection';
import { describeNotice, reviewOf } from './noticeText';
import { peerMediaPolicy } from './media/cloudMediaClient';
import { MediaExchange, type MediaAsk } from './media/mediaExchange';
import { answerMedia, closeMediaOffers } from './media/mediaOffer';
import { PeerLinks } from './peerLinks';
import { PictureLinks } from './pictureLinks';
import { programPicture } from './programPicture';
import type { LanAccess } from './lan/lanLine';
import { LanRoom, openLanLine, type LanRoomState } from './lan/lanRoom';
import { createInvitation, dialRoom, openRoom, RoomSocket } from './roomSocket';
import { TransferMeter } from './media/transferMeter';
import { keepPendingProjectVersion } from './keepVersion';
import { cloudRoomRefusal } from './cloudRoomRefusal';
import type { OverwrittenValue } from '../../collab/operations/applyOperation';
import { readOutbox, SharedProject, type CollabNotice, type SharedProjectHooks } from './SharedProject';
import { connectSharedText, loadSharedText, rulesForNewRoom, usesSharedText } from './text/collabText';
import { followRoomRules, onPartsChange, shouldRaiseRules } from './text/textRules';
import { t, msg } from '../../i18n';

const log = Logger.create('EditorCollab');
let tabsChanged = (): void => {},
  hearPresence: NonNullable<CollabClientEvents['presence']> = () => {};
/** The tabs of this browser follow whatever this device is connected to. */
export function connectTabs(changed: () => void): void {
  tabsChanged = changed;
}
export function connectPresence(heard: NonNullable<CollabClientEvents['presence']>): void {
  hearPresence = heard;
}
export const heardPresence: NonNullable<CollabClientEvents['presence']> = (memberId, deviceId, state) =>
  hearPresence(memberId, deviceId, state);
let relay: (id: string, state: JsonValue | null) => void = () => {};
export function connectRelay(next: typeof relay | null): void {
  relay = next ?? (() => {});
}
export const relayToTabs = (id: string, state: JsonValue | null): void => relay(id, state);
let ownPart: (body: OperationBody) => OperationBody = body => body;
export function connectPreview(next: typeof ownPart): void {
  ownPart = next;
}
export const showPreview = projectSharedChanges;
export const isTakingChanges = (): boolean => canTakeChanges();
export const projectChanged = (): void => tabsChanged();
const ROOM_JOURNAL = 'collab/room',
  LAN_JOURNAL = 'collab/lan-room',
  INVITE_DAYS = 30,
  INVITE_USES = 100,
  READY_POLL_MS = 100,
  SHOW_AGAIN_MS = 250,
  MESSAGES_SHOWN = 3;
/** Binds this copy of a project to its room. A duplicate has another repository id and is an independent project. */
export interface RoomRecord {
  repositoryId: string;
  roomId: string;
  deviceId: string;
  start: SharedRevisionPosition;
  /** The room is in the local network: on this computer, or where to reach it. */ lan?: 'here' | LanAccess;
  /** Encrypts what passes through a room on the server. */ key?: string;
  /** Proves to the room that the same guest comes back, also after the browser data was cleared. */ guest?: string;
  /** Rules of the room (COLLAB_RULES_VERSION when absent); text rules where people type together. */ rules?: number;
  /** Origin of the editor that shared the project here; absent where it was joined (see text/textRules.ts). */ sharedOn?: string;
}
export const roomJournal = (record: RoomRecord): { id: string; value: JsonValue } => ({
  id: ROOM_JOURNAL,
  value: record as unknown as JsonValue,
});

interface ActiveProject {
  session: RepositorySession;
  project: SharedProject<ProjectClient>;
  /** Null in a project that is not shared and only open in several tabs. */ record: RoomRecord | null;
  room: RoomClient | null;
  media?: MediaExchange;
  /** Passes something small to one device through the room, sealed like the edits. */ signal?(
    to: string,
    data: JsonValue,
  ): void;
  remotePicture?: RemotePicture;
  /** How others in the network reach the room on this computer. */ lanAccess?(): LanAccess | null;
  /** Closes the room to the network or opens it again. */ pauseLan?(paused: boolean): void;
  /** Ends the picture this computer renders for another device. */ stopStage?(device: string): void;
  /** The room has another address now. */ moveTo?(access: LanAccess): void;
  stop(): void;
}
let active: ActiveProject | null = null;
export const getActiveProject = (): ActiveProject | null => active;
connectChat(getActiveProject);
connectSharedText(() => active?.project ?? null);
export function setActiveProject(next: ActiveProject | null): void {
  active = next;
  useCollabStore.setState({ together: next !== null, typingTogether: usesSharedText(next?.project?.client?.rules ?? COLLAB_RULES_VERSION) });
}

/** Reads what a shared project needs while it opens; `start` then connects it with the installed editor. */
export async function prepareSharedEditor(
  session: RepositorySession,
): Promise<{ session: RepositorySession; start(): () => void } | null> {
  const readJournal = (id: string) => session.client.request<JsonValue | null>({ type: 'journal-read', id });
  const record = (await readJournal(ROOM_JOURNAL)) as unknown as RoomRecord | null;
  if (!record || record.repositoryId !== session.descriptor.repositoryId) return null;
  const position = (await readPosition(session)) ?? record.start,
    stored = { ...(await readOutbox(readJournal, position.ownOrdinal)), rules: record.rules };
  if (usesSharedText(record.rules ?? COLLAB_RULES_VERSION)) await loadSharedText();
  return {
    session,
    start: () =>
      start(session, record, (hooks, events) =>
        SharedProject.open(session.coordinator, record.deviceId, position, stored, hooks, events),
      ),
  };
}
/** The room of a project whose writing tab is gone, for the tab that takes its place. */
export async function readSharing(
  session: RepositorySession,
): Promise<{ record: RoomRecord; retained: RetainedOperation[] } | null> {
  const readJournal = (id: string) => session.client.request<JsonValue | null>({ type: 'journal-read', id });
  const record = (await readJournal(ROOM_JOURNAL)) as unknown as RoomRecord | null;
  return record?.repositoryId === session.descriptor.repositoryId
    ? { record, retained: (await readOutbox(readJournal, 0)).retained ?? [] }
    : null;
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
  return (
    !readEditorContentPublication().blocked &&
    !isEditorCancelling() &&
    !timeline?.isExporting &&
    !isExclusiveTimelineMutationLeaseActive()
  );
}
/** The open session was prepared before the project was shared. */
export function noteShared(session: RepositorySession): void {
  const { requiredReaderCapabilities: required } = session.descriptor;
  if (!required.includes(SHARED_CAPABILITY)) required.push(SHARED_CAPABILITY);
}
/** What the editor does for a project that is edited in more than one place. */
export function editorHooks(
  session: RepositorySession,
  shown: () => boolean = () => true,
): { hooks: SharedProjectHooks; stop(): void } {
  const { coordinator } = session;
  let waitTimer: ReturnType<typeof setInterval> | null = null,
    showTimer: ReturnType<typeof setTimeout> | null = null,
    failures = 0;
  const notice = (value: CollabNotice): void => {
    const message = { id: crypto.randomUUID(), ...describeNotice(value) },
      review = reviewOf(value);
    if (review) useEditReviewStore.getState().add({ ...message, ...review, at: Date.now() });
    useCollabStore.setState(state => {
      const messages = [...state.messages.filter(item => !item.review), message];
      // Many at once (back from working offline) are one message; the list has the details.
      return {
        messages:
          messages.length > MESSAGES_SHOWN && value.kind !== 'not-shown'
            ? [{ id: message.id, text: t('Several of your edits did not end up as you made them'), review: true }]
            : messages,
      };
    });
  };
  const showAgain = (): void => {
    showTimer ??= setTimeout(() => {
      showTimer = null;
      void reshow();
    }, SHOW_AGAIN_MS);
  };
  /** First the same way again, then the whole project as when it opens. */
  const reshow = async (): Promise<void> => {
    if (!shown() || !coordinator.hasWaitingChanges()) return;
    if (!canTakeChanges() || coordinator.hasOpenEdits()) {
      showAgain();
      return;
    }
    if (failures < 2) {
      coordinator.releaseShared();
      return;
    }
    const changes = coordinator.applyShared([]);
    try {
      const { activateRepositoryProjection } =
        await import('../project/repository/transaction/editorProjectionActivation');
      await activateRepositoryProjection(session, getEditorRepositoryWorkspace());
      failures = 0;
    } catch (error) {
      coordinator.holdUnshown(changes);
      log.error('The project could not be shown again', error);
      if (failures++ === 2) notice({ kind: 'not-shown' });
    }
  };
  return {
    hooks: {
      ownPart: body => ownPart(body),
      project: changes => {
        projectSharedChanges(changes, coordinator.getEntities());
        failures = 0;
      },
      unshown: () => {
        failures++;
        showAgain();
      },
      ready: () => {
        if (!shown()) return false;
        if (canTakeChanges()) return true;
        waitTimer ??= setInterval(() => {
          if (shown() && canTakeChanges()) {
            clearInterval(waitTimer!);
            waitTimer = null;
            coordinator.releaseShared();
          }
        }, READY_POLL_MS);
        return false;
      },
      notice,
    },
    stop: () => {
      if (waitTimer) clearInterval(waitTimer);
      if (showTimer) clearTimeout(showTimer);
    },
  };
}
/** A room from before encryption is never called: nothing readable leaves this device. */
const noLine: DialRoom = () => ({ onopen: null, onmessage: null, onclose: null, send: () => {}, close: () => {} });
/** Rooms in the local network run on the computer of a member and need no key. */
export function sealFor(key: string | undefined, deviceId: string): { seal?: RoomSeal; unreadable?(type: string): void } {
  return key
    ? {
        seal: new RoomSeal(key, deviceId),
        unreadable: type => log.warn(`Ignored a ${type} message that does not fit the key of this project`),
      }
    : {};
}
export function start(
  session: RepositorySession,
  record: RoomRecord,
  open: (hooks: SharedProjectHooks, events: CollabClientEvents) => SharedProject,
): () => void {
  active?.stop();
  noteSharedRoom(session, record);
  const { setState } = useCollabStore,
    editor = editorHooks(session);
  let connection: CollabConnection = 'offline';
  const showConnection = (next: CollabConnection): void => {
    connection = next;
    setState({ connection: next });
  };
  setState(state => {
    const idle = collabIdle(state);
    return {
      ...idle,
      roomId: record.roomId,
      deviceId: record.deviceId,
      messages: [
        ...idle.messages,
        ...(session.opening.descriptorRepaired
          ? [
              {
                id: crypto.randomUUID(),
                text: t('The project file was repaired'),
                detail: t('An interrupted write had damaged project.msrepo.json. Your edits are complete.'),
              },
            ]
          : []),
      ],
    };
  });
  const unsealed = !record.key && !record.lan,
    closed = unsealed || (record.lan !== undefined && !hasCollabFeature('network'));
  if (unsealed)
    setState(state => ({
      messages: [
        ...state.messages,
        {
          id: crypto.randomUUID(),
          text: t('This project is no longer connected to others'),
          detail: t('It was shared before sharing was encrypted. To work together again, share a duplicate of it.'),
        },
      ],
    }));
  let keepChecked = false,
    raised = false;
  // A room where the text typed last wins moves to merged typing (text/textRules.ts). Asked when the room is live and
  // when the server's parts arrive: the editor starts with the parts it remembered, which can lack `text` yet.
  const raiseIfDue = (): void => {
    const textOn = hasCollabFeature('text');
    if (shouldRaiseRules(project.client.rules, project.client.member, { textOn, sharedOn: record.sharedOn, origin: location.origin }))
      raised = project.client.raiseRules(COLLAB_TEXT_RULES_VERSION) || raised;
  };
  const project = open(editor.hooks, {
    outbox: entries => setState({ waiting: entries.length }),
    status: status => {
      // Turned away for its rules (the room moved, or needs a newer editor): a reload goes on, nothing is refused.
      if (connection !== 'refused' && connection !== 'reload')
        showConnection(status.state !== 'denied' ? status.state : status.code === 'rules' ? 'reload' : 'refused');
      if (status.state === 'live') raiseIfDue();
      if (status.state === 'denied' && status.code === 'rules')
        void followRoomRules({
          current: project.client.rules,
          save: async rules => {
            record.rules = rules;
            const { id, value } = roomJournal(record);
            await session.coordinator.flush(session.coordinator.appendJournal(id, value));
          },
          notify: message => setState(state => ({ messages: [...state.messages, { id: crypto.randomUUID(), ...message }] })),
          raisedHere: raised,
          reload: () => location.reload(),
          hidden: () => document.hidden,
        });
      // "Keep this version": sent once the room has caught up, measured from the newest state everyone has.
      if (status.state === 'live' && !keepChecked) {
        keepChecked = true;
        void keepPendingProjectVersion(session, project);
      }
    },
    presence: heardPresence,
  });
  setState({ waiting: project.client.pending.length });
  const stopFeatures = onPartsChange(raiseIfDue);
  let links!: PeerLinks,
    media!: MediaExchange,
    pictures!: PictureLinks,
    stages!: StageHost,
    stageView!: PictureLinks,
    signalTo!: (to: string, data: JsonValue) => void;
  const mediaPolicy = peerMediaPolicy(record);
  const room: RoomClient = new RoomClient(
    project.client,
    (events, signal) => {
      signalTo = signal;
      const used = (bytes: number): boolean => room.relayUsed(bytes);
      links = new PeerLinks(events, signal, { relayed: relayed => setState({ relayed }), used });
      media = new MediaExchange(
        record.deviceId,
        answerMedia,
        (to, data) => {
          room.renewIce();
          signal(to, data);
        },
        { used },
        new TransferMeter(transfers => setState({ transfers })),
        mediaPolicy.allowed,
      );
      const showWatchers = (): void => {
        const { peers, members } = room.getView();
        setState({
          watchers: [...new Set([...pictures.connected(), ...stages.connected()])].map(
            device =>
              members.find(member => member.memberId === peers.find(peer => peer.deviceId === device)?.memberId)
                ?.name ?? 'Guest',
          ),
        });
      };
      pictures = new PictureLinks(signal, { ...programPicture, watchers: showWatchers });
      stages = new StageHost(
        signal,
        (device, missing) => {
          const { peers, members } = room.getView(),
            role = members.find(
              member => member.memberId === peers.find(peer => peer.deviceId === device)?.memberId,
            )?.role,
            files = useMediaStore.getState().files;
          return (
            (role === 'edit' || role === 'manage') &&
            !isPhoneSizedTouchDevice(readPhoneEntryEnvironment()) &&
            missing.some(id => {
              const media = files.find(item => item.id === id);
              return !!media && !mediaNeedsRelink(media) && !isStandIn(media.file);
            })
          );
        },
        () => {
          showRendering(
            'picture',
            stages.running().map(device => ({ device })),
          );
          showWatchers();
        },
      );
      stageView = new PictureLinks(signal, null, { sends: 'stage-host', hears: 'stage-view' });
      return {
        connect: id => links.connect(id),
        close: id => links.close(id),
        signal: (from, data) => {
          if (isChatSignal(data)) hearChat(from, data);
          else if (PictureLinks.isSignal(data)) {
            if (hasCollabFeature('review')) pictures.signal(from, data);
          } else if (PictureLinks.isSignal(data, 'stage-host')) {
            if (hasCollabFeature('picture')) stages.signal(from, data);
          } else if (PictureLinks.isSignal(data, 'stage-view')) {
            if (hasCollabFeature('picture')) stageView.signal(from, data);
          } else if (MediaExchange.isSignal(data)) media.signal(from, data);
          else links.signal(from, data);
        },
        configure: (servers, relay) => {
          links.configure(servers, relay);
          media.configure(servers, relay);
          pictures.configure(servers);
          stages.configure(servers);
          stageView.configure(servers);
        },
      };
    },
    {
      ...sealFor(record.key, record.deviceId),
      changed: (view: RoomView) => {
        mediaPolicy.setCloud(!record.lan && view.mode === 'room' && hasCollabFeature('cloud-media'));
        // Without the room the direct lines stay.
        if (view.online)
          for (const device of pictures.connected())
            if (!view.peers.some(peer => peer.deviceId === device)) pictures.gone(device);
        if (view.online)
          for (const device of [...stages.waiting(), ...stages.connected(), ...stageView.connected()])
            if (!view.peers.some(peer => peer.deviceId === device)) {
              stages.gone(device);
              stageView.gone(device);
            }
        setState({
          room: view,
          member:
            view.members.find(
              member => member.memberId === view.peers.find(peer => peer.deviceId === record.deviceId)?.memberId,
            ) ?? useCollabStore.getState().member,
        });
      },
      refused: code => {
        if (code !== 'cloud' && code !== 'cloud-too-large') {
          showConnection('refused');
          log.warn(`The room turned this device away (${code})`);
          return;
        }
        setState(state => ({
          messages: [
            ...state.messages,
            { id: crypto.randomUUID(), ...cloudRoomRefusal(hasCollabFeature('cloud'), code === 'cloud-too-large') },
          ],
        }));
      },
    },
  );
  let access: LanAccess | null = null;
  const lanRoom =
    record.lan === 'here' && !closed
      ? new LanRoom(record.roomId, {
          load: async () => {
            const saved = (await session.client.request<JsonValue | null>({
              type: 'journal-read',
              id: LAN_JOURNAL,
            })) as unknown as (LanRoomState & { roomId: string }) | null;
            return saved?.roomId === record.roomId ? saved : null;
          },
          save: state => {
            session.coordinator.appendJournal(LAN_JOURNAL, { ...state, roomId: record.roomId } as unknown as JsonValue);
          },
          access: (next, paused) => {
            access = next;
            setState({ lanRoom: { open: next !== null, paused } });
          },
        })
      : null;
  if (lanRoom) setState({ lanRoom: { open: false, paused: false } });
  if (record.lan && !closed) void import('./lan/offlineEditor').then(({ keepEditorOffline }) => keepEditorOffline());
  const socket = new RoomSocket(
    closed ? noLine : lanRoom ? lanRoom.dial : dialRoom(record.roomId, record.lan === 'here' ? undefined : record.lan),
    room,
    null,
    record.guest,
  );
  const moveTo = (next: LanAccess): void => {
    record.lan = next;
    const { id, value } = roomJournal(record);
    session.coordinator.appendJournal(id, value);
    socket.redial(dialRoom(record.roomId, next));
  };
  const stop = (): void => {
    if (active?.session !== session) return;
    stopFeatures();
    setActiveProject(null);
    editor.stop();
    tabsChanged();
    links.dispose();
    media.dispose();
    pictures.dispose();
    remotePicture.dispose();
    stages.dispose();
    stageView.dispose();
    closeMediaOffers();
    socket.close();
    lanRoom?.close();
    room.close();
    project.close();
    setState(collabIdle);
  };
  const remotePicture = new RemotePicture(stageView);
  setActiveProject({
    session,
    record,
    room,
    project,
    media,
    signal: signalTo,
    remotePicture,
    stop,
    moveTo,
    stopStage: device => stages.gone(device),
    ...(lanRoom
      ? {
          lanAccess: () => access,
          pauseLan: (paused: boolean) => {
            lanRoom.setPaused(paused);
            // Direct lines would outlive the room.
            if (paused) {
              links.closeAll();
              media.hangUp();
              stages.dispose();
              for (const device of stageView.connected()) stageView.gone(device);
              for (const device of pictures.connected()) pictures.gone(device);
            }
          },
        }
      : {}),
  });
  tabsChanged();
  return stop;
}

export function restoreOwnValues(values: readonly OverwrittenValue[]): void {
  active?.project.restoreValues(values, msg('Use my value'));
}
/** Makes an edit that was not applied once more, on the state as it is now. */
export function repeatEdit(body: OperationBody): boolean {
  return active?.project.repeat(body) ?? false;
}

export function requireNetwork(): void {
  if (!hasCollabFeature('network')) throw new Error(t('Sharing in the own network is not available yet.'));
}
/** Opens a room for the current project; from then on it can be edited together. `network`: on this computer, for the local network and without internet. */
export async function shareProject(where: 'internet' | 'network' = 'internet'): Promise<void> {
  const session = getEditorRepositorySession();
  if (session?.follower) return session.follower.call('collab', ['share', where]);
  if (!session?.opening.writable)
    throw new RepositoryError('ownership', t('Open a project you can edit before sharing it.'));
  if (session.location.kind === 'opfs' && session.location.path.startsWith('repository-scratch/'))
    throw new RepositoryError('ownership', t('Save the project before sharing it.'));
  if (active?.session === session && active.record) return;
  if (where === 'network') requireNetwork();
  const record: RoomRecord = {
    repositoryId: session.descriptor.repositoryId,
    roomId: crypto.randomUUID(),
    deviceId: crypto.randomUUID(),
    start: { sequence: 0, ownOrdinal: 0, lineage: [{ term: crypto.randomUUID(), at: 0 }], devices: [] },
    ...(where === 'network' ? { lan: 'here' as const } : { key: createRoomKey() }),
    rules: rulesForNewRoom(hasCollabFeature('text')),
    sharedOn: location.origin,
  };
  if (usesSharedText(record.rules!)) await loadSharedText();
  // Says what is missing before the project changes.
  if (where === 'network') (await openLanLine(record.roomId)).helper.close();
  else await openRoom(record.roomId);
  // From here older editors refuse the project: they would change it without telling the others.
  await session.client.request({ type: 'require-capability', capability: 'shared-v1' });
  noteShared(session);
  if (getEditorRepositorySession() !== session)
    throw new RepositoryError('cancelled', t('Another project was opened meanwhile.'));
  const { id, value } = roomJournal(record);
  await untilNoOpenEdits(session);
  start(session, record, (hooks, events) =>
    SharedProject.open(
      session.coordinator,
      record.deviceId,
      record.start,
      { outbox: [], nextOrdinal: 1, rules: record.rules },
      hooks,
      events,
    ),
  );
  await session.coordinator.flush(session.coordinator.appendJournal(id, value));
  countProjectShared(where === 'network' ? 'lan' : 'cloud');
}
export async function inviteToProject(role: CollabRole): Promise<string> {
  const writer = active?.session.follower;
  if (writer) return writer.call('collab', ['invite', role]);
  if (!active?.record || !active.room) throw new Error(t('Share the project first.'));
  if ((role === 'view' || role === 'comment') && !hasCollabFeature('review'))
    throw new Error(t('Review links are not available yet.'));
  const access = active.record.lan === 'here' ? active.lanAccess?.() : active.record.lan;
  if (active.record.lan && !access)
    throw new Error(t('Start the Native Helper on this computer, so others in the network can reach the project.'));
  const { link, secretHash } = await createInvitation(
    active.record.roomId,
    role === 'view' || role === 'comment' ? '/review' : '/editor',
    access ? { lan: access } : { key: active.record.key! },
  );
  active.room.manage({
    type: 'invite-create',
    invite: {
      inviteId: crypto.randomUUID(),
      secretHash,
      role,
      expiresAt: Date.now() + INVITE_DAYS * 86_400_000,
      usesLeft: INVITE_USES,
    },
  });
  return link;
}
/** The person here no longer wants to work for that device. */
export async function stopRendering(device: string, kind: Rendering['kind']): Promise<void> {
  withdrawRenderConsent(device, kind);
  if (kind === 'picture') active?.stopStage?.(device);
  else (await import('./stage/sharedExport')).stopSharedExport();
}
export function manageRoom(message: ManageMessage): void {
  if (active?.session.follower) void active.session.follower.call('collab', ['manage', message]);
  else active?.room?.manage(message);
}
/**
 * How many state parts the open shared project has now (what moving into the cloud room would upload), or null
 * when this tab does not hold the project itself.
 */
export function cloudStateParts(): number | null {
  const client = active?.project.client;
  return client && 'createSnapshot' in client && typeof client.createSnapshot === 'function'
    ? ((client.createSnapshot() as { count: number }[])[0]?.count ?? null)
    : null;
}
export function setRoomMode(mode: RoomMode): void {
  if (active?.session.follower) void active.session.follower.call('collab', ['mode', mode]);
  else active?.room?.setMode(mode);
}
export function pauseLan(paused: boolean): void {
  if (active?.session.follower) void active.session.follower.call('collab', ['pause', paused]);
  else active?.pauseLan?.(paused);
}
/** What another tab asks the one that speaks for this device. */
export function runForTab([command, value]: unknown[]): Promise<unknown> {
  switch (command) {
    case 'share':
      return shareProject(value as 'internet' | 'network' | undefined);
    case 'media':
      return import('./media/sharedMedia').then(({ askForTab }) => askForTab(value as MediaAsk));
    case 'ask':
      return import('./stage/sharedExport').then(({ askDevice }) => {
        const { device, ask } = value as { device: string; ask: MediaAsk };
        return askDevice(device, ask);
      });
    case 'chat': {
      const { to, text } = value as { to: string; text: string };
      return sendChat(to, text);
    }
    case 'invite':
      return inviteToProject(value as CollabRole);
    case 'manage':
      manageRoom(value as ManageMessage);
      break;
    case 'pause':
      pauseLan(value as boolean);
      break;
    case 'mode':
      setRoomMode(value as RoomMode);
      break;
  }
  return Promise.resolve();
}
/** Connecting a project waits for the end of a drag and until this editor shows what others changed. */
export async function untilNoOpenEdits(session: RepositorySession): Promise<void> {
  while (session.coordinator.hasOpenEdits() || session.coordinator.hasWaitingChanges())
    await new Promise(resolve => setTimeout(resolve, 50));
}
