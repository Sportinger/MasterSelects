import { msg } from '../../../i18n/mark';
import { RepositoryError } from './contracts';

/**
 * A project written by a newer editor (for example one shared with others) names reader capabilities this
 * build does not have. It happens when a tab still runs an older build: one restored by the browser from
 * its cache, or kept open across a deploy. That is not a crash; reloading into the live build opens it.
 */
export const OUTDATED_READER_MESSAGE = msg('This project needs a newer version of MasterSelects. Reload the page to update.');

/** Every capability this editor reads; a project that requires another one is refused with the message above. */
export const SUPPORTED_READER_CAPABILITIES: ReadonlySet<string> = new Set(['records-v1', 'views-v1', 'sha256', 'shared-v1']);

export function outdatedReaderError(): RepositoryError {
  return new RepositoryError('unsupported', OUTDATED_READER_MESSAGE);
}

export function isOutdatedReaderError(error: unknown): boolean {
  return error instanceof RepositoryError && error.code === 'unsupported' && error.message === OUTDATED_READER_MESSAGE;
}
