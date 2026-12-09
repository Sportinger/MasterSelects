import { json, methodNotAllowed } from '../../../lib/db';
import type { AppContext, AppRouteHandler } from '../../../lib/env';
import { agentRelayStub, isSameOrigin, isSessionId, relayDisabled, sha256Hex } from '../../../lib/agentRelay';
import { AGENT_RELAY_HEADERS } from '../../../../workers/collab-room/src/agentRelay/AgentRelay';

/** The tab disconnects its agent: the relay forgets the key at once, not when it would expire. */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context, sessionId = context.params.id;
  if (request.method !== 'DELETE') return methodNotAllowed(['DELETE']);
  if (!isSameOrigin(request)) return json({ error: 'forbidden_origin' }, { status: 403 });
  if (!isSessionId(sessionId)) return json({ error: 'invalid_session' }, { status: 400 });
  const stub = agentRelayStub(env, sessionId);
  if (!stub) return relayDisabled();
  const tabSecret = request.headers.get('X-Agent-Relay-Tab') ?? '';
  if (!tabSecret) return json({ error: 'forbidden' }, { status: 403 });
  return stub.fetch('https://agent-relay/session', {
    method: 'DELETE',
    headers: { [AGENT_RELAY_HEADERS.tabHash]: await sha256Hex(tabSecret) },
  });
};
