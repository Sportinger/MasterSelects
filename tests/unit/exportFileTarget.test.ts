import { afterEach, describe, expect, it, vi } from 'vitest';
import { openExportDiskSpill } from '../../src/engine/export/exportDiskSpill';
import { clearExportFileTarget, isExportSavedToFile, setExportFileTarget } from '../../src/engine/export/exportFileTarget';

function pickedFile() {
  const writes: Array<{ position: number; size: number }> = [];
  const writable = {
    write: vi.fn(async (chunk: { position: number; data: Uint8Array }) => { writes.push({ position: chunk.position, size: chunk.data.byteLength }); }),
    close: vi.fn(async () => undefined),
    abort: vi.fn(async () => undefined),
  };
  const handle = {
    name: 'Ute.mp4',
    createWritable: vi.fn(async () => writable),
    getFile: vi.fn(async () => new File([new Uint8Array(8)], 'Ute.mp4')),
    remove: vi.fn(async () => undefined),
  } as unknown as FileSystemFileHandle;
  return { handle, writes, writable };
}

afterEach(() => { clearExportFileTarget(); vi.unstubAllGlobals(); });

describe('export straight into a picked file', () => {
  it('writes a too-large export into the picked file, ignoring the browser storage limit', async () => {
    vi.stubGlobal('navigator', { storage: { estimate: async () => ({ quota: 10 * 1024 ** 3, usage: 0 }) } });
    const { handle, writes, writable } = pickedFile();
    setExportFileTarget(handle);
    const spill = await openExportDiskSpill(27 * 1024 ** 3);
    expect(spill).not.toBeNull();
    const writer = spill!.writable.getWriter();
    await writer.write({ type: 'write', position: 0, data: new Uint8Array(4) });
    await writer.write({ type: 'write', position: 4, data: new Uint8Array(4) });
    await writer.close();
    const blob = await spill!.finish('video/mp4');
    expect(writes).toEqual([{ position: 0, size: 4 }, { position: 4, size: 4 }]);
    expect(writable.close).toHaveBeenCalled();
    expect(isExportSavedToFile(blob)).toBe(true);
  });

  it('keeps the picked file when the export fails', async () => {
    vi.stubGlobal('navigator', { storage: { estimate: async () => ({ quota: 10 * 1024 ** 3, usage: 0 }) } });
    const { handle, writable } = pickedFile();
    setExportFileTarget(handle);
    const spill = await openExportDiskSpill(27 * 1024 ** 3);
    await spill!.discard();
    expect(writable.abort).toHaveBeenCalled();
    expect((handle as unknown as { remove: ReturnType<typeof vi.fn> }).remove).not.toHaveBeenCalled();
  });

  it('still refuses a too-large export without a picked file', async () => {
    vi.stubGlobal('navigator', { storage: { estimate: async () => ({ quota: 10 * 1024 ** 3, usage: 0 }), getDirectory: async () => { throw new Error('no opfs'); } } });
    await expect(openExportDiskSpill(27 * 1024 ** 3)).rejects.toThrow();
  });
});
