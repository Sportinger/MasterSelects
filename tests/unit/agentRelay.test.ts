import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getToolPolicy } from '../../src/services/aiTools/policy';
import { getAgentAccessBlock, getAgentRelayBlock } from '../../src/services/aiTools/policy/agentAccessPolicy';
import type { AgentRelayGrant } from '../../src/services/aiTools/policy/agentRelayGrants';
import { listAIToolAuditEntries } from '../../src/services/aiTools/audit';
import { disableAgentAccess, enableAgentAccess } from '../../src/services/aiTools/agentAccess/agentAccessState';
import { agentRelayDoor, describeAgentAccessSurface } from '../../src/services/aiTools/agentAccess/pageAgentApi';
import {
  AGENT_RELAY_MAX_MESSAGE_CHARS,
  AGENT_RELAY_SUBPROTOCOL,
  encodeAgentRelayResult,
  parseAgentRelayDownMessage,
} from '../../src/services/aiTools/agentAccess/relayProtocol';
import {
  connectAgentRelay,
  disconnectAgentRelay,
  getAgentRelaySnapshot,
  hideAgentRelayKey,
  type AgentRelayDependencies,
} from '../../src/services/aiTools/agentAccess/relayConnector';
import { getHistoryStateView, initHistoryStoreRefs, setHistoryCallbacks, setHistoryDisabledForDebug } from '../../src/stores/historyStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useTimelineStore } from '../../src/stores/timeline';
import { createMockTrack } from '../helpers/mockData';

const trusted = { isTrusted: true };
const initialTimeline = useTimelineStore.getState();
const initialMedia = useMediaStore.getState();
const AGENT_KEY = 'msa_s1.agent-secret';
const TAB_SECRET = 'tab-secret';

class FakeSocket {
  readyState = 0;
  sent: string[] = [];
  closed: { code?: number; reason?: string } | null = null;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  constructor(readonly url: string, readonly protocols: string[]) {}
  send(data: string) { this.sent.push(data); }
  close(code?: number, reason?: string) { this.closed = { code, reason }; }
  open() { this.readyState = 1; this.onopen?.({}); }
  deliver(message: unknown) { this.onmessage?.({ data: JSON.stringify(message) }); }
  drop(code = 1006, reason = '') { this.onclose?.({ code, reason }); }
  results() {
    return this.sent.map((raw) => JSON.parse(raw) as { type: string; id?: string; result?: { success: boolean; error?: string; data?: unknown } })
      .filter((message) => message.type === 'result');
  }
}

