// What the Direct workflow says when its socket (/api/direct-codex/ws) cannot be opened. A browser
// WebSocket reports a refused upgrade (relay 401/403/503, kernel 502) only as an 'error' or an early
// 'close', so the client cannot tell the causes apart. Development builds point at the local stack;
// production users get a plain, actionable sentence instead of a developer command.

import { reportRuntimeError } from '../diagnostics/diagnosticReporter';
import { msg } from '../../i18n';

export const DIRECT_CODEX_DEV_UNAVAILABLE_MESSAGE =
  msg('Codex Direct is unavailable. Start MasterSelects with npm run dev:full.');

/**
 * A socket that has not opened by then is treated as unreachable. Only a backstop: refusals (dev without
 * token, relay 401/403/503) arrive at once; the margin leaves room for a cold production kernel.
 */
export const DIRECT_CODEX_OPEN_TIMEOUT_MS = 30_000;

export const DIRECT_CODEX_SERVICE_UNREACHABLE_MESSAGE =
  msg('The assistant service cannot be reached right now. Editing by hand keeps working; try again in a moment.');

export function directCodexUnavailableMessage(isDevelopment: boolean = import.meta.env.DEV): string {
  return isDevelopment ? DIRECT_CODEX_DEV_UNAVAILABLE_MESSAGE : DIRECT_CODEX_SERVICE_UNREACHABLE_MESSAGE;
}

/** True for the text of a failed answer whose request never reached the assistant service. */
export function isDirectCodexUnavailableMessage(text: string | null | undefined): boolean {
  const trimmed = text?.trim();
  return trimmed === DIRECT_CODEX_DEV_UNAVAILABLE_MESSAGE || trimmed === DIRECT_CODEX_SERVICE_UNREACHABLE_MESSAGE;
}

/**
 * A production Direct socket that failed before it opened becomes one counted diagnostic, so an outage of
 * /api/direct-codex/ws shows up as a group in the error list. Fixed message (one fingerprint; the reporter
 * throttles and counts repeats), the socket event only; never the prompt or any chat content.
 */
export function reportDirectCodexUnavailable(event: string, isDevelopment: boolean = import.meta.env.DEV): void {
  if (isDevelopment) return;
  reportRuntimeError({
    component: 'direct-codex',
    errorName: 'DirectSocketUnavailable',
    extra: { event: event.slice(0, 60) },
    message: 'Codex Direct socket failed before it opened',
    stage: 'direct_socket',
  });
}
