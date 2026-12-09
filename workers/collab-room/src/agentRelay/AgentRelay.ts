// One agent relay session: a tab socket on one side, an agent's MCP requests on the other.
//
// Its own module beside the collaboration rooms, sharing no state with them. Only the Pages routes
// reach it, through their binding, after they checked origin, account and the key's form. It keeps
// hashes of the two secrets, never the secrets, and logs no key, argument or project name.
import {
  AGENT_RELAY_MAX_MESSAGE_CHARS,
  clampAgentRelayTimeout,
  type AgentRelayResultPayload,
} from '../../../../src/services/aiTools/agentAccess/relayProtocol';
import { handleMcpMessage, type AskTab } from './mcp';

interface RelaySocket { readonly readyState?: number; send(data: string): void; close(code: number, reason: string): void }
interface RelayObjectState {
  storage: {
    sql: { exec(query: string, ...values: (string | number)[]): { toArray(): Record<string, unknown>[] } };
    setAlarm(at: number): Promise<void>;
  };
  acceptWebSocket(socket: RelaySocket): void;
  getWebSockets(): RelaySocket[];
}
declare const WebSocketPair: new () => { 0: RelaySocket; 1: RelaySocket };

export const AGENT_RELAY_HEADERS = { tabHash: 'X-Agent-Relay-Tab-Hash', keyHash: 'X-Agent-Relay-Key-Hash' } as const;
const CLOSE_ENDED = 4403;
const CLOSE_REPLACED = 4409;
const CALLS_PER_MINUTE = 120;
/** The tab enforces the tool's time limit; the relay waits a little longer for its answer. */
const TAB_GRACE_MS = 5_000;
const SOCKET_OPEN = 1;

interface SessionRow { agent_hash: string; tab_hash: string; expires_at: number; idle_ms: number; last_used_at: number; calls: number }
interface Pending { resolve: (result: AgentRelayResultPayload) => void; timer: ReturnType<typeof setTimeout> }

