import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MEDIA_IMPORT_REPORT_LIMIT,
  STALLED_MEDIA_IMPORT_PHASE_MS,
  beginMediaImportTiming,
  formatMediaImportReport,
} from '../../src/stores/mediaStore/helpers/importPhaseTimings';

type ImportWindow = typeof globalThis & { __MS_MEDIA_IMPORT__?: unknown[] };

describe('media import phase timings', () => {
  beforeEach(() => {
    delete (globalThis as ImportWindow).__MS_MEDIA_IMPORT__;
  });

  it('records marked and timed phases, the total and the outcome on window.__MS_MEDIA_IMPORT__', async () => {
    let clock = 100;
    const timer = beginMediaImportTiming('pipeline', 'video', 30_000_000, () => clock);
    clock = 350;
    timer.mark('classify');
    const value = await timer.time('copy', async () => {
      clock = 2350;
      return 'copied';
    });
    expect(value).toBe('copied');
    clock = 2400;
    const report = timer.finish('ok');
    expect(report).toEqual({
      kind: 'pipeline', mediaType: 'video', bytes: 30_000_000, startedAt: 100,
      phases: [{ phase: 'classify', ms: 250 }, { phase: 'copy', ms: 2000 }], totalMs: 2300, outcome: 'ok',
      waitingOn: [], gaveUp: [],
    });
    expect((globalThis as ImportWindow).__MS_MEDIA_IMPORT__).toEqual([report]);
    expect(formatMediaImportReport(report)).toBe('classify 250 · copy 2000 (total 2300 ms)');
  });

  it('keeps the time of a phase that throws and ignores phases after finish', async () => {
    let clock = 0;
    const timer = beginMediaImportTiming('phone-add', 'video/mp4', 1, () => clock);
    await expect(timer.time('metadata', async () => { clock = 40; throw new Error('probe failed'); })).rejects.toThrow('probe failed');
    const report = timer.finish('failed');
    timer.mark('late');
    expect(timer.finish('ok')).toBe(report);
    expect(report.phases).toEqual([{ phase: 'metadata', ms: 40 }]);
    expect(report.outcome).toBe('failed');
  });

  it('keeps only the latest reports', () => {
    for (let index = 0; index < MEDIA_IMPORT_REPORT_LIMIT + 3; index++) beginMediaImportTiming('pipeline', 'image', index).finish('ok');
    const list = (globalThis as ImportWindow).__MS_MEDIA_IMPORT__ as Array<{ bytes: number }>;
    expect(list).toHaveLength(MEDIA_IMPORT_REPORT_LIMIT);
    expect(list[0].bytes).toBe(3);
  });

  describe('phases that take too long', () => {
    afterEach(() => { vi.useRealTimers(); });

    it('reports a phase still running after 15 s while it runs, and clears it when it settles', async () => {
      vi.useFakeTimers();
      const waiting: string[][] = [];
      const timer = beginMediaImportTiming('pipeline', 'image', 10, undefined, { onWaiting: (phases) => waiting.push([...phases]) });
      let finishStore!: (value: string) => void;
      const stored = timer.time('thumbnail_store', new Promise<string>((resolve) => { finishStore = resolve; }));
      await vi.advanceTimersByTimeAsync(STALLED_MEDIA_IMPORT_PHASE_MS - 1);
      expect(timer.report.waitingOn).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(timer.report.waitingOn).toEqual(['thumbnail_store']);
      expect(timer.report.outcome).toBe('running');
      finishStore('url');
      await expect(stored).resolves.toBe('url');
      expect(timer.report.waitingOn).toEqual([]);
      expect(waiting).toEqual([['thumbnail_store'], []]);
    });

    it('stops waiting at the limit, keeps the late result and names the phase', async () => {
      vi.useFakeTimers();
      const timer = beginMediaImportTiming('pipeline', 'image', 10);
      let finishThumbnail!: (value: string) => void;
      const work = new Promise<string>((resolve) => { finishThumbnail = resolve; });
      const outcome = timer.within('thumbnail', work, 5_000);
      await vi.advanceTimersByTimeAsync(5_000);
      const result = await outcome;
      expect(result.settled).toBe(false);
      expect(timer.report.gaveUp).toEqual(['thumbnail']);
      expect(timer.report.phases.map((entry) => entry.phase)).toEqual(['thumbnail (gave up)']);
      finishThumbnail('late-url');
      if (result.settled) throw new Error('expected a late result');
      await expect(result.late).resolves.toBe('late-url');
      expect(timer.report.phases).toHaveLength(1);
    });

    it('resolves a phase that settles inside its limit and rejects one that fails inside it', async () => {
      const timer = beginMediaImportTiming('pipeline', 'image', 10);
      await expect(timer.within('hash', Promise.resolve('h'), 1_000)).resolves.toEqual({ settled: true, value: 'h' });
      await expect(timer.within('classify', Promise.reject(new Error('bad')), 1_000)).rejects.toThrow('bad');
      expect(timer.report.gaveUp).toEqual([]);
    });
  });
});
