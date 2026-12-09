import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  classifyMediaType: vi.fn(async () => 'video'),
  calculateFileHash: vi.fn(async () => 'hash-123'),
  getMediaInfo: vi.fn(async () => ({ duration: 12.5, width: 1920, height: 1080 })),
  createThumbnail: vi.fn(async () => undefined),
  handleThumbnailDedup: vi.fn(async () => undefined),
  storeFileHandle: vi.fn(),
  storeHandle: vi.fn(async () => undefined),
  canStoreHandle: vi.fn(async () => true),
  copyToRawFolder: vi.fn(),
  getProxyFrameCount: vi.fn(async () => 0),
  getProxyFrameIndices: vi.fn(async () => new Set<number>()),
  isProjectOpen: vi.fn(() => true),
  requiresProjectLocalMediaCopies: vi.fn(() => false),
  settingsState: { copyMediaToProject: true },
  prepareLottieAsset: vi.fn(async () => ({
    metadata: {
      provider: 'lottie',
      width: 640,
      height: 360,
      fps: 30,
      duration: 4,
      totalFrames: 120,
    },
  })),
  prepareRiveAsset: vi.fn(async () => ({
    metadata: {
      provider: 'rive',
      width: 512,
      height: 512,
      fps: 60,
      duration: 5,
      animationNames: ['Idle'],
      artboardNames: ['Main'],
    },
  })),
}));

vi.mock('../../src/stores/timeline/helpers/mediaTypeHelpers', () => ({
  classifyMediaType: mocks.classifyMediaType,
}));

vi.mock('../../src/stores/mediaStore/helpers/fileHashHelpers', () => ({
  calculateFileHash: mocks.calculateFileHash,
}));

vi.mock('../../src/stores/mediaStore/helpers/mediaInfoHelpers', () => ({
  getMediaInfo: mocks.getMediaInfo,
}));

vi.mock('../../src/stores/mediaStore/helpers/thumbnailHelpers', () => ({
  createThumbnail: mocks.createThumbnail,
  handleThumbnailDedup: mocks.handleThumbnailDedup,
}));

vi.mock('../../src/services/fileSystemService', () => ({
  fileSystemService: {
    storeFileHandle: mocks.storeFileHandle,
  },
}));

vi.mock('../../src/services/projectDB', () => ({
  projectDB: {
    storeHandle: mocks.storeHandle,
    canStoreHandle: mocks.canStoreHandle,
  },
}));

vi.mock('../../src/services/project/ProjectFileService', () => ({
  projectFileService: {
    copyToRawFolder: mocks.copyToRawFolder,
    getProxyFrameCount: mocks.getProxyFrameCount,
    getProxyFrameIndices: mocks.getProxyFrameIndices,
    isProjectOpen: mocks.isProjectOpen,
    requiresProjectLocalMediaCopies: mocks.requiresProjectLocalMediaCopies,
  },
}));

vi.mock('../../src/services/vectorAnimation/lottieMetadata', () => ({
  prepareLottieAsset: mocks.prepareLottieAsset,
}));

vi.mock('../../src/services/vectorAnimation/riveMetadata', () => ({
  prepareRiveAsset: mocks.prepareRiveAsset,
}));

vi.mock('../../src/stores/settingsStore', () => ({
  useSettingsStore: {
    getState: () => mocks.settingsState,
  },
}));

import {
  MediaImportPhaseTimeoutError,
  OPTIONAL_IMPORT_PHASE_LIMIT_MS,
  REQUIRED_IMPORT_PHASE_LIMIT_MS,
  processImport,
} from '../../src/stores/mediaStore/helpers/importPipeline';
import { revokeAllMediaObjectUrls } from '../../src/services/project/mediaObjectUrlManager';
import { resetMediaLinkDurabilityForTests, setCopyingUndurableMedia } from '../../src/services/project/mediaCopy/mediaLinkDurability';
import { dismissProjectMediaCopyNotice, getProjectMediaCopyNotice } from '../../src/services/project/mediaCopy/projectMediaCopyNotices';

