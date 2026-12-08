import { json, methodNotAllowed } from '../../lib/db';
import type { AppContext, AppRouteHandler } from '../../lib/env';

/** Whether this server offers sharing. The editor shows the Share button only then. Editors that cannot encrypt look for another field and stay without it. */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> =>
  context.request.method === 'GET' ? json({ sealedRooms: Boolean(context.env.COLLAB_ROOM) && context.env.COLLAB_SHARING === 'on' }) : methodNotAllowed(['GET']);
