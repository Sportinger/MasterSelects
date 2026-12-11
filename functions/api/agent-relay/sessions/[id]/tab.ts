import { json, methodNotAllowed } from '../../../../lib/db';
import type { AppContext, AppRouteHandler } from '../../../../lib/env';
import { agentRelayStub, isSameOrigin, isSessionId, relayDisabled, sha256Hex } from '../../../../lib/agentRelay';
import { AGENT_RELAY_HEADERS } from '../../../../../workers/collab-room/src/agentRelay/AgentRelay';
import {
  AGENT_RELAY_SUBPROTOCOL,
  AGENT_RELAY_TAB_SECRET_PREFIX,
} from '../../../../../src/services/aiTools/agentAccess/relayProtocol';

/**
 * The tab's socket. Browsers cannot set headers on a WebSocket, so the tab secret comes as a
 * subprotocol beside the protocol name, which keeps it out of URL logs.
 */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context, sessionId = context.params.id;
  if (request.method !== 'GET') return methodNotAllowed(['GET']);
  if (!isSameOrigin(request)) return json({ error: 'forbidden_origin' }, { status: 403 });
  if (!isSessionId(sessionId)) return json({ error: 'invalid_session' }, { status: 400 });
  const stub = agentRelayStub(env, sessionId);
  if (!stub) return relayDisabled();
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'expected_websocket' }, { status: 426 });
  const protocols = (request.headers.get('Sec-WebSocket-Protocol') ?? '').split(',').map((part) => part.trim());
  const secret = protocols.find((part) => part.startsWith(AGENT_RELAY_TAB_SECRET_PREFIX))?.slice(AGENT_RELAY_TAB_SECRET_PREFIX.length);
  if (!protocols.includes(AGENT_RELAY_SUBPROTOCOL)) return json({ error: 'editor_outdated' }, { status: 426 });
  if (!secret) return json({ error: 'forbidden' }, { status: 403 });
  const response = await stub.fetch(new Request('https://agent-relay/tab', {
    headers: { Upgrade: 'websocket', [AGENT_RELAY_HEADERS.tabHash]: await sha256Hex(secret) },
  }));
  if (response.status !== 101) return response;
  const headers = new Headers(response.headers);
  headers.set('Sec-WebSocket-Protocol', AGENT_RELAY_SUBPROTOCOL);
  return new Response(null, { status: 101, headers, webSocket: (response as { webSocket?: unknown }).webSocket } as ResponseInit);
};
