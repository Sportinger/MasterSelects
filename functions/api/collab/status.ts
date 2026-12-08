import { json, methodNotAllowed } from '../../lib/db';
import type { AppContext, AppRouteHandler } from '../../lib/env';

/** Whether this server offers sharing. The editor shows the Share button only then. */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> =>
  context.request.method === 'GET' ? json({ available: Boolean(context.env.COLLAB_ROOM) && context.env.COLLAB_SHARING === 'on' }) : methodNotAllowed(['GET']);
