import { Logger } from '../../../logger';
import { RepositoryError, type RepositoryErrorCode } from '../contracts';

/**
 * Tabs of one browser with the same project. One tab writes the files (`WriterSeat`), the others work through it
 * (`FollowerSeat`). A Web Lock decides who writes next when that tab closes, crashes or opens another project.
 */
const log = Logger.create('RepositoryTabs');
/**
 * Raise it whenever the messages between tabs or the rules in `src/collab/operations` change. After a release an
 * open tab still runs the previous editor; tabs of different versions do not work together, the later one opens read-only.
 */
export const TAB_PROTOCOL = 1;
const WHO_MS = 200, ANSWER_MS = 1500, JOIN_MS = 60_000, RETRY_MS = 300, LOST_MS = 4000;
export type TabMethod = 'storage' | 'journal' | 'metadata' | 'view' | 'flush' | 'workspace' | 'collab';
type Wire =
  | { type: 'who' } | { type: 'here'; /** The editor of the writing tab started over. */ again?: boolean }
  | { type: 'join'; to: string; data: unknown }
  | { type: 'message'; to: string; data: unknown }
  | { type: 'call'; to: string; id: string; method: TabMethod; args: unknown[] }
  | { type: 'result'; to: string; id: string; data?: unknown; error?: { code: RepositoryErrorCode | null; message: string } }
  | { type: 'bye' };
type Addressed = Wire & { from: string; version: number };
/** The tab this one worked through is gone and this tab writes now: do it here. */
export class WriterMovedError extends Error {}

export interface TabHost {
  /** Another tab wants to work on the project, or to go on after the writing tab changed. */
  join(tab: string, data: unknown): void;
  left(tab: string): void;
  message(tab: string, data: unknown): void;
  call(method: TabMethod, args: unknown[]): Promise<unknown>;
}
function supported(): boolean {
  const missing = [typeof BroadcastChannel === 'undefined' && 'BroadcastChannel', (typeof navigator === 'undefined' || !navigator.locks) && 'Web Locks'].filter(Boolean);
  if (missing.length) log.warn(`Tabs cannot work together here (missing: ${missing.join(', ')}); a second tab opens the project read-only`);
  return !missing.length;
}
const aliveLock = (tab: string): string => `ms.repository.tab-open:${tab}`;

class TabChannel {
  readonly tab = crypto.randomUUID();
  private readonly channel: BroadcastChannel;
  constructor(name: string, receive: (message: Addressed) => void) {
    this.channel = new BroadcastChannel(name);
    this.channel.onmessage = event => { const message = event.data as Addressed; if (message.version === TAB_PROTOCOL && (!('to' in message) || message.to === this.tab)) receive(message); };
  }
  send(message: Wire): void { this.channel.postMessage({ ...message, from: this.tab, version: TAB_PROTOCOL }); }
  close(): void { this.channel.close(); }
}

