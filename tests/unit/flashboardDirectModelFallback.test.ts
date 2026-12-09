import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const diagnostics = vi.hoisted(() => ({ reportRuntimeError: vi.fn() }));
vi.mock('../../src/services/diagnostics/diagnosticReporter', () => diagnostics);

import {
  DirectModelUnavailableError,
  isDirectModelNotAvailableText,
  isDirectModelUnavailableError,
} from '../../src/services/flashboard/FlashBoardDirectModelAvailability';
import { sendDirectCodexChat } from '../../src/services/flashboard/FlashBoardDirectCodexTransport';
import {
  hasDirectCodexReloadSnapshot,
} from '../../src/services/flashboard/FlashBoardDirectCodexReloadResume';
import {
  availableFlashBoardChatAgentMode,
  getFlashBoardChatAgentUnavailability,
  resetFlashBoardChatAgentAvailabilityForTests,
} from '../../src/components/panels/flashboard/FlashBoardChatAgentAvailability';
import {
  isDirectFallbackAccountSignedIn,
  sendWithDirectModelFallback,
} from '../../src/components/panels/flashboard/flashBoardDirectModelFallback';
import type { FlashBoardChatAgentMode } from '../../src/services/flashboard/FlashBoardChatService';
import { HostedChatAccessError } from '../../src/services/flashboard/hostedChatAccess';

/** What production 3.7.1 answered a guest on Slow, as the app-server forwards it. */
const PRODUCTION_ERROR = JSON.stringify({
  type: 'error',
  status: 400,
  error: {
    type: 'invalid_request_error',
    code: 'model_not_found',
    subreason: 'model_not_in_accessible_catalog',
    message: "The 'gpt-5.6-sol' model is not supported when using Codex with a ChatGPT account.",
    param: 'model',
  },
});

type Frame = Record<string, unknown>;

/** An app-server whose account cannot run the requested model: the turn starts, then fails with the provider error. */
function installAccountWithoutModel(): { turnStarts: Frame[] } {
  const turnStarts: Frame[] = [];
  class Socket extends EventTarget {
    static readonly CONNECTING = 0; static readonly OPEN = 1; static readonly CLOSING = 2; static readonly CLOSED = 3;
    readyState = 0;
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
    send(raw: string): void {
      const message = JSON.parse(raw) as Frame & { id?: number; method?: string; params?: Frame };
      if (message.id === undefined) return;
      if (message.method === 'thread/start') { void this.emit({ id: message.id, result: { thread: { id: 'thread-1' } } }); return; }
      if (message.method === 'turn/start') {
        turnStarts.push(message.params ?? {});
        void this.emit({ id: message.id, result: { turn: { id: 'turn-1' } } })
          .then(() => this.emit({ method: 'error', params: { threadId: 'thread-1', turnId: 'turn-1', willRetry: false, error: { message: PRODUCTION_ERROR } } }))
          .then(() => this.emit({ method: 'turn/completed', params: { threadId: 'thread-1', turn: { id: 'turn-1', status: 'failed', error: { message: PRODUCTION_ERROR } } } }));
        return;
      }
      void this.emit({ id: message.id, result: {} });
    }
    close(): void { if (this.readyState === 3) return; this.readyState = 3; this.dispatchEvent(new Event('close')); }
  }
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ session: { authenticated: true } }), { status: 200 })));
  return { turnStarts };
}

const PROMPT = 'Wie viele Clips hat die Timeline?';

