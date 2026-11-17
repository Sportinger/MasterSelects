import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkExportStorage, describeExportStorageShortfall, maxFittingVideoBitrate } from '../../src/engine/export/exportDiskSpill';

const GB = 1024 ** 3;
const show = { bitrate: 30_000_000, audioBitrate: 256_000, includeAudio: true, startTime: 0, endTime: 6762 };

function storage(quota: number, usage = 0) {
  vi.stubGlobal('navigator', { storage: { estimate: async () => ({ quota, usage }) } });
}

afterEach(() => vi.unstubAllGlobals());

describe('export storage preflight', () => {
  it('names the shortfall and the highest bitrate that fits before the export starts', async () => {
    storage(10 * GB);
    const shortfall = await checkExportStorage(show);
    expect(shortfall).not.toBeNull();
    expect(shortfall!.estimatedBytes).toBeGreaterThan(20 * GB);
    expect(shortfall!.maxVideoBitrate).toBe(maxFittingVideoBitrate(show, 10 * GB));
    const fitting = { ...show, bitrate: shortfall!.maxVideoBitrate };
    expect(await checkExportStorage(fitting)).toBeNull();
    const text = describeExportStorageShortfall(shortfall!);
    expect(text).toMatch(/^Not enough disk space/);
    expect(text).toContain(`${shortfall!.maxVideoBitrate / 1_000_000} Mbps or less`);
  });

  it('stays quiet for exports that fit into memory or into storage', async () => {
    storage(10 * GB);
    expect(await checkExportStorage({ ...show, endTime: 60 })).toBeNull();
    storage(200 * GB);
    expect(await checkExportStorage(show)).toBeNull();
  });
});
