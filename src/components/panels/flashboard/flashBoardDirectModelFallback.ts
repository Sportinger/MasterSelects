// One Direct request that survives a model the server cannot run. When the chosen Fast/Medium/Slow model
// is missing on the server (its account lacks the model, or the app-server lacks the provider) and no tool
// has run yet, the same request goes once to each next available choice. The failed choice is greyed for
// the session in every chat surface, and the answer starts with one sentence that says what happened.

import type { FlashBoardChatAgentMode } from '../../../services/flashboard/FlashBoardChatService';
import { isDirectModelUnavailableError } from '../../../services/flashboard/FlashBoardDirectModelAvailability';
import { isDirectChatAgentMode } from '../../../services/flashboard/FlashBoardDirectModelProfile';
import {
  availableFlashBoardChatAgentMode,
  isDirectModelProviderMissingError,
  markFlashBoardChatAgentModeUnavailable,
} from './FlashBoardChatAgentAvailability';
import { flashBoardChatAgentModeLabel } from './flashBoardChatAgentOptions';

export interface DirectModelFallbackResult<T> {
  agentMode: FlashBoardChatAgentMode;
  /** One sentence for the answer when another choice answered; empty otherwise. */
  notice: string;
  response: T;
}

function isModelMissing(error: unknown): boolean {
  if (isDirectModelUnavailableError(error)) return true;
  return error instanceof Error && isDirectModelProviderMissingError(error.message);
}

export async function sendWithDirectModelFallback<T>(input: {
  agentMode: FlashBoardChatAgentMode;
  /** False once a tool ran or the user stopped: then the failure stands and nothing is resent. */
  canMoveOn: () => boolean;
  onMoveOn?: (from: FlashBoardChatAgentMode, to: FlashBoardChatAgentMode) => void;
  send: (agentMode: FlashBoardChatAgentMode) => Promise<T>;
}): Promise<DirectModelFallbackResult<T>> {
  const failed: FlashBoardChatAgentMode[] = [];
  let agentMode = input.agentMode;
  for (;;) {
    try {
      const response = await input.send(agentMode);
      const notice = failed.length === 0
        ? ''
        : `${failed.map(flashBoardChatAgentModeLabel).join(' and ')} ${failed.length === 1 ? 'is' : 'are'} not available on this server, so ${flashBoardChatAgentModeLabel(agentMode)} answered.`;
      return { agentMode, notice, response };
    } catch (error) {
      if (!isDirectChatAgentMode(agentMode) || !isModelMissing(error)) throw error;
      const reason = markFlashBoardChatAgentModeUnavailable(agentMode, error instanceof Error ? error.message : undefined);
      failed.push(agentMode);
      const next = availableFlashBoardChatAgentMode(agentMode);
      if (!input.canMoveOn() || failed.includes(next) || !isDirectChatAgentMode(next)) throw new Error(reason);
      input.onMoveOn?.(agentMode, next);
      agentMode = next;
    }
  }
}
