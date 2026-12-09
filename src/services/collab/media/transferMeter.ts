import type { MediaTransfer } from '../../../stores/collabStore';
import type { MediaAsk } from './mediaExchange';

const TICK_MS = 500,
  LINGER_MS = 2000,
  SMOOTHING = 0.3;
interface Entry extends Omit<MediaTransfer, 'perSecond'> {
  perSecond: number | null;
  fresh: number;
  lastAt: number;
}

const describe = (ask: MediaAsk): Pick<MediaTransfer, 'kind' | 'media'> & { start?: number; total: number | null } =>
  ask.kind === 'original'
    ? { kind: 'original', media: ask.media, start: ask.start + (ask.before ?? 0), total: ask.size ?? null }
    : ask.kind === 'piece'
      ? { kind: 'preview', media: ask.media, total: null }
      : ask.kind === 'export-part'
        ? { kind: 'export', media: null, start: ask.start, total: null }
        : { kind: 'data', media: null, total: null };

/** Measures the media that arrives on and leaves this device. Reports twice a second while something moves, and an empty list at the end. */
export class TransferMeter {
  private readonly entries = new Map<string, Entry>();
  /** Open requests by transfer. */
  private readonly asked = new Map<string, number>();
  private readonly publish: (transfers: MediaTransfer[]) => void;
  private timer: ReturnType<typeof setInterval> | null = null;
  private tickAt = 0;
  constructor(publish: (transfers: MediaTransfer[]) => void) {
    this.publish = publish;
  }

  private key(direction: MediaTransfer['direction'], device: string, ask: MediaAsk): string {
    const { kind, media } = describe(ask);
    return [direction, device, kind, media].join('|');
  }
  /** A request is open: a transfer that waits for the other device stays visible. Returns its end. */
  waiting(device: string, ask: MediaAsk): () => void {
    const key = this.key('in', device, ask);
    this.asked.set(key, (this.asked.get(key) ?? 0) + 1);
    return () => {
      const left = this.asked.get(key)! - 1;
      if (left) this.asked.set(key, left);
      else this.asked.delete(key);
    };
  }
  /** `count` more bytes of the answer to `ask` have passed, `answered` in all. */
  moved(
    direction: MediaTransfer['direction'],
    device: string,
    ask: MediaAsk,
    count: number,
    answered: number,
    relayed: boolean,
  ): void {
    const key = this.key(direction, device, ask),
      { start, ...what } = describe(ask),
      now = Date.now();
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { ...what, id: key, direction, device, relayed, done: 0, perSecond: null, fresh: 0, lastAt: now };
      this.entries.set(key, entry);
    }
    // Ranges say where they belong, so a part that is sent again does not count twice.
    entry.done = start === undefined ? entry.done + count : Math.max(entry.done, start + answered);
    entry.total ??= what.total;
    entry.relayed = relayed;
    entry.fresh += count;
    entry.lastAt = now;
    if (!this.timer) {
      this.tickAt = now;
      this.timer = setInterval(() => this.tick(), TICK_MS);
    }
  }
  private tick(): void {
    const now = Date.now(),
      seconds = Math.max(0.001, (now - this.tickAt) / 1000);
    this.tickAt = now;
    for (const [key, entry] of this.entries) {
      const current = entry.fresh / seconds;
      entry.fresh = 0;
      entry.perSecond = entry.perSecond === null ? current : entry.perSecond + (current - entry.perSecond) * SMOOTHING;
      if (now - entry.lastAt >= LINGER_MS && !this.asked.has(key)) this.entries.delete(key);
    }
    this.publish(
      [...this.entries.values()].map(({ id, direction, device, kind, media, done, total, relayed, perSecond }) => ({
        id,
        direction,
        device,
        kind,
        media,
        done,
        total,
        relayed,
        perSecond: perSecond ?? 0,
      })),
    );
    if (!this.entries.size) this.stop();
  }
  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  dispose(): void {
    this.stop();
    if (this.entries.size) this.publish([]);
    this.entries.clear();
    this.asked.clear();
  }
}