describe('Direct model the server account cannot run', () => {
  beforeEach(() => {
    diagnostics.reportRuntimeError.mockClear();
    resetFlashBoardChatAgentAvailabilityForTests();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('recognises the provider answer, not other failures', () => {
    expect(isDirectModelNotAvailableText(PRODUCTION_ERROR)).toBe(true);
    expect(isDirectModelNotAvailableText("The model 'gpt-9' does not exist or you do not have access to it.")).toBe(true);
    expect(isDirectModelNotAvailableText('Codex Direct disconnected before completion.')).toBe(false);
    expect(isDirectModelNotAvailableText('Rate limit reached for model gpt-5.6-sol.')).toBe(false);
  });

  it('turns the raw provider JSON into one readable sentence, clears the reload snapshot and counts one diagnostic without the prompt', async () => {
    vi.stubEnv('DEV', false);
    const server = installAccountWithoutModel();
    const failure = await sendDirectCodexChat({
      agentPath: 'direct-codex', conversationRef: `model-${Math.random()}`, directModelProfile: 'codex',
      model: 'm', prompt: PROMPT, provider: 'kie', resumeMessageId: 'assistant-1', temperature: 0.2,
    }).catch((error: unknown) => error);
    expect(isDirectModelUnavailableError(failure)).toBe(true);
    expect((failure as Error).message).toBe('Slow (gpt-5.6-sol) is not available for the Codex account on this server.');
    expect((failure as Error).message).not.toMatch(/[{}]|invalid_request_error/);
    expect(server.turnStarts[0]).toMatchObject({ model: 'gpt-5.6-sol' });
    expect(hasDirectCodexReloadSnapshot('assistant-1')).toBe(false);
    expect(diagnostics.reportRuntimeError).toHaveBeenCalledOnce();
    const [report] = diagnostics.reportRuntimeError.mock.calls[0];
    expect(report).toMatchObject({ component: 'direct-codex', errorName: 'DirectModelUnavailable', stage: 'direct_model',
      extra: { model: 'gpt-5.6-sol', profile: 'codex', provider: 'invalid_request_error,model_not_found,model_not_in_accessible_catalog' } });
    expect(JSON.stringify(report)).not.toContain(PROMPT);
    expect(JSON.stringify(report)).not.toContain('ChatGPT account');
  });

  it('development builds report nothing', async () => {
    vi.stubEnv('DEV', true);
    installAccountWithoutModel();
    await expect(sendDirectCodexChat({ agentPath: 'direct-codex', conversationRef: `dev-${Math.random()}`, directModelProfile: 'codex',
      model: 'm', prompt: PROMPT, provider: 'kie', temperature: 0.2 })).rejects.toBeInstanceOf(DirectModelUnavailableError);
    expect(diagnostics.reportRuntimeError).not.toHaveBeenCalled();
  });
});

describe('moving on to the next available choice', () => {
  beforeEach(() => resetFlashBoardChatAgentAvailabilityForTests());

  const missing = (profile: 'codex' | 'terra') => new DirectModelUnavailableError(profile);

  it('Slow missing: Medium answers, the answer says so once and Slow is greyed', async () => {
    const tried: FlashBoardChatAgentMode[] = [];
    const result = await sendWithDirectModelFallback({
      agentMode: 'direct', canMoveOn: () => true, signedIn: true,
      send: async (mode) => { tried.push(mode); if (mode === 'direct') throw missing('codex'); return 'Drei Clips.'; },
    });
    expect(tried).toEqual(['direct', 'direct-medium']);
    expect(result).toEqual({ agentMode: 'direct-medium', notice: 'Slow is not available on this server, so Medium answered.', response: 'Drei Clips.' });
    expect(Object.keys(getFlashBoardChatAgentUnavailability())).toEqual(['direct']);
    expect(availableFlashBoardChatAgentMode('direct')).toBe('direct-medium');
  });

  it('Slow and Medium missing: Fast answers', async () => {
    const tried: FlashBoardChatAgentMode[] = [];
    const result = await sendWithDirectModelFallback({
      agentMode: 'direct', canMoveOn: () => true, signedIn: true,
      send: async (mode) => {
        tried.push(mode);
        if (mode === 'direct') throw missing('codex');
        if (mode === 'direct-medium') throw missing('terra');
        return 'Drei Clips.';
      },
    });
    expect(tried).toEqual(['direct', 'direct-medium', 'standard']);
    expect(result.notice).toBe('Slow and Medium are not available on this server, so Fast answered.');
  });

  it('Fast without its provider on the server moves to Slow', async () => {
    const tried: FlashBoardChatAgentMode[] = [];
    await sendWithDirectModelFallback({
      agentMode: 'standard', canMoveOn: () => true, signedIn: true,
      send: async (mode) => {
        tried.push(mode);
        if (mode === 'standard') throw new Error('failed to load configuration: Model provider `deepseek` not found');
        return 'ok';
      },
    });
    expect(tried).toEqual(['standard', 'direct']);
  });

  it('nothing is resent after a tool ran; the failure is one readable sentence with what to use instead', async () => {
    const send = vi.fn(async () => { throw missing('codex'); });
    await expect(sendWithDirectModelFallback({ agentMode: 'direct', canMoveOn: () => false, signedIn: true, send }))
      .rejects.toThrow('Slow is not available on this server right now. Use Fast or Medium.');
    expect(send).toHaveBeenCalledOnce();
  });

  it('every choice missing: each is tried once, then one sentence', async () => {
    const send = vi.fn(async (mode: FlashBoardChatAgentMode) => {
      throw mode === 'standard' ? new Error('Model provider `deepseek` not found') : missing(mode === 'direct' ? 'codex' : 'terra');
    });
    await expect(sendWithDirectModelFallback({ agentMode: 'direct', canMoveOn: () => true, signedIn: true, send }))
      .rejects.toThrow('Fast is not available on this server right now.');
    expect(send.mock.calls.map(([mode]) => mode)).toEqual(['direct', 'direct-medium', 'standard']);
  });

  it('a guest or a visitor without an account is never moved to another (possibly paid) model; it is asked to sign in', async () => {
    const send = vi.fn(async () => { throw missing('codex'); });
    const failure = await sendWithDirectModelFallback({ agentMode: 'direct', canMoveOn: () => true, signedIn: false, send })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(HostedChatAccessError);
    expect(failure).toMatchObject({ reason: 'sign-in', message: 'Slow is not available on this server right now. Sign in to use another model.' });
    expect(send).toHaveBeenCalledOnce();
    expect(Object.keys(getFlashBoardChatAgentUnavailability())).toEqual(['direct']);
  });

  it('a signed-in account where the choices are not shown (start page): the sentence ends with the given advice', async () => {
    const failure = await sendWithDirectModelFallback({
      advice: 'Choose another model in the chat of the editor.',
      agentMode: 'direct', canMoveOn: () => false, signedIn: true, send: async () => { throw missing('codex'); },
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(DirectModelUnavailableError);
    expect((failure as Error).message).toBe('Slow is not available on this server right now. Choose another model in the chat of the editor.');
  });

  it('a guest session (welcome credits) does not count as signed in', () => {
    expect(isDirectFallbackAccountSignedIn({ authenticated: false, guest: true } as never)).toBe(false);
    expect(isDirectFallbackAccountSignedIn({ authenticated: true } as never)).toBe(true);
    expect(isDirectFallbackAccountSignedIn(null)).toBe(false);
  });

  it('other failures pass through unchanged and grey nothing', async () => {
    const failure = new Error('Codex Direct disconnected before completion.');
    await expect(sendWithDirectModelFallback({ agentMode: 'direct', canMoveOn: () => true, signedIn: true, send: async () => { throw failure; } }))
      .rejects.toBe(failure);
    expect(getFlashBoardChatAgentUnavailability()).toEqual({});
  });
});