/** Stands in for the browser's FileSystemHandle so the durability probe sees real handles. */
class FakeFileSystemHandle {}

function linkedHandle(file: File): FileSystemFileHandle {
  return Object.assign(Object.create(FakeFileSystemHandle.prototype), {
    kind: 'file',
    name: file.name,
    getFile: vi.fn(async () => file),
  }) as FileSystemFileHandle;
}

function createFrameIndexSet(count: number): Set<number> {
  return new Set(Array.from({ length: count }, (_, index) => index));
}

describe('processImport', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.classifyMediaType.mockResolvedValue('video');
    mocks.getMediaInfo.mockResolvedValue({ duration: 12.5, width: 1920, height: 1080 });
    mocks.copyToRawFolder.mockResolvedValue(undefined);
    mocks.getProxyFrameCount.mockResolvedValue(0);
    mocks.getProxyFrameIndices.mockResolvedValue(new Set());
    mocks.isProjectOpen.mockReturnValue(true);
    mocks.requiresProjectLocalMediaCopies.mockReturnValue(false);
    mocks.settingsState.copyMediaToProject = true;
    mocks.canStoreHandle.mockResolvedValue(true);
    vi.stubGlobal('FileSystemHandle', FakeFileSystemHandle);
    resetMediaLinkDurabilityForTests();
    localStorage.clear();
    dismissProjectMediaCopyNotice();
  });

  afterEach(() => {
    revokeAllMediaObjectUrls();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('promotes the project RAW copy to the canonical media source', async () => {
    const originalFile = new File(['original-bytes'], 'clip.mp4', { type: 'video/mp4' });
    const rawCopyFile = new File(['raw-copy-bytes'], 'clip.mp4', { type: 'video/mp4' });
    const rawHandle = {
      name: 'clip.mp4',
      getFile: vi.fn(async () => rawCopyFile),
    } as unknown as FileSystemFileHandle;

    mocks.copyToRawFolder.mockResolvedValue({
      handle: rawHandle,
      relativePath: 'Raw/clip.mp4',
      alreadyExisted: false,
    });

    const createObjectURLSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation((value: Blob | MediaSource) => value === rawCopyFile ? 'blob:raw-copy' : 'blob:original');
    const revokeObjectURLSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => undefined);

    const result = await processImport({
      file: originalFile,
      id: 'media-1',
    });

    expect(result.mediaFile.file).toBe(rawCopyFile);
    expect(result.mediaFile.url).toBe('blob:raw-copy');
    expect(result.mediaFile.projectPath).toBe('Raw/clip.mp4');
    expect(result.mediaFile.hasFileHandle).toBe(true);

    expect(mocks.storeFileHandle).toHaveBeenCalledWith('media-1_project', rawHandle);
    expect(mocks.storeFileHandle).toHaveBeenCalledWith('media-1', rawHandle);
    expect(mocks.storeHandle).toHaveBeenCalledWith('media_media-1_project', rawHandle);
    expect(mocks.storeHandle).toHaveBeenCalledWith('media_media-1', rawHandle);
    expect(mocks.handleThumbnailDedup).toHaveBeenCalledWith('hash-123', undefined, 'media-1');
    expect(revokeObjectURLSpy).not.toHaveBeenCalledWith('blob:original');
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
  });

  it('resolves a background-copy import before the copy finishes, then hands over the durable project copy', async () => {
    const originalFile = new File(['original-bytes'], 'phone.mp4', { type: 'video/mp4' });
    const rawCopyFile = new File(['original-bytes'], 'phone.mp4', { type: 'video/mp4' });
    const rawHandle = { name: 'phone.mp4', getFile: vi.fn(async () => rawCopyFile) } as unknown as FileSystemFileHandle;
    let finishCopy!: (value: unknown) => void;
    mocks.copyToRawFolder.mockReturnValue(new Promise((resolve) => { finishCopy = resolve; }));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:original');

    const result = await processImport({ file: originalFile, id: 'media-bg', forceCopyToProject: true, copyInBackground: true });

    // Placed on the original: no project path yet, the copy is still running and visible as pending.
    expect(result.mediaFile.file).toBe(originalFile);
    expect(result.mediaFile.projectPath).toBeUndefined();
    expect(result.projectCopy).toBeInstanceOf(Promise);
    expect(getProjectMediaCopyNotice()?.pendingFiles).toBe(1);
    expect(getProjectMediaCopyNotice()?.durabilityFiles).toBe(0);
    const reports = (globalThis as { __MS_MEDIA_IMPORT__?: Array<{ kind: string; outcome: string }> }).__MS_MEDIA_IMPORT__ ?? [];
    expect(reports.at(-1)).toMatchObject({ kind: 'background-copy', outcome: 'running' });

    finishCopy({ handle: rawHandle, relativePath: 'Raw/phone.mp4', alreadyExisted: false });
    const copied = await result.projectCopy;
    expect(copied).toMatchObject({ file: rawCopyFile, handle: rawHandle, relativePath: 'Raw/phone.mp4' });
    expect(mocks.storeHandle).toHaveBeenCalledWith('media_media-bg', rawHandle);
    expect(reports.at(-1)).toMatchObject({ kind: 'background-copy', outcome: 'ok' });
    // The copy is durable, but the media do not use it yet: it stays pending (unload guard on) until the
    // switch is recorded and settles its ticket (backgroundProjectCopy).
    expect(getProjectMediaCopyNotice()).toMatchObject({ pendingFiles: 1, copiedFiles: 0, failures: [] });
    copied!.ticket!.done();
    expect(getProjectMediaCopyNotice()).toMatchObject({ pendingFiles: 0, copiedFiles: 1, failures: [] });
  });

  it('settles a started background copy as unused when the import fails afterwards (never orphaned, never "Copied")', async () => {
    const originalFile = new File(['bytes'], 'phone-late-fail.mp4', { type: 'video/mp4' });
    const rawHandle = { name: 'phone-late-fail.mp4', getFile: vi.fn(async () => originalFile) } as unknown as FileSystemFileHandle;
    mocks.copyToRawFolder.mockResolvedValue({ handle: rawHandle, relativePath: 'Raw/phone-late-fail.mp4', alreadyExisted: false });
    // The import fails after the copy started: creating the media's preview URL throws.
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => { throw new Error('no URL'); });
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      await expect(processImport({ file: originalFile, id: 'media-late-fail', forceCopyToProject: true, copyInBackground: true })).rejects.toThrow('no URL');
      expect(mocks.copyToRawFolder).toHaveBeenCalled();
      await vi.waitFor(() => expect(getProjectMediaCopyNotice()?.pendingFiles).toBe(0));
      expect(getProjectMediaCopyNotice()).toMatchObject({ copiedFiles: 0, failures: [] });
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('reports a failed background copy and resolves it to null instead of failing the placed import', async () => {
    const originalFile = new File(['bytes'], 'phone-fail.mp4', { type: 'video/mp4' });
    mocks.copyToRawFolder.mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:original');

    const result = await processImport({ file: originalFile, id: 'media-bg-fail', forceCopyToProject: true, copyInBackground: true });

    expect(result.mediaFile.file).toBe(originalFile);
    await expect(result.projectCopy).resolves.toBeNull();
    expect(getProjectMediaCopyNotice()?.failures).toEqual([{ name: 'phone-fail.mp4', bytes: originalFile.size, message: 'browser storage is full' }]);
  });

  it('keeps waiting for the copy when no background copy is asked for (desktop behaviour)', async () => {
    const originalFile = new File(['bytes'], 'desk.mp4', { type: 'video/mp4' });
    const rawCopyFile = new File(['bytes'], 'desk.mp4', { type: 'video/mp4' });
    mocks.copyToRawFolder.mockResolvedValue({ handle: { name: 'desk.mp4', getFile: async () => rawCopyFile }, relativePath: 'Raw/desk.mp4', alreadyExisted: false });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:raw');

    const result = await processImport({ file: originalFile, id: 'media-desk' });

    expect(result.projectCopy).toBeUndefined();
    expect(result.mediaFile.file).toBe(rawCopyFile);
    expect(result.mediaFile.projectPath).toBe('Raw/desk.mp4');
  });

  it('copies picker files into browser-private projects even when auto-copy is disabled', async () => {
    mocks.settingsState.copyMediaToProject = false;
    mocks.requiresProjectLocalMediaCopies.mockReturnValue(true);
    const originalFile = new File(['original-bytes'], 'ipad-clip.mov', { type: 'video/quicktime' });
    const rawCopyFile = new File(['raw-copy-bytes'], 'ipad-clip.mov', { type: 'video/quicktime' });
    const rawHandle = {
      name: 'ipad-clip.mov',
      getFile: vi.fn(async () => rawCopyFile),
    } as unknown as FileSystemFileHandle;
    mocks.copyToRawFolder.mockResolvedValue({
      handle: rawHandle,
      relativePath: 'Raw/ipad-clip.mov',
      alreadyExisted: false,
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ipad-raw-copy');

    const result = await processImport({ file: originalFile, id: 'media-ipad' });

    expect(mocks.copyToRawFolder).toHaveBeenCalledWith(originalFile, undefined);
    expect(result.mediaFile.file).toBe(rawCopyFile);
    expect(result.mediaFile.projectPath).toBe('Raw/ipad-clip.mov');
  });

  it('keeps source-linked imports when auto-copy is disabled on a persistent picker backend', async () => {
    mocks.settingsState.copyMediaToProject = false;
    mocks.requiresProjectLocalMediaCopies.mockReturnValue(false);
    const file = new File(['desktop-bytes'], 'desktop-clip.mp4', { type: 'video/mp4' });
    const sourceHandle = linkedHandle(file);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:desktop-source');

    const result = await processImport({ file, id: 'media-desktop', handle: sourceHandle });

    expect(mocks.canStoreHandle).toHaveBeenCalledWith(sourceHandle);
    expect(mocks.copyToRawFolder).not.toHaveBeenCalled();
    expect(result.mediaFile.file).toBe(file);
    expect(result.mediaFile.projectPath).toBeUndefined();
    expect(getProjectMediaCopyNotice()).toBeNull();
  });

  it('copies linked imports into the project when the browser cannot store file handles (WebKit)', async () => {
    mocks.settingsState.copyMediaToProject = false;
    mocks.canStoreHandle.mockResolvedValue(false);
    const file = new File(['ipad-bytes'], 'ipad-linked.mov', { type: 'video/quicktime' });
    const rawCopyFile = new File(['ipad-bytes'], 'ipad-linked.mov', { type: 'video/quicktime' });
    mocks.copyToRawFolder.mockResolvedValue({ handle: linkedHandle(rawCopyFile), relativePath: 'Raw/ipad-linked.mov', alreadyExisted: false });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ipad-copy');

    const result = await processImport({ file, id: 'media-ipad-linked', handle: linkedHandle(file) });

    expect(mocks.copyToRawFolder).toHaveBeenCalledWith(file, undefined);
    expect(result.mediaFile.projectPath).toBe('Raw/ipad-linked.mov');
    expect(result.mediaFile.file).toBe(rawCopyFile);
    expect(getProjectMediaCopyNotice()).toMatchObject({ copiedFiles: 1, copiedBytes: file.size, pendingFiles: 0, failures: [] });
  });

  it('keeps media linked by choice when the user turned off copying of undurable links', async () => {
    mocks.settingsState.copyMediaToProject = false;
    mocks.canStoreHandle.mockResolvedValue(false);
    setCopyingUndurableMedia(false);
    const file = new File(['ipad-bytes'], 'ipad-choice.mov', { type: 'video/quicktime' });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ipad-linked');

    const result = await processImport({ file, id: 'media-ipad-choice', handle: linkedHandle(file) });

    expect(mocks.copyToRawFolder).not.toHaveBeenCalled();
    expect(result.mediaFile.projectPath).toBeUndefined();
    expect(getProjectMediaCopyNotice()).toMatchObject({ linkedFiles: 1, copiedFiles: 0 });
  });

  it('reports a failed project copy instead of dropping it silently and keeps the import usable', async () => {
    mocks.settingsState.copyMediaToProject = false;
    const file = new File(['volatile-bytes'], 'volatile.mp4', { type: 'video/mp4' });
    mocks.copyToRawFolder.mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:volatile');

    const result = await processImport({ file, id: 'media-volatile' });

    expect(result.mediaFile.file).toBe(file);
    expect(result.mediaFile.projectPath).toBeUndefined();
    expect(getProjectMediaCopyNotice()?.failures).toEqual([{ name: 'volatile.mp4', bytes: file.size, message: 'browser storage is full' }]);
  });

  it('copies transient picker files into a persistent project for refresh restore', async () => {
    mocks.settingsState.copyMediaToProject = false;
    mocks.requiresProjectLocalMediaCopies.mockReturnValue(false);
    const transientFile = new File(['android-bytes'], 'android-photo.jpg', { type: 'image/jpeg' });
    const rawCopyFile = new File(['android-bytes'], 'android-photo.jpg', { type: 'image/jpeg' });
    const rawHandle = {
      name: rawCopyFile.name,
      getFile: vi.fn(async () => rawCopyFile),
    } as unknown as FileSystemFileHandle;
    mocks.classifyMediaType.mockResolvedValue('image');
    mocks.getMediaInfo.mockResolvedValue({ duration: 5, width: 1920, height: 1080 });
    mocks.copyToRawFolder.mockResolvedValue({
      handle: rawHandle,
      relativePath: 'Raw/android-photo.jpg',
      alreadyExisted: false,
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:android-project-copy');

    const result = await processImport({ file: transientFile, id: 'media-android' });

    expect(mocks.copyToRawFolder).toHaveBeenCalledWith(transientFile, undefined);
    expect(result.mediaFile.file).toBe(rawCopyFile);
    expect(result.mediaFile.projectPath).toBe('Raw/android-photo.jpg');
    expect(result.mediaFile.hasFileHandle).toBe(true);
  });

  it('stores Lottie metadata without using HTML media probing', async () => {
    mocks.classifyMediaType.mockResolvedValue('lottie');
    const lottieFile = new File(['{"v":"5.8.1"}'], 'anim.lottie', {
      type: 'application/zip',
      lastModified: 2,
    });

    const result = await processImport({
      file: lottieFile,
      id: 'media-lottie-1',
    });

    expect(mocks.prepareLottieAsset).toHaveBeenCalledWith(lottieFile);
    expect(mocks.getMediaInfo).not.toHaveBeenCalled();
    expect(result.mediaFile.type).toBe('lottie');
    expect(result.mediaFile.vectorAnimation).toEqual(expect.objectContaining({
      provider: 'lottie',
      width: 640,
      height: 360,
      duration: 4,
    }));
    expect(result.mediaFile.width).toBe(640);
    expect(result.mediaFile.height).toBe(360);
    expect(result.mediaFile.fps).toBe(30);
    expect(result.mediaFile.duration).toBe(4);
  });

  it('stores Rive metadata without using HTML media probing', async () => {
    mocks.classifyMediaType.mockResolvedValue('rive');
    const riveFile = new File(['rive-bytes'], 'anim.riv', {
      type: 'application/octet-stream',
      lastModified: 3,
    });

    const result = await processImport({
      file: riveFile,
      id: 'media-rive-1',
    });

    expect(mocks.prepareRiveAsset).toHaveBeenCalledWith(riveFile);
    expect(mocks.getMediaInfo).not.toHaveBeenCalled();
    expect(result.mediaFile.type).toBe('rive');
    expect(result.mediaFile.vectorAnimation).toEqual(expect.objectContaining({
      provider: 'rive',
      width: 512,
      height: 512,
      duration: 5,
    }));
    expect(result.mediaFile.width).toBe(512);
    expect(result.mediaFile.height).toBe(512);
    expect(result.mediaFile.fps).toBe(60);
    expect(result.mediaFile.duration).toBe(5);
  });

  it('ignores incomplete JPEG proxy frames during import', async () => {
    const result = await processImport({
      file: new File(['video-bytes'], 'clip.mp4', { type: 'video/mp4' }),
      id: 'media-legacy-proxy',
    });

    expect(result.mediaFile.proxyStatus).toBe('none');
    expect(result.mediaFile.proxyFrameCount).toBeUndefined();
    expect(result.mediaFile.proxyProgress).toBeUndefined();
    expect(result.mediaFile.proxyFps).toBeUndefined();
  });

  it('passes authoritative ProRes metadata into thumbnail backend selection', async () => {
    const file = new File(['prores'], 'camera.mov', { type: 'video/quicktime' });
    mocks.getMediaInfo.mockResolvedValue({
      duration: 8,
      width: 1920,
      height: 1080,
      videoCodecId: 'apch',
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:camera');

    await processImport({ file, id: 'media-prores' });

    expect(mocks.createThumbnail).toHaveBeenCalledWith(file, 'video', {
      videoCodecId: 'apch',
      duration: 8,
    });
  });

  it('can finish a media import without waiting for thumbnail generation', async () => {
    const file = new File(['video'], 'ipad-video.mov', { type: 'video/quicktime' });

    const result = await processImport({
      file,
      id: 'media-ipad-fast-import',
      generateThumbnail: false,
    });

    expect(result.mediaFile.thumbnailUrl).toBeUndefined();
    expect(mocks.createThumbnail).not.toHaveBeenCalled();
    expect(mocks.handleThumbnailDedup).not.toHaveBeenCalled();
  });

  describe('steps that never settle', () => {
    afterEach(() => { vi.useRealTimers(); });

    it('finishes an image import without a thumbnail that hangs and fills it in when it arrives', async () => {
      vi.useFakeTimers();
      mocks.classifyMediaType.mockResolvedValue('image');
      let finishThumbnail!: (url: string) => void;
      mocks.createThumbnail.mockReturnValueOnce(new Promise((resolve) => { finishThumbnail = resolve; }));
      mocks.handleThumbnailDedup.mockImplementation(async (_hash: string, url?: string) => url && `managed:${url}`);
      const file = new File(['png'], 'hanging-thumb.png', { type: 'image/png' });

      const pending = processImport({ file, id: 'media-hanging-thumb' });
      await vi.advanceTimersByTimeAsync(OPTIONAL_IMPORT_PHASE_LIMIT_MS);
      const result = await pending;

      expect(result.mediaFile.thumbnailUrl).toBeUndefined();
      expect(mocks.handleThumbnailDedup).not.toHaveBeenCalled();
      expect(result.lateThumbnailUrl).toBeDefined();
      finishThumbnail('blob:raw');
      await expect(result.lateThumbnailUrl).resolves.toBe('managed:blob:raw');
      expect(mocks.handleThumbnailDedup).toHaveBeenCalledTimes(1);
    });

    it('does not wait forever for the thumbnail cache', async () => {
      vi.useFakeTimers();
      mocks.classifyMediaType.mockResolvedValue('image');
      mocks.createThumbnail.mockResolvedValueOnce('blob:raw');
      let finishStore!: (url: string) => void;
      mocks.handleThumbnailDedup.mockReturnValueOnce(new Promise((resolve) => { finishStore = resolve; }));
      const file = new File(['png'], 'hanging-cache.png', { type: 'image/png' });

      const pending = processImport({ file, id: 'media-hanging-cache' });
      await vi.advanceTimersByTimeAsync(OPTIONAL_IMPORT_PHASE_LIMIT_MS);
      const result = await pending;

      expect(result.mediaFile.thumbnailUrl).toBeUndefined();
      finishStore('blob:stored');
      await expect(result.lateThumbnailUrl).resolves.toBe('blob:stored');
    });

    it('fails with a named error when a required step hangs, after saying while it runs that it waits', async () => {
      vi.useFakeTimers();
      mocks.getMediaInfo.mockReturnValueOnce(new Promise(() => undefined));
      const waiting: string[][] = [];
      const file = new File(['video'], 'hanging-probe.mp4', { type: 'video/mp4' });

      const pending = processImport({ file, id: 'media-hanging-probe', onWaiting: (phases) => waiting.push([...phases]) });
      const failure = expect(pending).rejects.toBeInstanceOf(MediaImportPhaseTimeoutError);
      await vi.advanceTimersByTimeAsync(REQUIRED_IMPORT_PHASE_LIMIT_MS);
      await failure;
      await expect(pending).rejects.toThrow("Import step 'metadata' did not finish within 60 s");
      expect(waiting[0]).toEqual(['metadata']);
      expect(waiting.at(-1)).toEqual([]);
      const report = (globalThis as typeof globalThis & { __MS_MEDIA_IMPORT__: Array<{ outcome: string; gaveUp: string[] }> })
        .__MS_MEDIA_IMPORT__.at(-1);
      expect(report).toMatchObject({ outcome: 'failed', gaveUp: ['metadata'] });
    });
  });

  it('preserves serializable container-level video metadata', async () => {
    mocks.getMediaInfo.mockResolvedValue({
      duration: 10,
      width: 1920,
      height: 1080,
      codedWidth: 1920,
      codedHeight: 1088,
      fps: 23.98,
      codec: 'ProRes 422 HQ',
      videoCodecId: 'apch',
      rotation: 0,
      pixelAspectRatio: { numerator: 1, denominator: 1 },
      videoColorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
      hasHighDynamicRange: false,
      canBeTransparent: false,
      hasAudio: true,
    });

    const result = await processImport({
      file: new File(['mov-bytes'], 'camera.mov', { type: 'video/quicktime' }),
      id: 'media-prores',
    });

    expect(result.mediaFile).toMatchObject({
      codec: 'ProRes 422 HQ',
      videoCodecId: 'apch',
      codedWidth: 1920,
      codedHeight: 1088,
      rotation: 0,
      pixelAspectRatio: { numerator: 1, denominator: 1 },
      hasHighDynamicRange: false,
      canBeTransparent: false,
    });
  });

  it('marks an existing JPEG proxy sequence as ready during import', async () => {
    mocks.getProxyFrameIndices.mockResolvedValue(createFrameIndexSet(375));

    const result = await processImport({
      file: new File(['video-bytes'], 'clip.mp4', { type: 'video/mp4' }),
      id: 'media-complete-proxy',
    });

    expect(result.mediaFile.proxyStatus).toBe('ready');
    expect(result.mediaFile.proxyFrameCount).toBe(375);
    expect(result.mediaFile.proxyProgress).toBe(100);
    expect(result.mediaFile.proxyFps).toBe(30);
    expect(result.mediaFile.proxyFormat).toBe('jpeg-sequence');
  });

  it('uses source fps when restoring a complete lower-fps proxy', async () => {
    mocks.getMediaInfo.mockResolvedValue({ duration: 12.5, width: 1920, height: 1080, fps: 24 });
    mocks.getProxyFrameIndices.mockResolvedValue(createFrameIndexSet(300));

    const result = await processImport({
      file: new File(['video-bytes'], 'clip-24fps.mp4', { type: 'video/mp4' }),
      id: 'media-complete-24fps-proxy',
    });

    expect(result.mediaFile.proxyStatus).toBe('ready');
    expect(result.mediaFile.proxyFrameCount).toBe(300);
    expect(result.mediaFile.proxyProgress).toBe(100);
    expect(result.mediaFile.proxyFps).toBe(24);
    expect(result.mediaFile.proxyFormat).toBe('jpeg-sequence');
  });
});