/** Serves the other tabs. Requests wait until the editor of this tab is ready (`setHost`). */
export class WriterSeat {
  private host: TabHost | null = null;
  private served = false;
  private waiting: Addressed[] = [];
  private readonly tabs = new Map<string, AbortController>();
  private readonly line: Pick<TabChannel, 'send' | 'close'>;
  private readonly release: () => void;
  constructor(line: Pick<TabChannel, 'send' | 'close'>, release: () => void) { this.line = line; this.release = release; line.send({ type: 'here' }); }
  get followers(): number { return this.tabs.size; }
  static open(name: string): WriterSeat | null {
    if (!supported()) return null;
    const queued = new AbortController();
    let free = (): void => queued.abort();
    // A following tab that waited for this lock hands it on when it finds this tab writing.
    void navigator.locks.request(name, { signal: queued.signal }, () => new Promise<void>(resolve => { free = resolve; })).catch(() => {});
    const line = new TabChannel(name, message => seat.receive(message)), seat: WriterSeat = new WriterSeat(line, () => free());
    return seat;
  }
  setHost(host: TabHost | null): void {
    this.host = host;
    if (!host) return;
    if (this.served) this.line.send({ type: 'here', again: true });
    this.served = true;
    const { waiting } = this; this.waiting = [];
    for (const message of waiting) this.receive(message);
  }
  send(tab: string, data: unknown): void { this.line.send({ type: 'message', to: tab, data }); }
  close(): void { this.host = null; for (const watch of this.tabs.values()) watch.abort(); this.tabs.clear(); this.line.close(); this.release(); }
  receive(message: Addressed): void {
    if (message.type === 'who') { this.line.send({ type: 'here' }); return; }
    if (message.type === 'bye') { this.leave(message.from); return; }
    if (message.type !== 'join' && message.type !== 'message' && message.type !== 'call') return;
    const { host } = this;
    if (!host) { this.waiting.push(message); return; }
    if (message.type === 'join') { this.watch(message.from); host.join(message.from, message.data); }
    else if (message.type === 'message') host.message(message.from, message.data);
    else void host.call(message.method, message.args).then(data => this.line.send({ type: 'result', to: message.from, id: message.id, data }),
      error => this.line.send({ type: 'result', to: message.from, id: message.id, error: { code: error instanceof RepositoryError ? error.code : null, message: error instanceof Error ? error.message : String(error) } }));
  }
  /** The lock of a tab becomes free when it closes, also after a crash. */
  private watch(tab: string): void {
    if (this.tabs.has(tab)) return;
    const watch = new AbortController(); this.tabs.set(tab, watch);
    void navigator.locks.request(aliveLock(tab), { signal: watch.signal }, () => { this.leave(tab); }).catch(() => {});
  }
  private leave(tab: string): void {
    this.waiting = this.waiting.filter(message => message.from !== tab);
    const watch = this.tabs.get(tab);
    if (!watch) return;
    this.tabs.delete(tab); watch.abort(); this.host?.left(tab);
  }
}

