// Chrome takes a hardware encoder away from a background tab that gave it no work for 90 s
// ("Codec reclaimed due to inactivity", QuotaExceededError): blink's ReclaimableCodec, with an
// encoder pressure threshold of 0. A slow source in a hidden tab can starve the encoder that long.
// encode() and flush() both count as work, and a flush also hands out the frames the encoder still
// holds, so a reclaim after it loses nothing.

/** Well below 90 s: background timers may fire only once a minute. */
export const ENCODER_IDLE_FLUSH_MS = 15_000;

export function isCodecReclaimed(error: { name?: string } | null): boolean {
  return error?.name === 'QuotaExceededError';
}

/** Flushes an idle encoder, again and again until it gets the next frame. */
export class EncoderIdleFlush {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly flush: () => Promise<void>;

  constructor(flush: () => Promise<void>) {
    this.flush = flush;
  }

  /** Call after every submitted frame. */
  restart(): void {
    this.stop();
    this.timer = setTimeout(() => {
      this.timer = null;
      // A failed flush is the encoder's error callback's business.
      void this.flush().catch(() => undefined);
      this.restart();
    }, ENCODER_IDLE_FLUSH_MS);
  }

  stop(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}

/** Stream headers (avcC/hvcC) are written once per file, so a replacement encoder must repeat them. */
export function sameDecoderDescription(a: AllowSharedBufferSource | undefined, b: AllowSharedBufferSource | undefined): boolean {
  if (!a || !b) return !a && !b;
  const bytes = (source: AllowSharedBufferSource) => ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);
  const left = bytes(a);
  const right = bytes(b);
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
