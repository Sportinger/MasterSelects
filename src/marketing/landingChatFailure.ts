// What the start page says when an AI task fails, and what it records. The visitor sees the real reason as one
// readable sentence (with Sign in or Prices when access is the problem), never a blanket "could not be
// completed" that hides it. The log and the diagnostic event carry the mode and the reason, never the prompt.
import { t } from '../i18n';
import { Logger } from '../services/logger';
import { reportRuntimeError } from '../services/diagnostics/diagnosticReporter';
import { isHostedChatAccessError } from '../services/flashboard/hostedChatAccess';
import { isDirectModelUnavailableError } from '../services/flashboard/FlashBoardDirectModelAvailability';

const log = Logger.create('LandingChat');
const MAX_REASON_LENGTH = 240;

export type LandingChatMode = 'auto' | 'direct' | 'story';
export type LandingChatFailureAction = 'sign-in' | 'pricing';

export interface LandingChatFailure {
  message: string;
  action?: LandingChatFailureAction;
}

/** A provider error often arrives as raw JSON ({"error":{"message":…}}); show its message, not the JSON. */
function readableReason(raw: string): string {
  let text = raw.trim();
  const jsonStart = text.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(text.slice(jsonStart)) as { message?: unknown; error?: { message?: unknown } | string };
      const nested = typeof parsed.error === 'object' ? parsed.error?.message : parsed.error;
      const message = typeof nested === 'string' ? nested : typeof parsed.message === 'string' ? parsed.message : null;
      if (message) text = message;
    } catch { /* not JSON: keep the text */ }
  }
  return text.length > MAX_REASON_LENGTH ? `${text.slice(0, MAX_REASON_LENGTH - 1)}…` : text;
}

export function describeLandingChatFailure(error: unknown): LandingChatFailure {
  if (isHostedChatAccessError(error)) {
    return { message: t(error.message), action: error.reason === 'sign-in' ? 'sign-in' : 'pricing' };
  }
  // Already one readable sentence with what to do instead.
  if (isDirectModelUnavailableError(error)) return { message: t(error.message) };
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const reason = readableReason(raw);
  return { message: reason ? t('The AI task could not be completed: {reason}', { reason }) : t('The AI task could not be completed.') };
}

/** Log entry and diagnostic event for a failed start-page AI task; the prompt never goes into either. */
export function reportLandingChatFailure(mode: LandingChatMode, error: unknown): void {
  if (isHostedChatAccessError(error)) {
    // Expected for visitors without access: a warning plus one diagnostic event, not an error group per guest.
    log.warn('AI task needs access', { mode, reason: error.reason });
    reportRuntimeError({
      component: 'LandingChat',
      errorName: error.name,
      extra: { mode, reason: error.reason },
      message: error.message,
      stage: 'landing_chat_access',
    });
    return;
  }
  if (isDirectModelUnavailableError(error)) {
    // The Direct transport already counted it once (DirectModelUnavailable); a second event would double it.
    log.warn('AI task: the Direct model is not available on this server', { mode, profile: error.profileId });
    return;
  }
  // Logger errors reach the diagnostic reporter on their own (stage logger_error), so this is the event.
  log.error('AI task failed', {
    mode,
    errorName: error instanceof Error ? error.name : typeof error,
    message: error instanceof Error ? readableReason(error.message) : readableReason(String(error)),
  });
}
