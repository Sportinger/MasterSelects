import { getCurrentUser, hasSameOriginHeader, json, methodNotAllowed } from '../../lib/db';
import type { AppRouteHandler, Env } from '../../lib/env';

const seenKey = (userId: string): string => `announcement:sharing:${userId}`;
export async function hasSeenAnnouncement(env: Env, userId: string): Promise<boolean> {
  // Without an answer the browser's own mark decides.
  try { return await env.KV.get(seenKey(userId)) !== null; } catch { return false; }
}

/** POST: this account has seen that sharing is there, so no other device shows it again. */
export const onRequest: AppRouteHandler = async context => {
  if (context.request.method !== 'POST') return methodNotAllowed(['POST']);
  if (!hasSameOriginHeader(context.request)) return json({ error: 'forbidden_origin' }, { status: 403 });
  const user = getCurrentUser(context);
  if (user) await context.env.KV.put(seenKey(user.id), '1');
  return json({ saved: Boolean(user) });
};
