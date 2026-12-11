import {
  AI_TOOLS,
  executeAITool,
  type ToolDefinition,
  type ToolResult,
} from '../aiTools';
import { emitAgentActivity, safeToolActivityLabel } from './FlashBoardChatActivity';
import type {
  FlashBoardChatRequest,
  FlashBoardExecutedToolCall,
} from './FlashBoardChatTypes';
import {
  adaptDirectCodexToolArguments,
  DIRECT_CODEX_EDITOR_TOOL_OVERRIDES,
  DIRECT_CODEX_MEDIA_TOOL_DEFINITIONS,
} from './FlashBoardDirectCodexMediaTools';
import {
  createDirectCodexTurnToolPolicy,
} from './FlashBoardDirectCodexTurnPolicy';
import { useMediaStore } from '../../stores/mediaStore';
import { getToolPolicy } from '../aiTools/policy';
import { NodeGraphStreamParser, NODE_GRAPH_STREAM_PROTOCOL } from '../nodeGraph/nodeGraphStream';
import { FlashBoardNodeGraphStream, type NodeStreamFailure } from './FlashBoardNodeGraphStream';
import { NodeStreamFeedback, nodeStreamUserNotice, sceneStreamUserNotice } from './FlashBoardNodeStreamFeedback';
import { SceneStreamParser } from '../scenes/sceneStream';
import { SceneStreamExecutor } from '../scenes/sceneStreamExecutor';
import {
  DIRECT_EAGER_TOOLS, compactDirectToolEntry, directToolAccess, directToolDeniedResult, directToolSchemaEntry,
  isDirectChatTool, localDirectToolResult,
} from './FlashBoardDirectToolSurface';
import { directToolContentItems } from './FlashBoardDirectToolResultContent';
import { CodexStreamDiagnostics } from './CodexStreamDiagnostics';
import { yieldEditorPresentationFrame } from './yieldEditorPresentationFrame';
import {
  clearDirectCodexReloadSnapshot,
  readDirectCodexReloadSnapshot,
  saveDirectCodexReloadSnapshot,
} from './FlashBoardDirectCodexReloadResume';
import {
  directCodexToolFailure,
  runDirectCodexToolWithRecovery,
} from './FlashBoardDirectCodexToolRecovery';
import {
  readStoredDirectCodexThreadId,
  startOrResumeDirectCodexThread,
} from './FlashBoardDirectCodexThreadSession';
import { resolveDirectModelProfile } from './FlashBoardDirectModelProfile';
import {
  DIRECT_CODEX_OPEN_TIMEOUT_MS,
  directCodexUnavailableMessage,
  reportDirectCodexUnavailable,
} from './FlashBoardDirectCodexAvailability';
import { getActiveAgentRequestId, runAgentRequestWrites } from '../aiTools/agentTransaction';
import { Logger } from '../logger';
import { msg, t } from '../../i18n';
import { directModelUnavailableError, isDirectModelNotAvailableText, isDirectModelUnavailableError } from './FlashBoardDirectModelAvailability';

const log = Logger.create('DirectCodex');

export { createDirectCodexTurnToolGuard } from './FlashBoardDirectCodexTurnPolicy';
export { runDirectCodexToolWithRecovery } from './FlashBoardDirectCodexToolRecovery';
export {
  buildDirectCodexBaseInstructions,
  resetDirectCodexSession,
} from './FlashBoardDirectCodexThreadSession';


type RpcId = number | string;

interface RpcMessage {
  error?: { code?: unknown; message?: unknown };
  id?: RpcId;
  method?: string;
  params?: unknown;
  result?: unknown;
}

