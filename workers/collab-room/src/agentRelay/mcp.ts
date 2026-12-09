// MCP (Streamable HTTP, JSON answers, no SSE) on top of the agent relay.
//
// Pure translation: JSON-RPC in, relay requests to the tab out, the tab's result back as MCP content.
// It knows no tool and decides nothing; the tab's agent door does that.
import type { AgentRelayRequest, AgentRelayResultPayload } from '../../../../src/services/aiTools/agentAccess/relayProtocol';

export type AskTab = (request: DistributiveOmit<AgentRelayRequest, 'id'>) => Promise<AgentRelayResultPayload>;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export interface McpReply {
  status: number;
  body?: unknown;
}

const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const IMAGE_DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;
const MAX_IMAGES = 16;
/** Per-call override of the wait, in `params._meta`; tools themselves never see it. */
export const MCP_TIMEOUT_META_KEY = 'masterselects/timeoutMs';

const INSTRUCTIONS = 'Tools of one open MasterSelects editor tab. Start with getTimelineState to see the project. '
  + 'Every change is one undo step in the editor; the person at the editor sees each call. Closed tools answer with the reason.';

type JsonRpcId = string | number | null;

function rpcResult(id: JsonRpcId, result: unknown): McpReply {
  return { status: 200, body: { jsonrpc: '2.0', id, result } };
}

function rpcError(id: JsonRpcId, code: number, message: string): McpReply {
  return { status: 200, body: { jsonrpc: '2.0', id, error: { code, message } } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Moves image data URLs out of a tool result into MCP image content, leaving a marker in the text. */
export function splitImages(value: unknown): { text: unknown; images: Array<{ type: 'image'; data: string; mimeType: string }> } {
  const images: Array<{ type: 'image'; data: string; mimeType: string }> = [];
  const walk = (node: unknown, depth: number): unknown => {
    if (typeof node === 'string') {
      const match = IMAGE_DATA_URL.exec(node);
      if (!match || images.length >= MAX_IMAGES) return node;
      images.push({ type: 'image', mimeType: match[1], data: match[2] });
      return `[image ${images.length}]`;
    }
    if (depth > 6 || node === null || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((item) => walk(item, depth + 1));
    return Object.fromEntries(Object.entries(node).map(([key, item]) => [key, walk(item, depth + 1)]));
  };
  return { text: walk(value, 0), images };
}

function toolContent(result: AgentRelayResultPayload): { content: unknown[]; isError: boolean } {
  if (!result.success) {
    const lines = [result.error ?? 'The tool failed without a reason.', ...(result.warnings ?? [])];
    return { content: [{ type: 'text', text: lines.join('\n') }], isError: true };
  }
  const { text, images } = splitImages(result.data ?? null);
  const body = result.warnings?.length ? { data: text, warnings: result.warnings } : text;
  return { content: [{ type: 'text', text: JSON.stringify(body) }, ...images], isError: false };
}

/** Answers one JSON-RPC message. Batches are not part of MCP since 2025-06-18 and are refused. */
export async function handleMcpMessage(message: unknown, askTab: AskTab, appVersion: string | null): Promise<McpReply> {
  if (!isRecord(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return rpcError(null, -32600, 'Expected one JSON-RPC 2.0 request.');
  }
  const id = (typeof message.id === 'string' || typeof message.id === 'number') ? message.id : null;
  const params = isRecord(message.params) ? message.params : {};
  // Notifications (no id) need no answer.
  if (!('id' in message)) return { status: 202 };

  switch (message.method) {
    case 'initialize': {
      const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      return rpcResult(id, {
        protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'masterselects-agent-relay', version: appVersion ?? 'unknown' },
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return rpcResult(id, {});
    case 'tools/list': {
      const listed = await askTab({ type: 'list', schemas: true });
      if (!listed.success) return rpcError(id, -32000, listed.error ?? 'The editor tab could not list its tools.');
      const tools = (isRecord(listed.data) && Array.isArray(listed.data.tools) ? listed.data.tools : [])
        .filter(isRecord)
        .map((tool) => ({
          name: String(tool.name),
          description: typeof tool.description === 'string' ? tool.description : '',
          inputSchema: isRecord(tool.parameters) ? tool.parameters : { type: 'object', properties: {} },
          annotations: { readOnlyHint: tool.readOnly === true },
        }));
      return rpcResult(id, { tools });
    }
    case 'tools/call': {
      if (typeof params.name !== 'string' || !params.name) return rpcError(id, -32602, 'tools/call needs params.name.');
      if (params.arguments !== undefined && !isRecord(params.arguments)) return rpcError(id, -32602, 'params.arguments must be an object.');
      const meta = isRecord(params._meta) ? params._meta : {};
      const timeoutMs = typeof meta[MCP_TIMEOUT_META_KEY] === 'number' ? meta[MCP_TIMEOUT_META_KEY] as number : undefined;
      const result = await askTab({
        type: 'call',
        tool: params.name,
        args: isRecord(params.arguments) ? params.arguments : {},
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
      });
      return rpcResult(id, toolContent(result));
    }
    default:
      return rpcError(id, -32601, `Method not found: ${message.method}`);
  }
}
