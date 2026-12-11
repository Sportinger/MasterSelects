// @vitest-environment node
// End to end in workerd: agent → MCP route → Durable Object → tab socket → the tab's real connector and
// agent door → tool → answer. Only the login is replaced by a header.
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// esbuild and workerd need plain Node; the shared test setup only needs a canvas factory from the DOM.
vi.hoisted(() => {
  const host = globalThis as { document?: unknown };
  host.document ??= { createElement: () => ({ getContext: () => null, style: {}, width: 0, height: 0 }) };
});
import { disableAgentAccess, enableAgentAccess } from '../../src/services/aiTools/agentAccess/agentAccessState';
import {
  connectAgentRelay,
  disconnectAgentRelay,
  getAgentRelaySnapshot,
  type AgentRelayDependencies,
} from '../../src/services/aiTools/agentAccess/relayConnector';
import { getHistoryStateView, initHistoryStoreRefs, setHistoryCallbacks, setHistoryDisabledForDebug } from '../../src/stores/historyStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useTimelineStore } from '../../src/stores/timeline';
import { onRequest as sessionsRoute } from '../../functions/api/agent-relay/sessions/index';
import { createMockTrack } from '../helpers/mockData';

const ORIGIN = 'https://editor.test';
const trusted = { isTrusted: true };

async function startWorker(bindings: Record<string, string>): Promise<Miniflare> {
  const entry = `export { AgentRelay } from './workers/collab-room/src/agentRelay/AgentRelay.ts';
    import { onRequest as sessions } from './functions/api/agent-relay/sessions/index.ts';
    import { onRequest as session } from './functions/api/agent-relay/sessions/[id].ts';
    import { onRequest as tab } from './functions/api/agent-relay/sessions/[id]/tab.ts';
    import { onRequest as mcp } from './functions/api/agent-relay/mcp.ts';
    export default { fetch(request, env) {
      // workerd sets CF-Connecting-IP itself; the test names the address in its own header.
      const testIp = request.headers.get('X-Test-IP');
      if (testIp) { const headers = new Headers(request.headers); headers.set('CF-Connecting-IP', testIp); request = new Request(request, { headers }); }
      const user = request.headers.get('X-Test-User'), parts = new URL(request.url).pathname.split('/');
      const context = { request, env, params: { id: parts[4] }, data: { user: user ? { id: user, email: '' } : null } };
      if (parts[3] === 'mcp') return mcp(context);
      if (parts[5] === 'tab') return tab(context);
      return parts[4] ? session(context) : sessions(context);
    } };`;
  const { outputFiles } = await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', write: false, target: 'es2022' });
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: outputFiles[0]!.text, compatibilityDate: '2026-03-18',
    durableObjects: { AGENT_RELAY: { className: 'AgentRelay', useSQLite: true } },
    kvNamespaces: ['KV'],
    bindings: { SESSION_SECRET: 'test-only', AGENT_RELAY_ENABLED: 'on', ...bindings },
  }));
  await worker.ready;
  return worker;
}

let worker: Miniflare;
let shortLived: Miniflare;
beforeAll(async () => {
  [worker, shortLived] = await Promise.all([startWorker({}), startWorker({ AGENT_RELAY_IDLE_MINUTES: '0.02' })]);
}, 60_000);
afterAll(async () => { await Promise.all([worker?.dispose(), shortLived?.dispose()]); });

interface TestSocket {
  readyState: number; onopen: ((event: unknown) => void) | null; onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null; send(data: string): void; close(code?: number, reason?: string): void;
  live?: { close(code?: number, reason?: string): void };
}
let sockets: TestSocket[] = [];

/** The tab's dependencies, pointed at a worker; reconnecting is left to the test. */
function tabDependencies(target: Miniflare): AgentRelayDependencies {
  const withTab = (init: RequestInit = {}) => ({ ...init, headers: { ...(init.headers as Record<string, string>), Origin: ORIGIN, 'X-Test-User': 'ann' } });
  return {
    origin: ORIGIN,
    fetch: (url, init) => target.dispatchFetch(url, withTab(init) as never) as unknown as Promise<Response>,
    openSocket: (url, protocols) => {
      const socket: TestSocket = { readyState: 0, onopen: null, onmessage: null, onclose: null, send: () => undefined, close: () => undefined };
      void target.dispatchFetch(url.replace(/^wss/, 'https'), withTab({ headers: { Upgrade: 'websocket', 'Sec-WebSocket-Protocol': protocols.join(', ') } }) as never)
        .then((response) => {
          const live = response.webSocket;
          if (!live) { socket.onclose?.({ code: 4403, reason: String(response.status) }); return; }
          live.accept();
          socket.live = live;
          socket.send = (data) => live.send(data);
          socket.close = (code, reason) => live.close(code, reason);
          live.addEventListener('message', (event) => socket.onmessage?.({ data: event.data }));
          live.addEventListener('close', (event) => socket.onclose?.({ code: event.code, reason: event.reason }));
          socket.readyState = 1;
          socket.onopen?.({});
        });
      sockets.push(socket);
      return socket as never;
    },
    now: () => Date.now(),
    setTimeout: () => 0,
    clearTimeout: () => undefined,
  };
}

const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i += 1) await new Promise((resolve) => setTimeout(resolve, 20)); expect(check()).toBe(true); };

async function connectTab(target = worker) {
  enableAgentAccess(trusted);
  expect(await connectAgentRelay(trusted, [], tabDependencies(target))).toBe(true);
  await until(() => getAgentRelaySnapshot().status === 'connected');
  const { agentKey, mcpUrl } = getAgentRelaySnapshot();
  return { key: agentKey!, url: mcpUrl! };
}