interface PendingRequest {
  reject(error: Error): void;
  resolve(value: unknown): void;
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function directCodexSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/direct-codex/ws`;
}

export async function prepareDirectCodexBrowserSession(signal?: AbortSignal): Promise<void> {
  const response = await fetch('/api/me', {
    cache: 'no-store',
    credentials: 'include',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) {
    throw new Error('Codex Direct could not prepare the MasterSelects session.');
  }

  const payload = record(await response.json());
  const session = record(payload.session);
  if (session.authenticated !== true && session.guest !== true) {
    throw new Error('Codex Direct requires an active MasterSelects session.');
  }
}

export function buildDirectCodexDynamicTools(
  tools: readonly ToolDefinition[] = [
    ...DIRECT_CODEX_EDITOR_TOOL_OVERRIDES,
    ...AI_TOOLS,
    ...DIRECT_CODEX_MEDIA_TOOL_DEFINITIONS,
  ],
  deferLoading = true,
): Array<Record<string, unknown>> {
  const seen = new Set<string>();
  const definitions = tools.flatMap((tool) => {
    const name = tool.function.name;
    // Dev-bridge, internal and app-control tools never reach the chat's surface.
    if (seen.has(name) || !isDirectChatTool(name)) return [];
    seen.add(name);
    // Without hosted tool search, a compact surface replaces deferred loading.
    if (!deferLoading) return compactDirectToolEntry(tool);
    return [{
      ...(deferLoading && !DIRECT_EAGER_TOOLS.has(name) ? { deferLoading: true } : {}),
      description: tool.function.description,
      inputSchema: tool.function.parameters,
      name,
      type: 'function',
    }];
  });
  if (!deferLoading) definitions.push(directToolSchemaEntry());
  return [{
    description: 'All MasterSelects browser-editor tools for the current Direct Codex session.',
    name: 'masterselects_editor',
    tools: definitions,
    type: 'namespace',
  }];
}

function directToolDefinitionsByName(): Map<string, ToolDefinition> {
  return new Map(
    [...AI_TOOLS, ...DIRECT_CODEX_MEDIA_TOOL_DEFINITIONS, ...DIRECT_CODEX_EDITOR_TOOL_OVERRIDES]
      .map((tool) => [tool.function.name, tool]),
  );
}

export function normalizeDirectCodexToolArguments(
  toolName: string,
  args: Record<string, unknown>,
  mediaFiles: readonly { id: string; name: string }[] = useMediaStore.getState().files,
): Record<string, unknown> {
  const adapted = adaptDirectCodexToolArguments(toolName, args);
  if (toolName !== 'getMediaPreviewFrames' && toolName !== 'startMediaTranscription') {
    return adapted;
  }
  const requestedMediaId = typeof adapted.mediaFileId === 'string'
    ? adapted.mediaFileId.trim()
    : typeof adapted.mediaItemId === 'string'
      ? adapted.mediaItemId.trim()
      : '';
  if (!requestedMediaId) return adapted;
  const mediaFile = mediaFiles.find(candidate => (
    candidate.id === requestedMediaId || candidate.name === requestedMediaId
  ));
  if (!mediaFile) return adapted;
  const normalized = { ...adapted };
  delete normalized.mediaItemId;
  return { ...normalized, mediaFileId: mediaFile.id };
}

interface DirectNamedResultField {
  key: string;
  value: boolean | number | string;
}

function collectDirectNamedResultFields(
  value: unknown,
  fields: Map<string, DirectNamedResultField>,
): void {
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const entry of value) collectDirectNamedResultFields(entry, fields);
    return;
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === 'boolean' || typeof entry === 'number' || typeof entry === 'string') {
      fields.set(key.toLowerCase(), { key, value: entry });
    } else {
      collectDirectNamedResultFields(entry, fields);
    }
  }
}

function summarizeDirectToolCounts(toolNames: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const name of toolNames) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => `${name} ×${count}`).join(', ');
}

const GENERIC_RESULT_FIELDS: ReadonlySet<string> = new Set(['to', 'from', 'id', 'type', 'input', 'output', 'value', 'action', 'success']);
const promptMentionsWord = (text: string, word: string) => text.split(/[^a-z0-9_]+/).includes(word);
const reportsField = (text: string, word: string) => text.split('\n').some(line => line.trim().replace(/^[-*]\s*/, '').startsWith(`${word}:`));

export function buildDirectCodexVerifiedResponse(
  prompt: string,
  modelResponse: string,
  toolCalls: readonly FlashBoardExecutedToolCall[],
): string {
  if (toolCalls.length === 0) return modelResponse;
  if (toolCalls.some(call => !call.result.success)) return modelResponse;
  // Read-only results can contain many entities with repeated `id`/`value` fields.
  // Flattening them into a single verified field destroys the discovery answer.
  if (toolCalls.some(call => ['searchNodeCatalog', 'getNodeDefinitions', 'focusNodeGraph', 'getOperatorGraph'].includes(call.toolCall.name))
    && toolCalls.every(call => getToolPolicy(call.toolCall.name)?.readOnly === true)) {
    return modelResponse;
  }

  const availableFields = new Map<string, DirectNamedResultField>();
  for (const call of toolCalls) {
    if (call.result.success) collectDirectNamedResultFields(call.result.data, availableFields);
  }
  const promptLower = prompt.toLowerCase();
  const responseLower = modelResponse.toLowerCase();
  // Whole words only: graph edges carry `to`/`from` fields that prose like "nodes to make" must not select.
  // A field is only corrected when the model itself reported it as `field: value`; prose such as
  // "moody color grade" must never replace the whole answer with one result field.
  const requestedFields = [...availableFields.entries()]
    .filter(([lowerKey]) => !GENERIC_RESULT_FIELDS.has(lowerKey) && promptMentionsWord(promptLower, lowerKey)
      && reportsField(responseLower, lowerKey))
    .map(([lowerKey, field]) => ({
      ...field,
      position: promptLower.indexOf(lowerKey),
    }))
    .toSorted((left, right) => left.position - right.position);
  if (requestedFields.length > 0) {
    return requestedFields.map(({ key, value }) => `${key}: ${String(value)}`).join('\n');
  }

  const successfulNames = toolCalls
    .filter(call => call.result.success)
    .map(call => call.toolCall.name);
  const summary = successfulNames.length > 0 ? t('Executed and verified by tools: {tools}.', { tools: summarizeDirectToolCounts(successfulNames) }) : '';
  // Keep the model's answer: it carries caveats (failed jobs, unverified parts) that tool success alone hides.
  return [modelResponse.trim(), summary].filter(Boolean).join('\n\n');
}

/** Reference material goes out once per thread; resumed turns already carry it in history. */
const NODE_CATALOG_ON_DEMAND = 'Before authoring nodes, call searchNodeCatalog with list: true once for the full compact inventory, then getNodeDefinitions once with every ID you need.';
/** Scene streams are referenced compactly; the full format is one tool call away. */
const SCENE_STREAM_ON_DEMAND = {
  fence: 'ms-scene-v1',
  use: 'To build or rebuild a named part of the timeline (tracks, clips, stick figures, keys, effects, MIDI), stream a ```ms-scene-v1 block in your answer: each record runs while you write, and streaming the same scene name again replaces what it created. Call getStreamProtocol {"format":"ms-scene-v1"} once first for its records and allowed tools.',
};

