export type ScrubSettleStage = 'settle' | 'retry' | 'warmup';
export type ScrubSettleReason = 'manual-seek' | 'scrub-stop' | 'playback-stop';

export interface ScrubSettleEntry {
  clipId: string;
  targetTime: number;
  stage: ScrubSettleStage;
  reason: ScrubSettleReason;
  deadlineAt: number;
}

class ScrubSettleState {
  private entries = new Map<string, ScrubSettleEntry>();
  private presenceRevision = 0;

  /**
   * Changes whenever a clip gains or loses its pending settle. The layer builder
   * presents the scrub session while a settle is pending, so the layer cache
   * compares this revision to switch sessions without a playhead change.
   */
  getPresenceRevision(): number {
    return this.presenceRevision;
  }

  private setEntry(entry: ScrubSettleEntry): void {
    if (!this.entries.has(entry.clipId)) {
      this.presenceRevision += 1;
    }
    this.entries.set(entry.clipId, entry);
  }

  begin(clipId: string, targetTime: number, timeoutMs: number, reason?: ScrubSettleReason): void {
    const previous = this.entries.get(clipId);
    this.setEntry({
      clipId,
      targetTime,
      stage: 'settle',
      reason: reason ?? previous?.reason ?? 'manual-seek',
      deadlineAt: performance.now() + timeoutMs,
    });
  }

  markRetry(clipId: string, targetTime: number, timeoutMs: number, reason?: ScrubSettleReason): void {
    const previous = this.entries.get(clipId);
    this.setEntry({
      clipId,
      targetTime,
      stage: 'retry',
      reason: reason ?? previous?.reason ?? 'manual-seek',
      deadlineAt: performance.now() + timeoutMs,
    });
  }

  markWarmup(clipId: string, targetTime: number, timeoutMs: number, reason?: ScrubSettleReason): void {
    const previous = this.entries.get(clipId);
    this.setEntry({
      clipId,
      targetTime,
      stage: 'warmup',
      reason: reason ?? previous?.reason ?? 'manual-seek',
      deadlineAt: performance.now() + timeoutMs,
    });
  }

  get(clipId?: string): ScrubSettleEntry | undefined {
    if (!clipId) {
      return undefined;
    }
    return this.entries.get(clipId);
  }

  isPending(clipId?: string): boolean {
    return !!clipId && this.entries.has(clipId);
  }

  isDue(clipId?: string): boolean {
    const entry = this.get(clipId);
    return !!entry && performance.now() >= entry.deadlineAt;
  }

  resolve(clipId?: string): void {
    if (!clipId) {
      return;
    }
    if (this.entries.delete(clipId)) {
      this.presenceRevision += 1;
    }
  }

  clear(): void {
    if (this.entries.size > 0) {
      this.presenceRevision += 1;
    }
    this.entries.clear();
  }
}

export const scrubSettleState = new ScrubSettleState();
