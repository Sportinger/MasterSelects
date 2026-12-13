/** Joining a shared project: fetch its state through the room and open it as an own copy on this device. */
import { CollabClient } from '../../collab/client/CollabClient';
import { RoomClient, type RoomView } from '../../collab/room/RoomClient';
import { isBrowserStorageFallbackActive } from '../project/core/browserStorageRoot';
import { countJoined, type CollabLine } from './collabAnalytics';
import { hasCollabFeature, useCollabStore } from '../../stores/collabStore';
import type { EntityDTO, EntityKey, SharedRevisionPosition } from '../project/repository/contracts';
import { PROJECT_ENTITY_KEY } from '../project/repository/domains/projectDomains';
import { PeerLinks } from './peerLinks';
import { dialRoom, fetchSharingAvailable, RoomSocket, type Invitation, guestSecret } from './roomSocket';
import { projectDataOnly } from './media/cloudMediaClient';
import { joinLoad, type JoinLoad } from './media/joinLoad';
import type { NewProjectParent } from '../project/core/ProjectCoreService';
import { getActiveProject, requireNetwork, roomJournal, sealFor } from './editorCollab';
import { joinWithRules, loadSharedText, rulesForNewRoom, usesSharedText } from './text/collabText';
import { t } from '../../i18n';

const JOIN_WAIT_MS = 60_000,
  JOIN_ANSWER_MS = 20_000,
  UNREADABLE_MS = 5000;

