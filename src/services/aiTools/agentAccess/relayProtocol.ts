// Messages between an editor tab and the agent relay on masterselects.com.
//
// The relay only carries them: it knows no tools, prompts or workflows. The tab answers every request
// through the same agent door as `window.masterselects.agent`, so policy, block list, confirmations,
// undo and the audit stay where they are. Shared by the tab and the relay worker, like roomProtocol.

/** WebSocket subprotocol of the tab connection; the tab secret travels beside it, never in the URL. */
export const AGENT_RELAY_SUBPROTOCOL = 'masterselects-agent-relay.v1';
export const AGENT_RELAY_TAB_SECRET_PREFIX = 'tab.';
/** A message above this size is refused on both sides (Workers allow 32 MB per WebSocket message). */
export const AGENT_RELAY_MAX_MESSAGE_CHARS = 8 * 1024 * 1024;
export const AGENT_RELAY_DEFAULT_TIMEOUT_MS = 120_000;
export const AGENT_RELAY_MAX_TIMEOUT_MS = 600_000;

export type AgentRelayRequest =
  | { type: 'info'; id: string }
  | { type: 'list'; id: string; schemas?: boolean }
  | { type: 'schema'; id: string; name: string }
  | { type: 'call'; id: string; tool: string; args: Record<string, unknown>; timeoutMs?: number };

/** Relay to tab. `closed` ends the session for good (expired, revoked, replaced). */
export type AgentRelayDownMessage = AgentRelayRequest | { type: 'ping' } | { type: 'closed'; reason: string };

export interface AgentRelayResultPayload { success: boolean; error?: string; data?: unknown; warnings?: string[] }

/** Tab to relay. */
export type AgentRelayUpMessage =
  | { type: 'hello'; apiVersion: number; appVersion: string }
  | { type: 'result'; id: string; result: AgentRelayResultPayload }
  | { type: 'pong' };

/** What `POST /api/agent-relay/sessions` returns once; the relay keeps only hashes of both secrets. */
export interface AgentRelaySessionGrant {
  sessionId: string;
  /** For the agent: `Authorization: Bearer <agentKey>`. */
  agentKey: string;
  /** For this tab's WebSocket only. */
  tabSecret: string;
  mcpUrl: string;
  expiresAt: number;
  idleTimeoutMs: number;
}

/** The relay waits at most this long for one call; the tab's door enforces the same limit. */
export function clampAgentRelayTimeout(timeoutMs: number | undefined): number {
  if (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs)) return AGENT_RELAY_DEFAULT_TIMEOUT_MS;
  return Math.max(1_000, Math.min(AGENT_RELAY_MAX_TIMEOUT_MS, Math.round(timeoutMs)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128;
}

/** Parses a message from the relay; anything unexpected is null, never an exception. */
export function parseAgentRelayDownMessage(raw: unknown): AgentRelayDownMessage | null {
  if (typeof raw !== 'string' || raw.length > AGENT_RELAY_MAX_MESSAGE_CHARS) return null;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!isRecord(value)) return null;
  switch (value.type) {
    case 'ping': return { type: 'ping' };
    case 'closed': return { type: 'closed', reason: typeof value.reason === 'string' ? value.reason : 'closed' };
    case 'info': return isId(value.id) ? { type: 'info', id: value.id } : null;
    case 'list': return isId(value.id) ? { type: 'list', id: value.id, schemas: value.schemas === true } : null;
    case 'schema':
      return isId(value.id) && typeof value.name === 'string' ? { type: 'schema', id: value.id, name: value.name } : null;
    case 'call':
      if (!isId(value.id) || typeof value.tool !== 'string') return null;
      if (value.args !== undefined && !isRecord(value.args)) return null;
      return {
        type: 'call',
        id: value.id,
        tool: value.tool,
        args: isRecord(value.args) ? value.args : {},
        ...(typeof value.timeoutMs === 'number' && Number.isFinite(value.timeoutMs)
          ? { timeoutMs: clampAgentRelayTimeout(value.timeoutMs) }
          : {}),
      };
    default: return null;
  }
}

/** Parses a grant from the session route; a missing or malformed field is null. */
export function parseAgentRelaySessionGrant(value: unknown): AgentRelaySessionGrant | null {
  if (!isRecord(value)) return null;
  const { sessionId, agentKey, tabSecret, mcpUrl, expiresAt, idleTimeoutMs } = value;
  if (!isId(sessionId) || typeof agentKey !== 'string' || typeof tabSecret !== 'string') return null;
  if (typeof mcpUrl !== 'string' || typeof expiresAt !== 'number' || typeof idleTimeoutMs !== 'number') return null;
  return { sessionId, agentKey, tabSecret, mcpUrl, expiresAt, idleTimeoutMs };
}

/**
 * Serializes an answer. A result too large for the relay becomes a failure that says so, so the agent
 * learns why instead of waiting for a timeout.
 */
export function encodeAgentRelayResult(id: string, result: AgentRelayResultPayload): string {
  const encoded = JSON.stringify({ type: 'result', id, result });
  if (encoded.length <= AGENT_RELAY_MAX_MESSAGE_CHARS) return encoded;
  const megabytes = Math.ceil(encoded.length / (1024 * 1024));
  return JSON.stringify({
    type: 'result',
    id,
    result: {
      success: false,
      error: `The result is ${megabytes} MB, more than the relay carries (8 MB). Ask for less, for example a smaller frame size or fewer times.`,
    },
  });
}
