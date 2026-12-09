import { afterEach, describe, expect, it, vi } from 'vitest';

const diagnostics = vi.hoisted(() => ({ reportRuntimeError: vi.fn() }));
vi.mock('../../src/services/diagnostics/diagnosticReporter', () => diagnostics);

import {
  DIRECT_CODEX_DEV_UNAVAILABLE_MESSAGE,
  DIRECT_CODEX_OPEN_TIMEOUT_MS,
  DIRECT_CODEX_SERVICE_UNREACHABLE_MESSAGE,
  directCodexUnavailableMessage,
  isDirectCodexUnavailableMessage,
} from '../../src/services/flashboard/FlashBoardDirectCodexAvailability';
import { sendDirectCodexChat } from '../../src/services/flashboard/FlashBoardDirectCodexTransport';
import {
  clearDirectCodexReloadSnapshot,
  readDirectCodexReloadSnapshot,
  saveDirectCodexReloadSnapshot,
} from '../../src/services/flashboard/FlashBoardDirectCodexReloadResume';

/** A socket whose upgrade the relay refused: no 'open', only the events `events` names. */
function stubRefusedSocket(events: ReadonlyArray<'error' | 'close'>): void {
  class RefusedSocket extends EventTarget {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    readyState = 0;
    constructor(readonly url: string) {
      super();
      setTimeout(() => {
        for (const type of events) {
          if (type === 'close') this.readyState = 3;
          this.dispatchEvent(new Event(type));
        }
      }, 0);
    }
    send(): void { throw new Error('not open'); }
    close(): void { this.readyState = 3; }
  }
  vi.stubGlobal('WebSocket', RefusedSocket);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    session: { authenticated: true },
  }), { status: 200 })));
}

const request = { agentPath: 'direct-codex' as const, prompt: 'Cut the first clip.', provider: 'kie' as const, model: 'm', temperature: 0.2 };