/** Compares two hex digests without an early exit. */
function sameDigest(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export class AgentRelay {
  private readonly state: RelayObjectState;
  private readonly pending = new Map<string, Pending>();
  private nextCall = 0;
  private appVersion: string | null = null;
  private window = { startedAt: 0, count: 0 };

  constructor(state: RelayObjectState) {
    this.state = state;
    state.storage.sql.exec(`CREATE TABLE IF NOT EXISTS session (id INTEGER PRIMARY KEY CHECK (id = 1), agent_hash TEXT NOT NULL,
      tab_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, idle_ms INTEGER NOT NULL, last_used_at INTEGER NOT NULL, calls INTEGER NOT NULL)`);
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/create' && request.method === 'POST') return this.create(request);
    const row = this.live();
    if (!row) {
      // Past its time but not yet cleared by the alarm: end it now, so the tab hears why.
      if (this.row()) this.end('expired');
      return json({ error: 'expired' }, 410);
    }
    if (path === '/tab') return this.connectTab(request, row);
    if (path === '/session' && request.method === 'DELETE') {
      if (!sameDigest(request.headers.get(AGENT_RELAY_HEADERS.tabHash) ?? '', row.tab_hash)) return json({ error: 'forbidden' }, 403);
      this.end('revoked');
      return new Response(null, { status: 204 });
    }
    if (path === '/mcp' && request.method === 'POST') {
      if (!sameDigest(request.headers.get(AGENT_RELAY_HEADERS.keyHash) ?? '', row.agent_hash)) return json({ error: 'invalid_key' }, 401);
      return this.mcp(request);
    }
    return json({ error: 'not_found' }, 404);
  }

  private async create(request: Request): Promise<Response> {
    if (this.row()) return json({ error: 'exists' }, 409);
    const input = await request.json() as { agentHash?: unknown; tabHash?: unknown; expiresAt?: unknown; idleMs?: unknown };
    if (typeof input.agentHash !== 'string' || typeof input.tabHash !== 'string'
      || typeof input.expiresAt !== 'number' || typeof input.idleMs !== 'number') return json({ error: 'invalid' }, 400);
    const now = Date.now();
    this.state.storage.sql.exec('INSERT INTO session VALUES (1, ?, ?, ?, ?, ?, 0)', input.agentHash, input.tabHash, input.expiresAt, input.idleMs, now);
    await this.scheduleAlarm();
    return new Response(null, { status: 201 });
  }

  private connectTab(request: Request, row: SessionRow): Response {
    if (!sameDigest(request.headers.get(AGENT_RELAY_HEADERS.tabHash) ?? '', row.tab_hash)) return json({ error: 'forbidden' }, 403);
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'expected_websocket' }, 426);
    // One tab per session: a reconnect replaces the old socket.
    for (const socket of this.state.getWebSockets()) { try { socket.close(CLOSE_REPLACED, 'replaced'); } catch { /* closed already */ } }
    const { 0: client, 1: server } = new WebSocketPair();
    this.state.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }

  webSocketMessage(_socket: RelaySocket, data: string | ArrayBuffer): void {
    if (typeof data !== 'string' || data.length > AGENT_RELAY_MAX_MESSAGE_CHARS) return;
    let message: { type?: unknown; id?: unknown; result?: unknown; appVersion?: unknown };
    try { message = JSON.parse(data) as typeof message; } catch { return; }
    if (message.type === 'hello' && typeof message.appVersion === 'string') { this.appVersion = message.appVersion.slice(0, 40); return; }
    if (message.type !== 'result' || typeof message.id !== 'string') return;
    const waiting = this.pending.get(message.id);
    if (!waiting) return;
    this.pending.delete(message.id);
    clearTimeout(waiting.timer);
    const result = message.result as AgentRelayResultPayload | undefined;
    waiting.resolve(result && typeof result.success === 'boolean' ? result : { success: false, error: 'The editor tab answered with something unreadable.' });
  }

  webSocketClose(socket: RelaySocket, code: number, reason: string): void {
    // Answer the close, so the tab learns at once that the socket is gone and reconnects.
    try { socket.close(code === 1005 || code === 1006 ? 1000 : code, reason); } catch { /* closed already */ }
    if (!this.openTab()) this.failPending('The editor tab disconnected before it answered. It may reconnect; check the state before you repeat the call.');
  }
  webSocketError(socket: RelaySocket): void { this.webSocketClose(socket, 1011, 'error'); }

  private openTab(): RelaySocket | null {
    return this.state.getWebSockets().find((socket) => socket.readyState === undefined || socket.readyState === SOCKET_OPEN) ?? null;
  }

  async alarm(): Promise<void> {
    if (!this.row()) return;
    if (this.live()) await this.scheduleAlarm();
    else this.end('expired');
  }

  private async mcp(request: Request): Promise<Response> {
    const text = await request.text();
    if (text.length > AGENT_RELAY_MAX_MESSAGE_CHARS) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'The request is larger than the relay carries (8 MB).' } }, 413);
    let message: unknown;
    try { message = JSON.parse(text); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'The body is not JSON.' } }, 400); }
    const now = Date.now();
    this.state.storage.sql.exec('UPDATE session SET last_used_at = ? WHERE id = 1', now);
    await this.scheduleAlarm();
    const reply = await handleMcpMessage(message, this.askTab, this.appVersion);
    return reply.body === undefined ? new Response(null, { status: reply.status }) : json(reply.body, reply.status);
  }

  private readonly askTab: AskTab = (request) => {
    const socket = this.openTab();
    if (!socket) return Promise.resolve({ success: false, error: 'The editor tab is not connected right now. It reconnects on its own while the key is valid; try again shortly.' });
    if (request.type === 'call') {
      const now = Date.now();
      if (now - this.window.startedAt >= 60_000) this.window = { startedAt: now, count: 0 };
      this.window.count += 1;
      if (this.window.count > CALLS_PER_MINUTE) return Promise.resolve({ success: false, error: `More than ${CALLS_PER_MINUTE} calls in a minute. Wait a moment and call again.` });
      this.state.storage.sql.exec('UPDATE session SET calls = calls + 1 WHERE id = 1');
    }
    this.nextCall += 1;
    const id = `r${this.nextCall}`;
    const waitMs = (request.type === 'call' ? clampAgentRelayTimeout(request.timeoutMs) : 30_000) + TAB_GRACE_MS;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ success: false, error: `The editor tab did not answer within ${Math.round(waitMs / 1000)} s. The call may still be running there; check the state before you repeat it.` });
      }, waitMs);
      this.pending.set(id, { resolve, timer });
      try { socket.send(JSON.stringify({ ...request, id })); } catch {
        clearTimeout(timer); this.pending.delete(id);
        resolve({ success: false, error: 'The editor tab connection closed while sending the call.' });
      }
    });
  };

  private row(): SessionRow | null {
    const [row] = this.state.storage.sql.exec('SELECT agent_hash, tab_hash, expires_at, idle_ms, last_used_at, calls FROM session WHERE id = 1').toArray();
    return (row as unknown as SessionRow | undefined) ?? null;
  }

  /** The session, while neither its end nor its idle time has passed. */
  private live(): SessionRow | null {
    const row = this.row(), now = Date.now();
    return row && now < row.expires_at && now - row.last_used_at < row.idle_ms ? row : null;
  }

  private async scheduleAlarm(): Promise<void> {
    const row = this.row();
    if (row) await this.state.storage.setAlarm(Math.min(row.expires_at, row.last_used_at + row.idle_ms) + 1_000);
  }

  private failPending(error: string): void {
    for (const [id, waiting] of this.pending) { clearTimeout(waiting.timer); this.pending.delete(id); waiting.resolve({ success: false, error }); }
  }

  /** Forgets the key at once and tells the tab why. */
  private end(reason: 'expired' | 'revoked'): void {
    this.state.storage.sql.exec('DELETE FROM session');
    this.failPending(reason === 'expired' ? 'The agent key expired.' : 'The person at the editor disconnected the agent.');
    for (const socket of this.state.getWebSockets()) {
      try { socket.send(JSON.stringify({ type: 'closed', reason })); socket.close(CLOSE_ENDED, reason); } catch { /* closed already */ }
    }
  }
}
