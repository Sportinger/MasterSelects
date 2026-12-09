import { json, methodNotAllowed } from '../../lib/db';
import type { AppContext, AppRouteHandler } from '../../lib/env';
import { agentRelayStub, countFailedKey, readAgentKey, relayDisabled, sha256Hex } from '../../lib/agentRelay';
import { AGENT_RELAY_HEADERS } from '../../../workers/collab-room/src/agentRelay/AgentRelay';

/**
 * MCP for agents: POST with `Authorization: Bearer msa_…`. Cookies play no part, no CORS header is
 * set, and a request from a foreign web page (Origin header) is refused. The Authorization header is
 * never logged.
 */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context;
  if (request.method !== 'POST') return methodNotAllowed(['POST']);
  const origin = request.headers.get('Origin');
  if (origin !== null && origin !== new URL(request.url).origin) return json({ error: 'forbidden_origin' }, { status: 403 });
  const agentKey = readAgentKey(request);
  const stub = agentKey ? agentRelayStub(env, agentKey.sessionId) : agentRelayStub(env, 'probe');
  if (!stub) return relayDisabled();
  if (!agentKey) return (await countFailedKey(context)) ?? json({ error: 'invalid_key' }, { status: 401 });
  const response = await stub.fetch(new Request('https://agent-relay/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [AGENT_RELAY_HEADERS.keyHash]: await sha256Hex(agentKey.key) },
    body: request.body,
  }));
  if (response.status === 401) return (await countFailedKey(context)) ?? response;
  return response;
};