describe('Direct socket unavailable', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('gives production users a sentence without the developer command', () => {
    expect(directCodexUnavailableMessage(false)).toBe(DIRECT_CODEX_SERVICE_UNREACHABLE_MESSAGE);
    expect(directCodexUnavailableMessage(false)).not.toMatch(/npm|dev:full/);
    expect(directCodexUnavailableMessage(true)).toBe(DIRECT_CODEX_DEV_UNAVAILABLE_MESSAGE);
    expect(isDirectCodexUnavailableMessage(DIRECT_CODEX_SERVICE_UNREACHABLE_MESSAGE)).toBe(true);
    expect(isDirectCodexUnavailableMessage(DIRECT_CODEX_DEV_UNAVAILABLE_MESSAGE)).toBe(true);
    expect(isDirectCodexUnavailableMessage('Codex Direct failed.')).toBe(false);
  });

  it('a refused upgrade (error, then close) fails with the production message in a production build', async () => {
    vi.stubEnv('DEV', false);
    stubRefusedSocket(['error', 'close']);
    await expect(sendDirectCodexChat(request)).rejects.toThrow(DIRECT_CODEX_SERVICE_UNREACHABLE_MESSAGE);
  });

  it('reports a production socket failure as one counted diagnostic without the prompt; development reports nothing', async () => {
    diagnostics.reportRuntimeError.mockClear();
    vi.stubEnv('DEV', false);
    stubRefusedSocket(['error', 'close']);
    await expect(sendDirectCodexChat(request)).rejects.toThrow(DIRECT_CODEX_SERVICE_UNREACHABLE_MESSAGE);
    expect(diagnostics.reportRuntimeError).toHaveBeenCalledOnce();
    const [report] = diagnostics.reportRuntimeError.mock.calls[0];
    expect(report).toMatchObject({ component: 'direct-codex', stage: 'direct_socket', extra: { event: 'error' } });
    expect(JSON.stringify(report)).not.toContain(request.prompt);

    diagnostics.reportRuntimeError.mockClear();
    vi.stubEnv('DEV', true);
    stubRefusedSocket(['error', 'close']);
    await expect(sendDirectCodexChat(request)).rejects.toThrow(DIRECT_CODEX_DEV_UNAVAILABLE_MESSAGE);
    expect(diagnostics.reportRuntimeError).not.toHaveBeenCalled();
  });

  it('keeps the local-stack hint in development builds', async () => {
    vi.stubEnv('DEV', true);
    stubRefusedSocket(['error', 'close']);
    await expect(sendDirectCodexChat(request)).rejects.toThrow(DIRECT_CODEX_DEV_UNAVAILABLE_MESSAGE);
  });

  it('a bare close before open fails instead of leaving the request waiting forever', async () => {
    vi.stubEnv('DEV', false);
    stubRefusedSocket(['close']);
    await expect(sendDirectCodexChat(request)).rejects.toThrow(DIRECT_CODEX_SERVICE_UNREACHABLE_MESSAGE);
  }, 5_000);

  it('an upgrade nobody answers fails after the open timeout instead of thinking forever', async () => {
    vi.useFakeTimers();
    try {
      vi.stubEnv('DEV', true);
      stubRefusedSocket([]);
      const result = sendDirectCodexChat(request);
      const settled = expect(result).rejects.toThrow(DIRECT_CODEX_DEV_UNAVAILABLE_MESSAGE);
      await vi.advanceTimersByTimeAsync(DIRECT_CODEX_OPEN_TIMEOUT_MS - 1);
      let pending = true;
      void result.catch(() => { pending = false; });
      await Promise.resolve();
      expect(pending).toBe(true);
      await vi.advanceTimersByTimeAsync(1);
      await settled;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Direct socket that opens late', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('a socket that opens after 10 s is used, not cut off by the open timeout', async () => {
    vi.useFakeTimers();
    vi.stubEnv('DEV', true);
    const sent: string[] = [];
    let socket: EventTarget & { readyState: number } | undefined;
    class SlowSocket extends EventTarget {
      static readonly CONNECTING = 0;
      static readonly OPEN = 1;
      static readonly CLOSING = 2;
      static readonly CLOSED = 3;
      readyState = 0;
      constructor(readonly url: string) {
        super();
        // The test needs the instance the transport created.
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        socket = this;
        setTimeout(() => { this.readyState = 1; this.dispatchEvent(new Event('open')); }, 10_000);
      }
      send(message: string): void { sent.push(message); }
      close(): void { this.readyState = 3; }
    }
    vi.stubGlobal('WebSocket', SlowSocket);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ session: { authenticated: true } }), { status: 200 })));
    const result = sendDirectCodexChat(request);
    const settled = result.then(() => 'resolved', (error: Error) => error.message);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sent.map(message => JSON.parse(message).method)).toEqual(['initialize']);
    await vi.advanceTimersByTimeAsync(DIRECT_CODEX_OPEN_TIMEOUT_MS * 2);
    expect(socket?.readyState).toBe(1);
    socket!.readyState = 3;
    socket!.dispatchEvent(new Event('close'));
    const message = await settled;
    expect(message).not.toBe(DIRECT_CODEX_DEV_UNAVAILABLE_MESSAGE);
    expect(message).toMatch(/disconnected before completion/);
  });
});

describe('Direct reload snapshot Undo group', () => {
  it('keeps the request group id so a resume joins the original Undo step', () => {
    saveDirectCodexReloadSnapshot({
      assistantMessageId: 'assistant-group-1', conversationRef: 'default', prompt: 'Trim it.',
      requestGroupId: 'chat-run-1234', threadId: 'thread-1', turnId: 'turn-1',
    });
    expect(readDirectCodexReloadSnapshot('assistant-group-1')?.requestGroupId).toBe('chat-run-1234');
    clearDirectCodexReloadSnapshot('assistant-group-1');
  });

  it('rejects a snapshot whose group id is not an identifier', () => {
    saveDirectCodexReloadSnapshot({
      assistantMessageId: 'assistant-group-2', conversationRef: 'default', prompt: 'Trim it.',
      requestGroupId: 'not valid!', threadId: 'thread-1', turnId: 'turn-1',
    });
    expect(readDirectCodexReloadSnapshot('assistant-group-2')).toBeNull();
  });
});
