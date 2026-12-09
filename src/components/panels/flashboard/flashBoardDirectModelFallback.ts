// One Direct request that survives a model the server cannot run. When the chosen Fast/Medium/Slow model
// is missing on the server (its account lacks the model, or the app-server lacks the provider) and no tool
// has run yet, the same request goes once to each next available choice. The failed choice is greyed for
// the session in every chat surface, and the answer starts with one sentence that says what happened.
// Only a signed-in account moves on by itself: a guest or a visitor without an account never lands on
// another (possibly paid) model without choosing it, and gets one sentence that says what to do instead.

import type { FlashBoardChatAgentMode } from '../../../services/flashboard/FlashBoardChatService';
import { isDirectModelUnavailableError } from '../../../services/flashboard/FlashBoardDirectModelAvailability';
import { isDirectChatAgentMode } from '../../../services/flashboard/FlashBoardDirectModelProfile';
import type { CloudMeResponse } from '../../../services/cloudApi';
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

/** A signed-in account; a guest session (welcome credits) and a visitor without an account are not. */
export function isDirectFallbackAccountSignedIn(session: CloudMeResponse['session'] | null | undefined): boolean {
  return session?.authenticated === true;
}

export async function sendWithDirectModelFallback<T>(input: {
  agentMode: FlashBoardChatAgentMode;
  /** False once a tool ran or the user stopped: then the failure stands and nothing is resent. */
  canMoveOn: () => boolean;
  /** Replaces the advice of the failure sentence where the choices are not shown (start page). */
  advice?: string;
  onMoveOn?: (from: FlashBoardChatAgentMode, to: FlashBoardChatAgentMode) => void;
  send: (agentMode: FlashBoardChatAgentMode) => Promise<T>;
  /** Only a signed-in account (not a guest) moves on to another model by itself. */
  signedIn: boolean;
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
      if (!input.signedIn || !input.canMoveOn() || failed.includes(next) || !isDirectChatAgentMode(next)) {
        throw new Error(input.advice === undefined
          ? reason
          : `${flashBoardChatAgentModeLabel(agentMode)} is not available on this server right now. ${input.advice}`);
      }
      input.onMoveOn?.(agentMode, next);
      agentMode = next;
    }
  }
}