export function directTurnInput(request: FlashBoardChatRequest, includeReference = true): Array<Record<string, unknown>> {
  const input: Array<Record<string, unknown>> = [{
    text: request.prompt,
    type: 'text',
  }];
  // The ~8k-token inventory is fetched on demand (searchNodeCatalog list), so
  // turns without node work do not carry it through every model call.
  if (includeReference) input.push({ type: 'text', text: JSON.stringify({ nodeCatalog: NODE_CATALOG_ON_DEMAND, nodeGraphStream: NODE_GRAPH_STREAM_PROTOCOL, sceneStream: SCENE_STREAM_ON_DEMAND }) });
  for (const reference of request.visualReferences ?? []) {
    input.push({ detail: 'auto', type: 'image', url: reference.dataUrl });
  }
  return input;
}

function rpcFailure(message: RpcMessage): Error {
  const error = record(message.error);
  const detail = typeof error.message === 'string' ? error.message : 'unknown app-server error';
  return new Error(`Codex Direct failed: ${detail}`);
}

async function runDirectCodexChat(
  request: FlashBoardChatRequest,
  resumeOnly: boolean,
): Promise<string | null> {
  request.signal?.throwIfAborted();
  request.onPhase?.('provider');

  await prepareDirectCodexBrowserSession(request.signal);

  const socket = new WebSocket(directCodexSocketUrl());
  const pending = new Map<RpcId, PendingRequest>();
  const toolDefinitions = directToolDefinitionsByName();
  const turnToolPolicy = createDirectCodexTurnToolPolicy();
  const handledToolCallIds = new Set<string>();
  const executedToolCalls: FlashBoardExecutedToolCall[] = [];
  const streamDiagnostics = new CodexStreamDiagnostics();
  let toolResponseQueue: Promise<unknown> = Promise.resolve();
  let nextRequestId = 1;
  const reloadSnapshot = request.resumeMessageId
    ? readDirectCodexReloadSnapshot(request.resumeMessageId)
    : null;
  const requestGroupId = reloadSnapshot?.requestGroupId ?? getActiveAgentRequestId() ?? undefined;
  const modelProfileId = request.directModelProfile;
  const modelProfile = resolveDirectModelProfile(modelProfileId);
  let threadId = reloadSnapshot?.threadId
    ?? readStoredDirectCodexThreadId(request.conversationRef, modelProfileId)
    ?? '';
  let turnId = resumeOnly ? reloadSnapshot?.turnId ?? '' : '';
  let finalText = '';
  let terminalError: Error | undefined;
  let providerTurnCompleted = false;
  let streamedText = '';
  let completionResolve: (() => void) | undefined;
  let completionReject: ((error: Error) => void) | undefined;
  const completion = new Promise<void>((resolve, reject) => {
    completionResolve = resolve;
    completionReject = reject;
  });
  void completion.catch(() => undefined);
  // A model the server account cannot use arrives as an RPC error, an 'error' notice and a failed turn;
  // all three become the same typed error with one readable sentence and one diagnostic.
  let modelUnavailable: Error | undefined;
  const providerError = (error: Error): Error => {
    if (!isDirectModelNotAvailableText(error.message)) return error;
    modelUnavailable ??= directModelUnavailableError(modelProfileId ?? 'codex', error.message);
    return modelUnavailable;
  };

  const fail = (error: Error) => {
    terminalError = error;
    nodeStream.stop();
    sceneStream.stop();
    for (const waiter of pending.values()) waiter.reject(error);
    pending.clear();
    completionReject?.(error);
  };
  const send = (message: RpcMessage) => {
    if (socket.readyState !== WebSocket.OPEN) {
      throw new Error('The Codex Direct connection is not open.');
    }
    socket.send(JSON.stringify(message));
  };
  const requestRpc = (method: string, params: unknown): Promise<unknown> => {
    const id = nextRequestId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { reject, resolve });
      send({ id, method, params });
    });
  };
  // Node and scene stream records run through the same audited tool boundary as tool calls.
  const runStreamTool = async (toolName: string, args: Record<string, unknown>, callId: string): Promise<ToolResult> => {
    const access = directToolAccess(toolName);
    if (!access.allowed) return directToolDeniedResult(toolName, access.reason);
    if (resumeOnly) return { success: false, error: 'Stream records are unavailable in a resumed turn.' };
    const { caller } = access;
    const safeLabel = safeToolActivityLabel(toolName);
    emitAgentActivity(request, { kind: 'operation', operationId: callId, phase: 'started', safeLabel, toolName });
    const guarded = turnToolPolicy.beforeTool(toolName, args);
    const result = guarded ?? await runDirectCodexToolWithRecovery(toolName,
      signal => executeAITool(toolName, args, caller, {
        auditProviderToolCallId: callId, executionMode: request.toolExecutionMode ?? (request.intent === 'plan' ? 'plan' : 'normal'), guidedReplay: false, legacyFeedback: 'off', signal,
        // Explicit request attribution: one Undo step for the request even while other requests run.
        ...(requestGroupId ? { agentRequestId: requestGroupId } : {}),
      }), request.signal);
    if (!guarded) turnToolPolicy.afterTool(toolName, args, result);
    const call = { modelContent: '', result, toolCall: { arguments: JSON.stringify(args), id: callId, name: toolName } };
    executedToolCalls.push(call); request.onExecutedToolCalls?.([call]);
    emitAgentActivity(request, { kind: 'operation', operationId: callId, phase: result.success ? 'completed' : 'failed', safeLabel, toolName });
    if (result.success && toolName !== 'focusNodeGraph') streamDiagnostics.operationCompleted();
    return result;
  };
  const nodeStream = new FlashBoardNodeGraphStream((toolName, args, sequence) => runStreamTool(toolName, args, `${turnId}:${sequence}`), request.signal);
  let sceneOperations = 0;
  // Scene bookkeeping (removing a replaced run, storing the scene document) is no tool call: it runs explicitly
  // as a transaction of this request and joins the request's Undo step.
  const sceneStream = new SceneStreamExecutor((toolName, args) => runStreamTool(toolName, args, `${turnId}:scene-stream:${++sceneOperations}`), request.signal,
    { runWrites: (label, action) => runAgentRequestWrites(`AI: ${label}`, requestGroupId, action) });
  const streamFeedback = new NodeStreamFeedback(nodeStream.failures);
  const sceneFeedback = new NodeStreamFeedback(sceneStream.failures, { label: 'Scene stream',
    hint: 'References to a failed step fail as well. Fix the records and stream the same scene name again (it replaces what the scene created), then tell the user about anything that remains incomplete.' });
  // Steps rejected before execution never reach the audited tool boundary; keep them in the turn's history.
  let skippedStreamSteps = 0;
  const recordSkippedStreamStep = (failure: NodeStreamFailure | undefined) => {
    if (!failure || failure.executed) return;
    const callId = `${turnId}:node-stream-skipped:${++skippedStreamSteps}`;
    const call = { modelContent: '', result: { success: false, error: failure.error },
      toolCall: { arguments: JSON.stringify(failure.args), id: callId, name: failure.tool } };
    executedToolCalls.push(call); request.onExecutedToolCalls?.([call]);
    emitAgentActivity(request, { kind: 'operation', operationId: callId, phase: 'failed', safeLabel: safeToolActivityLabel(failure.tool), toolName: failure.tool });
  };
  const nodeParser = new NodeGraphStreamParser(record => {
    toolResponseQueue = toolResponseQueue.then(() => nodeStream.accept(record)).then(recordSkippedStreamStep).catch(error => {
      fail(error instanceof Error ? error : new Error('Node stream failed.'));
      throw error;
    });
    void toolResponseQueue.catch(() => undefined);
  }, rejection => {
    const failure = { seq: rejection.seq ?? 0, ref: '', tool: rejection.tool ?? 'record',
      args: rejection.args ?? {}, error: `Record skipped: ${rejection.reason}`, executed: false };
    nodeStream.failures.push(failure);
    recordSkippedStreamStep(failure);
  });
  const sceneParser = new SceneStreamParser(record => {
    toolResponseQueue = toolResponseQueue.then(() => sceneStream.accept(record)).then(recordSkippedStreamStep).catch(error => {
      fail(error instanceof Error ? error : new Error('Scene stream failed.'));
      throw error;
    });
    void toolResponseQueue.catch(() => undefined);
  }, rejection => {
    const failure = { scene: '', seq: rejection.seq ?? 0, ref: '', tool: rejection.tool ?? 'record',
      args: rejection.args ?? {}, error: `Record skipped: ${rejection.reason}`, executed: false };
    sceneStream.failures.push(failure);
    recordSkippedStreamStep(failure);
  });
  const streamParsers = [nodeParser, sceneParser];
  const respondToTool = async (message: RpcMessage) => {
    const params = record(message.params);
    const callId = typeof params.callId === 'string' ? params.callId : '';
    const requestedThreadId = typeof params.threadId === 'string' ? params.threadId : '';
    const requestedTurnId = typeof params.turnId === 'string' ? params.turnId : '';
    const toolName = typeof params.tool === 'string' ? params.tool : '';
    if (message.id === undefined) return;
    if (!callId || !toolName) {
      const result = directCodexToolFailure(
        toolName || 'editorTool',
        new Error('Codex sent an incomplete tool request. Do not retry it.'),
      );
      send({
        id: message.id,
        result: { contentItems: directToolContentItems(result), success: false },
      });
      return;
    }
    if (requestedThreadId !== threadId || requestedTurnId !== turnId) {
      const result = directCodexToolFailure(
        toolName,
        new Error('This request belongs to an expired Direct turn. Do not retry it.'),
      );
      send({
        id: message.id,
        result: { contentItems: directToolContentItems(result), success: false },
      });
      return;
    }
    if (handledToolCallIds.has(callId)) {
      const result = directCodexToolFailure(
        toolName,
        new Error('This duplicate tool request was already handled. Do not retry it.'),
      );
      send({
        id: message.id,
        result: { contentItems: directToolContentItems(result), success: false },
      });
      return;
    }
    handledToolCallIds.add(callId);
    const localResult = localDirectToolResult(toolName, params.arguments, toolDefinitions);
    if (localResult) { send({ id: message.id, result: { contentItems: directToolContentItems(localResult), success: localResult.success } }); return; }
    const definition = toolDefinitions.get(toolName);
    const access = directToolAccess(toolName);
    if (!definition || !access.allowed) {
      const denied = definition && !access.allowed
        ? directToolDeniedResult(toolName, access.reason)
        : { success: false, error: `MasterSelects tool is unavailable: ${toolName}` };
      // Visible in the turn's history like any executed call, so the refusal is never silent.
      const call = { modelContent: '', result: denied, toolCall: { arguments: typeof params.arguments === 'string' ? params.arguments : JSON.stringify(params.arguments ?? {}), id: callId, name: toolName } };
      executedToolCalls.push(call); request.onExecutedToolCalls?.([call]);
      send({ id: message.id, result: { contentItems: directToolContentItems(denied), success: false } });
      return;
    }
    const { caller } = access;

    const safeLabel = safeToolActivityLabel(toolName);
    emitAgentActivity(request, {
      kind: 'operation',
      operationId: callId,
      phase: 'started',
      safeLabel,
      toolName,
    });
    let args: Record<string, unknown> = {};
    let result: ToolResult;
    try {
      const rawArgs = params.arguments;
      args = record(typeof rawArgs === 'string' ? JSON.parse(rawArgs) : rawArgs);
      let executionArgs = normalizeDirectCodexToolArguments(toolName, args);
      if (
        toolName === 'startMediaGeneration'
        && request.conversationRef
        && typeof executionArgs.requestJson === 'string'
      ) {
        executionArgs = {
          ...executionArgs,
          requestJson: JSON.stringify({
            ...record(JSON.parse(executionArgs.requestJson)),
            originConversationRef: request.conversationRef,
          }),
        };
      }
      const guardedResult = turnToolPolicy.beforeTool(toolName, args);
      result = guardedResult ?? await runDirectCodexToolWithRecovery(
        toolName,
        signal => executeAITool(toolName, executionArgs, caller, {
          auditProviderToolCallId: callId,
          onBatchAction: async ({ index, total, tool, success }) => {
            emitAgentActivity(request, { kind: 'progress',
              label: success
                ? t('{label} completed', { label: safeToolActivityLabel(tool) })
                : t('{label} failed', { label: safeToolActivityLabel(tool) }),
              current: index, total });
            await yieldEditorPresentationFrame();
          },
          executionMode: 'normal',
          guidedReplay: false,
          ...(requestGroupId ? { agentRequestId: requestGroupId } : {}),
          signal,
        }),
        request.signal,
      );
      if (guardedResult === undefined) {
        turnToolPolicy.afterTool(toolName, args, result);
      }
    } catch (error) {
      result = directCodexToolFailure(toolName, error);
    }
    const executedToolCall: FlashBoardExecutedToolCall = {
      modelContent: '',
      result,
      toolCall: { arguments: JSON.stringify(args), id: callId, name: toolName },
    };
    executedToolCalls.push(executedToolCall);
    request.onExecutedToolCalls?.([executedToolCall]);
    emitAgentActivity(request, {
      kind: 'operation',
      operationId: callId,
      phase: result.success ? 'completed' : 'failed',
      safeLabel,
      toolName,
    });
    await yieldEditorPresentationFrame();
    send({
      id: message.id,
      result: {
        contentItems: [...directToolContentItems(result), ...streamFeedback.takeModelContentItems(), ...sceneFeedback.takeModelContentItems()],
        success: result.success,
      },
    });
  };

  socket.addEventListener('message', (event) => {
    try {
      if (typeof event.data !== 'string') {
        throw new Error('Codex Direct returned an invalid protocol message.');
      }
      const message = JSON.parse(event.data) as RpcMessage;
      if (message.method === 'item/tool/call' && message.id !== undefined) {
        toolResponseQueue = toolResponseQueue
          .then(() => respondToTool(message))
          .catch(error => fail(error instanceof Error ? error : new Error('Codex Direct tool response failed.')));
        return;
      }
      if (message.method !== undefined && message.id !== undefined) {
        send({
          error: { code: -32_000, message: 'Unsupported Codex Direct server request.' },
          id: message.id,
        });
        fail(new Error(`Codex Direct requested unsupported authority: ${message.method}.`));
        return;
      }
      if (message.id !== undefined) {
        const waiter = pending.get(message.id);
        if (!waiter) return;
        pending.delete(message.id);
        if (message.error !== undefined) waiter.reject(providerError(rpcFailure(message)));
        else waiter.resolve(message.result);
        return;
      }

      const params = record(message.params);
      if (message.method === 'item/agentMessage/delta') {
        if (params.threadId !== threadId || params.turnId !== turnId) return;
        const delta = typeof params.delta === 'string' ? params.delta : '';
        if (delta) {
          streamedText += delta;
          streamDiagnostics.delta(delta);
          request.onTextDelta?.(delta);
          if (!resumeOnly) for (const parser of streamParsers) parser.push(delta);
        }
      } else if (message.method === 'item/completed') {
        if (params.threadId !== threadId || params.turnId !== turnId) return;
        const item = record(params.item);
        if (item.type === 'agentMessage' && typeof item.text === 'string') finalText = item.text;
        if (item.type === 'agentMessage' && !resumeOnly && params.turnId === turnId) for (const parser of streamParsers) parser.push('\n');
      } else if (message.method === 'turn/completed') {
        const turn = record(params.turn);
        if (turn.id !== turnId) return;
        streamDiagnostics.providerCompleted();
        providerTurnCompleted = turn.status === 'completed';
        if (turn.status === 'completed') completionResolve?.();
        else {
          const turnError = record(turn.error);
          const detail = typeof turnError.message === 'string' ? turnError.message : '';
          const error = providerError(new Error(detail || `Codex Direct ended with status ${String(turn.status)}.`));
          if (error === modelUnavailable) fail(error);
          else completionReject?.(new Error(`Codex Direct ended with status ${String(turn.status)}.`));
        }
      } else if (message.method === 'error') {
        const error = record(params.error);
        if (params.willRetry === true) return;
        fail(providerError(new Error(
          typeof error.message === 'string' ? error.message : msg('Codex Direct failed.'),
        )));
      }
    } catch (error) {
      fail(error instanceof Error ? error : new Error(msg('Codex Direct failed.')));
    }
  });
  let socketOpened = false;
  let reportedUnavailable = false;
  const failUnavailable = (event: string) => {
    if (reportedUnavailable || request.signal?.aborted) return;
    reportedUnavailable = true;
    log.warn(`Direct socket ${event} before the turn could run; the assistant service is unreachable.`);
    reportDirectCodexUnavailable(event);
    fail(new Error(directCodexUnavailableMessage()));
  };
  socket.addEventListener('open', () => { socketOpened = true; }, { once: true });
  socket.addEventListener('error', () => {
    if (!socketOpened) failUnavailable('error');
    else fail(new Error(msg('Codex Direct disconnected before completion.')));
  });
  socket.addEventListener('close', () => {
    // A refused upgrade can arrive as a bare close without 'open' (or after 'error').
    if (!socketOpened) {
      failUnavailable('closed');
      return;
    }
    if (streamParsers.some(parser => parser.active) && !providerTurnCompleted) fail(new Error(msg('Codex disconnected during the node stream. Completed steps remain undoable.')));
    if (!finalText && !streamedText) fail(new Error(msg('Codex Direct disconnected before completion.')));
  });

  const opened = new Promise<void>((resolve, reject) => {
    // An upgrade that nobody answers keeps the socket CONNECTING forever; the chat must not think for minutes.
    const openTimer = setTimeout(() => {
      if (socket.readyState !== WebSocket.CONNECTING) return;
      failUnavailable(`did not open within ${DIRECT_CODEX_OPEN_TIMEOUT_MS / 1000} s`);
      reject(new Error(directCodexUnavailableMessage()));
      socket.close();
    }, DIRECT_CODEX_OPEN_TIMEOUT_MS);
    for (const type of ['open', 'close'] as const) socket.addEventListener(type, () => clearTimeout(openTimer), { once: true });
    socket.addEventListener('open', () => resolve(), { once: true });
    socket.addEventListener('error', () => reject(new Error(directCodexUnavailableMessage())), { once: true });
    socket.addEventListener('close', () => reject(new Error(directCodexUnavailableMessage())), { once: true });
  });
  const abort = () => {
    if (threadId && turnId && socket.readyState === WebSocket.OPEN) {
      try {
        send({ id: nextRequestId++, method: 'turn/interrupt', params: { threadId, turnId } });
      } catch {
        // Closing the isolated channel is the final cancellation boundary.
      }
    }
    socket.close();
    fail(new DOMException('Codex Direct was cancelled.', 'AbortError'));
  };
  if (request.signal?.aborted) abort();
  else request.signal?.addEventListener('abort', abort, { once: true });

  try {
    await opened;
    await requestRpc('initialize', {
      capabilities: { experimentalApi: true, requestAttestation: false },
      clientInfo: { name: 'masterselects_direct', title: 'MasterSelects Codex Direct', version: '1' },
    });
    send({ method: 'initialized', params: {} });
    const session = await startOrResumeDirectCodexThread(
      requestRpc,
      buildDirectCodexDynamicTools(undefined, modelProfile.deferToolLoading),
      request.conversationRef,
      modelProfileId,
    );
    threadId = session.threadId;
    turnId = session.activeTurnId ?? '';
    if (!turnId && resumeOnly) {
      if (!session.completedText) return null;
      if (request.resumeMessageId) clearDirectCodexReloadSnapshot(request.resumeMessageId);
      return session.completedText;
    }
    if (!turnId) {
      const startedTurn = record(await requestRpc('turn/start', {
        approvalPolicy: 'never',
        effort: modelProfile.effort,
        input: directTurnInput(request, session.newThread === true),
        model: modelProfile.model,
        sandboxPolicy: { networkAccess: false, type: 'readOnly' },
        ...(modelProfile.serviceTier ? { serviceTier: modelProfile.serviceTier } : {}),
        threadId,
      }));
      turnId = String(record(startedTurn.turn).id ?? '');
      if (!turnId) throw new Error('Codex Direct did not create a turn.');
    }
    if (request.resumeMessageId) {
      saveDirectCodexReloadSnapshot({
        assistantMessageId: request.resumeMessageId,
        conversationRef: request.conversationRef?.trim() || 'default',
        ...(modelProfileId ? { modelProfile: modelProfileId } : {}),
        prompt: request.prompt,
        // The Undo group of the request, so a resume after a reload keeps one Undo step.
        ...(requestGroupId ? { requestGroupId } : {}),
        threadId,
        turnId,
      });
    }
    await completion;
    if (!resumeOnly) for (const parser of streamParsers) parser.finish();
    await toolResponseQueue;
    if (terminalError) throw terminalError;
    sceneStream.finish();
    const response = finalText.trim() || streamedText.trim();
    if (!response) throw new Error(msg('Codex Direct returned no final message.'));
    if (request.resumeMessageId) clearDirectCodexReloadSnapshot(request.resumeMessageId);
    // The chat collapses stream blocks for display, so the model's own final answer is shown.
    const answer = buildDirectCodexVerifiedResponse(request.prompt, response, executedToolCalls);
    const notices = [nodeStreamUserNotice(nodeStream.failures, streamFeedback, executedToolCalls),
      sceneStreamUserNotice(sceneStream.failures, sceneFeedback)].filter(Boolean);
    return notices.length ? `${answer}\n\n${notices.join('\n\n')}` : answer;
  } catch (error) {
    // A model the account cannot use never resumes: no "Reconnecting" for it after a reload.
    if (isDirectModelUnavailableError(error) && request.resumeMessageId) clearDirectCodexReloadSnapshot(request.resumeMessageId);
    throw error;
  } finally {
    nodeStream.stop();
    sceneStream.stop();
    if (streamParsers.some(parser => parser.active)) {
      const timing = streamDiagnostics.finish(turnId);
      emitAgentActivity(request, { kind: 'progress',
        label: nodeStreamTimingLabel(timing, terminalError) });
    }
    request.signal?.removeEventListener('abort', abort);
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
      socket.close();
    }
  }
}

