import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * K8 (security): the Direct chat used to fall back from `chat` to the internal,
 * kernel and dev-bridge callers, so a provider model could click app controls,
 * probe same-origin requests and open, create or save local projects. It must
 * call only what the policy allows the `chat` caller (plus its own kernel-relayed
 * media tools) and get a clear refusal for everything else.
 */
const executeAITool = vi.hoisted(() => vi.fn(async () => ({ success: true, data: { ok: true } })));
vi.mock('../../src/services/aiTools', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../src/services/aiTools')>(),
  executeAITool,
}));

import { AI_TOOLS } from '../../src/services/aiTools';
import { buildDirectCodexDynamicTools, resetDirectCodexSession } from '../../src/services/flashboard/FlashBoardDirectCodexTransport';
import { directToolAccess, localDirectToolResult } from '../../src/services/flashboard/FlashBoardDirectToolSurface';
import { sendFlashBoardChatMessage } from '../../src/services/flashboard/FlashBoardChatService';
import type { FlashBoardExecutedToolCall } from '../../src/services/flashboard/FlashBoardChatTypes';

const DEV_BRIDGE_ONLY = [
  'clickAppControl', 'fillAppControl', 'probeSameOriginRequest', 'captureAppScreenshot', 'profileAppInteraction',
  'openLocalProject', 'createLocalProject', 'saveLocalProjectAs', 'saveProject', 'grantWorkspaceRoot', 'listWorkspaceRoots',
  'sampleFlockParticles', 'runWorkerFirstRenderCapabilityProbe',
];
const MEDIA_TOOLS = ['inspectMediaGenerationModel', 'previewMediaGeneration', 'startMediaGeneration', 'getMediaGenerationStatus'];

type Frame = Record<string, unknown>;

/** A Codex app-server that asks for the given tools, then answers. */
function installFakeCodex(calls: string[]) {
  const replies: Array<{ tool: string; success: boolean; text: string }> = [];
  class FakeCodexSocket extends EventTarget {
    static readonly CONNECTING = 0; static readonly OPEN = 1; static readonly CLOSING = 2; static readonly CLOSED = 3;
    readyState = 0;
    private serverId = 0;
    private readonly waiting = new Map<string, (frame: Frame) => void>();
    constructor(readonly url: string) {
      super();
      setTimeout(() => { this.readyState = 1; this.dispatchEvent(new Event('open')); }, 0);
    }
    private emit(frame: Frame): Promise<void> {
      return new Promise(resolve => setTimeout(() => {
        if (this.readyState === 1) this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(frame) }));
        resolve();
      }, 0));
    }
    private request(method: string, params: Frame): Promise<Frame> {
      const id = `srv-${++this.serverId}`;
      return new Promise(resolve => { this.waiting.set(id, resolve); void this.emit({ id, method, params }); });
    }
    private async runTurn(threadId: string, turnId: string): Promise<void> {
      for (const [index, tool] of calls.entries()) {
        const reply = await this.request('item/tool/call', { threadId, turnId, callId: `${turnId}-call-${index + 1}`, tool, arguments: {} });
        const result = reply.result as { success?: boolean; contentItems?: Array<{ text?: string }> } | undefined;
        replies.push({ tool, success: result?.success === true, text: (result?.contentItems ?? []).map(item => item.text ?? '').join('\n') });
      }
      await this.emit({ method: 'item/agentMessage/delta', params: { threadId, turnId, delta: 'Done.' } });
      await this.emit({ method: 'item/completed', params: { threadId, turnId, item: { type: 'agentMessage', text: 'Done.' } } });
      await this.emit({ method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'completed' } } });
    }
    send(raw: string): void {
      const message = JSON.parse(raw) as Frame & { id?: string | number; method?: string };
      if (message.method === undefined && message.id !== undefined) {
        this.waiting.get(String(message.id))?.(message); this.waiting.delete(String(message.id)); return;
      }
      if (message.id === undefined) return;
      if (message.method === 'thread/start') { void this.emit({ id: message.id, result: { thread: { id: 'thread-1' } } }); return; }
      if (message.method === 'turn/start') {
        void this.emit({ id: message.id, result: { turn: { id: 'turn-1' } } }).then(() => this.runTurn('thread-1', 'turn-1'));
        return;
      }
      void this.emit({ id: message.id, result: {} });
    }
    close(): void { if (this.readyState === 3) return; this.readyState = 3; this.dispatchEvent(new Event('close')); }
  }
  vi.stubGlobal('WebSocket', FakeCodexSocket);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ session: { authenticated: true } }), { status: 200 })));
  return replies;
}

afterEach(() => {
  vi.unstubAllGlobals();
  executeAITool.mockClear();
  resetDirectCodexSession();
});

describe('Direct chat tool access (K8)', () => {
  it('allows chat tools as chat and its own media tools as kernel operations', () => {
    expect(directToolAccess('getTimelineState')).toEqual({ allowed: true, caller: 'chat' });
    expect(directToolAccess('splitClip')).toEqual({ allowed: true, caller: 'chat' });
    for (const name of MEDIA_TOOLS) expect(directToolAccess(name)).toEqual({ allowed: true, caller: 'kernel' });
  });

  it('refuses dev-bridge, app-control and local-project tools with a reason', () => {
    for (const name of DEV_BRIDGE_ONLY) {
      const access = directToolAccess(name);
      expect(access.allowed, name).toBe(false);
      if (!access.allowed) expect(access.reason).toContain('not allowed for caller "chat"');
    }
  });

  it('keeps refused tools off both tool surfaces and out of getToolSchema', () => {
    for (const deferLoading of [true, false]) {
      const names = (buildDirectCodexDynamicTools(undefined, deferLoading)[0].tools as Array<{ name: string }>).map(tool => tool.name);
      for (const name of DEV_BRIDGE_ONLY) expect(names, `${name} deferLoading=${deferLoading}`).not.toContain(name);
      for (const name of MEDIA_TOOLS) expect(names).toContain(name);
      expect(names).toContain('getTimelineState');
    }
    const definitions = new Map(AI_TOOLS.map(tool => [tool.function.name, tool]));
    const schema = localDirectToolResult('getToolSchema', { names: ['openLocalProject', 'splitClip'] }, definitions);
    expect(schema?.data).toMatchObject({ tools: [expect.objectContaining({ name: 'splitClip' })], missing: ['openLocalProject'] });
  });

  it('answers a refused call with a clear failed result and never executes it', async () => {
    const replies = installFakeCodex(['openLocalProject', 'clickAppControl', 'getTimelineState']);
    const executed: FlashBoardExecutedToolCall[] = [];
    await sendFlashBoardChatMessage({
      prompt: 'Open my other project.', agentPath: 'direct-codex', conversationRef: `k8-${Math.random()}`,
      onExecutedToolCalls: calls => executed.push(...calls),
    } as Parameters<typeof sendFlashBoardChatMessage>[0]);

    expect(replies.map(reply => [reply.tool, reply.success])).toEqual([
      ['openLocalProject', false], ['clickAppControl', false], ['getTimelineState', true],
    ]);
    const errorOf = (text: string) => String((JSON.parse(text) as { error?: unknown }).error);
    expect(errorOf(replies[0].text)).toContain('MasterSelects tool "openLocalProject" is not available to the chat');
    expect(errorOf(replies[1].text)).toContain('not allowed for caller "chat"');
    expect(executeAITool.mock.calls.map(call => [call[0], call[2]])).toEqual([['getTimelineState', 'chat']]);
    expect(executed.filter(call => !call.result.success).map(call => call.toolCall.name)).toEqual(['openLocalProject', 'clickAppControl']);
  });
});
