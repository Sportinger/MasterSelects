import type { RoomIdentity } from '../../src/collab/room/roomProtocol';
import type { AppUser, Env } from './env';

const encoder = new TextEncoder(), NAME_CHARS = 60;
const hex = (bytes: ArrayBuffer): string => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
export const isRoomId = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9-]{20,64}$/i.test(value);
export async function sha256Hex(value: string): Promise<string> { return hex(await crypto.subtle.digest('SHA-256', encoder.encode(value))); }

/**
 * Who a person is inside one room. Other members see only this id and the chosen name, never the account id or
 * e-mail, and the id differs between rooms.
 */
export async function accountIdentity(env: Env, roomId: string, user: Pick<AppUser, 'id'>, name: string | null): Promise<RoomIdentity> {
  const secret = env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is missing');
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const id = hex(await crypto.subtle.sign('HMAC', key, encoder.encode(`collab-member:${roomId}:${user.id}`))).slice(0, 32);
  return { memberId: `account:${id}`, name: cleanName(name), kind: 'person', ...(env.COLLAB_CLOUD_ROOMS === 'on' ? { cloud: true as const } : {}) };
}
/** Someone with only a link. The secret stays on their device and proves later that it is the same person. */
export async function guestIdentity(roomId: string, secret: string | null, name: string | null, edits = false): Promise<RoomIdentity | null> {
  if (!secret || secret.length < 32 || secret.length > 128) return null;
  return { memberId: `guest:${(await sha256Hex(`${roomId}:${secret}`)).slice(0, 32)}`, name: cleanName(name), kind: 'person', guest: true, ...(edits ? { edits: true as const } : {}) };
}
function cleanName(name: string | null): string { return (name ?? '').replace(/\p{C}/gu, '').trim().slice(0, NAME_CHARS) || 'Guest'; }