export interface FollowerEvents {
  message(data: unknown): void;
  /** What to tell a tab that took over writing. */
  rejoin(): unknown;
  /** The writing tab is gone. Resolves false when another tab was faster. */
  takeOver(): Promise<boolean>;
  /** This tab writes now. */
  promoted(seat: WriterSeat): void;
  /** The project has left the editor of this tab; only its session still has to close. */
  left(): boolean;
  /** Nobody this tab can work through writes, and something else holds the files (a tab with another editor version). */
  lost(): void;
}
/** Works through the tab that writes the files, and takes its place when it is gone. */
export class FollowerSeat {
  private readonly line: TabChannel;
  private writer: string | null = null;
  private events: FollowerEvents | null = null;
  private early: unknown[] = [];
  private heard: (() => void) | null = null;
  private seat: WriterSeat | null = null;
  private closed = false;
  private readonly calls = new Map<string, { method: TabMethod; args: unknown[]; resolve(value: unknown): void; reject(error: unknown): void }>();
  private readonly queue = new AbortController();
  private orphanedSince: number | null = null;
  private free: (() => void) | null = null;
  private freeAlive: () => void = () => {};
  private readonly name: string;
  private constructor(name: string) {
    this.name = name; this.line = new TabChannel(name, message => this.receive(message));
    void navigator.locks.request(aliveLock(this.line.tab), () => this.closed ? undefined : new Promise<void>(resolve => { this.freeAlive = resolve; }));
  }
  /** Null when the tab that writes does not answer: an older editor, a frozen tab or another program. */
  static async join(name: string, signal?: AbortSignal): Promise<FollowerSeat | null> {
    if (!supported()) return null;
    const seat = new FollowerSeat(name);
    const until = async (done: () => boolean, ms: number, ask?: () => void): Promise<boolean> => {
      for (const end = Date.now() + ms; !done() && Date.now() < end && !signal?.aborted;) { ask?.(); await new Promise<void>(resolve => { const timer = setTimeout(resolve, WHO_MS); seat.heard = () => { clearTimeout(timer); resolve(); }; }); }
      return done() && !signal?.aborted;
    };
    if (await until(() => seat.writer !== null, ANSWER_MS, () => seat.line.send({ type: 'who' }))) {
      seat.line.send({ type: 'join', to: seat.writer!, data: null });
      if (await until(() => seat.early.length > 0, JOIN_MS)) return seat;
    }
    seat.close(); return null;
  }
  /** The first message: the state this tab starts from. */
  get first(): unknown { return this.early[0]; }
  /** Delivers everything after `first`. */
  start(events: FollowerEvents): void {
    this.events = events;
    const early = this.early.slice(1); this.early = [];
    for (const data of early) events.message(data);
    void this.waitForTurn();
  }
  post(data: unknown): void { if (this.writer) this.line.send({ type: 'message', to: this.writer, data }); }
  call<T>(method: TabMethod, args: unknown[] = []): Promise<T> {
    if (this.seat) return Promise.reject(new WriterMovedError('This tab writes the project now'));
    if (this.closed) return Promise.reject(new RepositoryError('ownership', 'The project was closed in this tab'));
    return new Promise<T>((resolve, reject) => {
      const id = crypto.randomUUID();
      this.calls.set(id, { method, args, resolve: value => resolve(value as T), reject });
      if (this.writer) try { this.line.send({ type: 'call', to: this.writer, id, method, args }); } catch (error) { this.calls.delete(id); reject(error); }
    });
  }
  close(): void {
    if (this.closed) return;
    this.closed = true; this.queue.abort(); this.freeAlive();
    for (const call of this.calls.values()) call.reject(new RepositoryError('ownership', 'The project was closed in this tab'));
    this.calls.clear();
    if (this.seat) this.seat.close(); else { this.line.send({ type: 'bye' }); this.line.close(); this.free?.(); }
  }
  private receive(message: Addressed): void {
    if (this.seat) { this.seat.receive(message); return; }
    if (message.type === 'here') {
      const moved = this.writer !== null && this.writer !== message.from, changed = moved || message.again === true && this.events !== null;
      this.writer = message.from; this.orphanedSince = null; this.heard?.();
      if (!changed) return;
      this.line.send({ type: 'join', to: message.from, data: this.events?.rejoin() ?? null });
      if (moved) for (const [id, { method, args }] of this.calls) this.line.send({ type: 'call', to: message.from, id, method, args });
    } else if (message.type === 'message' && message.from === this.writer) {
      if (this.events) this.events.message(message.data); else { this.early.push(message.data); this.heard?.(); }
    } else if (message.type === 'result') {
      const call = this.calls.get(message.id); this.calls.delete(message.id);
      if (message.error) call?.reject(message.error.code ? new RepositoryError(message.error.code, message.error.message) : new Error(message.error.message)); else call?.resolve(message.data);
    }
  }
  private async waitForTurn(): Promise<void> {
    while (!this.closed && !this.seat) {
      await navigator.locks.request(this.name, { signal: this.queue.signal }, async () => {
        if (this.closed) return;
        if (!await this.tryTakeOver()) { this.endWaiting(); return; }
        await new Promise<void>(resolve => { this.free = resolve; this.promote(() => resolve()); });
      }).catch(error => { if (!this.closed) log.warn('Waiting for the writing tab failed', error); });
      if (!this.closed && !this.seat) await new Promise(resolve => setTimeout(resolve, RETRY_MS));
    }
  }
  /** This tab had its turn and may not write: what waits for a writer must not wait forever. */
  private endWaiting(): void {
    if (this.closed) return;
    const told = this.orphanedSince === -Infinity, left = this.events!.left();
    this.orphanedSince ??= Date.now();
    const lost = Date.now() - this.orphanedSince >= LOST_MS;
    if (!left && !lost) return;
    const calls = [...this.calls.values()]; this.calls.clear();
    // A project saves before it leaves the editor, so closing it has nothing more to save.
    for (const call of calls) if (call.method === 'flush') call.resolve(null); else call.reject(new RepositoryError('ownership', 'The tab that wrote the project is gone'));
    if (lost && !left && !told) { this.orphanedSince = -Infinity; log.warn('The writing tab is gone and another editor holds the project; this tab becomes read-only'); this.events!.lost(); }
  }
  private async tryTakeOver(): Promise<boolean> {
    try { return await this.events!.takeOver(); } catch (error) { log.error('This tab could not continue writing the project', error); return false; }
  }
  private promote(release: () => void): void {
    this.seat = new WriterSeat(this.line, release);
    const calls = [...this.calls.values()]; this.calls.clear();
    for (const call of calls) call.reject(new WriterMovedError('This tab writes the project now'));
    log.info('The writing tab is gone; this tab continues'); this.events!.promoted(this.seat);
  }
}

/** Set by the editor: a following tab cannot go on and has to reopen its project read-only. */
export const tabRecovery: { lost: ((unsavedEdits: boolean) => void) | null } = { lost: null };
