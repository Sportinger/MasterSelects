import { getEditorRepositorySession, beginEditorTransaction, commitEditorTransaction, cancelEditorTransaction,
  ownsEditorTransaction, runEditorTransaction } from '../project/repository/transaction/editorMutationRuntime';
import type { TransactionToken } from '../project/repository/transaction/ProjectTransactionCoordinator';
import { agentRequestRevisionSource } from '../project/repository/transaction/historyNavigationPlan';
import {
  cancelHistoryBatch,
  endBatch,
  startBatch,
  useHistoryStore,
} from '../../stores/historyStore';
import { getTimelineRevision } from '../../stores/timeline/revisionMiddleware';
import { Logger } from '../logger';
import type { CallerContext } from './policy/types';
import {
  completeAIToolAudit,
  type AIToolAuditResult,
  type AIToolAuditStatus,
} from './audit';
import {
  MODIFYING_TOOLS,
  type AIToolCallExecutionResult,
  type ToolResult,
} from './types';

const log = Logger.create('AgentTransaction');

export interface AgentTransaction {
  transactionId: string;
  label: string;
  stateRevisionBefore: number;
  alreadyBatching: boolean;
  historyBatchId: number | null;
  abortNoop: boolean;
  repositoryToken?: TransactionToken;
}

export interface AgentTransactionCommitResult {
  stateRevisionAfter: number;
}

export interface GroupedPartialFailureInfo {
  occurred: true;
  rolledBack: boolean;
  rollbackDeferred: boolean;
  transactionOwnershipLost: boolean;
  failedModifyingTools: Array<{
    id?: string;
    tool: string;
    error?: string;
  }>;
}

export interface AgentToolAuditCompletion {
  callId: string;
  tool: string;
  result?: ToolResult;
  error?: unknown;
  explicitStatus?: Exclude<AIToolAuditStatus, 'running'>;
}

let transactionCounter = 0;
const openTransactionIds = new Set<string>();
/** Requests running right now (id -> nesting depth). Several can overlap: boards, chats and agents share one tab. */
const activeAgentRequests = new Map<string, number>();
let warnedOverlap = false;

/**
 * Runs one assistant request (all its provider rounds and tool calls). Agent transactions committed while it
 * runs are tagged with the request, and Undo/Redo treat its consecutive revisions as one step
 * (historyNavigationPlan). A nested scope of the same request joins it. Without a project repository the
 * legacy history keeps one step per changing tool call.
 *
 * There is no async context in the browser, so a transaction that does not name its request is attributed
 * only while exactly one request runs. While requests overlap such transactions stay plain 'agent' revisions
 * (separate Undo steps) instead of joining the wrong request; a caller that knows its request passes
 * `requestId` (AIToolExecutionOptions.agentRequestId).
 */
export async function runAgentRequestScope<T>(requestId: string, action: () => Promise<T>): Promise<T> {
  activeAgentRequests.set(requestId, (activeAgentRequests.get(requestId) ?? 0) + 1);
  try { return await action(); } finally {
    const depth = (activeAgentRequests.get(requestId) ?? 1) - 1;
    if (depth > 0) activeAgentRequests.set(requestId, depth); else activeAgentRequests.delete(requestId);
    if (activeAgentRequests.size <= 1) warnedOverlap = false;
  }
}
export const isAgentRequestRunning = (requestId: string): boolean => activeAgentRequests.has(requestId);
/** The one running request, or null when none or several overlap. */
export function getActiveAgentRequestId(): string | null {
  return activeAgentRequests.size === 1 ? activeAgentRequests.keys().next().value ?? null : null;
}

export interface AgentTransactionRequestOptions {
  /** The request this transaction belongs to (explicit attribution, wins over the running scope). */
  requestId?: string | null;
  /** Who executes the tool. Direct bridge, console and agent-access calls are never part of a chat request. */
  callerContext?: CallerContext;
}
const REQUEST_LESS_CALLERS: ReadonlySet<CallerContext> = new Set(['devBridge', 'console', 'agentAccess', 'agentRelay']);
export function resolveAgentRequestId(options: AgentTransactionRequestOptions = {}): string | null {
  if (options.requestId) return options.requestId;
  if (options.callerContext && REQUEST_LESS_CALLERS.has(options.callerContext)) return null;
  const active = getActiveAgentRequestId();
  if (!active && activeAgentRequests.size > 1 && !warnedOverlap) {
    warnedOverlap = true;
    log.warn('Assistant requests overlap: their tool calls stay separate Undo steps', { requests: [...activeAgentRequests.keys()] });
  }
  return active;
}

