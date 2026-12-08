import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TimelineClip } from '../../src/stores/timeline/types';

const mocks = vi.hoisted(() => ({ ensure: vi.fn(), resolve: vi.fn(), runtime: { descriptor: {} as { file?: File }, updateDescriptor: vi.fn() } }));
vi.mock('../../src/services/mediaRuntime/runtimePlayback', () => ({ ensureRuntimeFrameProvider: mocks.ensure }));
vi.mock('../../src/services/mediaRuntime/registry', () => ({ mediaRuntimeRegistry: { getRuntime: () => mocks.runtime } }));
vi.mock('../../src/engine/export/clipPreparation/sourceResolution', () => ({
  resolveReadableClipExportFile: mocks.resolve, loadClipFileDataCached: async () => null,
}));

import { startExportCodecProvider } from '../../src/engine/export/clipPreparation/codecProviderStart';
import { loadFastExportSource } from '../../src/engine/export/clipPreparation/fastSourceLoading';

const clip = { id: 'clip', name: '5.mp4' } as TimelineClip;
const source = { type: 'video', runtimeSourceId: 'media:1', runtimeSessionKey: 'export' } as TimelineClip['source'];
const file = new File(['x'], '5.mp4');

beforeEach(() => {
  vi.resetAllMocks();
  mocks.runtime.descriptor = {};
  mocks.runtime.updateDescriptor.mockImplementation((partial: { file: File }) => { mocks.runtime.descriptor = partial; });
  mocks.ensure.mockImplementation(async () => (mocks.runtime.descriptor.file?.size ? { seekExact: vi.fn() } : null));
});

describe('export codec decoder start', () => {
  it.each([undefined, new File([], '5.mp4')])('finds the source file of a clip whose runtime has none after a reload', async placeholder => {
    mocks.runtime.descriptor = { file: placeholder };
    mocks.resolve.mockResolvedValue({ file, header: new Uint8Array(1) });
    await expect(startExportCodecProvider(clip, null, source, 0)).resolves.toHaveProperty('seekExact');
    expect(mocks.runtime.descriptor.file).toBe(file);
  });

  it('asks to reconnect the source when no file can be read', async () => {
    mocks.resolve.mockResolvedValue(null);
    await expect(startExportCodecProvider(clip, null, source, 0)).rejects.toThrow(/"5.mp4" is missing or empty.*relink/);
  });

  it('does not retry a decoder that fails with its file', async () => {
    mocks.runtime.descriptor = { file };
    mocks.ensure.mockResolvedValue(null);
    mocks.resolve.mockResolvedValue({ file, header: new Uint8Array(1) });
    await expect(startExportCodecProvider(clip, null, source, 0)).rejects.toThrow('decoder for clip "5.mp4" could not start');
    expect(mocks.ensure).toHaveBeenCalledOnce();
  });

  it('does not recommend PRECISE mode for an empty source file', async () => {
    mocks.resolve.mockResolvedValue(null);
    const load = loadFastExportSource as unknown as (...args: unknown[]) => Promise<void>;
    await expect(load({}, clip, null, new Map())).rejects.toThrow(/cannot be exported in any mode/);
  });
});
