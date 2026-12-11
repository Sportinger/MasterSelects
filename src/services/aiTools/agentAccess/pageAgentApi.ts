// The agent door of the page: `window.masterselects.agent`.
//
// It is a transport, like the dev bridge: every call runs through executeAITool with the caller
// `agentAccess`, so policy, transactions, undo and the tool audit apply unchanged. The door exists
// only while the user has switched agent access on, and holds no tokens, cookies or keys.
import { APP_VERSION } from '../../../version';
import { APP_BUILD_ID, APP_RELEASE_ID, APP_SOURCE_REVISION } from '../../appBuild';
import { Logger } from '../../logger';
import { AI_TOOLS } from '../definitions';
import { executeAITool } from '../index';
import { getToolPolicy, normalizeToolName } from '../policy';
import { getAgentAccessBlock, getAgentRelayBlock, type AgentAccessBlockCategory } from '../policy/agentAccessPolicy';
import type { ToolDefinition, ToolResult } from '../types';
import { isAgentAccessEnabled, noteAgentAccessCall, subscribeAgentAccess } from './agentAccessState';

const log = Logger.create('AgentAccess');

/** Raised when the shape of the door itself changes (methods, result envelope), not when tools change. */
export const AGENT_ACCESS_API_VERSION = 1;
export const AGENT_ACCESS_EVENT = 'masterselects:agent-access';
const SWITCHED_OFF = 'Agent access is switched off. A person switches it on in Preferences > General > Agent access.';

export interface AgentAccessResult extends ToolResult {
  /** Input the tool did not use, for example an argument name it does not know. */
  warnings?: string[];
}

export interface AgentAccessToolSummary {
  name: string;
  description: string;
  readOnly: boolean;
  riskLevel: string;
  parameters?: ToolDefinition['function']['parameters'];
}

export interface AgentAccessBlockedTool {
  name: string;
  category: AgentAccessBlockCategory;
  reason: string;
}

export interface AgentAccessApi {
  readonly apiVersion: number;
  readonly appVersion: string;
  info(): Promise<AgentAccessResult>;
  list(options?: { schemas?: boolean }): Promise<AgentAccessResult>;
  schema(name: string): Promise<AgentAccessResult>;
  call(name: string, args?: Record<string, unknown>, options?: AgentAccessCallOptions): Promise<AgentAccessResult>;
  captureFrame(args?: Record<string, unknown>, options?: AgentAccessCallOptions): Promise<AgentAccessResult>;
  getFramesAtTimes(args: Record<string, unknown>, options?: AgentAccessCallOptions): Promise<AgentAccessResult>;
}

export interface AgentAccessCallOptions {
  /** How long the caller waits for the result, 1 s to 30 min. Default 2 min. */
  timeoutMs?: number;
}

export const AGENT_ACCESS_DEFAULT_TIMEOUT_MS = 120_000;

function callTimeoutMs(options: AgentAccessCallOptions | undefined): number {
  const requested = options?.timeoutMs;
  if (typeof requested !== 'number' || !Number.isFinite(requested)) return AGENT_ACCESS_DEFAULT_TIMEOUT_MS;
  return Math.max(1_000, Math.min(1_800_000, Math.round(requested)));
}

function timeoutError(toolName: string, timeoutMs: number): string {
  const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
    ? ' The editor tab is hidden, and the browser slows hidden tabs down.'
    : '';
  return `Tool "${toolName}" did not answer within ${Math.round(timeoutMs / 1000)} s and may still be running.${hidden} `
    + 'If the editor shows a confirmation, the person at the editor has to answer it there. '
    + 'Check the state (getTimelineState) before you repeat it, or pass { timeoutMs } as the third argument for longer work.';
}