export function beginAgentTransaction(label: string, requestOptions: AgentTransactionRequestOptions = {}): AgentTransaction {
  const transactionId = `agent-tx-${++transactionCounter}`;
  if (getEditorRepositorySession()) {
    const requestId = resolveAgentRequestId(requestOptions);
    const repositoryToken = beginEditorTransaction(label, requestId ? agentRequestRevisionSource(requestId) : 'agent');
    openTransactionIds.add(transactionId);
    return { transactionId, label, stateRevisionBefore: getTimelineRevision(), alreadyBatching: false,
      historyBatchId: transactionCounter, abortNoop: false, repositoryToken };
  }
  const batchStart = startBatch(label);
  const alreadyBatching = !batchStart.opened;

  openTransactionIds.add(transactionId);
  return {
    transactionId,
    label,
    stateRevisionBefore: getTimelineRevision(),
    alreadyBatching,
    historyBatchId: batchStart.batchId,
    abortNoop: alreadyBatching,
  };
}

function hasHistoryBatchOwnership(transaction: AgentTransaction): boolean {
  if (transaction.repositoryToken) return ownsEditorTransaction(transaction.repositoryToken);
  const currentBatchId = useHistoryStore.getState().batchId;
  if (currentBatchId === transaction.historyBatchId) {
    return true;
  }

  log.warn('transaction ownership lost', {
    transactionId: transaction.transactionId,
    expectedBatchId: transaction.historyBatchId,
    currentBatchId,
  });
  return false;
}

export function hasAgentTransactionOwnership(transaction: AgentTransaction): boolean {
  if (transaction.repositoryToken) return ownsEditorTransaction(transaction.repositoryToken);
  return useHistoryStore.getState().batchId === transaction.historyBatchId;
}

export function commitAgentTransaction(
  transaction: AgentTransaction,
): AgentTransactionCommitResult {
  try {
    if (transaction.repositoryToken) { if (ownsEditorTransaction(transaction.repositoryToken)) commitEditorTransaction(transaction.repositoryToken); return {stateRevisionAfter:getTimelineRevision()}; }
    if (!hasHistoryBatchOwnership(transaction)) {
      return {
        stateRevisionAfter: getTimelineRevision(),
      };
    }
    if (!transaction.alreadyBatching) {
      endBatch();
    }
    return {
      stateRevisionAfter: getTimelineRevision(),
    };
  } finally {
    openTransactionIds.delete(transaction.transactionId);
  }
}

export function abortAgentTransaction(transaction: AgentTransaction): void {
  try {
    if (transaction.repositoryToken) { if (ownsEditorTransaction(transaction.repositoryToken)) cancelEditorTransaction(transaction.repositoryToken); return; }
    if (!hasHistoryBatchOwnership(transaction)) {
      return;
    }
    if (transaction.abortNoop) {
      log.warn('Agent transaction rollback deferred to the outer owner', {
        transactionId: transaction.transactionId,
        historyBatchId: transaction.historyBatchId,
      });
      return;
    }
    cancelHistoryBatch();
  } finally {
    openTransactionIds.delete(transaction.transactionId);
  }
}

export function createGroupedPartialFailureInfo(
  results: AIToolCallExecutionResult[],
  transaction: AgentTransaction | null,
  historySuppressed: boolean,
): GroupedPartialFailureInfo | null {
  const failedModifyingTools = results
    .filter((entry) => MODIFYING_TOOLS.has(entry.tool) && entry.result.success === false)
    .map((entry) => ({
      ...(entry.id ? { id: entry.id } : {}),
      tool: entry.tool,
      ...(entry.result.error ? { error: entry.result.error } : {}),
    }));
  if (failedModifyingTools.length === 0) {
    return null;
  }

  const transactionOwnershipLost = transaction !== null
    && !hasAgentTransactionOwnership(transaction);
  const rolledBack = transaction !== null
    && transaction.historyBatchId !== null
    && !transaction.abortNoop
    && !transactionOwnershipLost;

  return {
    occurred: true,
    rolledBack,
    rollbackDeferred: transaction?.abortNoop === true || historySuppressed,
    transactionOwnershipLost,
    failedModifyingTools,
  };
}

