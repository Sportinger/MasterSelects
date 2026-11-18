// An export that fails after it encoded frames closes its file after the last good frame instead of
// dropping hours of work; this error carries that file and where it stops, so the person keeps it and
// exports only the rest (2026-11-18).

function formatTimecode(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export class ExportStoppedEarlyError extends Error {
  readonly stoppedBy: unknown;
  readonly encodedFrames: number;
  readonly stopTime: number;
  readonly blob: Blob;

  constructor(stoppedBy: unknown, encodedFrames: number, stopTime: number, blob: Blob) {
    const reason = stoppedBy instanceof Error ? stoppedBy.message : String(stoppedBy);
    super(`Export stopped at ${formatTimecode(stopTime)} (frame ${encodedFrames}): ${reason}. `
      + `The file keeps everything up to there; export the rest from ${formatTimecode(stopTime)} on.`);
    this.name = 'ExportStoppedEarlyError';
    this.stoppedBy = stoppedBy;
    this.encodedFrames = encodedFrames;
    this.stopTime = stopTime;
    this.blob = blob;
  }
}
