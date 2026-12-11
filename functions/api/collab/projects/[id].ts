import { isSealedRecord, SEALED_RECORD_MAX_CHARS } from '../../../../src/collab/accountKeyFormat';
import { readAccountKey } from '../../../lib/accountKey';
import { accountIdentity, isRoomId } from '../../../lib/collabIdentity';
import { getCurrentUser, json, methodNotAllowed } from '../../../lib/db';
import type { AppContext, AppRouteHandler } from '../../../lib/env';

/**
 * Keeps one shared project's sealed entry in the account (docs/Features/Project-Overview.md, Account key): its name,
 * room key and the like, sealed in the browser under the account key. Only for a member of the room, and only under
 * the account's current key.
 */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context, roomId = context.params.id;
  if (request.method !== 'PUT') return methodNotAllowed(['PUT']);
  if (!isRoomId(roomId)) return json({ error: 'invalid_room' }, { status: 400 });
  if (request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'forbidden_origin' }, { status: 403 });
  const user = getCurrentUser(context);
  if (!user) return json({ error: 'auth_required' }, { status: 401 });
  const rooms = env.COLLAB_ROOM;
  if (!rooms || env.COLLAB_SHARING !== 'on') return json({ error: 'collaboration_unavailable' }, { status: 503 });
  const body = await request.json().catch(() => null) as { sealed?: unknown } | null;
  const sealed = body?.sealed;
  if (!isSealedRecord(sealed) || JSON.stringify(sealed).length > SEALED_RECORD_MAX_CHARS) return json({ error: 'invalid_entry' }, { status: 400 });
  if ((await readAccountKey(env.DB, user.id)).kid !== sealed.kid) return json({ error: 'key_changed' }, { status: 409 });
  const { memberId } = await accountIdentity(env, roomId, user, null);
  const asked = await rooms.get(rooms.idFromName(roomId)).fetch(new Request('https://collab-room/', { headers: { 'X-Collab-Internal': 'role', 'X-Collab-Member': memberId } })).catch(() => null);
  const role = asked?.ok ? (await asked.json() as { role?: string | null }).role ?? null : null;
  if (!role) return json({ error: 'not_a_member' }, { status: 403 });
  const at = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO account_rooms (user_id, room_id, created, first_seen_at, last_seen_at, sealed, sealed_kid, sealed_at) VALUES (?, ?, 0, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, room_id) DO UPDATE SET sealed = excluded.sealed, sealed_kid = excluded.sealed_kid, sealed_at = excluded.sealed_at`)
    .bind(user.id, roomId, at, at, JSON.stringify(sealed), sealed.kid, at).run();
  return json({ ok: true });
};
