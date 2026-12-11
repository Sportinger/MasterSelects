import { hasHostedAiSession, useAccountStore } from '../../stores/accountStore';
import { HostedChatAccessError, type HostedChatAccessReason } from './hostedChatAccess';
import { useMediaStore } from '../../stores/mediaStore';
import {
  useFlashBoardStore,
  type FlashBoardChatMessage,
} from '../../stores/flashboardStore';
import { createAgentActivityEvent } from './FlashBoardChatActivity';
import { prepareFlashBoardChatVisualReferences } from './FlashBoardChatVisualReferences';
import {
  DEFAULT_FLASHBOARD_CHAT_MODEL,
  DEFAULT_FLASHBOARD_CHAT_TEMPERATURE,
  DEFAULT_FLASHBOARD_OPENAI_REASONING_EFFORT,
  FLASHBOARD_CHAT_MODEL_OPTIONS,
} from './FlashBoardChatConfig';
import { buildFlashBoardChatRequestPrompt } from './FlashBoardChatHistory';
import { directModelProfileForAgentMode, type DirectModelProfileId } from './FlashBoardDirectModelProfile';
import { recordFlashBoardChatAgentModeWorked } from '../../components/panels/flashboard/FlashBoardChatAgentAvailability';
import {
  isDirectFallbackAccountSignedIn,
  sendWithDirectModelFallback,
} from '../../components/panels/flashboard/flashBoardDirectModelFallback';
import type { KernelRunReport } from '../kernelClient/runReport';
import {
  sendFlashBoardChatMessage,
  type FlashBoardChatRunRecord,
} from './FlashBoardChatService';
import type {
  AgentActivityEvent,
  FlashBoardChatAgentMode,
  FlashBoardChatRequest,
  FlashBoardChatPromptVersion,
  FlashBoardChatProvider,
  FlashBoardChatRunSource,
  FlashBoardChatToolExecutionMode,
  FlashBoardChatModelClass,
  FlashBoardExecutedToolCall,
  FlashBoardOpenAiReasoningEffort,
  DecisionPolicy,
} from './FlashBoardChatTypes';
import { msg } from '../../i18n';

export interface FlashBoardBridgeChatTurnInput {
  agentPath?: FlashBoardChatRequest['agentPath'];
  conversationRef?: string;
  decisionPolicy?: DecisionPolicy;
  /**
   * Direct only: a model the server cannot run moves the turn on to the next choice for a signed-in
   * account (as in the editor chat); `advice` ends the failure sentence for everyone else.
   */
  directModelFallback?: { advice: string };
  historyMessages?: FlashBoardChatMessage[];
  idempotencyKey?: string;
  includeHistory?: boolean;
  model?: string;
  onActivityEvent?: (event: AgentActivityEvent) => void;
  onExecutedToolCalls?: (toolCalls: FlashBoardExecutedToolCall[]) => void;
  onKernelProgress?: import('../kernelClient/runProgress').KernelProgressReporter;
  onKernelReport?: (report: KernelRunReport) => void;
  onPhase?: (phase: 'kernel' | 'provider') => void;
  openAiReasoningEffort?: FlashBoardOpenAiReasoningEffort;
  persistToChat?: boolean;
  preproductionRunId?: string;
  prompt: string;
  provider?: FlashBoardChatProvider;
  requestedAgentMode?: Extract<FlashBoardChatAgentMode, 'logic'>;
  requestedModelClass?: FlashBoardChatModelClass;
  referenceMediaFileIds?: string[];
  runSource?: FlashBoardChatRunSource;
  signal?: AbortSignal;
  temperature?: number;
  toolExecutionMode?: FlashBoardChatToolExecutionMode;
}

export interface FlashBoardBridgeChatTurnResult {
  assistantMessageId?: string;
  kernelReport?: KernelRunReport;
  model: string;
  persistedToChat: boolean;
  promptVersion: FlashBoardChatPromptVersion;
  provider: FlashBoardChatProvider;
  response: string;
  run: FlashBoardChatRunRecord;
  toolCalls: FlashBoardExecutedToolCall[];
}

