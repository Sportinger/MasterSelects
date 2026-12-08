import type { RoomClient } from '../../collab/room/RoomClient';
import type { RoomServerMessage } from '../../collab/room/roomProtocol';
import { Logger } from '../logger';

const log = Logger.create('RoomSocket');
const NAME_KEY = 'ms.collab.name', GUEST_KEY = 'ms.collab.guest', RETRY_MS = [500, 1000, 2000, 5000, 15_000];
const base64url = (text: string): string => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const randomSecret = (): string => [...crypto.getRandomValues(new Uint8Array(24))].map(byte => byte.toString(16).padStart(2, '0')).join('');

export const getCollabName = (): string => localStorage.getItem(NAME_KEY) ?? '';
export function setCollabName(name: string): void { localStorage.setItem(NAME_KEY, name.trim()); }
/** Proves to a room that the same guest comes back; the room only ever sees a hash that differs per room. */
function guestSecret(): string { let secret = localStorage.getItem(GUEST_KEY); if (!secret) { secret = randomSecret(); localStorage.setItem(GUEST_KEY, secret); } return secret; }
const greeting = (invite: string | null): string[] => ['masterselects-collab', `guest.${guestSecret()}`, ...(getCollabName() ? [`name.${base64url(getCollabName())}`] : []), ...(invite ? [`invite.${invite}`] : [])];
const roomPath = (roomId: string): string => `/api/collab/rooms/${roomId}`;

export async function fetchSharingAvailable(): Promise<boolean> {
  try { const response = await fetch('/api/collab/status'); return response.ok && (await response.json() as { available?: unknown }).available === true; } catch { return false; }
}
export async function openRoom(roomId: string): Promise<void> {
  const response = await fetch(roomPath(roomId), { method: 'POST', headers: { 'X-Collab-Hello': greeting(null).join(', ') } });
  if (response.status === 401) throw new Error('Sign in to share a project.');
  if (response.status === 503) throw new Error('Sharing is not available on this server yet.');
  if (!response.ok) throw new Error('The project could not be shared. Check the connection and try again.');
}
export interface Invitation { roomId: string; secret: string }
export async function createInvitation(roomId: string, page: '/editor' | '/review'): Promise<{ link: string; secretHash: string }> {
  const secret = randomSecret(), hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)));
  // Behind `#`: browsers never send this part to a server.
  return { link: `${location.origin}${page}#join=${roomId}.${secret}`, secretHash: [...hash].map(byte => byte.toString(16).padStart(2, '0')).join('') };
}
export function readInvitation(link: string): Invitation | null {
  const match = /#join=([a-z0-9-]{20,64})\.([a-f0-9]{48})$/i.exec(link.trim());
  return match ? { roomId: match[1]!, secret: match[2]! } : null;
}

/** Keeps the line to a room open, through network changes and sleep. */
export class RoomSocket {
  private socket: WebSocket | null = null;
  private attempts = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private invite: string | null;
  private readonly roomId: string;
  private readonly client: RoomClient;
  constructor(roomId: string, client: RoomClient, invite: string | null = null) {
    this.roomId = roomId; this.client = client; this.invite = invite;
    window.addEventListener('online', this.retryNow); document.addEventListener('visibilitychange', this.retryNow); this.open();
  }
  close(): void {
    this.closed = true; if (this.timer) clearTimeout(this.timer);
    window.removeEventListener('online', this.retryNow); document.removeEventListener('visibilitychange', this.retryNow);
    const { socket } = this; this.socket = null; socket?.close(1000);
  }
  private readonly retryNow = (): void => { if (this.timer && document.visibilityState === 'visible') { clearTimeout(this.timer); this.open(); } };
  private open(): void {
    this.timer = null;
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${roomPath(this.roomId)}`, greeting(this.invite));
    this.socket = socket;
    socket.onopen = () => { if (this.socket === socket) this.client.connected(message => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); }); };
    socket.onmessage = event => {
      if (this.socket !== socket) return;
      const message = JSON.parse(event.data as string) as RoomServerMessage;
      if (message.type === 'room') { this.attempts = 0; this.invite = null; }
      // Being removed or turned away is final; a second window of the same copy does not take turns with this one.
      if (message.type === 'refused' && message.code !== 'cloud') this.closed = true;
      this.client.receive(message);
    };
    socket.onclose = event => {
      if (this.socket !== socket) return;
      this.socket = null; this.client.disconnected();
      if (this.closed || event.code === 4403) return;
      const delay = RETRY_MS[Math.min(this.attempts++, RETRY_MS.length - 1)]!;
      log.debug(`Room connection lost, next attempt in ${delay} ms`); this.timer = setTimeout(() => this.open(), delay);
    };
  }
}
