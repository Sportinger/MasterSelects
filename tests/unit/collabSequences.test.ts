import { afterEach, expect, it, vi } from 'vitest';
import { answerMedia, type MediaOffer } from '../../src/services/collab/media/mediaOffer';
import { newSubfolder, placeFile } from '../../src/services/collab/media/originalDownload';
import { withFrameFiles } from '../../src/services/collab/media/sequenceFrames';
import { createInitialRestoredMediaSource } from '../../src/stores/timeline/serialization/loadStateMediaClipData';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMediaStore, type MediaFile } from '../../src/stores/mediaStore';

vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');

/** A folder in memory that can run out of space. */
class Folder {
  kind = 'directory';
  files = new Map<string, Uint8Array>();
  folders = new Map<string, Folder>();
  space = Infinity;
  name: string;
  constructor(name = '') {
    this.name = name;
  }
  async getFileHandle(name: string, options?: { create?: boolean }) {
    if (!this.files.has(name) && !options?.create) throw new DOMException('', 'NotFoundError');
    if (!this.files.has(name)) this.files.set(name, new Uint8Array());
    return {
      name,
      getFile: async () => fileOf(this.files.get(name)!),
      createWritable: async () => {
        const written: number[] = [];
        return new Sink(written, () => this.files.set(name, Uint8Array.from(written)), this.space);
      },
    };
  }
  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    if (!this.folders.has(name) && !options?.create) throw new DOMException('', 'NotFoundError');
    if (!this.folders.has(name)) this.folders.set(name, new Folder(name));
    return this.folders.get(name)!;
  }
  async removeEntry(name: string) {
    this.files.delete(name);
  }
}
class Sink {
  written: number[];
  done: () => void;
  space: number;
  constructor(written: number[], done: () => void, space: number) {
    this.written = written;
    this.done = done;
    this.space = space;
  }
  close = async () => this.done();
  abort = async () => {};
}
const fileOf = (bytes: Uint8Array) => ({
  size: bytes.length,
  stream: () => ({
    pipeTo: async (sink: Sink) => {
      if (sink.written.length + bytes.length > sink.space) throw new Error('full');
      sink.written.push(...bytes);
    },
  }),
});
const parts = async (folder: Folder) => ({
  file: { size: 4 } as File,
  parts: (await Promise.all(['a.part0', 'a.part1'].map(name => folder.getFileHandle(name)))) as never,
});
const browser = () => {
  const folder = new Folder();
  folder.files.set('a.part0', Uint8Array.of(1, 2)).set('a.part1', Uint8Array.of(3, 4));
  return folder;
};
afterEach(() => useMediaStore.setState({ files: [] }));

it('puts the parts of a large original into one file beside the project and removes them', async () => {
  const from = browser();
  const to = new Folder();
  to.files.set('a.mov', Uint8Array.of(9));
  const placed = await placeFile(to as never, 'a.mov', await parts(from), from as never);
  expect(placed.handle.name).toBe('a 2.mov');
  expect([...to.files.get('a 2.mov')!]).toEqual([1, 2, 3, 4]);
  expect([...to.files.get('a.mov')!]).toEqual([9]);
  expect(from.files.size).toBe(0);
});
it('leaves no half file when the folder is full, and never reuses a folder that is there', async () => {
  const to = new Folder();
  to.space = 3;
  const from = browser();
  await expect(placeFile(to as never, 'a.mov', await parts(from), from as never)).rejects.toThrow('full');
  expect(to.files.size).toBe(0);
  expect((await newSubfolder(to as never, 'walk')).name).toBe('walk');
  expect((await newSubfolder(to as never, 'walk')).name).toBe('walk 2');
});

const frame = (name: string, size: number) => {
  const file = new File([new Uint8Array(size).fill(size)], name);
  file.slice = ((start: number, end: number) => ({
    arrayBuffer: async () => new Uint8Array(Math.min(end, size) - start).fill(size).buffer,
  })) as never;
  return { name, file };
};
const sequence = (frames: object[]) =>
  ({
    id: 's',
    name: 'walk',
    type: 'model',
    parentId: null,
    createdAt: 0,
    file: frame('0.glb', 2).file,
    fileHash: 'h',
    modelSequence: { fps: 30, frameCount: frames.length, frames },
  }) as unknown as MediaFile;
