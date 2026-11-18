import { describe, expect, it } from 'vitest';
import { exportDiagnostics } from '../../src/services/export/exportDiagnostics';
import { ExportStoppedEarlyError } from '../../src/engine/export/exportStoppedEarly';

describe('long exports', () => {
  // 2026-11-18: Math.max(...frameTimes) overflowed the stack at about 128,000 frames and replaced
  // the result of a 113-minute export.
  it('summarizes a full-length show without overflowing the stack', () => {
    exportDiagnostics.start({ fps: 25 });
    for (let frame = 0; frame < 200_000; frame++) {
      exportDiagnostics.recordFrame({
        frame, time: frame / 25, totalMs: frame === 1234 ? 900 : 40, seekMs: 0, waitMs: 0, buildLayersMs: 0, maskSyncMs: 0,
        ensureLayersMs: 0, renderMs: 0, captureMs: 0, encodeMs: 0, layerCount: 1, activeClipIds: [], activeClipNames: [],
        cutBoundary: false,
      } as never);
    }
    expect(() => exportDiagnostics.finish('success')).not.toThrow();
    const last = exportDiagnostics.snapshot().last as { frames: { all: { count: number; maxMs: number } } };
    expect(last.frames.all).toMatchObject({ count: 200_000, maxMs: 900 });
  });

  it('names where a stopped export ends and keeps its file', () => {
    const blob = new Blob(['partial']);
    const error = new ExportStoppedEarlyError(new Error('decoder lost'), 128_662, 5146.48, blob);
    expect(error.message).toBe('Export stopped at 1:25:46 (frame 128662): decoder lost. '
      + 'The file keeps everything up to there; export the rest from 1:25:46 on.');
    expect(error.blob).toBe(blob);
  });
});
