import { readCollabFeatures } from '../../collab/features';
import { setCollabFeatures } from '../../stores/collabStore';
import type { RoomClient } from '../../collab/room/RoomClient';
import type { RoomServerMessage } from '../../collab/room/roomProtocol';
import { COLLAB_SUBPROTOCOL } from '../../collab/room/roomProtocol';
import { isRoomKey } from '../../collab/room/seal';
import { Logger } from '../logger';
import { decodeLanAccess, dialLanRoom, encodeLanAccess, type LanAccess } from './lan/lanLine';
import { CLOSE_REFUSED, type DialRoom, type RoomGreeting, type RoomLine } from './roomLine';
import { t } from '../../i18n';

const log = Logger.create('RoomSocket');
const NAME_KEY = 'ms.collab.name',
  GUEST_KEY = 'ms.collab.guest',
  RETRY_MS = [500, 1000, 2000, 5000, 15_000];
const base64url = (text: string): string =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const randomSecret = (): string =>
  [...crypto.getRandomValues(new Uint8Array(24))].map(byte => byte.toString(16).padStart(2, '0')).join('');

export const getCollabName = (): string => localStorage.getItem(NAME_KEY) ?? '';
export function setCollabName(name: string): void {
  localStorage.setItem(NAME_KEY, name.trim());
}
/** Proves to a room that the same guest comes back; the room only ever sees a hash that differs per room. */
export function guestSecret(): string {
  let secret = localStorage.getItem(GUEST_KEY);
  if (!secret) {
    secret = randomSecret();
    localStorage.setItem(GUEST_KEY, secret);
  }
  return secret;
}
const greet = (invite: string | null, secret = guestSecret()): RoomGreeting => ({
  name: getCollabName(),
  secret,
  invite,
});
/** As subprotocols: browsers cannot set headers on a WebSocket, and URLs end up in logs. */
const protocols = ({ name, secret, invite }: RoomGreeting): string[] => [
  COLLAB_SUBPROTOCOL,
  `guest.${secret}`,
  ...(name ? [`name.${base64url(name)}`] : []),
  ...(invite ? [`invite.${invite}`] : []),
];
const roomPath = (roomId: string): string => `/api/collab/rooms/${roomId}`;

