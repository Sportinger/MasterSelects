// Why the hosted AI chat cannot start for this visitor. Thrown as a typed error, so every surface (start
// page, editor chat) can show the real reason with the matching action instead of a blanket failure text.

import { msg } from '../../i18n';

export type HostedChatAccessReason = 'sign-in' | 'plan';

const MESSAGES: Record<HostedChatAccessReason, string> = {
  'sign-in': msg('Sign in to use AI chat.'),
  plan: msg('Free AI credits are unavailable. Choose a plan to continue.'),
};

export class HostedChatAccessError extends Error {
  readonly reason: HostedChatAccessReason;

  /** `message` names a more specific case (e.g. a Direct model only an account may replace). */
  constructor(reason: HostedChatAccessReason, message: string = MESSAGES[reason]) {
    super(message);
    this.name = 'HostedChatAccessError';
    this.reason = reason;
  }
}

export function isHostedChatAccessError(error: unknown): error is HostedChatAccessError {
  return error instanceof HostedChatAccessError;
}
