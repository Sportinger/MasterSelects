// Unhandled exceptions in a Pages Function used to reach only the Cloudflare log: the browser saw
// error 1101 (or a WebSocket that never opened) and the production error list stayed empty. The
// middleware catches them, answers 500 as JSON, and records one diagnostic row per route and error
// per minute in app_diagnostic_events. The row holds no cookies, headers or bodies: the route path
// (ids masked, no query), method, status, error name, a shortened message and the source revision.
import { insertAppDiagnosticEvents, type AppDiagnosticEventRecord } from './appDiagnosticEvents';
import { json } from './db';
import type { AppContext } from './env';
import { consumeRateLimit, type RateLimitPolicy } from './rateLimit';

/** Marks rows written by the server; the error ledger counts them as occurrences, not people. */
export const SERVER_FUNCTION_COMPONENT = 'pages-function';
export const SERVER_FUNCTION_ERROR_REPORT_LIMIT: RateLimitPolicy = { limit: 1, windowSeconds: 60 };
const MAX_MESSAGE_LENGTH = 300;
const MAX_ERROR_NAME_LENGTH = 80;
const MAX_PATH_LENGTH = 200;
const ID_SEGMENT = /^(?:[0-9a-f]{8,}|[0-9a-f-]{32,}|\d+|[A-Za-z0-9_-]{20,})$/i;

/** The route as a path without query, with id-like segments masked so one route is one group. */
export function serverFunctionRoutePath(url: string): string {
  const { pathname } = new URL(url);
  return pathname.split('/').map(segment => (ID_SEGMENT.test(segment) ? ':id' : segment)).join('/').slice(0, MAX_PATH_LENGTH);
}

export function describeServerFunctionError(error: unknown): { errorName: string; message: string } {
  const errorName = (error instanceof Error ? error.name : typeof error).slice(0, MAX_ERROR_NAME_LENGTH) || 'Error';
  const raw = error instanceof Error ? error.message : String(error);
  return { errorName, message: raw.replace(/\s+/g, ' ').trim().slice(0, MAX_MESSAGE_LENGTH) };
}

export function serverFunctionErrorResponse(requestId?: string): Response {
  return json({
    error: 'internal_error',
    message: 'The server could not complete this request. It has been recorded.',
    ...(requestId ? { requestId } : {}),
  }, { status: 500 });
}

async function fingerprint(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest).slice(0, 8), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Version and commit of the deployed build, from its build-info.json; nulls when unavailable. */
async function readBuildIdentity(context: AppContext): Promise<{ appVersion: string | null; sourceRevision: string | null }> {
  const unknown = { appVersion: null, sourceRevision: null };
  const assets = (context.env as { ASSETS?: { fetch(input: string): Promise<Response> } }).ASSETS;
  if (!assets) return unknown;
  try {
    const response = await assets.fetch(new URL('/build-info.json', context.request.url).toString());
    if (!response.ok) return unknown;
    const build = await response.json() as { sourceRevision?: unknown; version?: unknown };
    return {
      appVersion: typeof build.version === 'string' && /^\d+\.\d+\.\d+$/.test(build.version) ? build.version : null,
      sourceRevision: typeof build.sourceRevision === 'string' && /^[a-f0-9]{40}$/.test(build.sourceRevision) ? build.sourceRevision : null,
    };
  } catch {
    return unknown;
  }
}

/** Records one unhandled Function error; never throws, and at most once per route and error per minute. */
export async function recordServerFunctionError(context: AppContext, error: unknown, status = 500): Promise<boolean> {
  try {
    const route = serverFunctionRoutePath(context.request.url);
    const method = context.request.method.toUpperCase().slice(0, 10);
    const { errorName, message } = describeServerFunctionError(error);
    const errorFingerprint = await fingerprint(`server-function|${route}|${errorName}|${message}`);
    const budget = await consumeRateLimit(
      context.env.KV,
      `server-function-error:${errorFingerprint}`,
      SERVER_FUNCTION_ERROR_REPORT_LIMIT,
      { onError: 'deny' },
    );
    if (!budget.allowed) return false;
    const now = new Date().toISOString();
    const { appVersion, sourceRevision } = await readBuildIdentity(context);
    const record: AppDiagnosticEventRecord = {
      // The table predates server rows; 'client_runtime' plus component 'pages-function' marks them.
      appVersion, browser: 'other', component: SERVER_FUNCTION_COMPONENT,
      contextJson: JSON.stringify({ method, route, sourceRevision, status }),
      country: null, deviceClass: 'desktop', deviceId: null, errorName, failureCode: 'function_exception',
      fingerprint: errorFingerprint, id: `server-function:${crypto.randomUUID()}`, kind: 'client_runtime',
      message: `${method} ${route}: ${errorName}: ${message}`, model: null, occurredAt: now, outcome: 'failed',
      outputType: null, pagePath: route, platform: 'other', provider: null, providerTaskId: null, receivedAt: now,
      repeatCount: 1, sessionId: null, stack: null, stage: 'server_function', userAgent: null, userId: null,
    };
    return (await insertAppDiagnosticEvents(context.env.DB, [record], context)).written > 0;
  } catch {
    return false;
  }
}
