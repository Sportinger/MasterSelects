// The tab's end of the agent relay: one WebSocket to masterselects.com that carries an agent's
// requests in and the door's answers out.
//
// It opens only on a real click while agent access is on, and closes when access goes off. The agent
// key lives in this module's memory only (never storage, project, logs or diagnostics), is shown
// once and can be dropped from view; the relay keeps only its hash. Every request runs through
// agentRelayDoor, so policy, the relay block list, undo and the audit apply.
import { Logger } from '../../logger';
import { clearAgentRelayGrants, setAgentRelayGrants, type AgentRelayGrant } from '../policy/agentRelayGrants';
import { AGENT_ACCESS_API_VERSION, agentRelayDoor } from './pageAgentApi';
import { isAgentAccessEnabled, subscribeAgentAccess, type AgentAccessGesture } from './agentAccessState';
import {
  AGENT_RELAY_SUBPROTOCOL,
  clampAgentRelayTimeout,
  AGENT_RELAY_TAB_SECRET_PREFIX,
  encodeAgentRelayResult,
  parseAgentRelayDownMessage,
  parseAgentRelaySessionGrant,
  type AgentRelayRequest,
  type AgentRelayResultPayload,
  type AgentRelaySessionGrant,
} from './relayProtocol';
import { APP_VERSION } from '../../../version';

const log = Logger.create('AgentRelay');
export const AGENT_RELAY_SESSIONS_PATH = '/api/agent-relay/sessions';
const RECONNECT_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
const CLOSE_REFUSED = 4403;

export type AgentRelayStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'ended';

export interface AgentRelaySnapshot {
  status: AgentRelayStatus;
  mcpUrl: string | null;
  /** Shown once after connecting; null after the person dropped it from view or the session ended. */
  agentKey: string | null;
  expiresAt: number | null;
  grants: AgentRelayGrant[];
  callCount: number;
  lastTool: string | null;
  lastCallAt: number | null;
  /** Why the last connection ended or could not start, as one sentence for the person. */
  message: string | null;
}

interface RelaySocket {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
}

