// One render job per tab: a second export while one still runs is refused with a sentence that says by
// what. That refusal is expected, not a failure of the editor; it is logged as a warning, so it does not
// reach the production error groups (3.4.3: every refusal arrived twice, from FrameExporter and the
// export panel, as "Another export is still running in this tab").

export class ExportSlotBusyError extends Error {
  readonly held: string;

  constructor(held: string) {
    super(`Another export is still running in this tab: ${held}. Wait for it to finish or cancel it, then export again.`);
    this.name = 'ExportSlotBusyError';
    this.held = held;
  }
}

export function isExportSlotBusyError(error: unknown): error is ExportSlotBusyError {
  return error instanceof ExportSlotBusyError;
}

interface ExportFailureLog {
  error: (message: string, data?: unknown) => void;
  warn: (message: string, data?: unknown) => void;
}

/** Export panels log a failed export with this: a refused second export is a warning, the rest stays an error. */
export function logExportFailure(log: ExportFailureLog, message: string, error: unknown): void {
  if (isExportSlotBusyError(error)) log.warn(`${message}: another export still runs`, { held: error.held });
  else log.error(message, error);
}