function harness(options: { status?: number; body?: unknown; now?: number } = {}) {
  const sockets: FakeSocket[] = [];
  const timers: Array<() => void> = [];
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const deps: AgentRelayDependencies = {
    origin: 'https://www.masterselects.com',
    fetch: vi.fn(async (url: string, init: RequestInit) => {
      requests.push({ url, init });
      if (init.method === 'DELETE') return new Response(null, { status: 204 });
      return new Response(JSON.stringify(options.body ?? {
        sessionId: 's1', agentKey: AGENT_KEY, tabSecret: TAB_SECRET,
        mcpUrl: 'https://www.masterselects.com/api/agent-relay/mcp', expiresAt: 10_000_000, idleTimeoutMs: 900_000,
      }), { status: options.status ?? 201 });
    }),
    openSocket: (url, protocols) => { const socket = new FakeSocket(url, protocols); sockets.push(socket); return socket; },
    now: () => options.now ?? 1_000,
    setTimeout: (callback) => { timers.push(callback); return timers.length; },
    clearTimeout: () => undefined,
  };
  return { deps, sockets, timers, requests };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function connected(grants: AgentRelayGrant[] = []) {
  enableAgentAccess(trusted);
  const relay = harness();
  expect(await connectAgentRelay(trusted, grants, relay.deps)).toBe(true);
  relay.sockets[0].open();
  return relay;
}

beforeEach(() => {
  disableAgentAccess();
  setHistoryDisabledForDebug(false);
  setHistoryCallbacks({ flushPendingCapture: () => undefined, suppressCaptures: () => undefined });
  initHistoryStoreRefs({
    timeline: { getState: useTimelineStore.getState, setState: useTimelineStore.setState },
    media: { getState: useMediaStore.getState, setState: useMediaStore.setState },
    dock: { getState: () => ({ layout: null }), setState: () => undefined },
  });
  useTimelineStore.setState({
    tracks: [createMockTrack({ id: 'v1', name: 'Video 1' })],
    clips: [], clipKeyframes: new Map(), selectedClipIds: new Set(), isExporting: false,
  });
  getHistoryStateView().clearHistory();
});

afterEach(() => {
  disconnectAgentRelay();
  disableAgentAccess();
  getHistoryStateView().clearHistory();
  useTimelineStore.setState(initialTimeline);
  useMediaStore.setState(initialMedia);
});

describe('agent relay policy', () => {
  const relayBlock = (name: string, grants: AgentRelayGrant[] = []) => getAgentRelayBlock(name, getToolPolicy(name)!, new Set(grants));

  it('keeps everything shut that the page door keeps shut', () => {
    for (const { name } of describeAgentAccessSurface('agentAccess').blocked) {
      const policy = getToolPolicy(name);
      if (policy) expect(relayBlock(name, ['localFiles', 'localProjects', 'diagnosticLogs']), name).not.toBeNull();
    }
  });

  it('reads files by path only with its own tick, which nothing else implies', () => {
    for (const name of ['listLocalFiles', 'importLocalFiles']) {
      expect(getAgentAccessBlock(name, getToolPolicy(name)!)).toBeNull();
      expect(relayBlock(name)?.category, name).toBe('relay-local-files');
      expect(relayBlock(name, ['localProjects', 'diagnosticLogs'])?.category, name).toBe('relay-local-files');
      expect(relayBlock(name, ['localFiles']), name).toBeNull();
    }
  });

  it('opens project folders and logs only with the matching tick', () => {
    for (const name of ['listWorkspaceRoots', 'grantWorkspaceRoot', 'createLocalProject', 'openLocalProject', 'saveLocalProjectAs']) {
      expect(getAgentAccessBlock(name, getToolPolicy(name)!)).toBeNull();
      expect(relayBlock(name)?.category, name).toBe('relay-local-projects');
      expect(relayBlock(name, ['diagnosticLogs'])?.category, name).toBe('relay-local-projects');
      expect(relayBlock(name, ['localProjects']), name).toBeNull();
    }
    for (const name of ['getLogs', 'getRuntimeDiagnostics', 'clearRuntimeDiagnostics']) {
      expect(relayBlock(name)?.category, name).toBe('relay-diagnostic-logs');
      expect(relayBlock(name, ['diagnosticLogs']), name).toBeNull();
    }
  });

  it('keeps plain editing, frame capture and saving the open project open', () => {
    for (const name of ['getTimelineState', 'createTrack', 'setClipProperties', 'captureFrame', 'saveProject', 'getStats']) {
      expect(relayBlock(name), name).toBeNull();
    }
  });

  it('refuses a closed tool with a reason and records it in the audit under agentRelay', async () => {
    enableAgentAccess(trusted);
    const refused = await agentRelayDoor.call('openLocalProject', { directory: '/home/someone/project' });
    expect(refused.success).toBe(false);
    expect(refused.error).toContain('closed for the agent relay');
    expect((await agentRelayDoor.call('getTimelineState', {})).success).toBe(true);
    const audit = await listAIToolAuditEntries({ callerContext: 'agentRelay', limit: 20 });
    expect(audit.find((entry) => entry.tool === 'openLocalProject')?.status).toBe('denied');
    expect(audit.find((entry) => entry.tool === 'getTimelineState')?.status).toBe('succeeded');
  });
});

describe('agent relay protocol', () => {
  it('reads only well-formed relay messages', () => {
    expect(parseAgentRelayDownMessage('{"type":"call","id":"1","tool":"getTimelineState"}'))
      .toEqual({ type: 'call', id: '1', tool: 'getTimelineState', args: {} });
    expect(parseAgentRelayDownMessage('{"type":"call","id":"1","tool":"x","timeoutMs":99999999}'))
      .toMatchObject({ timeoutMs: 600_000 });
    for (const bad of ['nope', '[]', '{"type":"call","tool":"x"}', '{"type":"call","id":"1","tool":"x","args":[]}', '{"type":"other","id":"1"}', 42]) {
      expect(parseAgentRelayDownMessage(bad)).toBeNull();
    }
    expect(parseAgentRelayDownMessage(`{"type":"ping","pad":"${'x'.repeat(AGENT_RELAY_MAX_MESSAGE_CHARS)}"}`)).toBeNull();
  });

  it('turns a result too large for the relay into a failure that says so', () => {
    const encoded = JSON.parse(encodeAgentRelayResult('7', { success: true, data: 'x'.repeat(AGENT_RELAY_MAX_MESSAGE_CHARS) }));
    expect(encoded).toMatchObject({ type: 'result', id: '7', result: { success: false } });
    expect(encoded.result.error).toContain('more than the relay carries');
  });
});

describe('agent relay connection in the tab', () => {
  it('needs a real click and agent access switched on', async () => {
    const relay = harness();
    expect(await connectAgentRelay({ isTrusted: false }, [], relay.deps)).toBe(false);
    expect(await connectAgentRelay(trusted, [], relay.deps)).toBe(false);
    expect(getAgentRelaySnapshot().message).toContain('Switch agent access on');
    expect(relay.requests).toHaveLength(0);
  });

  it('says why the relay refused, for example that a sign-in is needed', async () => {
    enableAgentAccess(trusted);
    const relay = harness({ status: 401, body: { error: 'auth_required' } });
    expect(await connectAgentRelay(trusted, [], relay.deps)).toBe(false);
    expect(getAgentRelaySnapshot()).toMatchObject({ status: 'ended', message: 'Sign in to connect an agent.' });
    const disabled = harness({ status: 503, body: { error: 'disabled' } });
    expect(await connectAgentRelay(trusted, [], disabled.deps)).toBe(false);
    expect(getAgentRelaySnapshot().message).toBe('The agent relay is not available on this server.');
  });

  it('opens the tab socket with the secret as subprotocol, never in the URL, and shows the key once', async () => {
    const relay = await connected();
    const [socket] = relay.sockets;
    expect(socket.url).toBe('wss://www.masterselects.com/api/agent-relay/sessions/s1/tab');
    expect(socket.protocols).toEqual([AGENT_RELAY_SUBPROTOCOL, `tab.${TAB_SECRET}`]);
    expect(JSON.parse(socket.sent[0])).toMatchObject({ type: 'hello', apiVersion: 1 });
    expect(getAgentRelaySnapshot()).toMatchObject({ status: 'connected', agentKey: AGENT_KEY });
    hideAgentRelayKey();
    expect(getAgentRelaySnapshot()).toMatchObject({ status: 'connected', agentKey: null });
    expect(JSON.stringify(localStorage)).not.toContain('agent-secret');
    expect(JSON.stringify(sessionStorage)).not.toContain('agent-secret');
  });

  it('runs a call through the door, counts it and names the last tool', async () => {
    const relay = await connected();
    const [socket] = relay.sockets;
    socket.deliver({ type: 'call', id: 'c1', tool: 'createTrack', args: { type: 'video', name: 'Via relay' } });
    await settle();
    expect(socket.results()).toEqual([expect.objectContaining({ id: 'c1', result: expect.objectContaining({ success: true }) })]);
    expect(useTimelineStore.getState().tracks.some((track) => track.name === 'Via relay')).toBe(true);
    expect(getAgentRelaySnapshot()).toMatchObject({ callCount: 1, lastTool: 'createTrack' });
    socket.deliver({ type: 'ping' });
    expect(socket.sent.at(-1)).toBe('{"type":"pong"}');
  });

  it('answers a blocked tool with its reason and runs nothing', async () => {
    const relay = await connected();
    const [socket] = relay.sockets;
    socket.deliver({ type: 'call', id: 'c2', tool: 'listLocalFiles', args: { path: '/' } });
    socket.deliver({ type: 'list', id: 'l1' });
    await settle();
    const byId = new Map(socket.results().map((message) => [message.id, message]));
    const blocked = byId.get('c2')!;
    const list = byId.get('l1')!;
    expect(blocked.result?.success).toBe(false);
    expect(blocked.result?.error).toContain('closed for the agent relay');
    const listed = list.result?.data as { tools: Array<{ name: string }>; blocked: Array<{ name: string }> };
    expect(listed.tools.some((tool) => tool.name === 'openLocalProject')).toBe(false);
    expect(listed.blocked.some((tool) => tool.name === 'openLocalProject')).toBe(true);
  });

  it('opens what was ticked for this connection only, and forgets it afterwards', async () => {
    const relay = await connected(['diagnosticLogs']);
    relay.sockets[0].deliver({ type: 'call', id: 'g1', tool: 'getLogs', args: {} });
    await settle();
    expect(relay.sockets[0].results()[0].result?.success).toBe(true);
    disconnectAgentRelay();
    enableAgentAccess(trusted);
    expect((await agentRelayDoor.call('getLogs', {})).error).toContain('closed for the agent relay');
  });

  it('reconnects after a dropped socket, and ends for good when the relay refuses or the key expired', async () => {
    const relay = await connected();
    relay.sockets[0].drop();
    expect(getAgentRelaySnapshot().status).toBe('reconnecting');
    relay.timers.shift()?.();
    expect(relay.sockets).toHaveLength(2);
    relay.sockets[1].open();
    expect(getAgentRelaySnapshot().status).toBe('connected');
    relay.sockets[1].drop(4403, 'expired');
    expect(getAgentRelaySnapshot()).toMatchObject({ status: 'ended', agentKey: null, message: expect.stringContaining('expired') });
  });

  it('disconnecting tells the relay to forget the key at once, and switching access off disconnects', async () => {
    const relay = await connected();
    disconnectAgentRelay();
    const forget = relay.requests.find((request) => request.init.method === 'DELETE');
    expect(forget?.url).toBe('https://www.masterselects.com/api/agent-relay/sessions/s1');
    expect((forget?.init.headers as Record<string, string>)['X-Agent-Relay-Tab']).toBe(TAB_SECRET);
    expect(relay.sockets[0].closed).not.toBeNull();
    expect(getAgentRelaySnapshot().status).toBe('ended');

    const second = await connected();
    disableAgentAccess();
    expect(getAgentRelaySnapshot()).toMatchObject({ status: 'ended', message: expect.stringContaining('switched off') });
    expect(second.requests.some((request) => request.init.method === 'DELETE')).toBe(true);
  });
});

describe('agent relay MCP translation', () => {
  it('hands frames to the agent as images and failures as errors with their reason', async () => {
    const { handleMcpMessage } = await import('../../workers/collab-room/src/agentRelay/mcp');
    const frame = 'data:image/png;base64,iVBORw0KGgo=';
    const ask = vi.fn(async () => ({ success: true, data: { time: 1, dataUrl: frame } }));
    const reply = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'captureFrame', arguments: { time: 1 }, _meta: { 'masterselects/timeoutMs': 5000 } } }, ask, '3.7.3');
    expect(ask).toHaveBeenCalledWith({ type: 'call', tool: 'captureFrame', args: { time: 1 }, timeoutMs: 5000 });
    const result = (reply.body as { result: { content: Array<{ type: string; text?: string; data?: string; mimeType?: string }>; isError: boolean } }).result;
    expect(result.isError).toBe(false);
    expect(result.content[0].text).toContain('[image 1]');
    expect(result.content[0].text).not.toContain('base64');
    expect(result.content[1]).toEqual({ type: 'image', mimeType: 'image/png', data: 'iVBORw0KGgo=' });

    const failed = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'x' } },
      async () => ({ success: false, error: 'Tool "x" is closed for the agent relay.' }), null);
    expect((failed.body as { result: { isError: boolean; content: Array<{ text: string }> } }).result).toMatchObject({ isError: true, content: [{ text: 'Tool "x" is closed for the agent relay.' }] });
    expect((await handleMcpMessage([{ jsonrpc: '2.0', id: 3, method: 'ping' }], ask, null)).body).toMatchObject({ error: { code: -32600 } });
    expect((await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'resources/list' }, ask, null)).body).toMatchObject({ error: { code: -32601 } });
  });
});