export async function runFlashBoardBridgeChatTurn(
  input: FlashBoardBridgeChatTurnInput,
): Promise<FlashBoardBridgeChatTurnResult> {
  const visiblePrompt = input.prompt.trim();
  if (!visiblePrompt) throw new Error('Missing chat prompt.');

  const provider = input.provider ?? 'kie';
  const model = resolveModel(input.model);
  const messages = input.includeHistory === false
    ? []
    : input.historyMessages ?? useFlashBoardStore.getState().chatMessages;
  const requestPrompt = input.conversationRef === undefined
    ? buildFlashBoardChatRequestPrompt(messages, visiblePrompt)
    : visiblePrompt;
  const toolCalls: FlashBoardExecutedToolCall[] = [];
  const completedRunRef: { current: FlashBoardChatRunRecord | null } = { current: null };
  const kernelReportRef: { current: KernelRunReport | undefined } = { current: undefined };
  const inputRequestRef: { current: import('../kernelClient/types').KernelUserInputRequest | undefined } = { current: undefined };
  const persistToChat = input.persistToChat !== false;
  const messageIds = persistToChat
    ? appendPendingMessages(visiblePrompt, input.idempotencyKey, input.conversationRef)
    : null;

  try {
    const account = resolveAccount();
    const hostedAvailable = account.accessBlocker === null;
    if (input.agentPath !== 'direct-codex' && account.accessBlocker) {
      throw new HostedChatAccessError(account.accessBlocker);
    }

    const visualReferences = await prepareFlashBoardChatVisualReferences({
      composer: input.referenceMediaFileIds === undefined
        ? useFlashBoardStore.getState().composer
        : {
            ...useFlashBoardStore.getState().composer,
            startMediaFileId: undefined,
            endMediaFileId: undefined,
            referenceMediaFileIds: input.referenceMediaFileIds,
          },
      mediaFiles: useMediaStore.getState().files,
    });

    const sendOnce = (directModelProfile: DirectModelProfileId | undefined) => sendFlashBoardChatMessage({
      ...(input.agentPath === undefined ? {} : { agentPath: input.agentPath }),
      ...(directModelProfile === undefined ? {} : { directModelProfile }),
      hostedAvailable,
      ...(input.conversationRef === undefined
        ? {}
        : { conversationRef: input.conversationRef }),
      decisionPolicy: input.decisionPolicy ?? 'automatic',
      idempotencyKey: input.idempotencyKey,
      model,
      onActivityEvent: (event) => {
        if (messageIds) appendPendingActivity(messageIds.assistantId, event);
        input.onActivityEvent?.(event);
      },
      onExecutedToolCalls: (calls) => {
        toolCalls.push(...calls);
        if (messageIds) updatePendingToolCalls(messageIds.assistantId, toolCalls);
        input.onExecutedToolCalls?.(calls);
      },
      onKernelProgress: (progress) => {
        input.onKernelProgress?.(progress);
        if (!messageIds) return;
        updatePendingKernelProgress(messageIds.assistantId, progress);
        appendPendingActivity(
          messageIds.assistantId,
          createAgentActivityEvent(messageIds.assistantId, {
            kind: 'progress',
            label: progress.detail
              ? `${progress.label}: ${progress.detail}`
              : progress.label,
            ...(progress.current === undefined ? {} : { current: progress.current }),
            ...(progress.total === undefined ? {} : { total: progress.total }),
          }),
        );
      },
      // Without this a bridge-initiated kernel turn persists as a plain text
      // bubble, while the same turn from the UI renders as a run card.
      onKernelReport: (report) => {
        kernelReportRef.current = report;
      },
      onKernelInputRequest: (request) => {
        inputRequestRef.current = request;
      },
      ...(input.onPhase === undefined ? {} : { onPhase: input.onPhase }),
      onRunCompleted: (run) => {
        completedRunRef.current = run;
      },
      openAiReasoningEffort: input.openAiReasoningEffort ?? DEFAULT_FLASHBOARD_OPENAI_REASONING_EFFORT,
      playbookPrompt: visiblePrompt,
      ...(input.preproductionRunId === undefined
        ? {}
        : { preproductionRunId: input.preproductionRunId }),
      prompt: requestPrompt,
      provider,
      ...(input.requestedAgentMode === undefined
        ? {}
        : { requestedAgentMode: input.requestedAgentMode }),
      requestedModelClass: input.requestedModelClass ?? 'fast',
      runSource: input.runSource ?? 'bridge',
      ...(input.signal === undefined ? {} : { signal: input.signal }),
      temperature: input.temperature ?? DEFAULT_FLASHBOARD_CHAT_TEMPERATURE,
      toolExecutionMode: input.toolExecutionMode ?? 'normal',
      ...(visualReferences.length === 0 ? {} : { visualReferences }),
    });
    let response: string;
    if (input.agentPath === 'direct-codex' && input.directModelFallback) {
      const answered = await sendWithDirectModelFallback({
        advice: input.directModelFallback.advice,
        agentMode: 'direct',
        canMoveOn: () => toolCalls.length === 0 && input.signal?.aborted !== true,
        send: (agentMode) => sendOnce(agentMode === 'direct' ? undefined : directModelProfileForAgentMode(agentMode) ?? undefined),
        signedIn: account.signedIn,
      });
      recordFlashBoardChatAgentModeWorked(answered.agentMode);
      response = answered.notice ? `${answered.notice}\n\n${answered.response}` : answered.response;
    } else {
      response = await sendOnce(undefined);
    }
    const completedRun = completedRunRef.current;
    if (!completedRun) throw new Error('Chat completed without a run trace.');
    if (messageIds) {
      completePendingMessage(
        messageIds.assistantId,
        response,
        toolCalls,
        false,
        kernelReportRef.current,
        inputRequestRef.current,
      );
    }
    return {
      ...(messageIds === null ? {} : { assistantMessageId: messageIds.assistantId }),
      ...(kernelReportRef.current === undefined ? {} : { kernelReport: kernelReportRef.current }),
      model,
      persistedToChat: persistToChat,
      promptVersion: completedRun.promptVersion,
      provider,
      response,
      run: completedRun,
      toolCalls,
    };
  } catch (error) {
    if (messageIds) {
      completePendingMessage(
        messageIds.assistantId,
        error instanceof Error ? error.message : String(error),
        toolCalls,
        true,
      );
    }
    throw error;
  }
}