/** The work-log line with the node-stream timing of a turn. */
function nodeStreamTimingLabel(
  timing: { deltas: number; operationsBeforeCompletion: number; firstOperationMs?: number | null; providerCompletedMs?: number | null },
  terminalError: Error | null | undefined,
): string {
  const params = {
    deltas: timing.deltas,
    steps: timing.operationsBeforeCompletion,
    first: timing.firstOperationMs ?? '–',
    end: timing.providerCompletedMs ?? '–',
  };
  return terminalError
    ? t('Node stream: {deltas} text deltas; {steps} steps while answering. First change: {first} ms; end of answer: {end} ms. Interrupted: {error}', { ...params, error: terminalError.message })
    : t('Node stream: {deltas} text deltas; {steps} steps while answering. First change: {first} ms; end of answer: {end} ms.', params);
}

export async function sendDirectCodexChat(request: FlashBoardChatRequest): Promise<string> {
  const response = await runDirectCodexChat(request, false);
  if (response === null) throw new Error(msg('Codex Direct returned no final message.'));
  return response;
}

export async function resumeDirectCodexChat(input: {
  assistantMessageId: string;
  request: FlashBoardChatRequest;
}): Promise<string | null> {
  const snapshot = readDirectCodexReloadSnapshot(input.assistantMessageId);
  if (!snapshot) return null;
  return runDirectCodexChat({
    ...input.request,
    agentPath: 'direct-codex',
    conversationRef: snapshot.conversationRef === 'default'
      ? undefined
      : snapshot.conversationRef,
    ...(snapshot.modelProfile ? { directModelProfile: snapshot.modelProfile } : {}),
    prompt: snapshot.prompt,
    resumeMessageId: snapshot.assistantMessageId,
  }, true);
}
