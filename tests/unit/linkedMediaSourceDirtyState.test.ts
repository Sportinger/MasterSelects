import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const mediaState = {
    files: [] as Array<{
      id: string;
      linkedSources?: Array<{ id: string }>;
      sourceSelection?: { mode: 'auto' | 'original' } | { mode: 'linked'; sourceId: string };
    }>,
  };
  return {
    mediaState,
    markDirty: vi.fn(),
    getLinked: vi.fn(),
    getActive: vi.fn(),
    getOriginal: vi.fn(),
    setActive: vi.fn(),
    getStoredHandle: vi.fn(async () => undefined),
  };
});

vi.mock('../../src/stores/mediaStore', () => ({
  useMediaStore: {
    getState: () => mocks.mediaState,
    setState: (updater: (state: typeof mocks.mediaState) => typeof mocks.mediaState) => {
      const next = updater(mocks.mediaState);
      if (next !== mocks.mediaState) Object.assign(mocks.mediaState, next);
    },
  },
}));

vi.mock('../../src/stores/timeline', () => ({
  useTimelineStore: {
    getState: () => ({ clips: [], updateClip: vi.fn() }),
  },
}));

vi.mock('../../src/services/mediaRuntime/linkedMediaSourceRuntime', () => ({
  linkedMediaSourceRuntime: {
    getActive: mocks.getActive,
    getOriginal: mocks.getOriginal,
    getLinked: mocks.getLinked,
    rememberOriginal: vi.fn(),
    setOriginal: vi.fn(),
    setLinked: vi.fn(),
    setActive: mocks.setActive,
    clearActive: vi.fn(),
  },
}));

vi.mock('../../src/services/mediaRuntime/clipBindings', () => ({
  releaseClipSourceRuntime: vi.fn(),
}));

vi.mock('../../src/services/fileSystemService', () => ({
  fileSystemService: {
    getFileHandle: vi.fn(),
    storeFileHandle: vi.fn(),
  },
}));

vi.mock('../../src/services/projectDB', () => ({
  projectDB: {
    getStoredHandle: mocks.getStoredHandle,
    storeHandle: vi.fn(),
  },
}));

vi.mock('../../src/services/project/ProjectFileService', () => ({
  projectFileService: {
    isProjectOpen: () => true,
    markDirty: mocks.markDirty,
  },
}));

vi.mock('../../src/services/project/mediaObjectUrlManager', () => ({
  createPrimaryMediaObjectUrl: vi.fn(),
  createRenderablePrimaryMediaObjectUrl: vi.fn(async () => 'blob:linked'),
}));

vi.mock('../../src/stores/mediaStore/slices/fileManageSlice', () => ({
  updateTimelineClips: vi.fn(),
}));

vi.mock('../../src/stores/mediaStore/helpers/mediaInfoHelpers', () => ({
  getMediaInfo: vi.fn(),
}));

vi.mock('../../src/stores/mediaStore/helpers/thumbnailHelpers', () => ({
  createThumbnail: vi.fn(),
}));

describe('linked media source dirty state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mediaState.files = [{
      id: 'media-1',
      linkedSources: [{ id: 'source-1' }],
      sourceSelection: { mode: 'linked', sourceId: 'source-1' },
    }];
  });

  it('does not treat post-load runtime restoration as a project edit', async () => {
    const { restoreSelectedMediaSource } = await import('../../src/services/project/linkedMediaSources');
    const filesBeforeRestore = mocks.mediaState.files;

    await expect(restoreSelectedMediaSource('media-1')).resolves.toBe(false);

    expect(mocks.markDirty).not.toHaveBeenCalled();
    expect(mocks.mediaState.files).toBe(filesBeforeRestore);
  });

  it('does not mark an unchanged user source selection dirty', async () => {
    const { selectMediaSource } = await import('../../src/services/project/linkedMediaSources');

    await expect(selectMediaSource('media-1', { mode: 'linked', sourceId: 'source-1' })).resolves.toBe(false);

    expect(mocks.markDirty).not.toHaveBeenCalled();
  });

  it('treats an omitted selection as the unchanged auto default', async () => {
    const { selectMediaSource } = await import('../../src/services/project/linkedMediaSources');
    mocks.mediaState.files[0]!.sourceSelection = undefined;

    await expect(selectMediaSource('media-1', { mode: 'auto' })).resolves.toBe(true);

    expect(mocks.markDirty).not.toHaveBeenCalled();
  });

  it('keeps a changed user source selection persisted and dirty when relinking fails', async () => {
    const { selectMediaSource } = await import('../../src/services/project/linkedMediaSources');
    mocks.mediaState.files[0]!.linkedSources!.push({ id: 'source-2' });

    await expect(selectMediaSource('media-1', { mode: 'linked', sourceId: 'source-2' })).resolves.toBe(false);

    expect(mocks.mediaState.files[0]?.sourceSelection).toEqual({ mode: 'linked', sourceId: 'source-2' });
    expect(mocks.markDirty).toHaveBeenCalledTimes(1);
  });
});

