import { readAccountKey, replaceAccountKey } from '../../lib/accountKey';
import { getCurrentUser, json, methodNotAllowed } from '../../lib/db';
import type { AppContext, AppRouteHandler } from '../../lib/env';
import { buildRateLimitKey, consumeRateLimit, rateLimitedResponse, type RateLimitPolicy } from '../../lib/rateLimit';

/** How often one account may fetch its wrapped key: enough for a few devices, too little to guess passphrases here. */
export const ACCOUNT_KEY_FETCH_LIMIT: RateLimitPolicy = { limit: 12, windowSeconds: 60 * 60 };

/**
 * The account key of the project overview, wrapped (docs/Features/Project-Overview.md, Account key). GET hands out the
 * locks, PUT replaces them (a new passphrase, or a new key with its sealed entries). The server can open none of it.
 */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context;
  if (request.method !== 'GET' && request.method !== 'PUT') return methodNotAllowed(['GET', 'PUT']);
  const user = getCurrentUser(context);
  if (!user) return json({ error: 'auth_required' }, { status: 401 });
  const headers = { 'Cache-Control': 'no-store' };
  if (request.method === 'GET') {
    // Whether a key exists is no secret and costs nothing; only the locks are counted.
    if (new URL(request.url).searchParams.get('locks') !== '1') return json({ kid: (await readAccountKey(env.DB, user.id)).kid }, { headers });
    const budget = await consumeRateLimit(env.KV, await buildRateLimitKey('account-key:fetch', user.id, env.SESSION_SECRET), ACCOUNT_KEY_FETCH_LIMIT);
    if (!budget.allowed) return rateLimitedResponse(budget);
    return json(await readAccountKey(env.DB, user.id), { headers });
  }
  if (request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'forbidden_origin' }, { status: 403 });
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const changed = await replaceAccountKey(env.DB, user.id, body);
  return changed.ok ? json(changed.record, { headers }) : json({ error: changed.error }, { status: changed.status });
};