export function attachGroupedPartialFailure(
  results: AIToolCallExecutionResult[],
  partialFailure: GroupedPartialFailureInfo,
): AIToolCallExecutionResult[] {
  return results.map((entry) => {
    const existingData = entry.result.data;
    const data = existingData !== null
      && typeof existingData === 'object'
      && !Array.isArray(existingData)
      ? existingData as Record<string, unknown>
      : existingData === undefined
        ? {}
        : { originalData: existingData };

    return {
      ...entry,
      result: {
        ...entry.result,
        ...(partialFailure.rolledBack
          && MODIFYING_TOOLS.has(entry.tool)
          && entry.result.success
          ? {
              success: false,
              error: 'Mutation was rolled back because another modifying tool failed',
            }
          : {}),
        data: {
          ...data,
          ...(partialFailure.rolledBack && MODIFYING_TOOLS.has(entry.tool)
            ? { applied: false, rolledBack: true }
            : {}),
          partialFailure,
        },
      },
    };
  });
}

export function createGroupedRollbackReason(
  partialFailure: GroupedPartialFailureInfo,
): string {
  const failedTools = partialFailure.failedModifyingTools
    .map((failure) => failure.error
      ? `${failure.tool}: ${failure.error}`
      : failure.tool)
    .join(', ');
  return `Grouped AI transaction rolled back after mutating tool failure: ${failedTools}`;
}

export function createAgentTransactionRollbackReason(
  transaction: AgentTransaction,
  error: unknown,
): string | undefined {
  if (transaction.historyBatchId === null
    || transaction.abortNoop
    || useHistoryStore.getState().batchId !== transaction.historyBatchId) {
    return undefined;
  }
  const errorMessage = error instanceof Error ? error.message : String(error);
  return `Grouped AI transaction rolled back after execution error: ${errorMessage}`;
}

export function completeOrDeferAgentToolAudit(
  completion: AgentToolAuditCompletion,
  deferCompletion?: (completion: AgentToolAuditCompletion) => void,
): void {
  if (deferCompletion) {
    deferCompletion(completion);
    return;
  }
  completeAgentToolAudit(completion);
}

export function completeAgentToolAudit(
  completion: AgentToolAuditCompletion,
  rollbackReason?: string,
): void {
  let auditResult: AIToolAuditResult | undefined = completion.result;
  if (rollbackReason !== undefined
    && completion.explicitStatus !== 'denied'
    && MODIFYING_TOOLS.has(completion.tool)) {
    auditResult = createRolledBackAuditResult(completion.result, rollbackReason);
  }
  completeAIToolAudit(
    completion.callId,
    auditResult,
    completion.error,
    completion.explicitStatus,
  );
}

function createRolledBackAuditResult(
  originalResult: ToolResult | undefined,
  rollbackReason: string,
): AIToolAuditResult {
  return {
    success: false,
    error: {
      category: 'partialTransaction',
      message: `rolled back: ${rollbackReason}`,
    },
    ...(originalResult === undefined ? {} : {
      data: { originalResult },
    }),
  };
}

export function isAgentTransactionOpen(): boolean {
  return openTransactionIds.size > 0;
}

/**
 * Editor writes of a request that are no tool call (stream bookkeeping such as removing a replaced scene run or
 * storing the scene document) as a transaction of that request, so they join its Undo step instead of forming
 * their own steps. Synchronous on purpose: only `action`'s writes join, nothing that runs meanwhile.
 */
export function runAgentRequestWrites<T>(label: string, requestId: string | null | undefined, action: () => T): T {
  const transaction = beginAgentTransaction(label, { requestId });
  let value: T;
  try {
    value = runWithAgentTransaction(transaction, action);
  } catch (error) {
    abortAgentTransaction(transaction);
    throw error;
  }
  commitAgentTransaction(transaction);
  return value;
}

/** Atomic tool execution must enter only the transaction that initiated it. */
export function runWithAgentTransaction<T>(transaction: AgentTransaction, action: () => T): T {
  return transaction.repositoryToken ? runEditorTransaction(transaction.repositoryToken, action) : action();
}

const repositoryAgentTransaction = Symbol('repository-agent-transaction');
export function pinAgentTransactionOptions<T extends object>(options: T, transaction: AgentTransaction | null): T {
  if (!transaction) return options;
  const result = { ...options };
  Object.defineProperty(result, repositoryAgentTransaction, { value: transaction, enumerable: true });
  return result;
}
export function getPinnedAgentTransaction(options: object): AgentTransaction | null {
  return (options as { [repositoryAgentTransaction]?: AgentTransaction })[repositoryAgentTransaction] ?? null;
}
export function bindAgentTransactionStore<T extends object>(state: T, transaction: AgentTransaction | null): T {
  if (!transaction?.repositoryToken) return state;
  return new Proxy(state, { get(target, key, receiver) {
    const value = Reflect.get(target, key, receiver);
    return typeof value === 'function' ? (...args: unknown[]) => runWithAgentTransaction(transaction, () => value.apply(target, args)) : value;
  } });
}