describe('linking a proxy file to existing media', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mediaState.files = [{ id: 'a001' }];
  });

  it('adds the file as a linked proxy, keeps the original identity, and plays the proxy', async () => {
    const { addLinkedMediaSourceFile } = await import('../../src/services/project/linkedMediaSources');
    const file = new File(['h264'], 'A001 H264.mp4', { type: 'video/mp4' });
    mocks.getLinked.mockImplementation(() => ({ file }));

    const sourceId = await addLinkedMediaSourceFile('a001', file);

    expect(sourceId).toMatch(/^linked-/);
    expect(mocks.mediaState.files[0]).toMatchObject({
      id: 'a001',
      linkedSources: [{ id: sourceId, name: 'A001 H264.mp4', role: 'proxy' }],
      sourceSelection: { mode: 'linked', sourceId },
    });
    expect(mocks.markDirty).toHaveBeenCalled();
    // Linking the same file again reuses its entry.
    await expect(addLinkedMediaSourceFile('a001', file)).resolves.toBe(sourceId);
    expect((mocks.mediaState.files[0] as { linkedSources?: unknown[] }).linkedSources).toHaveLength(1);
  });
});

describe('exports with linked proxies', () => {
  it('render the original for the run and return to the proxy afterwards without changing the saved choice', async () => {
    const { withOriginalMediaSources } = await import('../../src/services/project/linkedMediaSources');
    const original = new File(['4k'], 'Totale.MXF');
    const proxy = new File(['hd'], 'Totale Proxy1080.mp4');
    mocks.mediaState.files = [{ id: 'totale', linkedSources: [{ id: 'p', role: 'proxy' } as never], sourceSelection: { mode: 'linked', sourceId: 'p' } }];
    mocks.getActive.mockReturnValue({ kind: 'linked', sourceId: 'p' });
    mocks.getOriginal.mockReturnValue({ file: original });
    mocks.getLinked.mockReturnValue({ file: proxy });

    let fileDuringExport: unknown;
    await withOriginalMediaSources(async () => { fileDuringExport = (mocks.mediaState.files[0] as { file?: File }).file; });

    expect(fileDuringExport).toBe(original);
    expect((mocks.mediaState.files[0] as { file?: File }).file).toBe(proxy);
    expect(mocks.mediaState.files[0]?.sourceSelection).toEqual({ mode: 'linked', sourceId: 'p' });
    expect(mocks.setActive.mock.calls.map((call) => call[1])).toEqual([{ kind: 'original' }, { kind: 'linked', sourceId: 'p' }]);
  });
});

it('reads the selected handle without prompting or writing an editor transaction on reopen', async () => {
  const { openSavedLinkedPlayback } = await import('../../src/services/project/linkedMediaSources');
  const media = { id: 'cam', type: 'video', sourceSelection: { mode: 'linked', sourceId: 'preview' },
    linkedSources: [{ id: 'preview', role: 'proxy' }] } as Parameters<typeof openSavedLinkedPlayback>[0];
  const file = new File(['data'], 'preview.mp4');
  const handle = { kind: 'file', getFile: vi.fn(async () => file), requestPermission: vi.fn(),
    queryPermission: vi.fn().mockResolvedValueOnce('prompt').mockResolvedValue('granted') };
  mocks.getStoredHandle.mockResolvedValue(handle as never);
  mocks.setActive.mockClear();
  expect(await openSavedLinkedPlayback(media, () => true)).toBeUndefined();
  expect(handle.requestPermission).not.toHaveBeenCalled();
  expect(await openSavedLinkedPlayback(media, () => false)).toBeUndefined();
  expect(mocks.setActive).not.toHaveBeenCalled();
  expect(await openSavedLinkedPlayback(media, () => true)).toMatchObject({ file, url: 'blob:linked' });
  expect(mocks.getStoredHandle).toHaveBeenCalledWith('media_cam_linked_preview');
  expect(mocks.setActive).toHaveBeenCalledWith('cam', { kind: 'linked', sourceId: 'preview' });
});