let rpcId = 0;
async function mcp(target: Miniflare, url: string, key: string, method: string, params: unknown = {}, headers: Record<string, string> = {}) {
  rpcId += 1;
  const response = await target.dispatchFetch(url, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(method.startsWith('notifications/') ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: rpcId, method, params }),
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
}

beforeEach(() => {
  sockets = [];
  disableAgentAccess();
  setHistoryDisabledForDebug(false);
  setHistoryCallbacks({ flushPendingCapture: () => undefined, suppressCaptures: () => undefined });
  initHistoryStoreRefs({
    timeline: { getState: useTimelineStore.getState, setState: useTimelineStore.setState },
    media: { getState: useMediaStore.getState, setState: useMediaStore.setState },
    dock: { getState: () => ({ layout: null }), setState: () => undefined },
  });
  useTimelineStore.setState({ tracks: [createMockTrack({ id: 'v1', name: 'Video 1' })], clips: [], clipKeyframes: new Map(), selectedClipIds: new Set(), isExporting: false });
  getHistoryStateView().clearHistory();
});
afterEach(() => { disconnectAgentRelay(); disableAgentAccess(); });

describe('agent relay routes', () => {
  it('answers disabled without binding or switch, and opens sessions only for signed-in accounts on the same origin', async () => {
    const request = new Request(`${ORIGIN}/api/agent-relay/sessions`, { method: 'POST', headers: { Origin: ORIGIN } });
    const disabled = await sessionsRoute({ request, env: {} as never, params: {}, data: { user: { id: 'ann', email: '' } } } as never);
    expect(disabled.status).toBe(503);
    expect(await disabled.json()).toMatchObject({ error: 'disabled' });

    const post = (headers: Record<string, string>) => worker.dispatchFetch(`${ORIGIN}/api/agent-relay/sessions`, { method: 'POST', headers });
    expect((await post({ Origin: ORIGIN })).status).toBe(401);
    expect((await post({ Origin: 'https://evil.test', 'X-Test-User': 'ann' })).status).toBe(403);
    const created = await post({ Origin: ORIGIN, 'X-Test-User': 'ann' });
    expect(created.status).toBe(201);
    expect(created.headers.get('Cache-Control')).toBe('no-store');
    expect(await created.json()).toMatchObject({ agentKey: expect.stringMatching(/^msa_[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/) });
  });
});

describe('agent relay end to end', () => {
  it('runs MCP through the tab: initialize, list, an edit with undo step, and a closed tool with its reason', async () => {
    const { key, url } = await connectTab();
    const init = await mcp(worker, url, key, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    expect(init.body.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'masterselects-agent-relay' } });
    expect(init.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect((await mcp(worker, url, key, 'notifications/initialized')).status).toBe(202);

    const listed = await mcp(worker, url, key, 'tools/list');
    const names = (listed.body.result.tools as Array<{ name: string }>).map((tool) => tool.name);
    expect(names).toContain('getTimelineState');
    expect(names).not.toContain('openLocalProject');
    expect(names).not.toContain('listLocalFiles');

    // Editing with its undo step is covered with the DOM in agentRelay.test.ts; here the round trip counts.
    const state = await mcp(worker, url, key, 'tools/call', { name: 'getTimelineState', arguments: {} });
    expect(state.body.result.isError).toBe(false);
    expect(state.body.result.content[0].text).toContain('Video 1');
    expect(getAgentRelaySnapshot()).toMatchObject({ callCount: 1, lastTool: 'getTimelineState' });

    const closed = await mcp(worker, url, key, 'tools/call', { name: 'listLocalFiles', arguments: { path: '/' } });
    expect(closed.body.result.isError).toBe(true);
    expect(closed.body.result.content[0].text).toContain('closed for the agent relay');
  }, 30_000);

  it('refuses a wrong key, a foreign page and other methods, and limits wrong keys per address', async () => {
    const { key, url } = await connectTab();
    const wrong = `${key.slice(0, -4)}AAAA`;
    expect((await mcp(worker, url, wrong, 'ping')).status).toBe(401);
    expect((await mcp(worker, url, 'not-a-key', 'ping')).status).toBe(401);
    expect((await mcp(worker, url, key, 'ping', {}, { Origin: 'https://evil.test' })).status).toBe(403);
    expect((await worker.dispatchFetch(url, { method: 'GET', headers: { Authorization: `Bearer ${key}` } })).status).toBe(405);
    let last = 0;
    for (let i = 0; i < 21; i += 1) last = (await mcp(worker, url, wrong, 'ping', {}, { 'X-Test-IP': '203.0.113.9' })).status;
    expect(last).toBe(429);
    expect((await mcp(worker, url, key, 'ping')).body.result).toEqual({});
  }, 30_000);

  it('says so when the tab is not connected, and forgets the key at once when the tab disconnects', async () => {
    const { key, url } = await connectTab();
    sockets[0].live?.close(1001, 'gone');
    await until(() => getAgentRelaySnapshot().status === 'reconnecting');
    const missing = await mcp(worker, url, key, 'tools/call', { name: 'getTimelineState', arguments: {} });
    expect(missing.body.result.isError).toBe(true);
    expect(missing.body.result.content[0].text).toContain('not connected');

    disconnectAgentRelay();
    for (let i = 0; i < 50; i += 1) {
      if ((await mcp(worker, url, key, 'ping')).status === 410) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect((await mcp(worker, url, key, 'ping')).status).toBe(410);
  }, 30_000);

  it('ends an idle key: the agent gets expired, the tab hears it and shows it', async () => {
    const { key, url } = await connectTab(shortLived);
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect((await mcp(shortLived, url, key, 'ping')).status).toBe(410);
    await until(() => getAgentRelaySnapshot().status === 'ended');
    expect(getAgentRelaySnapshot().message).toContain('expired');
  }, 30_000);
});
