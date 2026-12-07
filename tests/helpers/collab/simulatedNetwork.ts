/** Seeded, so a failing run repeats exactly. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export interface LinkConditions { minDelay: number; maxDelay: number; /** Messages may overtake each other. */ reorder: boolean; /** Chance that a message arrives twice. */ duplicate: number }
interface Delivery { at: number; order: number; run: () => void }

/** Network and clock of a test: messages wait in a queue until the test lets time pass. */
export class SimulatedNetwork {
  now = 0;
  private queue: Delivery[] = [];
  private order = 0;
  private readonly lastArrival = new Map<string, number>();
  readonly random: () => number;
  conditions: LinkConditions;
  constructor(random: () => number, conditions: LinkConditions) { this.random = random; this.conditions = conditions; }
  /** Sends a structured copy; `isOpen` is asked on arrival, so a cut connection loses what is under way. */
  send<T>(link: string, message: T, deliver: (message: T) => void, isOpen: () => boolean): void {
    const copy = JSON.stringify(message), { minDelay, maxDelay, reorder, duplicate } = this.conditions;
    for (let copies = this.random() < duplicate ? 2 : 1; copies > 0; copies--) {
      let at = this.now + minDelay + this.random() * (maxDelay - minDelay);
      if (!reorder) { at = Math.max(at, this.lastArrival.get(link) ?? 0); this.lastArrival.set(link, at); }
      this.queue.push({ at, order: this.order++, run: () => { if (isOpen()) deliver(JSON.parse(copy) as T); } });
    }
  }
  get inFlight(): number { return this.queue.length; }
  advance(milliseconds: number): void { this.runUntil(this.now + milliseconds); }
  /** Delivers everything, including replies to what is delivered. */
  settle(): void { for (let steps = 0; this.queue.length; steps++) { if (steps > 200_000) throw new Error('The network does not come to rest'); this.runUntil(Math.min(...this.queue.map(item => item.at))); } }
  private runUntil(time: number): void {
    for (;;) {
      let next: Delivery | null = null;
      for (const item of this.queue) if (item.at <= time && (!next || item.at < next.at || (item.at === next.at && item.order < next.order))) next = item;
      if (!next) break;
      this.queue.splice(this.queue.indexOf(next), 1); this.now = Math.max(this.now, next.at); next.run();
    }
    this.now = Math.max(this.now, time);
  }
}
