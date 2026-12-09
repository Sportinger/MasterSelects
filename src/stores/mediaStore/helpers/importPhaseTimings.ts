// Always-on phase timings of a media import. Each import keeps one report with the milliseconds of
// its phases (metadata probe, thumbnail, hash, copy into the project, ...) on
// window.__MS_MEDIA_IMPORT__ (last 12), logs it at info level and warns once when it was slow, so a
// real-device run (remote DevTools, the device harness, bridge getLogs) shows where an import's time
// went. Machine fields only: the media kind, the byte size and phase names, never a file name or path.

import { Logger } from '../../../services/logger';

const log = Logger.create('MediaImportTimings');

/** Reports kept on the window. */
export const MEDIA_IMPORT_REPORT_LIMIT = 12;
/** An import slower than this files one warning with its phases. */
export const SLOW_MEDIA_IMPORT_MS = 8_000;
/** A phase still running after this is reported while it runs (log, report.waitingOn, onWaiting). */
export const STALLED_MEDIA_IMPORT_PHASE_MS = 15_000;

export interface MediaImportPhase {
  phase: string;
  ms: number;
}

export interface MediaImportReport {
  /** Who started it: 'pipeline' (one file through processImport) or a caller like 'phone-add'. */
  kind: string;
  mediaType: string;
  bytes: number;
  /** performance.now() at the start. */
  startedAt: number;
  phases: MediaImportPhase[];
  totalMs: number;
  outcome: 'ok' | 'failed' | 'running';
  /** Phases running longer than STALLED_MEDIA_IMPORT_PHASE_MS right now (empty once they settle). */
  waitingOn: string[];
  /** Phases the import stopped waiting for (their limit ran out). */
  gaveUp: string[];
}

/** A phase did not settle within its limit. */
export type MediaImportPhaseOutcome<T> = { settled: true; value: T } | { settled: false; late: Promise<T> };

export interface MediaImportTimingHooks {
  /** Called whenever the set of phases waited on for too long changes (empty when none is left). */
  onWaiting?: (phases: readonly string[]) => void;
}

type ImportWindow = typeof globalThis & { __MS_MEDIA_IMPORT__?: MediaImportReport[] };

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function reports(): MediaImportReport[] {
  const holder = globalThis as ImportWindow;
  holder.__MS_MEDIA_IMPORT__ ??= [];
  return holder.__MS_MEDIA_IMPORT__;
}

/** 'probe 820 · hash 12 · copy 2100 (total 3050 ms)'. */
export function formatMediaImportReport(report: Pick<MediaImportReport, 'phases' | 'totalMs'>): string {
  return `${report.phases.map((entry) => `${entry.phase} ${Math.round(entry.ms)}`).join(' · ')} (total ${Math.round(report.totalMs)} ms)`;
}

export interface MediaImportTimer {
  /** Closes the running phase (time since the previous mark) under `phase`. */
  mark(phase: string): void;
  /** Adds an already measured phase (e.g. a sub-phase reported by the project copy). */
  add(phase: string, ms: number): void;
  /** Adds the time `work` takes as `phase`; returns its result (also when it throws, the time is kept). */
  time<T>(phase: string, work: Promise<T> | (() => Promise<T>)): Promise<T>;
  /**
   * Like `time`, but stops waiting after `limitMs`: then resolves `{ settled: false, late }`, files a
   * warning and lists the phase in `gaveUp`. The work keeps running; `late` is its eventual result.
   * A rejection inside the limit rejects.
   */
  within<T>(phase: string, work: Promise<T>, limitMs: number): Promise<MediaImportPhaseOutcome<T>>;
  finish(outcome: 'ok' | 'failed'): MediaImportReport;
  readonly report: MediaImportReport;
}

/**
 * Starts a report. Phases added with `time` may overlap (parallel work); `mark` measures from the
 * previous mark. Both are rounded to whole milliseconds.
 */
export function beginMediaImportTiming(
  kind: string,
  mediaType: string,
  bytes: number,
  clock: () => number = now,
  hooks: MediaImportTimingHooks = {},
): MediaImportTimer {
  const startedAt = clock();
  let last = startedAt;
  let finished = false;
  const report: MediaImportReport = {
    kind, mediaType, bytes, startedAt: Math.round(startedAt), phases: [], totalMs: 0, outcome: 'running', waitingOn: [], gaveUp: [],
  };
  const describe = () => `${kind} ${mediaType} ${(bytes / 1e6).toFixed(1)} MB`;
  const setWaiting = (next: string[]) => {
    report.waitingOn = next;
    hooks.onWaiting?.(next);
  };
  // Reports a phase that runs too long while it runs: an import that never ends must not stay silent.
  const watch = (phase: string, at: number) => {
    let stalled = false;
    const timer = setTimeout(() => {
      if (finished) return;
      stalled = true;
      log.warn(`Media import still waiting on '${phase}' after ${Math.round((clock() - at) / 1000)} s: ${describe()}`);
      setWaiting([...report.waitingOn, phase]);
    }, STALLED_MEDIA_IMPORT_PHASE_MS);
    return () => {
      clearTimeout(timer);
      if (!stalled) return;
      const index = report.waitingOn.indexOf(phase);
      if (index >= 0) setWaiting(report.waitingOn.filter((_, i) => i !== index));
    };
  };
  const list = reports();
  list.push(report);
  if (list.length > MEDIA_IMPORT_REPORT_LIMIT) list.splice(0, list.length - MEDIA_IMPORT_REPORT_LIMIT);
  const add = (phase: string, ms: number) => {
    if (!finished) report.phases.push({ phase, ms: Math.round(ms) });
  };
  return {
    report,
    add,
    mark(phase) {
      const at = clock();
      add(phase, at - last);
      last = at;
    },
    async time(phase, work) {
      const at = clock();
      const stopWatching = watch(phase, at);
      try {
        return await (typeof work === 'function' ? work() : work);
      } finally {
        stopWatching();
        add(phase, clock() - at);
      }
    },
    within(phase, work, limitMs) {
      const at = clock();
      const stopWatching = watch(phase, at);
      return new Promise((resolve, reject) => {
        let decided = false;
        const limit = setTimeout(() => {
          decided = true;
          stopWatching();
          add(`${phase} (gave up)`, clock() - at);
          report.gaveUp.push(phase);
          log.warn(`Media import stopped waiting on '${phase}' after ${Math.round(limitMs / 1000)} s: ${describe()}`);
          resolve({ settled: false, late: work });
        }, limitMs);
        work.then((value) => {
          if (decided) return;
          decided = true;
          clearTimeout(limit);
          stopWatching();
          add(phase, clock() - at);
          resolve({ settled: true, value });
        }, (error: unknown) => {
          if (decided) return;
          decided = true;
          clearTimeout(limit);
          stopWatching();
          add(phase, clock() - at);
          reject(error);
        });
      });
    },
    finish(outcome) {
      if (finished) return report;
      finished = true;
      if (report.waitingOn.length) setWaiting([]);
      report.totalMs = Math.round(clock() - startedAt);
      report.outcome = outcome;
      const line = `${describe()}: ${formatMediaImportReport(report)}`;
      if (report.totalMs > SLOW_MEDIA_IMPORT_MS) log.warn(`Slow media import: ${line}`);
      else log.info(`Media import ${outcome}: ${line}`);
      return report;
    },
  };
}