/** Where the copy goes: a folder, or null for browser storage. Asked once the project is known, before anything is stored here. */
export type ChoosePlace = (load: JoinLoad) => Promise<NewProjectParent | null>;
/** Fetches the shared state and opens it as an own copy on this device. */
export async function joinProject(
  { roomId, secret, lan, key }: Invitation,
  signal?: AbortSignal,
  choose: ChoosePlace = async () => null,
): Promise<void> {
  if (lan) {
    await fetchSharingAvailable();
    requireNetwork();
  }
  const active = getActiveProject();
  if (active?.record?.roomId === roomId) {
    if (lan && active.record.lan !== 'here') active.moveTo?.(lan);
    return;
  }
  if (!lan && !(await fetchSharingAvailable())) throw new Error(t('Sharing is not available on this server yet.'));
  const way = lan ? { lan } : { key: key! },
    deviceId = crypto.randomUUID(),
    // A room keeps the rules it was shared with: try the ones a new room would get here, then the other ones.
    state = await joinWithRules(
      rulesForNewRoom(hasCollabFeature('text')),
      async rules => {
        if (usesSharedText(rules)) await loadSharedText();
        return fetchState({ roomId, secret, ...way }, deviceId, choose, signal, rules);
      },
      error => error instanceof OtherRules,
    ),
    { folder } = state;
  // Not through the shim `../projectFileService`: the bundle would then read the service before it exists.
  const { projectFileService } = await import('../project/ProjectFileService');
  const name = (state.entities.get(PROJECT_ENTITY_KEY)?.value as { name?: unknown } | undefined)?.name;
  const label =
    (typeof name === 'string' ? name : '')
      .replace(/[^\p{L}\p{N} _-]/gu, '')
      .trim()
      .slice(0, 60) || 'Shared project';
  await projectFileService.createSharedProject(
    `${label} (${deviceId.slice(0, 6)})`,
    folder,
    state.entities,
    repositoryId =>
      roomJournal({ repositoryId, roomId, deviceId, start: state.position, ...way, guest: guestSecret(), rules: state.rules }),
  );
  countJoined(state.joined.guest ? 'guest' : 'account', state.joined.line);
  if (!folder)
    useCollabStore.setState(store => ({
      messages: [
        ...store.messages,
        {
          id: crypto.randomUUID(),
          ...(isBrowserStorageFallbackActive()
            ? {
                text: t('Your copy is not kept on this device'),
                detail: t('It can be gone when you close this window. What the others received stays with them.'),
              }
            : {
                text: t('Your copy is stored in this browser'),
                detail: t('Clearing the data of this website removes it. The project stays with the others.'),
              }),
        },
      ],
    }));
}
/** Says which part of the way is missing: the server, a person with the project, or the line to them. */
function joinFailure({ online, host }: RoomView, lan: boolean): string {
  if (lan)
    return t('The main computer could not be reached. Check that both devices are in the same network, that the project is open there, and that its firewall allows the Native Helper.');
  if (!online)
    return t('The sharing server did not let this browser in. Check your internet connection, reload the page and open the link again.');
  if (!host) return t('Nobody has this project open right now. Ask them to open it, keep the tab open, and try again.');
  return t('The project is open on another computer, but no connection to it came about. Ask them to bring its tab to the front, then try again. A VPN or a strict firewall can also block it.');
}
/** The room runs other rules than this attempt; the join tries the other version this editor knows once. */
class OtherRules extends Error {
  constructor() {
    super(t('This project needs another MasterSelects version. Reload the page and try again.'));
  }
}
/** Stays connected while the person decides, so leaving the dialog can also end the new membership. */
interface FetchedState {
  folder: NewProjectParent | null;
  entities: ReadonlyMap<EntityKey, EntityDTO>;
  position: SharedRevisionPosition;
  /** How this device joined, for the usage counts. */
  joined: { guest: boolean; line: CollabLine };
}
function fetchState(
  { roomId, secret, lan, key }: Invitation,
  deviceId: string,
  choose: ChoosePlace,
  signal: AbortSignal | undefined,
  rules: number,
): Promise<FetchedState> {
  return new Promise((resolve, reject) => {
    let asked = false,
      done = false;
    const joined: { guest: boolean; line: CollabLine } = { guest: false, line: 'alone' };
    const finish = (error: Error | null, folder: NewProjectParent | null = null): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(unreadable);
      signal?.removeEventListener('abort', cancel);
      const { lineage, devices } = client.order,
        entities = client.replica.confirmedEntities(),
        { sequence } = client.replica;
      queueMicrotask(() => {
        links.dispose();
        socket.close();
        room.close();
      });
      if (error) {
        reject(error);
        return;
      }
      const position: SharedRevisionPosition = {
        sequence,
        ownOrdinal: 0,
        lineage: [...lineage],
        devices: devices.map(([device, operation]) => [device, operation]),
      };
      resolve({ folder, entities, position, joined });
    };
    const cancel = (): void => {
      room.withdraw();
      finish(new DOMException('Joining was cancelled', 'AbortError'));
    };
    const arrived = (): void => {
      if (asked || done) return;
      asked = true;
      clearTimeout(timer);
      clearTimeout(unreadable);
      const { host, members, peers } = room.getView(),
        own = peers.find(peer => peer.deviceId === deviceId)?.memberId,
        direct = !!host && links.has(host);
      joined.guest = !!members.find(member => member.memberId === own)?.guest;
      // Less travels through the relay. The always reachable room says nothing about the lines to people.
      const relayed = direct ? links.usesRelay(host).catch(() => false) : Promise.resolve(false);
      void relayed
        .then(async viaRelay => {
          joined.line = lan ? 'lan' : !direct ? 'alone' : viaRelay ? 'relay' : 'direct';
          const load = joinLoad(client.replica.confirmedEntities(), viaRelay);
          if (!lan && room.getView().mode === 'room' && hasCollabFeature('cloud-media')
            && await projectDataOnly({ roomId, guest: guestSecret() })) {
            return choose({ ...load, now: 0, playing: 0, originals: false, projectOnly: true });
          }
          return choose(load);
        })
        .then(
          folder => finish(null, folder),
          error => finish(error as Error),
        );
    };
    const client = new CollabClient(
      deviceId,
      { rules, sequence: 0, entities: new Map(), outbox: [], nextOrdinal: 1 },
      {
        status: status => {
          if (status.state === 'live') arrived();
          else if (status.state === 'denied' && status.code === 'rules') finish(new OtherRules());
          else if (status.state === 'denied')
            finish(
              new Error(
                status.code === 'rules' || status.code === 'protocol'
                  ? t('This project needs another MasterSelects version. Reload the page and try again.')
                  : t('This invitation no longer works.'),
              ),
            );
        },
      },
    );
    let links!: PeerLinks, unreadable: ReturnType<typeof setTimeout> | undefined;
    const room: RoomClient = new RoomClient(
      client,
      (events, signal) => (links = new PeerLinks(events, signal, { used: bytes => room.relayUsed(bytes) })),
      {
        visitor: true,
        ...sealFor(key, deviceId),
        unreadable: () => {
          if (!asked)
            unreadable ??= setTimeout(
              () => finish(new Error(t('This link does not fit the project. Ask for a new one.'))),
              UNREADABLE_MS,
            );
        },
        refused: () =>
          finish(
            new Error(
              lan || hasCollabFeature('guests')
                ? t('This invitation no longer works. Ask for a new link.')
                : t('This invitation no longer works. Editing also needs an account: sign in and open the link again.'),
            ),
          ),
      },
    );
    const socket = new RoomSocket(dialRoom(roomId, lan), room, secret);
    const giveUp = (): void => finish(new Error(joinFailure(room.getView(), lan !== undefined)));
    let timer = setTimeout(() => {
      // Someone is there, or a computer in the network is still being called: the line may need more time.
      if (lan || room.getView().host) timer = setTimeout(giveUp, JOIN_WAIT_MS - JOIN_ANSWER_MS);
      else giveUp();
    }, JOIN_ANSWER_MS);
    signal?.addEventListener('abort', cancel);
  });
}
