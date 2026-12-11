/**
 * R2 answers some writes with an internal error that it asks to retry ("We encountered an internal error. Please
 * try again. (10001)"). A route cannot repeat the write itself (the request body is a stream that is already
 * read), so it answers 503 `failed`: the editor's upload pass tries again later, as it does when the cloud does
 * not answer. That is the platform, not a failure of this code, so it is no server error report.
 */
const TRANSIENT_R2 = /\((?:10001|10043|10058)\)|please try again/i;

export function isTransientR2Error(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return TRANSIENT_R2.test(message);
}