/** `announced` is null without an account: then only this browser knows whether the person has been told. */
export async function fetchSharingStatus(): Promise<{ available: boolean; announced: boolean | null }> {
  try {
    const response = await fetch('/api/collab/status'),
      status = response.ok
        ? ((await response.json()) as { sealedRooms?: unknown; announced?: unknown; features?: unknown })
        : {};
    if (response.ok) setCollabFeatures(readCollabFeatures(status.features));
    return {
      available: status.sealedRooms === true,
      announced: typeof status.announced === 'boolean' ? status.announced : null,
    };
  } catch {
    return { available: false, announced: null };
  }
}
export const fetchSharingAvailable = async (): Promise<boolean> => (await fetchSharingStatus()).available;
export async function openRoom(roomId: string): Promise<void> {
  const response = await fetch(roomPath(roomId), {
    method: 'POST',
    headers: { 'X-Collab-Hello': protocols(greet(null)).join(', ') },
  });
  if (response.status === 401) throw new Error(t('Sign in to share a project.'));
  if (response.status === 503) throw new Error(t('Sharing is not available on this server yet.'));
  if (response.status === 426)
    throw new Error(t('Sharing needs the current MasterSelects version. Reload the page and try again.'));
  if (!response.ok) throw new Error(t('The project could not be shared. Check the connection and try again.'));
}
export interface Invitation {
  roomId: string;
  secret: string;
  /** Encrypts what passes through the room; the server never gets it. */ key?: string;
  /** The room is on a computer in the local network. */ lan?: LanAccess;
}
export async function createInvitation(
  roomId: string,
  page: '/editor' | '/review',
  access: { key?: string; lan?: LanAccess },
): Promise<{ link: string; secretHash: string }> {
  const secret = randomSecret(),
    hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)));
  // Behind `#`: browsers never send this part to a server. `?join` shows that it is missing when someone passes on only the front.
  return {
    link: `${location.origin}${page}?join#join=${roomId}.${secret}.${access.lan ? encodeLanAccess(access.lan) : access.key}`,
    secretHash: [...hash].map(byte => byte.toString(16).padStart(2, '0')).join(''),
  };
}
export function readInvitation(link: string): Invitation | null {
  const match = /#join=([a-z0-9-]{20,64})\.([a-f0-9]{48})\.([\w~-]+)$/i.exec(link.trim());
  if (!match) return null;
  const invitation = { roomId: match[1]!, secret: match[2]! },
    way = match[3]!,
    lan = decodeLanAccess(way);
  return lan ? { ...invitation, lan } : isRoomKey(way) ? { ...invitation, key: way } : null;
}
/** An invitation that lost a part on the way, for example the end behind `#`. */
export const isBrokenInvitation = (link: string): boolean =>
  /[?&]join(?=[&#=]|$)|#join=/.test(link) && !readInvitation(link);
const dialCloudRoom =
  (roomId: string): DialRoom =>
  greeting =>
    new WebSocket(
      `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${roomPath(roomId)}`,
      protocols(greeting),
    ) as RoomLine;
export const dialRoom = (roomId: string, lan?: LanAccess): DialRoom =>
  lan ? greeting => dialLanRoom(roomId, lan, greeting) : dialCloudRoom(roomId);

/** Keeps the line to a room open, through network changes and sleep. */
export class RoomSocket {
  private socket: RoomLine | null = null;
  private attempts = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private invite: string | null;
  private dial: DialRoom;
  private readonly client: RoomClient;
  private readonly guest: string | undefined;
  /** `guest`: the secret kept with the project, which outlives cleared browser data. */
  constructor(dial: DialRoom, client: RoomClient, invite: string | null = null, guest?: string) {
    this.guest = guest;
    this.dial = dial;
    this.client = client;
    this.invite = invite;
    window.addEventListener('online', this.retryNow);
    document.addEventListener('visibilitychange', this.retryNow);
    this.open();
  }
  close(): void {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    window.removeEventListener('online', this.retryNow);
    document.removeEventListener('visibilitychange', this.retryNow);
    const { socket } = this;
    this.socket = null;
    socket?.close(1000);
  }
  /** The room moved to another address. */
  redial(dial: DialRoom): void {
    this.dial = dial;
    if (this.timer) clearTimeout(this.timer);
    const { socket } = this;
    this.socket = null;
    socket?.close(1000);
    this.client.disconnected();
    this.attempts = 0;
    this.open();
  }
  private readonly retryNow = (): void => {
    if (this.timer && document.visibilityState === 'visible') {
      clearTimeout(this.timer);
      this.open();
    }
  };
  private open(): void {
    this.timer = null;
    let socket: RoomLine;
    // A browser without free connections throws here; the next attempt must still come.
    try {
      socket = this.dial(greet(this.invite, this.guest));
    } catch (error) {
      log.warn('The room could not be called', error);
      this.retryLater();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket === socket)
        this.client.connected(message => {
          if (this.socket === socket) socket.send(JSON.stringify(message));
        });
    };
    socket.onmessage = event => {
      if (this.socket !== socket) return;
      const message = JSON.parse(event.data as string) as RoomServerMessage;
      if (message.type === 'room') {
        this.attempts = 0;
        this.invite = null;
      }
      // Being removed or turned away is final; a second window of the same copy does not take turns with this one.
      if (message.type === 'refused' && message.code !== 'cloud') this.closed = true;
      this.client.receive(message);
    };
    socket.onclose = event => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.client.disconnected();
      if (this.closed || event.code === CLOSE_REFUSED) return;
      this.retryLater();
    };
  }
  private retryLater(): void {
    const delay = RETRY_MS[Math.min(this.attempts++, RETRY_MS.length - 1)]!;
    log.debug(`Room connection lost, next attempt in ${delay} ms`);
    this.timer = setTimeout(() => this.open(), delay);
  }
}
