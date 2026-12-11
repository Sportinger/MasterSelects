import { readCollabFeatures } from '../../../../src/collab/features';
import { COLLAB_SUBPROTOCOL } from '../../../../src/collab/room/roomProtocol';
import { noteAccountRoom } from '../../../lib/accountRooms';
import { accountIdentity, guestIdentity, isRoomId, sha256Hex } from '../../../lib/collabIdentity';
import { getCurrentUser, json, methodNotAllowed } from '../../../lib/db';
import type { AppContext, AppRouteHandler } from '../../../lib/env';

/**
 * Door of a shared project: POST opens the room (account needed), GET connects to it. Browsers cannot set headers
 * on a WebSocket, so name, invitation and guest secret come as subprotocols, which do not end up in URL logs.
 */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context, roomId = context.params.id;
  if (request.method !== 'POST' && request.method !== 'GET') return methodNotAllowed(['GET', 'POST']);
  if (!isRoomId(roomId)) return json({ error: 'invalid_room' }, { status: 400 });
  // A foreign page must not use the visitor's session: WebSockets are not covered by CORS.
  if (request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'forbidden_origin' }, { status: 403 });
  if (!env.COLLAB_ROOM || env.COLLAB_SHARING !== 'on') return json({ error: 'collaboration_unavailable' }, { status: 503 });
  const given = readProtocols(request.headers.get(request.method === 'GET' ? 'Sec-WebSocket-Protocol' : 'X-Collab-Hello')), user = getCurrentUser(context);
  if (!given.current) return json({ error: 'editor_outdated' }, { status: 426 });
  if (!user && request.method === 'POST') return json({ error: 'auth_required' }, { status: 401 });
  // People without an account come through review links, or as guests who edit.
  const features = readCollabFeatures(env.COLLAB_FEATURES), guests = features.includes('guests');
  if (!user && !guests && !features.includes('review')) return json({ error: 'review_unavailable' }, { status: 403 });
  const guest = await guestIdentity(roomId, given.guest, given.name, guests), identity = user ? { ...await accountIdentity(env, roomId, user, given.name), ...(guest ? { formerly: guest.memberId } : {}) } : guest;
  if (!identity) return json({ error: 'identity_required' }, { status: 401 });
  const headers = new Headers({ 'X-Collab-Identity': encodeURIComponent(JSON.stringify(identity)) });
  if (given.invite) headers.set('X-Collab-Invite', await sha256Hex(given.invite));
  if (request.method === 'GET') { if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'expected_websocket' }, { status: 426 }); headers.set('Upgrade', 'websocket'); }
  const response = await env.COLLAB_ROOM.get(env.COLLAB_ROOM.idFromName(roomId)).fetch(new Request('https://collab-room/', { method: request.method, headers }));
  // The project overview of the account lists this room from now on (functions/lib/accountRooms.ts).
  if (user && env.DB && (response.status === 101 || response.status === 201)) context.waitUntil(noteAccountRoom(env.DB, user.id, roomId, response.status === 201));
  if (response.status !== 101) return response;
  const accepted = new Headers(response.headers); accepted.set('Sec-WebSocket-Protocol', COLLAB_SUBPROTOCOL);
  return new Response(null, { status: 101, headers: accepted, webSocket: (response as { webSocket?: unknown }).webSocket } as ResponseInit);
};

/** `name.<base64url>`, `invite.<secret>` and `guest.<secret>` beside the protocol name itself. */
function readProtocols(header: string | null): { current: boolean; name: string | null; invite: string | null; guest: string | null } {
  const values = new Map((header ?? '').split(',').map(part => { const [kind, ...rest] = part.trim().split('.'); return [kind, rest.join('.')] as const; }));
  let name: string | null = null;
  try { const encoded = values.get('name'); if (encoded) name = new TextDecoder().decode(Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0))); } catch { /* an unreadable name counts as none */ }
  return { current: values.has(COLLAB_SUBPROTOCOL), name, invite: values.get('invite') || null, guest: values.get('guest') || null };
}
