// Frame threads for the libavcodec WASM decoder: how many a session may use, and
// whether this context can run the pthread build at all. Pure, so the decode worker
// and the main thread share it.
import type { DecodeSessionPolicy } from '../contracts';

/**
 * Frame threads per session by purpose. Measured on 4K portrait HEVC (40 Mbit/s, 12
 * cores): 1 thread 11 fps, 4 threads 31 fps, 8 threads 47 fps, 16 threads 62 fps.
 */
const POLICY_THREAD_CAP: Record<DecodeSessionPolicy, number> = {
  interactive: 8,
  'ram-preview': 8,
  export: 12,
  background: 4,
};

/** Sessions that decode for the picture the user is waiting for keep at least this many. */
const FOREGROUND_FLOOR = 2;

export interface LibavThreadUsage {
  /** Threads held by all threaded sessions. */
  total: number;
  /** Of those, threads held by background sessions (thumbnails, source frames). */
  background: number;
}

/**
 * Threads for a new session. One core stays free for the page, background sessions
 * share at most half of the rest, and a foreground session still gets two threads
 * when the budget is spent: oversubscribed threads only time-share.
 */
export function planLibavThreads(policy: DecodeSessionPolicy, cores: number, usage: LibavThreadUsage): number {
  const budget = Math.max(1, Math.floor(cores) - 1);
  const cap = Math.min(POLICY_THREAD_CAP[policy], budget);
  if (!(cap >= 2)) return 1;
  const remaining = budget - usage.total;
  if (policy === 'background') {
    const share = Math.floor(budget / 2) - usage.background;
    const threads = Math.min(cap, remaining, share);
    return threads >= 2 ? threads : 1;
  }
  return Math.max(FOREGROUND_FLOOR, Math.min(cap, remaining));
}

export interface LibavThreadReservation {
  readonly threads: number;
  release(): void;
}

const usage: LibavThreadUsage = { total: 0, background: 0 };

/** Reserves frame threads for one decode session; release them when the session closes. */
export function reserveLibavThreads(
  policy: DecodeSessionPolicy,
  cores: number = typeof navigator === 'undefined' ? 1 : navigator.hardwareConcurrency || 1,
): LibavThreadReservation {
  const threads = planLibavThreads(policy, cores, usage);
  const held = threads > 1 ? threads : 0;
  usage.total += held;
  if (policy === 'background') usage.background += held;
  let released = false;
  return {
    threads,
    release: () => {
      if (released) return;
      released = true;
      usage.total -= held;
      if (policy === 'background') usage.background -= held;
    },
  };
}

export function getLibavThreadUsage(): LibavThreadUsage {
  return { ...usage };
}

export interface LibavThreadContext {
  crossOriginIsolated: boolean;
  hasSharedArrayBuffer: boolean;
}

/**
 * Why the pthread build cannot run here, or null when it can. Its memory is a
 * SharedArrayBuffer, which browsers hand out to cross-origin isolated pages only.
 */
export function libavThreadsUnavailableReason(context: LibavThreadContext): string | null {
  if (!context.hasSharedArrayBuffer) return 'SharedArrayBuffer is not available in this browser';
  if (!context.crossOriginIsolated) return 'the page is not cross-origin isolated';
  return null;
}
