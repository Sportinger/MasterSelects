import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrameExporter } from '../../src/engine/export/FrameExporter';
import { ExportSlotBusyError, logExportFailure } from '../../src/engine/export/exportSlotBusy';
import { releaseExportRunResources, reportExportRunJob } from '../../src/services/timeline/exportRuntimeReporting';
import { Logger } from '../../src/services/logger';

// Production 3.4.3: a second export while a slow one still ran was refused (correct), and the refusal
// arrived as two error groups, "Export error:: Another export is still running in this tab" from
// FrameExporter and "Export failed: Another export…" from the export panel.
const settings = {
  width: 64, height: 64, fps: 30, codec: 'h264', container: 'mp4', bitrate: 1_000_000,
  startTime: 0, endTime: 1, includeAudio: false,
} as const;

afterEach(() => {
  releaseExportRunResources('held-run');
  Logger.clear();
});

describe('a refused second export', () => {
  it('is an ExportSlotBusyError that FrameExporter does not log as an error', async () => {
    reportExportRunJob({ runId: 'held-run', settings, startedAtMs: Date.now() - 7 * 60_000, exportMode: 'fast' });
    Logger.clear();
    const exporter = new FrameExporter(settings);
    const failure = await exporter.export(() => {}).then(() => null, (error: unknown) => error);
    expect(failure).toBeInstanceOf(ExportSlotBusyError);
    expect((failure as Error).message).toContain('a fast export started 7 min ago');
    expect(Logger.getBuffer('ERROR').filter(entry => entry.module === 'FrameExporter')).toEqual([]);
    expect(Logger.getBuffer('WARN').some(entry => entry.module === 'FrameExporter' && entry.message.includes('Export refused'))).toBe(true);
  });

  it('is a warning in the export panels, while other failures stay errors', () => {
    const log = { error: vi.fn(), warn: vi.fn() };
    logExportFailure(log, 'Export failed', new ExportSlotBusyError('a fast export started 48 s ago'));
    expect(log.error).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledWith('Export failed: another export still runs', { held: 'a fast export started 48 s ago' });
    const real = new Error('The browser cannot decode this clip');
    logExportFailure(log, 'Export failed', real);
    expect(log.error).toHaveBeenCalledWith('Export failed', real);
  });
});
