// What the in-page agent door (`window.masterselects.agent`, caller `agentAccess`) may run.
//
// The door follows the dev bridge surface, minus everything that spends money, reaches the account,
// billing or sharing, sends data to another service or drives the app's own controls. Files by
// path are read only through the Native Helper, which limits them to its allowed folders. A tool that is sensitive, touches local files or is closed to the chat stays shut until
// it is reviewed and named in OPENED_SPECIAL_TOOLS, so a new diagnostic never opens by accident.
import { AI_TOOLS } from '../definitions';
import { getAgentRelayGrants, type AgentRelayGrant } from './agentRelayGrants';
import type { ToolPolicyEntry } from './types';

export type AgentAccessBlockCategory =
  | 'paid-service'
  | 'external-request'
  | 'app-control'
  | 'development'
  | 'hosted-assistant'
  | 'no-schema'
  | 'relay-local-files'
  | 'relay-local-projects'
  | 'relay-diagnostic-logs';

export interface AgentAccessBlock {
  category: AgentAccessBlockCategory;
  reason: string;
}

const paid = (reason: string): AgentAccessBlock => ({ category: 'paid-service', reason });
const external = (reason: string): AgentAccessBlock => ({ category: 'external-request', reason });
const appControl = (reason: string): AgentAccessBlock => ({ category: 'app-control', reason });

const BLOCKED_TOOLS: ReadonlyMap<string, AgentAccessBlock> = new Map([
  ['sendAINodePrompt', paid('It sends the prompt and the node graph to a hosted AI provider and spends credits.')],
  ['startClipTranscription', paid('It sends the clip audio to hosted transcription and spends credits.')],
  ['startMediaTranscription', paid('It sends the media audio to hosted transcription and spends credits.')],
  ['searchVideos', external('It sends the search to YouTube with the stored API key or through the Native Helper.')],
  ['searchYouTube', external('It sends the search to YouTube with the stored API key or through the Native Helper.')],
  ['listVideoFormats', external('It makes the Native Helper contact the video site.')],
  ['downloadAndImportVideo', external('It downloads a file from the internet through the Native Helper.')],
  ['clickAppControl', appControl('It clicks any control of the app, including account, purchase, sharing and this switch.')],
  ['fillAppControl', appControl('It types into any field of the app, including account and key fields.')],
  ['profileAppInteraction', appControl('It drives any control of the app, including account, purchase and sharing.')],
  ['probeSameOriginRequest', appControl('It calls the account and billing API with the signed-in session.')],
  ['captureAppScreenshot', appControl('It pictures the whole app with account details and open dialogs. Use captureFrame for the preview.')],
]);

/**
 * Reviewed tools outside the plain editing surface that the door opens on purpose: read-only
 * diagnostics the in-app chat can read as well, bounded preview dumps, the project tools, which
 * only reach folders the user granted in the browser's folder picker, and the local file tools,
 * which agent access runs only through the Native Helper (decision 2026-12-09, Roman).
 */
const OPENED_SPECIAL_TOOLS: ReadonlySet<string> = new Set([
  'getStats', 'getStatsHistory', 'getLogs', 'getRuntimeDiagnostics', 'clearRuntimeDiagnostics',
  'getPlaybackTrace', 'samplePlaybackFramePacing', 'purgePlaybackPath', 'monitorManualPause',
  'getCaptureState', 'getAudioDiagnostics', 'getNodeWorkspaceDebugState',
  'captureStrandMap', 'sampleFlockParticles',
  'listWorkspaceRoots', 'grantWorkspaceRoot', 'createLocalProject', 'openLocalProject', 'saveProject', 'saveLocalProjectAs',
  'listLocalFiles', 'importLocalFiles',
]);

const DESCRIBED_TOOL_NAMES: ReadonlySet<string> = new Set(AI_TOOLS.map((tool) => tool.function.name));

