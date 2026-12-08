// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer as createNetServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { describe, expect, it, vi } from 'vitest';

import {
  HOSTED_DEV_CHAT_ORIGIN,
  LOCAL_API_UNAVAILABLE,
  answerLocalApiUnavailable,
  hostedDevChatProxy,
  localApiProxy,
  parseDevVars,
  readDevVars,
  resolveDevChatProxyOrigin,
} from '../../tools/devApiProxy';

const localBot = { TELEGRAM_BOT_TOKEN: 'token', TELEGRAM_DEV_CHAT_ID: '-100' };

function response(state: { headersSent?: boolean; writableEnded?: boolean } = {}) {
  return { headersSent: false, writableEnded: false, ...state, writeHead: vi.fn(), end: vi.fn() };
}

/** Runs a proxy rule's configure hook and returns the listeners it registered. */
function listeners(configure: unknown): Map<string, (...args: unknown[]) => void> {
  const registered = new Map<string, (...args: unknown[]) => void>();
  const proxy = { on: (event: string, listener: (...args: unknown[]) => void) => registered.set(event, listener) };
  (configure as (proxy: unknown, options: unknown) => void)(proxy, {});
  return registered;
}

describe('where the dev server sends Chat with dev', () => {
  it('uses the hosted chat when the checkout has no Telegram bot, however Vite was started', () => {
    expect(resolveDevChatProxyOrigin({}, {})).toBe(HOSTED_DEV_CHAT_ORIGIN);
    expect(resolveDevChatProxyOrigin({}, { TELEGRAM_BOT_TOKEN: 'token' })).toBe(HOSTED_DEV_CHAT_ORIGIN);
  });

  it('leaves the chat to the local API when .dev.vars has a Telegram bot', () => {
    expect(resolveDevChatProxyOrigin({}, localBot)).toBeNull();
  });

  it('never leaves the machine in a frozen E2E run', () => {
    expect(resolveDevChatProxyOrigin({ MASTERSELECTS_E2E_FREEZE_SOURCE: '1' }, {})).toBeNull();
  });

  it('lets an explicit origin win, also over a local bot and an E2E run', () => {
    const env = { MASTERSELECTS_DEV_CHAT_PROXY_ORIGIN: ' https://staging.example.com/path ', MASTERSELECTS_E2E_FREEZE_SOURCE: '1' };
    expect(resolveDevChatProxyOrigin(env, localBot)).toBe('https://staging.example.com');
  });

  it('refuses an explicit origin that is not HTTPS', () => {
    expect(() => resolveDevChatProxyOrigin({ MASTERSELECTS_DEV_CHAT_PROXY_ORIGIN: 'http://example.com' }, {})).toThrow(/HTTPS/);
    expect(() => resolveDevChatProxyOrigin({ MASTERSELECTS_DEV_CHAT_PROXY_ORIGIN: 'not a url' }, {})).toThrow(/HTTPS/);
  });

  it('takes the public URL of .dev.vars only when it is HTTPS', () => {
    expect(resolveDevChatProxyOrigin({}, { MASTERSELECTS_PUBLIC_URL: 'https://beta.example.com/' })).toBe('https://beta.example.com');
    expect(resolveDevChatProxyOrigin({}, { MASTERSELECTS_PUBLIC_URL: 'http://localhost:5173' })).toBe(HOSTED_DEV_CHAT_ORIGIN);
  });

  it('sends the hosted chat no local session', () => {
    const rule = hostedDevChatProxy('https://www.masterselects.com');
    expect(rule.target).toBe('https://www.masterselects.com');
    const request = { removeHeader: vi.fn(), setHeader: vi.fn() };
    listeners(rule.configure).get('proxyReq')?.(request);
    expect(request.removeHeader.mock.calls.map(([name]) => name)).toEqual(['authorization', 'cookie', 'referer']);
    expect(request.setHeader).toHaveBeenCalledWith('origin', 'https://www.masterselects.com');
  });
});

describe('.dev.vars', () => {
  it('reads plain, quoted and commented lines', () => {
    expect(parseDevVars('A=1\n# note\n B = "two words" \r\nC=\'x\'\nnot a line\nD=')).toEqual({ A: '1', B: 'two words', C: 'x', D: '' });
  });

  it('is empty for a checkout without the file', () => {
    expect(readDevVars('/nonexistent/.dev.vars')).toEqual({});
  });
});

describe('a local API that is not running', () => {
  const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:8788'), { code: 'ECONNREFUSED' });

  it('answers with a JSON 503 that says how to start it', () => {
    const res = response();
    expect(answerLocalApiUnavailable(refused, res)).toBe(true);
    expect(res.writeHead).toHaveBeenCalledWith(503, expect.objectContaining({ 'Content-Type': 'application/json; charset=utf-8' }));
    expect(JSON.parse(res.end.mock.calls[0][0] as string)).toEqual(LOCAL_API_UNAVAILABLE);
    expect(LOCAL_API_UNAVAILABLE.message).toContain('npm run dev:full');
  });

  it('leaves other failures, answered responses and WebSocket sockets alone', () => {
    const reset = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
    const live = response();
    expect(answerLocalApiUnavailable(reset, live)).toBe(false);
    expect(answerLocalApiUnavailable(refused, response({ headersSent: true }))).toBe(false);
    expect(answerLocalApiUnavailable(refused, response({ writableEnded: true }))).toBe(false);
    expect(answerLocalApiUnavailable(refused, { end: vi.fn() })).toBe(false);
    expect(live.writeHead).not.toHaveBeenCalled();
  });

  it('is wired into every local API route, next to the route\'s own options', () => {
    const own = vi.fn();
    const rule = localApiProxy('http://127.0.0.1:8788', { ws: true, configure: own });
    expect(rule).toMatchObject({ changeOrigin: false, target: 'http://127.0.0.1:8788', ws: true });

    const res = response();
    listeners(rule.configure).get('error')?.(refused, {}, res);
    expect(res.writeHead).toHaveBeenCalledWith(503, expect.any(Object));
    expect(own).toHaveBeenCalledTimes(1);
  });
});

/** A port on which nothing listens: taken once, then closed again. */
async function closedPort(): Promise<number> {
  const probe = createNetServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

describe('in a running Vite dev server', () => {
  it('a route of the stopped local API answers 503 with the fix, not Vite\'s bare 500', async () => {
    const root = mkdtempSync(join(tmpdir(), 'ms-dev-api-proxy-'));
    const server = await createServer({
      configFile: false,
      logLevel: 'silent',
      optimizeDeps: { noDiscovery: true },
      root,
      server: {
        host: '127.0.0.1',
        port: 0,
        proxy: { '/api/me': localApiProxy(`http://127.0.0.1:${await closedPort()}`) },
        watch: null,
        ws: false,
      },
    });
    try {
      await server.listen();
      const { port } = server.httpServer?.address() as AddressInfo;
      const reply = await fetch(`http://127.0.0.1:${port}/api/me`);
      expect(reply.status).toBe(503);
      expect(reply.headers.get('content-type')).toContain('application/json');
      expect(await reply.json()).toEqual(LOCAL_API_UNAVAILABLE);
    } finally {
      await server.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
