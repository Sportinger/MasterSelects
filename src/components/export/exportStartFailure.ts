// Messages for an export that does not start. Silent failure is a bug: whatever stops an export
// before it runs (a failing storage check, a refused save picker, nothing switched on) is said in
// the panel's error line, for every format.

import { Logger } from '../../services/logger';

const log = Logger.create('ExportStart');

export const NOTHING_TO_EXPORT_MESSAGE = 'Nothing to export: turn on Video or Audio.';

/** Logs a failing pre-export step and shows it in the panel instead of dropping the click. */
export function reportExportStartFailure(failure: unknown, setError: (message: string) => void): void {
  log.error('Export did not start', failure);
  setError(`Export did not start: ${failure instanceof Error ? failure.message : String(failure)}`);
}
