import { readCollabFeatures } from '../../../src/collab/features';
import { getCurrentUser, json, methodNotAllowed } from '../../lib/db';
import type { AppContext, AppRouteHandler } from '../../lib/env';
import { hasSeenAnnouncement } from './announcement';

/** Whether this server offers sharing. The editor shows the Share button only then. Editors that cannot encrypt look for another field and stay without it. */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  if (context.request.method !== 'GET') return methodNotAllowed(['GET']);
  const sealedRooms = Boolean(context.env.COLLAB_ROOM) && context.env.COLLAB_SHARING === 'on', user = getCurrentUser(context);
  // `announced`: this account has already been told that sharing is there.
  return json({ sealedRooms, features: readCollabFeatures(context.env.COLLAB_FEATURES), ...(sealedRooms && user ? { announced: await hasSeenAnnouncement(context.env, user.id) } : {}) }, { headers: { 'Cache-Control': 'no-store' } });
};
