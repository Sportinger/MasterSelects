import { requireAdminSession } from '../../lib/adminAuth';
import { json, methodNotAllowed } from '../../lib/db';
import type { AppContext, AppRouteHandler } from '../../lib/env';

/** Relay traffic of shared projects per month, in total and for the rooms that used most (as reported by the devices). */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  if (context.request.method !== 'GET') return methodNotAllowed(['GET']);
  if (!await requireAdminSession(context)) return json({ error: 'unauthorized', message: 'Admin login required.' }, { status: 401 });
  const usage = context.env.COLLAB_RELAY_USAGE;
  return usage ? usage.get(usage.idFromName('all')).fetch('https://collab-relay/') : json({ error: 'collaboration_unavailable' }, { status: 503 });
};
