// One Direct request that survives a model the server cannot run. When the chosen Fast/Medium/Slow model
// is missing on the server (its account lacks the model, or the app-server lacks the provider) and no tool
// has run yet, the same request goes once to each next available choice. The failed choice is greyed for
// the session in every chat surface, and the answer starts with one sentence that says what happened.
// Only a signed-in account moves on by itself: a guest or a visitor without an account never lands on
// another (possibly paid) model without choosing it. It gets a HostedChatAccessError ("… Sign in to use
// another model."), so every surface shows its Sign in action. The failure was already counted once as a
// diagnostic by the transport; the errors thrown here stay typed so no surface counts it again.

import type { FlashBoardChatAgentMode } from '../../../services/flashboard/FlashBoardChatService';
import {
  DirectModelUnavailableError,
  isDirectModelUnavailableError,
} from '../../../services/flashboard/FlashBoardDirectModelAvailability';
import { directModelProfileForAgentMode, isDirectChatAgentMode } from '../../../services/flashboard/FlashBoardDirectModelProfile';
import { HostedChatAccessError } from '../../../services/flashboard/hostedChatAccess';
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

/** What a guest or a visitor without an account can do: surfaces show a Sign in action next to it. */
export const DIRECT_SIGN_IN_ADVICE = 'Sign in to use another model.';

/** A signed-in account; a guest session (welcome credits) and a visitor without an account are not. */
export function isDirectFallbackAccountSignedIn(session: CloudMeResponse['session'] | null | undefined): boolean {
  return session?.authenticated === true;
}

export async function sendWithDirectModelFallback<T>(input: {
  agentMode: FlashBoardChatAgentMode;
  /** False once a tool ran or the user stopped: then the failure stands and nothing is resent. */
  canMoveOn: () => boolean;
  /** For a signed-in account: replaces the advice where the choices are not shown (start page). */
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
      const unavailableSentence = `${flashBoardChatAgentModeLabel(agentMode)} is not available on this server right now.`;
      if (!input.signedIn) throw new HostedChatAccessError('sign-in', `${unavailableSentence} ${DIRECT_SIGN_IN_ADVICE}`);
      const next = availableFlashBoardChatAgentMode(agentMode);
      if (!input.canMoveOn() || failed.includes(next) || !isDirectChatAgentMode(next)) {
        throw new DirectModelUnavailableError(
          directModelProfileForAgentMode(agentMode) ?? 'codex',
          input.advice === undefined ? reason : `${unavailableSentence} ${input.advice}`,
        );
      }
      input.onMoveOn?.(agentMode, next);
      agentMode = next;
    }
  }
}
