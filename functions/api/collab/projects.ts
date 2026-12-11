import type { AccountProjectsAnswer } from '../../../src/collab/accountProjects';
import { readAccountKey } from '../../lib/accountKey';
import { listAccountRooms } from '../../lib/accountRooms';
import { getCurrentUser, json, methodNotAllowed } from '../../lib/db';
import type { AppContext, AppRouteHandler } from '../../lib/env';

/**
 * The shared projects of the signed-in account for the project overview (docs/Features/Project-Overview.md): rooms it
 * belongs to or pays for, with role, cloud tier and standing, and the entries the browser sealed under the account key.
 * No names in the clear: the server never learns them.
 */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context;
  if (request.method !== 'GET') return methodNotAllowed(['GET']);
  const user = getCurrentUser(context);
  if (!user) return json({ error: 'auth_required' }, { status: 401 });
  const rooms = env.COLLAB_ROOM;
  if (!rooms || env.COLLAB_SHARING !== 'on') return json({ available: false, projects: [] } satisfies AccountProjectsAnswer, { headers: { 'Cache-Control': 'no-store' } });
  const ask = (roomId: string, question: string, member: string) => rooms.get(rooms.idFromName(roomId))
    .fetch(new Request('https://collab-room/', { headers: { 'X-Collab-Internal': question, 'X-Collab-Member': member } }));
  const projects = await listAccountRooms(env, env.DB, user.id, ask);
  // Without migration 0036 the account has no key yet.
  const kid = await readAccountKey(env.DB, user.id).then(record => record.kid, () => null);
  return json({ available: true, projects, kid } satisfies AccountProjectsAnswer, { headers: { 'Cache-Control': 'no-store' } });
};