it('offers a 3D sequence with all its frames, and sends each one', async () => {
  const media = sequence([frame('0.glb', 2), frame('1.glb', 3)]);
  useMediaStore.setState({ files: [media] });
  const offer = (await answerMedia({ kind: 'info', media: 's' }, true))?.data as unknown as MediaOffer;
  expect(offer.original?.size).toBe(5);
  expect(offer.frames).toEqual([
    { name: '0.glb', size: 2 },
    { name: '1.glb', size: 3 },
  ]);
  const ask = { kind: 'original' as const, media: 's', start: 0, end: 100 };
  expect((await answerMedia({ ...ask, frame: 1 }, true))?.bytes).toEqual(Uint8Array.of(3, 3, 3));
  expect(await answerMedia(ask, true)).toBeNull();
  useMediaStore.setState({ files: [sequence([frame('0.glb', 2), { name: '1.glb' }])] });
  expect(await answerMedia({ kind: 'info', media: 's' }, true)).toBeNull();
});
it('puts received frames into the sequence without changing what everybody shares', () => {
  const media = sequence([{ name: '0.glb', projectPath: 'Raw/0.glb' }, { name: '1.glb' }]);
  const files = [frame('x', 2).file, frame('y', 3).file];
  expect(withFrameFiles(media, files).modelSequence).toMatchObject({
    fps: 30,
    frames: [
      { name: '0.glb', projectPath: 'Raw/0.glb', file: files[0], modelUrl: expect.any(String) },
      { name: '1.glb', file: files[1], modelUrl: expect.any(String) },
    ],
  });
});
it('keeps the saved settings of a 3D clip whose file is not here yet', () => {
  const none = { createGaussianSplat: () => null, createModel: () => null };
  const saved = { modelSequence: { frames: [] }, modelPrimitiveIndex: 2, modelMaterialSettings: { roughness: 1 } };
  const splat = { gaussianSplatSequence: { frames: [] }, gaussianSplatSettings: { scale: 2 } };
  expect(createInitialRestoredMediaSource({ sourceType: 'model', ...saved } as never, {} as never, none)).toMatchObject(
    saved,
  );
  expect(
    createInitialRestoredMediaSource({ sourceType: 'gaussian-splat', ...splat } as never, {} as never, none),
  ).toMatchObject(splat);
});
it('saves a 3D clip unchanged that was opened before its file and then moved', async () => {
  const media = { id: 'late', name: 'church', type: 'model', parentId: null, createdAt: 0 };
  const splat = { id: 'late-splat', name: 'garden', type: 'gaussian-splat', parentId: null, createdAt: 0 };
  useMediaStore.setState({ files: [media, splat] as unknown as MediaFile[] });
  const common = { trackId: 'v', startTime: 0, duration: 5, inPoint: 0, outPoint: 5, effects: [], is3D: true };
  const kept = {
    model: {
      modelSequence: { fps: 30, frameCount: 1, frames: [{ name: '0.glb' }] },
      modelPrimitiveIndex: 2,
      modelMaterialSettings: { roughness: 1 },
    },
    splat: {
      gaussianSplatSequence: { fps: 30, frameCount: 1, frames: [{ name: '0.ply' }] },
      gaussianSplatSettings: { render: { splatScale: 2 } },
    },
  };
  const clips = [
    { ...common, id: 'model', name: 'church', mediaFileId: 'late', sourceType: 'model', ...kept.model },
    {
      ...common,
      id: 'splat',
      name: 'garden',
      startTime: 6,
      mediaFileId: 'late-splat',
      sourceType: 'gaussian-splat',
      ...kept.splat,
    },
  ];
  const tracks = [{ id: 'v', name: 'Video 1', type: 'video', height: 60, muted: false, visible: true, solo: false }];
  await useTimelineStore
    .getState()
    .loadState({
      tracks,
      clips,
      playheadPosition: 0,
      duration: 60,
      zoom: 50,
      scrollX: 0,
      inPoint: null,
      outPoint: null,
      loopPlayback: false,
    } as never);
  useTimelineStore.setState(state => ({
    clips: state.clips.map(clip => ({ ...clip, startTime: clip.startTime + 20 })),
  }));
  const saved = useTimelineStore.getState().getSerializableState().clips;
  expect(saved.find(clip => clip.id === 'model')).toMatchObject({ startTime: 20, ...kept.model });
  expect(saved.find(clip => clip.id === 'splat')).toMatchObject({ startTime: 26, ...kept.splat });
});