/** Never leaves the caller waiting: the result, or an error once the time limit has passed. */
function withinTimeLimit(work: Promise<unknown>, toolName: string, timeoutMs: number): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<AgentAccessResult>((resolve) => {
    timer = setTimeout(() => resolve({ success: false, error: timeoutError(toolName, timeoutMs) }), timeoutMs);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

function versionInfo(): Record<string, unknown> {
  return {
    apiVersion: AGENT_ACCESS_API_VERSION,
    appVersion: APP_VERSION,
    build: { id: APP_BUILD_ID, sourceRevision: APP_SOURCE_REVISION, releaseId: APP_RELEASE_ID },
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isToolResult(value: unknown): value is ToolResult {
  return isPlainObject(value) && typeof value.success === 'boolean';
}

/** Who knocks: the page door itself, or the agent relay, which keeps more shut. */
export type AgentDoorCaller = 'agentAccess' | 'agentRelay';

function blockOf(definition: ToolDefinition, caller: AgentDoorCaller): AgentAccessBlockedTool | null {
  const name = definition.function.name;
  const policy = getToolPolicy(name);
  if (!policy) return { name, category: 'no-schema', reason: 'It has no policy entry, so it cannot run.' };
  const block = caller === 'agentRelay' ? getAgentRelayBlock(name, policy) : getAgentAccessBlock(name, policy);
  return block ? { name, ...block } : null;
}

/** What this build offers through the door, and what it keeps shut and why. */
export function describeAgentAccessSurface(
  caller: AgentDoorCaller = 'agentAccess',
): { tools: ToolDefinition[]; blocked: AgentAccessBlockedTool[] } {
  const tools: ToolDefinition[] = [];
  const blocked: AgentAccessBlockedTool[] = [];
  for (const definition of AI_TOOLS) {
    const block = blockOf(definition, caller);
    if (block) blocked.push(block);
    else tools.push(definition);
  }
  return { tools, blocked };
}

function summarize(definition: ToolDefinition, withSchema: boolean): AgentAccessToolSummary {
  const policy = getToolPolicy(definition.function.name);
  return {
    name: definition.function.name,
    description: definition.function.description,
    readOnly: policy?.readOnly === true,
    riskLevel: policy?.riskLevel ?? 'high',
    ...(withSchema ? { parameters: definition.function.parameters } : {}),
  };
}

function findDefinition(name: string): ToolDefinition | undefined {
  return AI_TOOLS.find((tool) => tool.function.name === name);
}

function similarToolNames(name: string, caller: AgentDoorCaller): string[] {
  const wanted = name.toLowerCase();
  if (wanted.length < 3) return [];
  return describeAgentAccessSurface(caller).tools
    .map((tool) => tool.function.name)
    .filter((candidate) => candidate.toLowerCase().includes(wanted) || wanted.includes(candidate.toLowerCase()))
    .slice(0, 5);
}

function unknownToolError(name: string, caller: AgentDoorCaller): string {
  const similar = similarToolNames(name, caller);
  return `Unknown tool: ${name}.${similar.length > 0 ? ` Similar: ${similar.join(', ')}.` : ''} list() names every tool of this version.`;
}

/** Argument names the tool's schema does not know: they would be ignored without a word. */
function unknownArgumentWarnings(definition: ToolDefinition | undefined, args: Record<string, unknown>): string[] {
  if (!definition) return [];
  const known = definition.function.parameters.properties;
  const unknown = Object.keys(args).filter((key) => !(key in known));
  if (unknown.length === 0) return [];
  const names = unknown.map((key) => `"${key}"`).join(', ');
  return [`${definition.function.name} does not know the argument${unknown.length > 1 ? 's' : ''} ${names}; schema("${definition.function.name}") lists the accepted ones.`];
}

async function list(options?: { schemas?: boolean }, caller: AgentDoorCaller = 'agentAccess'): Promise<AgentAccessResult> {
  if (!isAgentAccessEnabled()) return { success: false, error: SWITCHED_OFF };
  const surface = describeAgentAccessSurface(caller);
  return {
    success: true,
    data: {
      ...versionInfo(),
      tools: surface.tools.map((definition) => summarize(definition, options?.schemas === true)),
      blocked: surface.blocked,
    },
  };
}

async function schema(name: string, caller: AgentDoorCaller = 'agentAccess'): Promise<AgentAccessResult> {
  if (!isAgentAccessEnabled()) return { success: false, error: SWITCHED_OFF };
  if (typeof name !== 'string' || !name.trim()) return { success: false, error: 'schema(name) needs a tool name.' };
  const toolName = normalizeToolName(name);
  const definition = findDefinition(toolName);
  if (!definition) return { success: false, error: unknownToolError(toolName, caller) };
  const block = blockOf(definition, caller);
  if (block) return { success: false, error: `Tool "${toolName}" is closed for ${caller === 'agentRelay' ? 'the agent relay' : 'agent access'}. ${block.reason}`, data: block };
  return { success: true, data: { ...versionInfo(), ...summarize(definition, true) } };
}

async function call(
  name: string,
  args: Record<string, unknown> = {},
  options?: AgentAccessCallOptions,
  caller: AgentDoorCaller = 'agentAccess',
): Promise<AgentAccessResult> {
  if (!isAgentAccessEnabled()) return { success: false, error: SWITCHED_OFF };
  if (typeof name !== 'string' || !name.trim()) return { success: false, error: 'call(name, args) needs a tool name.' };
  if (!isPlainObject(args)) return { success: false, error: 'call(name, args) needs args as a plain object, for example {}.' };
  const toolName = normalizeToolName(name);
  const definition = findDefinition(toolName);
  const warnings = unknownArgumentWarnings(definition, args);
  noteAgentAccessCall(toolName);
  try {
    // Unknown and closed tools go through as well: the policy gate refuses them and the audit records the attempt.
    const result: unknown = await withinTimeLimit(executeAITool(toolName, args, caller), toolName, callTimeoutMs(options));
    if (!isToolResult(result)) {
      return { success: false, error: `Tool "${toolName}" returned no result.`, ...(warnings.length > 0 ? { warnings } : {}) };
    }
    if (!result.success && !definition && getToolPolicy(toolName) === undefined) {
      return { success: false, error: unknownToolError(toolName, caller) };
    }
    return warnings.length > 0 ? { ...result, warnings } : result;
  } catch (error) {
    log.warn(`Agent access call failed: ${toolName}`, error);
    return { success: false, error: error instanceof Error ? error.message : String(error), ...(warnings.length > 0 ? { warnings } : {}) };
  }
}

async function info(caller: AgentDoorCaller = 'agentAccess'): Promise<AgentAccessResult> {
  if (!isAgentAccessEnabled()) return { success: false, error: SWITCHED_OFF };
  const surface = describeAgentAccessSurface(caller);
  return { success: true, data: { ...versionInfo(), toolCount: surface.tools.length, blockedCount: surface.blocked.length } };
}

export const agentAccessApi: AgentAccessApi = Object.freeze({
  apiVersion: AGENT_ACCESS_API_VERSION,
  appVersion: APP_VERSION,
  info: () => info(),
  list: (options?: { schemas?: boolean }) => list(options),
  schema: (name: string) => schema(name),
  call: (name: string, args?: Record<string, unknown>, options?: AgentAccessCallOptions) => call(name, args, options),
  captureFrame: (args: Record<string, unknown> = {}, options?: AgentAccessCallOptions) => call('captureFrame', args, options),
  getFramesAtTimes: (args: Record<string, unknown>, options?: AgentAccessCallOptions) => call('getFramesAtTimes', args, options),
});

/** The same door for the agent relay: stricter block list, caller `agentRelay` in policy and audit. */
export const agentRelayDoor = Object.freeze({
  info: () => info('agentRelay'),
  list: (options?: { schemas?: boolean }) => list(options, 'agentRelay'),
  schema: (name: string) => schema(name, 'agentRelay'),
  call: (name: string, args?: Record<string, unknown>, options?: AgentAccessCallOptions) => call(name, args, options, 'agentRelay'),
});

type AgentAccessHost = typeof globalThis & { masterselects?: { agent?: AgentAccessApi } };

function install(host: AgentAccessHost): void {
  const namespace = host.masterselects ?? {};
  Object.defineProperty(namespace, 'agent', { configurable: true, enumerable: true, writable: false, value: agentAccessApi });
  host.masterselects = namespace;
}

function uninstall(host: AgentAccessHost): void {
  const namespace = host.masterselects;
  if (!namespace) return;
  delete namespace.agent;
  if (Object.keys(namespace).length === 0) delete host.masterselects;
}

let stopAgentAccess: (() => void) | null = null;

/** Keeps `window.masterselects.agent` present exactly while agent access is on. Called once at editor boot. */
export function startAgentAccess(host: AgentAccessHost = globalThis): () => void {
  stopAgentAccess?.();
  let installed = false;
  const sync = () => {
    const enabled = isAgentAccessEnabled();
    if (enabled === installed) return;
    installed = enabled;
    if (enabled) install(host);
    else uninstall(host);
    if (typeof host.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      host.dispatchEvent(new CustomEvent(AGENT_ACCESS_EVENT, { detail: { enabled } }));
    }
  };
  sync();
  const unsubscribe = subscribeAgentAccess(sync);
  stopAgentAccess = () => {
    unsubscribe();
    if (installed) uninstall(host);
    stopAgentAccess = null;
  };
  return stopAgentAccess;
}
