// Messages for an export that does not start. Silent failure is a bug: whatever stops an export
// before it runs (a failing storage check, a refused save picker, nothing switched on) is said in
// the panel's error line, for every format.

import { Logger } from '../../services/logger';
import { msg, t } from '../../i18n';

const log = Logger.create('ExportStart');

export const NOTHING_TO_EXPORT_MESSAGE = msg('Nothing to export: turn on Video or Audio.');

/** Logs a failing pre-export step and shows it in the panel instead of dropping the click. */
export function reportExportStartFailure(failure: unknown, setError: (message: string) => void): void {
  log.error('Export did not start', failure);
  setError(t('Export did not start: {reason}', { reason: failure instanceof Error ? failure.message : String(failure) }));
}
