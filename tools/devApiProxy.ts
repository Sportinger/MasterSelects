// Dev-server routing of the hosted API routes. The Vite config owns these
// decisions so that every way of starting Vite behaves the same: `dev:full`,
// plain `npm run dev`, and the Vite of a task worktree.

import { existsSync, readFileSync } from 'node:fs';
import type { ProxyOptions } from 'vite';

/** The hosted editor whose Chat with dev a dev server without its own Telegram bot uses. */
export const HOSTED_DEV_CHAT_ORIGIN = 'https://www.masterselects.com';

/** What a request to the local API gets back while that API is not running. */
export const LOCAL_API_UNAVAILABLE = {
  error: 'local_api_unavailable',
  message: 'The local API (port 8788) is not running. Start "npm run dev:full" in the main checkout.',
} as const;

export type DevVars = Readonly<Record<string, string>>;

function parseDevVarValue(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    try {
      return String(JSON.parse(trimmed));
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/** Parses the text of a `.dev.vars` file: `KEY=value` lines, values optionally quoted. */
export function parseDevVars(text: string): DevVars {
  const vars: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (match) vars[match[1]] = parseDevVarValue(match[2]);
  }
  return vars;
}

/** Reads `.dev.vars`. A checkout without the file (every task worktree) has no local secrets. */
export function readDevVars(filePath: string): DevVars {
  return existsSync(filePath) ? parseDevVars(readFileSync(filePath, 'utf8')) : {};
}

function httpsOrigin(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * Where the dev server sends `/api/support/chat`: an origin, or null for the
 * local API.
 *
 * - `MASTERSELECTS_DEV_CHAT_PROXY_ORIGIN` wins; anything but an HTTPS URL throws.
 * - A frozen E2E run stays on the machine, so no journey can post to the hosted chat.
 * - With a Telegram bot in `.dev.vars` the local API delivers the messages itself.
 * - Otherwise the hosted chat answers, so Chat with dev works however Vite was started.
 */
export function resolveDevChatProxyOrigin(env: Readonly<Record<string, string | undefined>>, devVars: DevVars): string | null {
  const explicit = env.MASTERSELECTS_DEV_CHAT_PROXY_ORIGIN?.trim();
  if (explicit) {
    const origin = httpsOrigin(explicit);
    if (!origin) throw new Error('MASTERSELECTS_DEV_CHAT_PROXY_ORIGIN must be an HTTPS URL.');
    return origin;
  }
  if (env.MASTERSELECTS_E2E_FREEZE_SOURCE === '1') return null;
  if (devVars.TELEGRAM_BOT_TOKEN?.trim() && devVars.TELEGRAM_DEV_CHAT_ID?.trim()) return null;
  return httpsOrigin(devVars.MASTERSELECTS_PUBLIC_URL) ?? HOSTED_DEV_CHAT_ORIGIN;
}

/** Proxy rule for the hosted Chat with dev. */
export function hostedDevChatProxy(origin: string): ProxyOptions {
  return {
    changeOrigin: true,
    configure(proxy) {
      proxy.on('proxyReq', (proxyRequest) => {
        // The hosted chat is deliberately anonymous. Never forward a local
        // login session or an agent credential across this dev-only hop.
        proxyRequest.removeHeader('authorization');
        proxyRequest.removeHeader('cookie');
        proxyRequest.removeHeader('referer');
        proxyRequest.setHeader('origin', origin);
      });
    },
    target: origin,
  };
}

interface WritableHttpResponse {
  headersSent: boolean;
  writableEnded: boolean;
  writeHead(status: number, headers: Record<string, string>): unknown;
  end(body: string): unknown;
}

function isHttpResponse(value: unknown): value is WritableHttpResponse {
  // A failed WebSocket upgrade hands over the raw socket, which has no writeHead.
  return typeof value === 'object' && value !== null
    && typeof (value as { writeHead?: unknown }).writeHead === 'function';
}

/**
 * Answers a refused connection to the local API with a JSON 503 the editor can
 * show. Without it Vite sends a bare 500 and every dialog only reports
 * "Request failed with status 500". Returns whether it answered.
 */
export function answerLocalApiUnavailable(error: unknown, response: unknown): boolean {
  if ((error as { code?: unknown } | null)?.code !== 'ECONNREFUSED') return false;
  if (!isHttpResponse(response) || response.headersSent || response.writableEnded) return false;
  response.writeHead(503, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'Retry-After': '5',
  });
  response.end(JSON.stringify(LOCAL_API_UNAVAILABLE));
  return true;
}

/** Proxy rule for a route the local API (`wrangler pages dev`) serves. */
export function localApiProxy(target: string, options: ProxyOptions = {}): ProxyOptions {
  return {
    changeOrigin: false,
    ...options,
    target,
    configure(proxy, proxyOptions) {
      // Vite adds its own error listener after this one and leaves an answered response alone.
      proxy.on('error', (error, _request, response) => {
        answerLocalApiUnavailable(error, response);
      });
      options.configure?.(proxy, proxyOptions);
    },
  };
}
