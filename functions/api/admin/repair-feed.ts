import { json, methodNotAllowed } from '../../lib/db';
import { parseRuntimeSince } from '../../lib/diagnosticsAdmin';
import type { AppRouteHandler } from '../../lib/env';
import { readRepairFeed } from '../../lib/repairFeed';
import { hasValidSocialAgentToken } from '../../lib/socialCenter';

const headers = { 'Cache-Control': 'private, no-store' };

export const onRequest: AppRouteHandler = async ({ request, env }) => {
  if (request.method !== 'GET') return methodNotAllowed(['GET']);
  if (!hasValidSocialAgentToken(request, env)) return json({ error: 'unauthorized' }, { status: 401, headers });

  const now = Date.now();
  const since = parseRuntimeSince(request.url, now);
  const cursor = new URL(request.url).searchParams.get('cursor');
  try {
    const feed = await readRepairFeed(env.DB, cursor, since, now);
    return json({ feed }, { headers });
  } catch {
    // Keep an upstream outage out of the error intake that would trigger another fetch.
    return json({ error: 'repair_feed_unavailable' }, { status: 503, headers });
  }
};
