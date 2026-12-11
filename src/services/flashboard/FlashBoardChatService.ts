import { sendIntelligenceChat } from './FlashBoardChatProviderTransport';
import { beginAgentSuggestion, endAgentSuggestion } from '../aiTools/agentSuggestion';
import { runAgentRequestScope } from '../aiTools/agentTransaction';
import { FlashBoardNodeGraphPresentation } from './FlashBoardNodeGraphPresentation';
import {
  appendFlashBoardChatRunToolCalls,
  beginFlashBoardChatRun,
  completeFlashBoardChatRun,
} from './FlashBoardChatRunAudit';
import type {
  FlashBoardChatRequest,
} from './FlashBoardChatTypes';

export type { KernelProgressEvent } from '../kernelClient/runProgress';
export type { KernelRunReport } from '../kernelClient/runReport';
export type {
  AgentActivityEvent,
  ChatIntent,
  DecisionPolicy,
  FlashBoardChatAgentMode,
  FlashBoardChatExecutionProfile,
  FlashBoardChatModelClass,
  FlashBoardExecutedToolCall,
  FlashBoardChatModelOption,
  FlashBoardChatPromptVersion,
  FlashBoardChatProvider,
  FlashBoardChatProviderOption,
  FlashBoardChatRequest,
  FlashBoardChatRunSource,
  FlashBoardChatToolExecutionMode,
  FlashBoardChatVisualReference,
  FlashBoardOpenAiReasoningEffort,
} from './FlashBoardChatTypes';
export { DEFAULT_FLASHBOARD_DECISION_POLICY } from './FlashBoardChatTypes';
export {
  DEFAULT_FLASHBOARD_CHAT_MODEL,
  DEFAULT_FLASHBOARD_CHAT_PROVIDER,
  DEFAULT_FLASHBOARD_CHAT_TEMPERATURE,
  DEFAULT_FLASHBOARD_OPENAI_REASONING_EFFORT,
  FLASHBOARD_CHAT_MODEL_OPTIONS,
  FLASHBOARD_CHAT_PROVIDERS,
  FLASHBOARD_OPENAI_REASONING_EFFORT_OPTIONS,
  getFlashBoardChatCreditCost,
  getFlashBoardChatCreditLabel,
  getOpenAiReasoningEffortOptions,
  isOpenAiReasoningEffortSupported,
} from './FlashBoardChatConfig';
import { msg } from '../../i18n';
export type { FlashBoardChatRunRecord } from './FlashBoardChatRunAudit';

export async function sendFlashBoardChatMessage(request: FlashBoardChatRequest): Promise<string> {
  const prompt = request.prompt.trim();
  if (!prompt) {
    throw new Error(msg('Write a prompt before starting chat.'));
  }

  request.onPhase?.('kernel');
  const executedToolCalls: Parameters<typeof completeFlashBoardChatRun>[1]['executedToolCalls'] = [];
  const run = beginFlashBoardChatRun({ ...request, prompt });
  const nodePresentation = new FlashBoardNodeGraphPresentation(request.intent !== 'plan' && request.toolExecutionMode !== 'plan');
  const tracedRequest: FlashBoardChatRequest = {
    ...request,
    activityRunId: run.runId,
    prompt,
    onExecutedToolCalls: (toolCalls) => {
      executedToolCalls.push(...toolCalls);
      appendFlashBoardChatRunToolCalls(run.runId, toolCalls);
      nodePresentation.observe(toolCalls);
      request.onExecutedToolCalls?.(toolCalls);
    },
    onActivityEvent: request.onActivityEvent,
  };

  try {
    if (request.intent !== 'plan' && request.toolExecutionMode !== 'plan') await beginAgentSuggestion(run.runId);
    // One request is one Undo step: its tool calls' revisions are grouped (runAgentRequestScope).
    const response = await runAgentRequestScope(run.runId, () => sendIntelligenceChat(tracedRequest));
    if (!request.signal?.aborted) nodePresentation.complete();
    const completed = completeFlashBoardChatRun(run.runId, {
      executedToolCalls,
      response,
    });
    if (completed) request.onRunCompleted?.(completed);
    return response;
  } catch (error) {
    const completed = completeFlashBoardChatRun(run.runId, {
      error,
      executedToolCalls,
    });
    if (completed) request.onRunCompleted?.(completed);
    throw error;
  } finally {
    await endAgentSuggestion(run.runId);
  }
}
