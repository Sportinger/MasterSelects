// A content write outside every store action, transaction, batch and background write becomes a revision of its
// own ("Modify timeline"), and so its own Undo step: after an await, in a timer, or as a direct setState from a
// service. Ctrl+Z then takes back that fragment instead of the user's action. Such a write is reported once per
// caller with its fields; tests read the reports and fail on them.
import { Logger } from '../../../logger';

const log = Logger.create('EditorMutation');

export interface UnscopedEditorWrite { domain: string; fields: string[]; caller: string }

const reported = new Map<string, UnscopedEditorWrite>();

// Frames of the store and repository plumbing; the caller is the first frame outside them.
const PLUMBING = /node_modules|storeMutationBoundary|editorMutationRuntime|editorUnscopedWrites|revisionMiddleware|zustand|subscribeWithSelector|\[as setState\]/;

function callerOf(stack: string | undefined): string {
  const frames = (stack ?? '').split('\n').slice(1).map(line => line.trim()).filter(line => line.startsWith('at '));
  const frame = frames.find(line => !PLUMBING.test(line)) ?? frames[0] ?? 'unknown caller';
  return frame.replace(/^at /, '').replace(/\?[^:)]*(?=:\d)/, '').replace(/https?:\/\/[^/]+/, '');
}

/** Reports a content write that will land as its own revision; once per caller and domain. */
export function reportUnscopedEditorWrite(domain: string, fields: string[]): void {
  const caller = callerOf(new Error().stack);
  const key = `${domain} ${caller}`;
  if (reported.has(key)) return;
  const write = { domain, fields: fields.toSorted(), caller };
  reported.set(key, write);
  log.warn('A write outside any editor action becomes its own Undo step; run it inside the action, its transaction binding, or as a background write', write);
  // Production: one diagnostic event per caller, with field names and the code location only, never values, so late
  // writers the tests do not know show up in the error ledger.
  if (import.meta.env.PROD) {
    void import('../../../diagnostics/diagnosticReporter').then(({ reportRuntimeError }) => reportRuntimeError({
      stage: 'editor_unscoped_write', component: 'EditorMutation',
      message: `Write outside any editor action: ${domain} (${write.fields.join(', ')}) from ${caller}`,
      extra: { domain, fields: write.fields, caller },
    })).catch(() => {});
  }
}

/** The writes reported since the last reset (tests). */
export function getUnscopedEditorWrites(): UnscopedEditorWrite[] { return [...reported.values()]; }
export function resetUnscopedEditorWrites(): void { reported.clear(); }
