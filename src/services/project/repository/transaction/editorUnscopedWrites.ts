// A content write outside every store action, transaction, batch and background write becomes a revision of its
// own ("Modify timeline"), and so its own Undo step: after an await, in a timer, or as a direct setState from a
// service. Ctrl+Z then takes back that fragment instead of the user's action. Such a write is reported once per
// caller with its fields; tests read the reports and fail on them.
import { Logger } from '../../../logger';
import type { StackCut } from './storeMutationBoundary';

const log = Logger.create('EditorMutation');

export interface UnscopedEditorWrite {
  domain: string;
  fields: string[];
  /** The first frame outside the store plumbing. */
  caller: string;
  /** Where the next frames below the caller are, as chunk:line:column (no names, no values, no query strings). */
  frames: string[];
}

const reported = new Map<string, UnscopedEditorWrite>();
const NEXT_FRAMES = 6;
/** How many frames the store plumbing spans at most between the setters a write enters it through. */
const PLUMBING_DEPTH = 8;
// Only where Error.captureStackTrace is missing (Firefox, Safari): frames of the store and repository plumbing by
// their file names, which a minified build does not keep.
const PLUMBING = /node_modules|storeMutationBoundary|editorMutationRuntime|editorUnscopedWrites|revisionMiddleware|zustand|subscribeWithSelector|\[as setState\]/;

type CaptureStackTrace = (target: object, cut: StackCut) => void;
const v8 = Error as unknown as { captureStackTrace?: CaptureStackTrace; stackTraceLimit?: number };

/**
 * The frames of a stack, each as `at name (place)` or `at place`. V8 writes them so; Firefox and Safari write
 * `name@place` (`@place` or a bare place without a name, `async*name@place` after an await).
 */
const framesOf = (stack: string | undefined): string[] => (stack ?? '').split('\n').map(line => line.trim()).flatMap(line => {
  if (line.startsWith('at ')) return [line];
  const frame = /^(?:async\*)?(?:(.*?)@)?((?:[a-z][a-z0-9+.-]*:\/\/|\/)\S*:\d+:\d+)$/i.exec(line);
  if (!frame) return [];
  // Firefox names a nested function by its path (`outer/</inner`): its own name is the last part.
  const name = frame[1]?.split('/').filter(part => part && part !== '<').at(-1)?.replace(/^<+/, '');
  return [name ? `at ${name} (${frame[2]})` : `at ${frame[2]}`];
});
const nameOf = (frame: string): string | null => /^at (\S.*?) \(/.exec(frame)?.[1] ?? null;
/**
 * Without Error.captureStackTrace (Firefox, Safari): the frames below the setters the write entered through, found
 * by the setters' names, which a minified build keeps in function.name and the stack alike. Null when none is there.
 */
function framesBelowNamedEntry(all: string[], entries: readonly StackCut[]): string[] | null {
  const names = new Set(entries.map(entry => entry.name).filter(name => name.length > 0));
  if (!names.size) return null;
  // Safari names a method by its owner (`Object.setState`).
  const isEntry = (frame: string) => { const name = nameOf(frame); return !!name && names.has(name.replace(/^.*[.\s]/, '')); };
  const first = all.findIndex(isEntry);
  if (first < 0) return null;
  // The setters sit close together; a writer further down with the same short minified name is not one of them.
  let last = first;
  for (let index = first + 1; index < Math.min(all.length, first + PLUMBING_DEPTH); index++) if (isEntry(all[index]!)) last = index;
  return last + 1 < all.length ? all.slice(last + 1) : null;
}
/**
 * The frames below the setter the write entered the plumbing through, whatever the build named its functions: from
 * the innermost entry on the stack, each frame directly above that is a call of another entry is peeled off.
 * Null without Error.captureStackTrace or when no entry is on the stack.
 */
function framesBelowEntry(entries: readonly StackCut[]): string[] | null {
  const capture = v8.captureStackTrace;
  if (!capture || !entries.length) return null;
  const limit = v8.stackTraceLimit;
  try {
    v8.stackTraceLimit = Infinity;
    const cuts = [...new Set(entries)].map(entry => {
      const holder: { stack?: string } = {};
      capture.call(Error, holder, entry);
      return framesOf(holder.stack);
    });
    // An entry not on the stack leaves nothing; the innermost one, called last, leaves the most.
    let frames = cuts.reduce((most, cut) => (cut.length > most.length ? cut : most));
    for (let outer = cuts.find(cut => cut.length === frames.length - 1 && cut[0] === frames[1]); outer && frames.length;
      outer = cuts.find(cut => cut.length === frames.length - 1 && cut[0] === frames[1])) frames = outer;
    return frames.length ? frames : null;
  } finally {
    v8.stackTraceLimit = limit;
  }
}
const tidy = (frame: string): string =>
  frame.replace(/^at /, '').replace(/\?[^:)]*(?=:\d)/, '').replace(/[a-z][a-z0-9+.-]*:\/\/[^/]+/i, '');
/** chunk:line:column of a frame, or null for one without a place (native code, `Promise.all (index 0)`). */
function positionOf(frame: string): string | null {
  const place = /\(?((?:[a-z][a-z0-9+.-]*:\/\/[^/\s]+)?[^\s()]*?):(\d+):(\d+)\)?$/i.exec(tidy(frame));
  return place ? `${place[1]}:${place[2]}:${place[3]}` : null;
}
function locate(entries: readonly StackCut[]): { caller: string; frames: string[] } {
  const stack = framesBelowEntry(entries);
  const own = stack ? null : framesOf(new Error().stack).slice(1);
  const all = stack ?? (own && framesBelowNamedEntry(own, entries)) ?? own ?? [];
  // Behind the cut only middleware of the store can be left; names still help where the build kept them.
  const start = Math.max(0, all.findIndex(line => !PLUMBING.test(line)));
  const caller = all[start];
  return {
    caller: caller ? tidy(caller) : 'unknown caller',
    frames: all.slice(start + 1).map(positionOf).filter((place): place is string => place !== null).slice(0, NEXT_FRAMES),
  };
}

/**
 * Reports a content write that will land as its own revision; once per caller and domain. `entries`: the setters
 * the write can have entered the store through (StoreMutationBoundary.prepare).
 */
export function reportUnscopedEditorWrite(domain: string, fields: string[], entries: readonly StackCut[] = []): void {
  const { caller, frames } = locate(entries);
  const key = `${domain} ${caller}`;
  if (reported.has(key)) return;
  const write = { domain, fields: fields.toSorted(), caller, frames };
  reported.set(key, write);
  log.warn('A write outside any editor action becomes its own Undo step; run it inside the action, its transaction binding, or as a background write', write);
  // Production: one diagnostic event per caller, with field names and code positions only, never values, so late
  // writers the tests do not know show up in the error ledger. The message holds the caller, so it groups per caller.
  if (import.meta.env.PROD) {
    void import('../../../diagnostics/diagnosticReporter').then(({ reportRuntimeError }) => reportRuntimeError({
      stage: 'editor_unscoped_write', component: 'EditorMutation',
      message: `Write outside any editor action: ${domain} (${write.fields.join(', ')}) from ${caller}`,
      extra: { domain, fields: write.fields, caller, frames },
    })).catch(() => {});
  }
}

/** The writes reported since the last reset (tests). */
export function getUnscopedEditorWrites(): UnscopedEditorWrite[] { return [...reported.values()]; }
export function resetUnscopedEditorWrites(): void { reported.clear(); }