function isSpecial(policy: ToolPolicyEntry): boolean {
  return policy.sensitiveDataAccess || policy.localFileAccess || !policy.allowedCallers.includes('chat');
}

/** Why the door keeps a tool shut, or null when it may run. */
export function getAgentAccessBlock(name: string, policy: ToolPolicyEntry): AgentAccessBlock | null {
  const named = BLOCKED_TOOLS.get(name);
  if (named) return named;
  if (!policy.allowedCallers.includes('devBridge')) {
    return { category: 'hosted-assistant', reason: 'It belongs to the hosted assistant and runs only inside its own request.' };
  }
  if (!DESCRIBED_TOOL_NAMES.has(name)) {
    return { category: 'no-schema', reason: 'It has no published schema, so agent access cannot describe it.' };
  }
  if (isSpecial(policy) && !OPENED_SPECIAL_TOOLS.has(name)) {
    return { category: 'development', reason: 'It is a development test harness or diagnostic that agent access does not open.' };
  }
  return null;
}

export function checkAgentAccessTool(name: string, policy: ToolPolicyEntry): { allowed: boolean; reason?: string } {
  const block = getAgentAccessBlock(name, policy);
  return block
    ? { allowed: false, reason: `Tool "${name}" is closed for agent access. ${block.reason}` }
    : { allowed: true };
}

/**
 * The relay (caller `agentRelay`) reaches the tab from the internet with a key that can leak. On top of
 * the door's list it keeps shut what reads this computer or its logs, unless the person ticked the
 * matching box when connecting: files by path through the Native Helper, project folders, logs. A
 * leaked key alone never reads a local file.
 */
const RELAY_GRANTED_TOOLS: ReadonlyMap<string, AgentRelayGrant> = new Map([
  ['listLocalFiles', 'localFiles'],
  ['importLocalFiles', 'localFiles'],
  ['listWorkspaceRoots', 'localProjects'],
  ['grantWorkspaceRoot', 'localProjects'],
  ['createLocalProject', 'localProjects'],
  ['openLocalProject', 'localProjects'],
  ['saveLocalProjectAs', 'localProjects'],
  ['getLogs', 'diagnosticLogs'],
  ['getRuntimeDiagnostics', 'diagnosticLogs'],
  ['clearRuntimeDiagnostics', 'diagnosticLogs'],
]);

const RELAY_BLOCKS: Record<AgentRelayGrant, AgentAccessBlock> = {
  localFiles: {
    category: 'relay-local-files',
    reason: 'Over the relay it stays shut: it reads files of this computer by path. The person can allow it when connecting the agent.',
  },
  localProjects: {
    category: 'relay-local-projects',
    reason: 'Over the relay it stays shut: it reaches project folders on this computer. The person can allow it when connecting the agent.',
  },
  diagnosticLogs: {
    category: 'relay-diagnostic-logs',
    reason: 'Over the relay it stays shut: logs can name files and projects of this computer. The person can allow it when connecting the agent.',
  },
};

export function getAgentRelayToolGrant(name: string): AgentRelayGrant | null {
  return RELAY_GRANTED_TOOLS.get(name) ?? null;
}

/** Why the relay keeps a tool shut, or null when it may run with the grants of the current connection. */
export function getAgentRelayBlock(
  name: string,
  policy: ToolPolicyEntry,
  grants: ReadonlySet<AgentRelayGrant> = getAgentRelayGrants(),
): AgentAccessBlock | null {
  const doorBlock = getAgentAccessBlock(name, policy);
  if (doorBlock) return doorBlock;
  const grant = RELAY_GRANTED_TOOLS.get(name);
  return grant && !grants.has(grant) ? RELAY_BLOCKS[grant] : null;
}

export function checkAgentRelayTool(name: string, policy: ToolPolicyEntry): { allowed: boolean; reason?: string } {
  const block = getAgentRelayBlock(name, policy);
  return block
    ? { allowed: false, reason: `Tool "${name}" is closed for the agent relay. ${block.reason}` }
    : { allowed: true };
}
