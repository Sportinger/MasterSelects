import { getCurrentUser, json, methodNotAllowed } from '../../../lib/db';
import type { AppContext, AppRouteHandler } from '../../../lib/env';
import {
  AGENT_KEY_PREFIX,
  agentRelayStub,
  agentRelayTimes,
  countNewSession,
  isSameOrigin,
  randomToken,
  relayDisabled,
  sha256Hex,
} from '../../../lib/agentRelay';

/**
 * A signed-in person's tab opens an agent relay session. The answer carries the agent key and the tab
 * secret once; the relay keeps only their hashes. Guests and review accounts cannot open one.
 */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context;
  if (request.method !== 'POST') return methodNotAllowed(['POST']);
  if (!isSameOrigin(request)) return json({ error: 'forbidden_origin' }, { status: 403 });
  const sessionId = randomToken(16);
  const stub = agentRelayStub(env, sessionId);
  if (!stub) return relayDisabled();
  const user = getCurrentUser(context);
  if (!user || user.reviewer) return json({ error: 'auth_required' }, { status: 401 });
  const limited = await countNewSession(context, user.id);
  if (limited) return limited;

  const agentKey = `${AGENT_KEY_PREFIX}${sessionId}.${randomToken(32)}`;
  const tabSecret = randomToken(32);
  const { idleMs, expiresAt } = agentRelayTimes(env);
  const created = await stub.fetch('https://agent-relay/create', {
    method: 'POST',
    body: JSON.stringify({ agentHash: await sha256Hex(agentKey), tabHash: await sha256Hex(tabSecret), expiresAt, idleMs }),
  });
  if (created.status !== 201) return json({ error: 'relay_unavailable' }, { status: 503 });
  return json(
    { sessionId, agentKey, tabSecret, mcpUrl: `${new URL(request.url).origin}/api/agent-relay/mcp`, expiresAt, idleTimeoutMs: idleMs },
    { status: 201, headers: { 'Cache-Control': 'no-store' } },
  );
};