export interface AgentRelayDependencies {
  fetch: (input: string, init: RequestInit) => Promise<Response>;
  openSocket: (url: string, protocols: string[]) => RelaySocket;
  origin: string;
  now: () => number;
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

const IDLE: AgentRelaySnapshot = {
  status: 'idle', mcpUrl: null, agentKey: null, expiresAt: null, grants: [],
  callCount: 0, lastTool: null, lastCallAt: null, message: null,
};

let snapshot: AgentRelaySnapshot = IDLE;
const listeners = new Set<() => void>();
let session: { grant: AgentRelaySessionGrant; socket: RelaySocket | null; deps: AgentRelayDependencies; attempt: number; timer: unknown } | null = null;
let stopFollowingAccess: (() => void) | null = null;

function publish(next: AgentRelaySnapshot): void {
  snapshot = next;
  for (const listener of [...listeners]) listener();
}

export function getAgentRelaySnapshot(): AgentRelaySnapshot {
  return snapshot;
}

export function subscribeAgentRelay(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Drops the key from view; the connection stays. */
export function hideAgentRelayKey(): void {
  if (snapshot.agentKey !== null) publish({ ...snapshot, agentKey: null });
}

function browserDependencies(): AgentRelayDependencies {
  return {
    fetch: (input, init) => fetch(input, init),
    openSocket: (url, protocols) => new WebSocket(url, protocols) as unknown as RelaySocket,
    origin: window.location.origin,
    now: () => Date.now(),
    setTimeout: (callback, ms) => window.setTimeout(callback, ms),
    clearTimeout: (handle) => window.clearTimeout(handle as number),
  };
}

async function readRefusal(response: Response): Promise<string> {
  let code = '';
  try { code = String(((await response.json()) as { error?: unknown }).error ?? ''); } catch { /* no JSON body */ }
  if (response.status === 401) return 'Sign in to connect an agent.';
  if (code === 'disabled' || response.status === 503) return 'The agent relay is not available on this server.';
  if (response.status === 429) return 'Too many agent connections right now. Disconnect another one or try again later.';
  return `The agent relay refused the connection (${response.status}${code ? `, ${code}` : ''}).`;
}

/**
 * Connects this tab to the relay. Refused without a trusted click or with agent access off, so no
 * script, URL or project can connect an agent on its own.
 */
export async function connectAgentRelay(
  gesture: AgentAccessGesture,
  grants: Iterable<AgentRelayGrant> = [],
  deps: AgentRelayDependencies = browserDependencies(),
): Promise<boolean> {
  if (gesture?.isTrusted !== true) {
    log.warn('Agent relay stays closed: connecting needs a real click or key press');
    return false;
  }
  if (!isAgentAccessEnabled()) {
    publish({ ...IDLE, message: 'Switch agent access on before connecting an agent.' });
    return false;
  }
  if (session) disconnectAgentRelay('replaced');
  const grantList = [...new Set(grants)];
  publish({ ...IDLE, status: 'connecting', grants: grantList });
  let response: Response;
  try {
    response = await deps.fetch(`${deps.origin}${AGENT_RELAY_SESSIONS_PATH}`, {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
  } catch {
    publish({ ...IDLE, status: 'ended', message: 'The agent relay could not be reached. Check the connection and try again.' });
    return false;
  }
  if (!response.ok) {
    publish({ ...IDLE, status: 'ended', message: await readRefusal(response) });
    return false;
  }
  const grant = parseAgentRelaySessionGrant(await response.json().catch(() => null));
  if (!grant) {
    publish({ ...IDLE, status: 'ended', message: 'The agent relay answered with something this version does not understand.' });
    return false;
  }
  if (!isAgentAccessEnabled()) return false;
  setAgentRelayGrants(grantList);
  session = { grant, socket: null, deps, attempt: 0, timer: null };
  publish({ ...IDLE, status: 'connecting', mcpUrl: grant.mcpUrl, agentKey: grant.agentKey, expiresAt: grant.expiresAt, grants: grantList });
  stopFollowingAccess ??= subscribeAgentAccess(() => { if (!isAgentAccessEnabled()) disconnectAgentRelay('access-off'); });
  openSocket();
  log.info('Agent relay session started', { grants: grantList });
  return true;
}

function socketUrl(origin: string, sessionId: string): string {
  return `${origin.replace(/^http/, 'ws')}${AGENT_RELAY_SESSIONS_PATH}/${encodeURIComponent(sessionId)}/tab`;
}

function openSocket(): void {
  const current = session;
  if (!current) return;
  const socket = current.deps.openSocket(
    socketUrl(current.deps.origin, current.grant.sessionId),
    [AGENT_RELAY_SUBPROTOCOL, `${AGENT_RELAY_TAB_SECRET_PREFIX}${current.grant.tabSecret}`],
  );
  current.socket = socket;
  socket.onopen = () => {
    if (session !== current) return;
    current.attempt = 0;
    socket.send(JSON.stringify({ type: 'hello', apiVersion: AGENT_ACCESS_API_VERSION, appVersion: APP_VERSION }));
    publish({ ...snapshot, status: 'connected', message: null });
  };
  socket.onmessage = (event) => { if (session === current) void receive(current.socket, event.data); };
  socket.onclose = (event) => {
    if (session !== current || current.socket !== socket) return;
    current.socket = null;
    if (event.code === CLOSE_REFUSED) { end(event.reason === 'expired' ? 'The agent key expired. Connect again for a new one.' : 'The agent relay ended this connection.'); return; }
    scheduleReconnect(current);
  };
}

function scheduleReconnect(current: NonNullable<typeof session>): void {
  if (current.deps.now() >= current.grant.expiresAt) { end('The agent key expired. Connect again for a new one.'); return; }
  const delay = RECONNECT_DELAYS_MS[Math.min(current.attempt, RECONNECT_DELAYS_MS.length - 1)];
  current.attempt += 1;
  publish({ ...snapshot, status: 'reconnecting' });
  current.timer = current.deps.setTimeout(() => { if (session === current) openSocket(); }, delay);
}

async function answer(request: AgentRelayRequest): Promise<AgentRelayResultPayload> {
  switch (request.type) {
    case 'info': return agentRelayDoor.info();
    case 'list': return agentRelayDoor.list({ schemas: request.schemas });
    case 'schema': return agentRelayDoor.schema(request.name);
    case 'call': {
      publish({ ...snapshot, callCount: snapshot.callCount + 1, lastTool: request.tool, lastCallAt: session?.deps.now() ?? null });
      return agentRelayDoor.call(request.tool, request.args, { timeoutMs: clampAgentRelayTimeout(request.timeoutMs) });
    }
  }
}

async function receive(socket: RelaySocket | null, data: unknown): Promise<void> {
  const message = parseAgentRelayDownMessage(data);
  if (!message || !socket) return;
  if (message.type === 'ping') { socket.send('{"type":"pong"}'); return; }
  if (message.type === 'closed') {
    end(message.reason === 'expired' ? 'The agent key expired. Connect again for a new one.' : 'The agent relay ended this connection.');
    return;
  }
  const result = await answer(message).catch((error: unknown) => ({
    success: false, error: error instanceof Error ? error.message : String(error),
  }));
  // The socket may have been replaced or closed while the tool ran; the relay then drops the call.
  if (session?.socket === socket) socket.send(encodeAgentRelayResult(message.id, result));
}

function end(message: string | null): void {
  const current = session;
  session = null;
  stopFollowingAccess?.();
  stopFollowingAccess = null;
  clearAgentRelayGrants();
  if (current) {
    if (current.timer !== null) current.deps.clearTimeout(current.timer);
    const socket = current.socket;
    current.socket = null;
    socket?.close(1000, 'ended');
  }
  publish({ ...snapshot, status: 'ended', agentKey: null, mcpUrl: null, expiresAt: null, grants: [], message });
}

/**
 * Ends the connection now. The relay forgets the key at once (DELETE), not only when it would expire.
 */
export function disconnectAgentRelay(reason: 'user' | 'access-off' | 'replaced' = 'user'): void {
  const current = session;
  if (!current) return;
  void current.deps.fetch(`${current.deps.origin}${AGENT_RELAY_SESSIONS_PATH}/${encodeURIComponent(current.grant.sessionId)}`, {
    method: 'DELETE', credentials: 'same-origin', headers: { 'X-Agent-Relay-Tab': current.grant.tabSecret },
  }).catch(() => { log.warn('Agent relay could not be told to forget the key; it expires on its own'); });
  log.info('Agent relay disconnected', { reason });
  end(reason === 'access-off' ? 'Agent access was switched off, so the agent was disconnected.' : null);
}
