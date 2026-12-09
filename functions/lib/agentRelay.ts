// Shared checks of the agent relay routes. The routes only check and pass on; the Durable Object in
// workers/collab-room/src/agentRelay holds the session, and the editor tab decides every tool call.
import { json } from './db';
import type { AppContext, AppDurableObjectStub, Env } from './env';
import { buildRateLimitKey, consumeRateLimit, getClientIp, rateLimitedResponse } from './rateLimit';

export const AGENT_KEY_PREFIX = 'msa_';
const DEFAULT_IDLE_MINUTES = 15;
const DEFAULT_MAX_HOURS = 8;
const FAILED_KEY_LIMIT = { limit: 20, windowSeconds: 10 * 60 };
const SESSIONS_PER_ACCOUNT = { limit: 10, windowSeconds: 60 * 60 };
const SESSION_ID = /^[A-Za-z0-9_-]{22}$/;

/** No binding or the switch off: one clear answer, the same on every route. */
export function agentRelayStub(env: Env, sessionId: string): AppDurableObjectStub | null {
  if (env.AGENT_RELAY_ENABLED !== 'on' || !env.AGENT_RELAY) return null;
  return env.AGENT_RELAY.get(env.AGENT_RELAY.idFromName(sessionId));
}

export const relayDisabled = () => json({ error: 'disabled', message: 'The agent relay is not available on this server.' }, { status: 503 });

export function agentRelayTimes(env: Env, now = Date.now()): { idleMs: number; expiresAt: number } {
  const idle = Number(env.AGENT_RELAY_IDLE_MINUTES), max = Number(env.AGENT_RELAY_MAX_HOURS);
  const idleMinutes = Number.isFinite(idle) && idle > 0 ? Math.min(idle, 24 * 60) : DEFAULT_IDLE_MINUTES;
  const maxHours = Number.isFinite(max) && max > 0 ? Math.min(max, 24) : DEFAULT_MAX_HOURS;
  return { idleMs: idleMinutes * 60_000, expiresAt: now + maxHours * 3_600_000 };
}

/** Same origin as the route itself: WebSockets and DELETE are not covered by CORS. */
export function isSameOrigin(request: Request): boolean {
  return request.headers.get('Origin') === new URL(request.url).origin;
}

export function isSessionId(value: unknown): value is string {
  return typeof value === 'string' && SESSION_ID.test(value);
}

export function randomToken(bytes: number): string {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...data)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** `msa_<sessionId>.<secret>` from `Authorization: Bearer …`; anything else is null. */
export function readAgentKey(request: Request): { key: string; sessionId: string } | null {
  const match = /^Bearer\s+(msa_([A-Za-z0-9_-]{22})\.[A-Za-z0-9_-]{43})$/.exec(request.headers.get('Authorization') ?? '');
  return match ? { key: match[1], sessionId: match[2] } : null;
}

/** Counts a wrong key against the caller's address; true when the address has tried too often. */
export async function countFailedKey(context: AppContext): Promise<Response | null> {
  const kv = context.env.KV;
  const ip = getClientIp(context.request);
  if (!kv || !ip) return null;
  const key = await buildRateLimitKey('agent-relay-key', ip, context.env.SESSION_SECRET);
  const decision = await consumeRateLimit(kv, key, FAILED_KEY_LIMIT, { onError: 'deny' });
  return decision.allowed ? null : rateLimitedResponse(decision);
}

export async function countNewSession(context: AppContext, userId: string): Promise<Response | null> {
  const kv = context.env.KV;
  if (!kv) return null;
  const key = await buildRateLimitKey('agent-relay-session', userId, context.env.SESSION_SECRET);
  const decision = await consumeRateLimit(kv, key, SESSIONS_PER_ACCOUNT, { onError: 'deny' });
  return decision.allowed ? null : rateLimitedResponse(decision);
}
