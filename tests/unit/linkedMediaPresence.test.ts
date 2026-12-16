import { beforeEach, expect, it, vi } from 'vitest';
import { hasLinkedMediaLocation } from '../../src/services/project/load/linkedMediaPresence';

const handles = vi.hoisted(() => ({ project: vi.fn(), file: vi.fn(), root: vi.fn() }));
vi.mock('../../src/services/project/mediaSourceResolver', () => ({ getStoredProjectFileHandle: handles.project }));
vi.mock('../../src/services/fileSystemService', () => ({ fileSystemService: { getFileHandle: () => undefined } }));
vi.mock('../../src/services/projectDB', () => ({ projectDB: { getStoredHandle: handles.file } }));
vi.mock('../../src/services/project/mediaSourceRoots', () => ({ readProjectMediaSourceFile: handles.root }));

const item = { id: 'm', name: 'video.mp4', sourceRootId: 'root', sourceRelativePath: 'Video/video.mp4' } as Parameters<typeof hasLinkedMediaLocation>[0];
const raw = new Set(['embedded.mp4']);
beforeEach(() => {
  vi.resetAllMocks();
  handles.file.mockResolvedValue(null);
});

it('checks the raw file index without opening repository blobs', async () => {
  expect(await hasLinkedMediaLocation({ ...item, projectPath: 'Raw/embedded.mp4' }, raw)).toBe(true);
  expect(handles.project).not.toHaveBeenCalled();
});

it('only reads metadata for external files and falls back from an expired handle', async () => {
  handles.project.mockResolvedValue({ kind: 'file', getFile: async () => { throw new Error('gone'); } });
  // A size property is sufficient even for a very large file. No read API is available.
  handles.file.mockResolvedValue({ kind: 'file', getFile: async () => ({ size: 120e9 }) });
  expect(await hasLinkedMediaLocation(item, raw)).toBe(true);
  expect(handles.root).not.toHaveBeenCalled();
});

it('tries the saved folder and rejects empty or absent files', async () => {
  handles.root.mockResolvedValueOnce({ file: { size: 0 } }).mockResolvedValueOnce(null).mockResolvedValueOnce({ file: { size: 3 } });
  expect(await hasLinkedMediaLocation(item, raw)).toBe(false);
  expect(await hasLinkedMediaLocation(item, raw)).toBe(false);
  expect(await hasLinkedMediaLocation(item, raw)).toBe(true);
  expect(handles.root).toHaveBeenCalledWith('root', 'Video/video.mp4');
});