function resolveModel(requestedModel: string | undefined): string {
  const model = requestedModel?.trim() || DEFAULT_FLASHBOARD_CHAT_MODEL;
  if (!FLASHBOARD_CHAT_MODEL_OPTIONS.kie.some((candidate) => candidate.id === model)) {
    throw new Error(`Unsupported Kie.ai chat model: ${model}`);
  }
  return model;
}

/**
 * Why hosted chat cannot run now (no session means sign in, a session without hosted AI means a plan), and
 * whether the account is signed in (a guest session is not), which lets Direct move on to another model.
 */
function resolveAccount(): { accessBlocker: HostedChatAccessReason | null; signedIn: boolean } {
  const account = useAccountStore.getState();
  return {
    accessBlocker: !hasHostedAiSession(account.session) ? 'sign-in' : account.hostedAIEnabled ? null : 'plan',
    signedIn: isDirectFallbackAccountSignedIn(account.session),
  };
}

function appendPendingMessages(
  prompt: string,
  idempotencyKey?: string,
  conversationRef?: string,
): { assistantId: string; userId: string } {
  const createdAt = Date.now();
  const userId = idempotencyKey
    ? `user-${idempotencyKey}`
    : createMessageId('user');
  const assistantId = idempotencyKey
    ? `assistant-${idempotencyKey}`
    : createMessageId('assistant');
  useFlashBoardStore.getState().setChatMessages((chatMessages) => (
    chatMessages.some((message) => message.id === assistantId)
      ? chatMessages.map((message): FlashBoardChatMessage => (
          message.id === assistantId
            ? { ...message, isError: undefined, isPending: true, text: msg('Thinking...') }
            : message
        ))
      : [
          ...chatMessages,
          {
            ...(conversationRef === undefined ? {} : { conversationRef }),
            createdAt,
            id: userId,
            role: 'user',
            text: prompt,
          },
          {
            ...(conversationRef === undefined ? {} : { conversationRef }),
            createdAt,
            id: assistantId,
            role: 'assistant',
            text: msg('Thinking...'),
            isPending: true,
          },
        ]
  ));
  return { assistantId, userId };
}

function appendPendingActivity(
  assistantId: string,
  event: AgentActivityEvent | null,
): void {
  if (!event) return;
  useFlashBoardStore.getState().setChatMessages((chatMessages) => (
    chatMessages.map((message): FlashBoardChatMessage => (
      message.id === assistantId && message.isPending
        ? {
            ...message,
            activityEvents: [
              ...(message.activityEvents ?? []).filter((candidate) => candidate.id !== event.id),
              event,
            ].slice(-100),
          }
        : message
    ))
  ));
}

function updatePendingToolCalls(
  assistantId: string,
  toolCalls: FlashBoardExecutedToolCall[],
): void {
  useFlashBoardStore.getState().setChatMessages((chatMessages) => (
    chatMessages.map((message): FlashBoardChatMessage => (
      message.id === assistantId && message.isPending
        ? { ...message, toolCalls: [...toolCalls] }
        : message
    ))
  ));
}

function updatePendingKernelProgress(
  assistantId: string,
  progress: import('../kernelClient/runProgress').KernelProgressEvent,
): void {
  useFlashBoardStore.getState().setChatMessages((chatMessages) => (
    chatMessages.map((message): FlashBoardChatMessage => (
      message.id === assistantId && message.isPending
        ? { ...message, kernelProgress: progress, text: progress.label }
        : message
    ))
  ));
}

function completePendingMessage(
  assistantId: string,
  text: string,
  toolCalls: FlashBoardExecutedToolCall[],
  isError = false,
  kernelReport?: KernelRunReport,
  inputRequest?: import('../kernelClient/types').KernelUserInputRequest,
): void {
  useFlashBoardStore.getState().setChatMessages((chatMessages) => (
    chatMessages.map((message): FlashBoardChatMessage => (
      message.id === assistantId
        ? {
            ...message,
            isError: isError || undefined,
            isPending: false,
            kernelProgress: undefined,
            kernelReport,
            inputRequest,
            text: text || msg('Empty response.'),
            toolCalls,
          }
        : message
    ))
  ));
}

function createMessageId(role: FlashBoardChatMessage['role']): string {
  return `${role}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
