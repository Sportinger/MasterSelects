import { File as NodeFile } from 'node:buffer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CloudSeal, openBlock, openPiece, sealBlock, sealPiece } from '../../src/collab/media/cloudSeal';
import { BLOCK, PART_BLOCKS, SEALED_BLOCK, type CloudMediaKind } from '../../src/collab/media/cloudFormat';
import { createRoomKey } from '../../src/collab/room/seal';

const ROOM = 'room-0123456789-abcdefgh';
const record = { roomId: ROOM, deviceId: 'device-a', key: createRoomKey() };
const entities = new Map<string, unknown>([['artifact-manifest:waves-1', {}]]);
const phone = vi.hoisted(() => ({ sized: false }));
vi.mock('../../src/routing/phoneEntry', async original => ({
  ...(await original<typeof import('../../src/routing/phoneEntry')>()),
  isPhoneSizedTouchDevice: () => phone.sized,
}));
vi.mock('../../src/services/collab/editorCollab', () => ({
  getActiveProject: () => ({ record, session: { follower: null, coordinator: { getEntities: () => entities } } }),
}));
const asked: string[] = [];
/** A file whose second preview piece cannot be made, like a video whose decoder ends early. */
const broken = vi.hoisted(() => ({ media: '' }));
vi.mock('../../src/services/collab/media/mediaOffer', () => ({
  answerMedia: async (ask: { kind: string; index?: number; media?: string }) => {
    asked.push(ask.kind === 'piece' ? `piece ${ask.index}` : ask.kind);
    if (ask.kind === 'info') {
      const original = { name: 'Interview.mp4', type: 'video/mp4', size: 9 };
      const version = ask.media === broken.media ? 'v-broken' : ask.media?.startsWith('x-') ? `v-${ask.media}` : 'v1';
      return { data: { version, stream: { duration: 5, video: null, audio: { channels: 2 } }, size: 9, original } };
    }
    if (ask.kind === 'piece' && ask.media === broken.media && ask.index === 1) throw new Error('No decoded source frame at 46.46666666666667.');
    if (ask.kind === 'piece') return { bytes: new TextEncoder().encode(`secret piece ${ask.index}`) };
    if (ask.kind === 'artifact') return { data: { artifactId: 'waves-1', mimeType: 'application/json' }, bytes: new TextEncoder().encode('secret waves') };
    return null;
  },
}));

// The real media store only takes changes through the project's transactions; the uploader only reads `files`.
vi.mock('../../src/stores/mediaStore', async () => {
  const { create } = await import('zustand');
  const { subscribeWithSelector } = await import('zustand/middleware');
  // Like the real store: the uploader subscribes with a selector.
  return { useMediaStore: create(subscribeWithSelector(() => ({ files: [] as unknown[] }))) };
});
const { useMediaStore } = await import('../../src/stores/mediaStore');
const { useCollabStore } = await import('../../src/stores/collabStore');
const { FAILED_HERE, onMobileData, pauseCloudUpload, startCloudUpload, uploadCloudMediaNow, useCloudUpload, wakeCloudUpload } = await import(
  '../../src/services/collab/media/cloudUpload'
);
const { askCloud, cloudOriginalWaits } = await import('../../src/services/collab/media/cloudSource');
const { readCloudUploadSummary, summarizeCloudUpload } = await import('../../src/services/collab/media/cloudUploadSummary');
const { openCloudTransfers, readCloudUploadFiles } = await import('../../src/services/collab/media/cloudUploadFiles');

/** The media route in memory: what was stored, open originals with their parts, and what the next list answers. */
const stored = new Map<string, { kind: CloudMediaKind; bytes: Uint8Array }>();
const opened = new Map<string, Map<number, Uint8Array>>();
let refused: string | null = null, puts = 0, originals = false, lists = 0, mediaOff = 0;
/** Original names whose start the route refuses, with the reason. */
const refuseStart = new Map<string, string>();
vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
  const url = new URL(input, 'https://editor.test'), name = url.searchParams.get('name');
  if (mediaOff) {
    // Only reads and lists count: a pass of an earlier test may still be finishing its uploads.
    if ((init.method ?? 'GET') === 'GET' && url.pathname.endsWith('/media')) mediaOff++;
    return Response.json({ error: 'cloud_media_unavailable' }, { status: 404 });
  }
  if ((init.method ?? 'GET') === 'GET' && !name) {
    lists++;
    const objects = [
      ...[...stored].map(([key, value]) => ({ name: key, kind: value.kind, bytes: value.bytes.length })),
      ...[...opened].map(([key, parts]) => ({ name: key, kind: 'original', bytes: 0, parts: [...parts.keys()] })),
    ];
    const kinds = refused ? [] : ['preview', 'artifact', 'info', ...(originals ? ['original'] : [])];
    return Response.json({ objects, upload: { kinds, refused } });
  }
  if (init.method === 'PUT' && url.searchParams.has('part')) {
    puts++;
    opened.get(name!)!.set(Number(url.searchParams.get('part')), new Uint8Array(init.body as Uint8Array));
    return Response.json({ ok: true });
  }
  if (init.method === 'PUT') {
    puts++;
    stored.set(name!, { kind: url.searchParams.get('kind') as CloudMediaKind, bytes: new Uint8Array(init.body as Uint8Array) });
    return Response.json({ ok: true });
  }
  if (init.method === 'POST') {
    const body = JSON.parse(String(init.body)) as { action: string; name: string };
    const refusal = refuseStart.get(body.name);
    if (body.action === 'start' && refusal) return Response.json({ error: refusal }, { status: refusal === 'originals_off' ? 409 : 402 });
    if (body.action === 'start') {
      if (stored.has(body.name)) return Response.json({ uploadId: '', parts: 1, done: true });
      if (!opened.has(body.name)) opened.set(body.name, new Map());
      return Response.json({ uploadId: 'u', parts: 2, done: false });
    }
    const parts = [...opened.get(body.name)!].toSorted(([a], [b]) => a - b).map(([, bytes]) => bytes);
    const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    parts.reduce((at, part) => { whole.set(part, at); return at + part.length; }, 0);
    stored.set(body.name, { kind: 'original', bytes: whole });
    opened.delete(body.name);
    return Response.json({ ok: true });
  }
  const found = stored.get(name!);
  if (!found) return Response.json({ error: 'not_found' }, { status: 404 });
  const range = /bytes=(\d+)-(\d+)/.exec(new Headers(init.headers).get('Range') ?? '');
  return new Response((range ? found.bytes.slice(Number(range[1]), Number(range[2]) + 1) : found.bytes) as BodyInit, { status: range ? 206 : 200 });
});
const contains = (haystack: Uint8Array, text: string) => new TextDecoder('latin1').decode(haystack).includes(text);

describe('sealing for the cloud', () => {
  it('names objects alike on every device of the room, and differently in another room', async () => {
    const one = await CloudSeal.create(record.key), again = await CloudSeal.create(record.key), other = await CloudSeal.create(createRoomKey());
    expect(await one.pieceName('v1', 0)).toBe(await again.pieceName('v1', 0));
    expect(await one.pieceName('v1', 0)).toMatch(/^[\w-]{43}$/);
    expect(await one.pieceName('v1', 0)).not.toBe(await one.pieceName('v1', 1));
    expect(await one.pieceName('v1', 0)).not.toBe(await other.pieceName('v1', 0));
    expect(await one.fileKey('v1')).toBe(await again.fileKey('v1'));
  });

  it('opens only what belongs to its name and place: a swapped piece or block is refused', async () => {
    const seal = await CloudSeal.create(record.key), key = await seal.fileKey('v1');
    const piece = sealPiece(key, 'a'.repeat(43), new Uint8Array([1, 2, 3]));
    expect(openPiece(key, 'a'.repeat(43), piece)).toEqual(new Uint8Array([1, 2, 3]));
    expect(openPiece(key, 'b'.repeat(43), piece)).toBeNull();
    const block = sealBlock(key, 'o'.repeat(43), 4, new Uint8Array([9, 9]));
    expect(openBlock(key, 'o'.repeat(43), 4, block)).toEqual(new Uint8Array([9, 9]));
    expect(openBlock(key, 'o'.repeat(43), 5, block)).toBeNull();
    const info = seal.sealInfo('i'.repeat(43), { offer: { version: 'v1' }, fileKey: key, pieces: 3 });
    expect(seal.openInfo('i'.repeat(43), info)).toEqual({ offer: { version: 'v1' }, fileKey: key, pieces: 3 });
    expect((await CloudSeal.create(createRoomKey())).openInfo('i'.repeat(43), info)).toBeNull();
  });
});

describe('uploading the media of a shared project', () => {
  beforeEach(() => {
    stored.clear(); opened.clear(); asked.length = 0; refused = null; puts = 0; originals = false;
    useCloudUpload.setState({ status: { state: 'off' } });
    pauseCloudUpload(false);
    useCollabStore.setState({ features: ['cloud', 'cloud-media'] });
    const file = new File(['original bytes'], 'Interview.mp4', { type: 'video/mp4' });
    useMediaStore.setState({ files: [{ id: 'm1', name: 'Interview.mp4', type: 'video', file, fileSize: file.size } as never] });
  });

  it('never asks the preview encoder for a project with no cloud media', async () => {
    mediaOff = 1;
    try {
      await uploadCloudMediaNow();
      expect(asked).toHaveLength(0);
      expect(puts).toBe(0);
      expect(useCloudUpload.getState().status.state).toBe('off');
    } finally {
      mediaOff = 0;
      wakeCloudUpload();
    }
  });

  it('puts up the info, every preview piece and the analyses, sealed, and nothing readable', async () => {
    await uploadCloudMediaNow();
    expect(useCloudUpload.getState().status).toMatchObject({ state: 'done', files: 1 });
    const seal = await CloudSeal.create(record.key), infoName = await seal.infoName('m1');
    const info = seal.openInfo(infoName, stored.get(infoName)!.bytes)!;
    expect(info).toMatchObject({ pieces: 3, offer: { version: 'v1' } });
    for (const index of [0, 1, 2]) {
      const name = await seal.pieceName('v1', index);
      expect(stored.get(name)?.kind).toBe('preview');
      expect(new TextDecoder().decode(openPiece(info.fileKey, name, stored.get(name)!.bytes)!)).toBe(`secret piece ${index}`);
    }
    const waves = seal.openArtifact(await seal.artifactName('waves-1'), stored.get(await seal.artifactName('waves-1'))!.bytes);
    expect(new TextDecoder().decode(waves!.bytes)).toBe('secret waves');
    for (const { bytes } of stored.values()) {
      expect(contains(bytes, 'secret')).toBe(false);
      expect(contains(bytes, 'Interview')).toBe(false);
    }
    expect(puts).toBe(5);
    // The toolbar line and the transfers window: done, file by file, and the window opened when pieces went up.
    expect(readCloudUploadSummary()).toMatchObject({ state: 'done', line: 'In the cloud', files: 1, filesDone: 1, bytesDone: null });
    expect(readCloudUploadSummary().updatedAt).toEqual(expect.any(Number));
    expect(readCloudUploadFiles()).toMatchObject({ open: true, files: [{ id: 'm1', stage: 'done', done: 3, total: 3 }] });
  });

  it('does not make or send again what the cloud has', async () => {
    await uploadCloudMediaNow();
    asked.length = 0; puts = 0;
    openCloudTransfers(false);
    await uploadCloudMediaNow();
    expect(puts).toBe(0);
    expect(asked).toEqual(['info']);
    // Nothing went up: the closed window stays closed.
    expect(readCloudUploadFiles().open).toBe(false);
  });

  it('waits while stopped on this device, and goes on when continued', async () => {
    pauseCloudUpload(true);
    const pass = uploadCloudMediaNow();
    await vi.waitFor(() => expect(useCloudUpload.getState().status).toEqual({ state: 'waiting', why: 'Stopped on this device.' }), { timeout: 5000 });
    expect(asked.filter(kind => kind.startsWith('piece'))).toEqual([]);
    pauseCloudUpload(false);
    await pass;
    expect(useCloudUpload.getState().status).toMatchObject({ state: 'done' });
    expect(asked.filter(kind => kind.startsWith('piece'))).toEqual(['piece 0', 'piece 1', 'piece 2']);
  });

  it('goes on while the person edits, and only goes slower while playing, saying so', async () => {
    const { useTimelineStore } = await import('../../src/stores/timeline');
    const seen: string[] = [];
    const unsubscribe = useCloudUpload.subscribe(({ status }) => {
      if (status.state === 'uploading' && status.slower) seen.push(status.slower);
      if (status.state === 'waiting') seen.push(status.why);
    });
    useTimelineStore.setState({ isPlaying: true });
    try {
      const pass = uploadCloudMediaNow();
      for (let key = 0; key < 5; key++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      await pass;
    } finally {
      useTimelineStore.setState({ isPlaying: false });
      unsubscribe();
    }
    expect(useCloudUpload.getState().status).toMatchObject({ state: 'done' });
    expect(asked.filter(kind => kind.startsWith('piece'))).toEqual(['piece 0', 'piece 1', 'piece 2']);
    expect(seen).toContain('Slower while playing or exporting.');
    expect(seen.filter(why => why.startsWith('Waits'))).toEqual([]);
  }, 20_000);

  it('looks again at once when woken (cloud or originals switched on), also while a pass runs', async () => {
    lists = 0;
    const stop = startCloudUpload();
    try {
      // The first pass starts after the files settled; wakening during it asks for one more right after.
      wakeCloudUpload();
      await vi.waitFor(() => expect(lists).toBe(1), { timeout: 5000 });
      wakeCloudUpload();
      await vi.waitFor(() => expect(lists).toBe(2), { timeout: 5000 });
      await vi.waitFor(() => expect(useCloudUpload.getState().status).toMatchObject({ state: 'done' }), { timeout: 5000 });
      wakeCloudUpload();
      await vi.waitFor(() => expect(lists).toBe(3), { timeout: 5000 });
      await vi.waitFor(() => expect(useCloudUpload.getState().status).toMatchObject({ state: 'done' }), { timeout: 5000 });
    } finally {
      stop();
    }
  }, 20_000);

  it('asks a server without media for this room once, not for every file, until it is woken', async () => {
    mediaOff = 1;
    try {
      expect(await askCloud({ kind: 'info', media: 'other-1' })).toBeNull();
      expect(await askCloud({ kind: 'info', media: 'other-2' })).toBeNull();
      expect(await uploadCloudMediaNow()).toBeGreaterThan(0);
      // One request in all: the first answer said this room has no media in the cloud.
      expect(mediaOff).toBe(2);
      expect(useCloudUpload.getState().status).toEqual({ state: 'off' });
      // Switched on here: the server is asked again at once.
      wakeCloudUpload();
      await uploadCloudMediaNow();
      expect(mediaOff).toBe(3);
    } finally {
      mediaOff = 0;
      wakeCloudUpload();
    }
  });

  it('says why the cloud takes nothing, and stays quiet for people who do not upload', async () => {
    refused = 'credits_short';
    await uploadCloudMediaNow();
    expect(useCloudUpload.getState().status).toEqual({
      state: 'refused', message: 'The credits of the paying person would not carry a month at the new size.' });
    refused = 'role';
    await uploadCloudMediaNow();
    expect(useCloudUpload.getState().status).toEqual({ state: 'off' });
    expect(puts).toBe(0);
  });
});

describe('playing from the cloud while no device is online', () => {
  beforeEach(async () => {
    stored.clear(); refused = null;
    pauseCloudUpload(false);
    useCollabStore.setState({ features: ['cloud', 'cloud-media'] });
    const file = new File(['original bytes'], 'Interview.mp4', { type: 'video/mp4' });
    useMediaStore.setState({ files: [{ id: 'm2', name: 'Interview.mp4', type: 'video', file, fileSize: file.size } as never] });
    await uploadCloudMediaNow();
  });

  it('answers the info, preview pieces and analyses like a device, opened in the browser', async () => {
    const info = (await askCloud({ kind: 'info', media: 'm2' }))?.data as Record<string, unknown>;
    expect(info).toMatchObject({ version: 'v1', original: null });
    const piece = await askCloud({ kind: 'piece', media: 'm2', version: 'v1', index: 2 });
    expect(new TextDecoder().decode(piece!.bytes)).toBe('secret piece 2');
    expect(await askCloud({ kind: 'piece', media: 'm2', version: 'v0', index: 2 })).toBeNull();
    expect(await askCloud({ kind: 'piece', media: 'm2', version: 'v1', index: 3 })).toBeNull();
    const waves = await askCloud({ kind: 'artifact', id: 'waves-1' });
    expect(waves).toMatchObject({ data: { artifactId: 'waves-1' } });
    expect(new TextDecoder().decode(waves!.bytes)).toBe('secret waves');
    useCollabStore.setState({ features: ['cloud'] });
    expect(await askCloud({ kind: 'piece', media: 'm2', version: 'v1', index: 2 })).toBeNull();
  });

  it('reads any range of an original in sealed blocks, also across blocks, and refuses a changed block', async () => {
    const size = 2 * BLOCK + 1000, plain = Uint8Array.from({ length: size }, (_, index) => (index * 7) % 256);
    const putOriginal = async (media: string, version: string, change?: number) => {
      const seal = await CloudSeal.create(record.key), infoName = await seal.infoName(media), name = await seal.originalName(version);
      const fileKey = await seal.fileKey(version), sealed = new Uint8Array(size + 3 * (SEALED_BLOCK - BLOCK));
      for (let at = 0, index = 0; at < size; at += BLOCK, index++)
        sealed.set(sealBlock(fileKey, name, index, plain.subarray(at, Math.min(size, at + BLOCK))), index * SEALED_BLOCK);
      if (change !== undefined) sealed[change] ^= 1;
      stored.set(name, { kind: 'original', bytes: sealed });
      const offer = { version, stream: null, size, original: { name: 'Take.mov', type: 'video/quicktime', size } };
      stored.set(infoName, { kind: 'info', bytes: seal.sealInfo(infoName, { offer, fileKey, pieces: 0, original: { name, size } }) });
    };
    await putOriginal('m3', 'v3');
    expect((await askCloud({ kind: 'info', media: 'm3' }))?.data).toMatchObject({ original: { name: 'Take.mov', size } });
    const across = await askCloud({ kind: 'original', media: 'm3', start: BLOCK - 10, end: BLOCK + 10 });
    expect(across!.bytes).toEqual(plain.subarray(BLOCK - 10, BLOCK + 10));
    const tail = await askCloud({ kind: 'original', media: 'm3', start: 2 * BLOCK, end: 3 * BLOCK });
    expect(tail!.bytes).toEqual(plain.subarray(2 * BLOCK));
    await putOriginal('m4', 'v4', SEALED_BLOCK + 100);
    expect(await askCloud({ kind: 'original', media: 'm4', start: 0, end: 10 })).toBeNull();
  });
});

describe('originals in the cloud', () => {
  it('go up in sealed parts, go on from the parts already there, and then others read them across the part boundary', async () => {
    stored.clear(); opened.clear(); refused = null; puts = 0; originals = true;
    pauseCloudUpload(false);
    useCollabStore.setState({ features: ['cloud', 'cloud-media'] });
    const size = PART_BLOCKS * BLOCK + 5000, plain = Uint8Array.from({ length: size }, (_, index) => (index * 13) % 256);
    // Node's File: the one of jsdom cannot read a slice.
    const file = new NodeFile([plain], 'Take.mov', { type: 'video/quicktime' }) as unknown as File;
    useMediaStore.setState({ files: [{ id: 'm5', name: 'Take.mov', type: 'video', file, fileSize: size } as never] });
    const seal = await CloudSeal.create(record.key), name = await seal.originalName('v1');
    // An earlier tab put part 1 up and was closed.
    const { sealPart } = await import('../../src/services/collab/media/cloudOriginals');
    opened.set(name, new Map([[1, await sealPart(file, await seal.fileKey('v1'), name, 1)]]));
    await uploadCloudMediaNow();
    expect(useCloudUpload.getState().status).toMatchObject({ state: 'done' });
    expect(stored.get(name)?.kind).toBe('original');
    expect(stored.get(name)!.bytes.length).toBe(size + Math.ceil(size / BLOCK) * (SEALED_BLOCK - BLOCK));
    expect(contains(stored.get(name)!.bytes.subarray(0, 4096), String.fromCharCode(...plain.subarray(0, 64)))).toBe(false);
    // Part 1 was not sent again: info, three pieces, the analysis, part 2, and the info naming the original.
    expect(puts).toBe(7);
    const sealed = stored.get(name)!.bytes.length;
    expect(readCloudUploadSummary()).toMatchObject({ state: 'done', files: 1, filesDone: 1, bytesDone: sealed, bytesTotal: sealed });
    const boundary = PART_BLOCKS * BLOCK;
    const read = await askCloud({ kind: 'original', media: 'm5', start: boundary - 100, end: boundary + 100 });
    expect(read!.bytes).toEqual(plain.subarray(boundary - 100, boundary + 100));
    expect((await askCloud({ kind: 'info', media: 'm5' }))?.data).toMatchObject({ original: { name: 'Interview.mp4' } });
    expect(await cloudOriginalWaits('m5')).toBe(false);

    // Over mobile data the original never comes from the cloud, and the note says it waits for Wi-Fi.
    Object.defineProperty(navigator, 'connection', { value: { type: 'cellular' }, configurable: true });
    try {
      expect((await askCloud({ kind: 'info', media: 'm5' }))?.data).toMatchObject({ original: null });
      expect(await askCloud({ kind: 'original', media: 'm5', start: 0, end: 10 })).toBeNull();
      expect(await cloudOriginalWaits('m5')).toBe(true);
      expect(await cloudOriginalWaits('nothing-here')).toBe(false);
    } finally {
      Reflect.deleteProperty(navigator, 'connection');
    }

    // A tablet that does not say its connection (Safari): the cloud offers the original, the person is asked first
    // ("Tap to load"), and nothing says it waits for Wi-Fi. Uploads from such a device still wait.
    phone.sized = true;
    try {
      expect(onMobileData()).toBe(true);
      expect((await askCloud({ kind: 'info', media: 'm5' }))?.data).toMatchObject({ original: { name: 'Interview.mp4' } });
      expect((await askCloud({ kind: 'original', media: 'm5', start: 0, end: 10 }))!.bytes).toEqual(plain.subarray(0, 10));
      expect(await cloudOriginalWaits('m5')).toBe(false);
    } finally {
      phone.sized = false;
    }
  }, 60_000);
});


describe('a paused original after a reload', () => {
  it('shows the original with the parts already up, not its finished previews', async () => {
    stored.clear(); opened.clear(); refused = null; puts = 0; originals = false;
    pauseCloudUpload(false);
    useCollabStore.setState({ features: ['cloud', 'cloud-media'] });
    const size = PART_BLOCKS * BLOCK + 5000, plain = new Uint8Array(size);
    const file = new NodeFile([plain], 'Long.wav', { type: 'audio/wav' }) as unknown as File;
    useMediaStore.setState({ files: [{ id: 'm6', name: 'Long.wav', type: 'audio', file, fileSize: size } as never] });
    // The previews are up from an earlier pass; part 1 of the original from an earlier tab.
    await uploadCloudMediaNow();
    const seal = await CloudSeal.create(record.key), name = await seal.originalName('v1');
    const { sealPart } = await import('../../src/services/collab/media/cloudOriginals');
    const { partSize, sealedSize } = await import('../../src/collab/media/cloudFormat');
    opened.set(name, new Map([[1, await sealPart(file, await seal.fileKey('v1'), name, 1)]]));
    originals = true;
    pauseCloudUpload(true);
    const pass = uploadCloudMediaNow();
    try {
      await vi.waitFor(() => expect(useCloudUpload.getState().status).toMatchObject({ state: 'waiting' }), { timeout: 5000 });
      const sealed = sealedSize(size);
      expect(readCloudUploadFiles().files[0]).toMatchObject({ stage: 'original', done: partSize(sealed, 1), total: sealed });
    } finally {
      pauseCloudUpload(false);
      await pass;
    }
    expect(readCloudUploadFiles().files[0]).toMatchObject({ stage: 'done' });
  });
});

describe('one file whose preview cannot be made', () => {
  it('keeps its own problem, while the other files, the analyses and every original go up', async () => {
    stored.clear(); opened.clear(); refused = null; puts = 0; originals = true; asked.length = 0;
    broken.media = 'bad';
    pauseCloudUpload(false);
    useCollabStore.setState({ features: ['cloud', 'cloud-media'] });
    const bad = new NodeFile([new Uint8Array(3000)], 'Broken.mp4') as unknown as File;
    const good = new NodeFile([new Uint8Array(2000)], 'Good.mp4') as unknown as File;
    useMediaStore.setState({ files: [
      { id: 'bad', name: 'Broken.mp4', type: 'video', file: bad, fileSize: 3000 },
      { id: 'good', name: 'Good.mp4', type: 'video', file: good, fileSize: 2000 },
    ] as never });
    try {
      await uploadCloudMediaNow();
      const seal = await CloudSeal.create(record.key);
      expect(stored.get(await seal.originalName('v-broken'))?.kind).toBe('original');
      expect(stored.get(await seal.originalName('v1'))?.kind).toBe('original');
      expect(stored.has(await seal.pieceName('v1', 2))).toBe(true);
      expect(stored.has(await seal.artifactName('waves-1'))).toBe(true);
      const summary = readCloudUploadSummary();
      expect(summary).toMatchObject({ state: 'done', problems: 1, line: 'In the cloud, 1 with a problem' });
      expect(summary.why).toContain('A preview of Broken.mp4 could not be made at 0:02. The other files continue.');
      expect(summary.why).not.toMatch(/decoded|46\./);
      expect(readCloudUploadFiles().files.find(file => file.id === 'bad')?.problem).toBeTruthy();
      // Tried again in later passes, but not for ever.
      for (let pass = 0; pass < 4; pass++) await uploadCloudMediaNow();
      expect(asked.filter(kind => kind === 'piece 1').length).toBeLessThanOrEqual(4);
    } finally {
      broken.media = '';
    }
  });
  it('says a failure on this device as a failure, without its internals, and a refusal only when the cloud refuses', () => {
    const files = [{ id: 'a', name: 'a.mp4', stage: 'done' as const, done: 1, total: 1 }];
    expect(summarizeCloudUpload({ state: 'failed', message: FAILED_HERE }, false, files, null)).toMatchObject({
      state: 'failed', line: 'Cloud upload failed', why: FAILED_HERE,
    });
  });
});

describe('no file is left out silently', () => {
  const bytes = (size: number, fill: number) => new NodeFile([new Uint8Array(size).fill(fill)], 'f') as unknown as File;
  const unreadable = { size: 4000, name: 'gone.mov', type: 'video/quicktime', slice: () => ({
    arrayBuffer: () => Promise.reject(new DOMException('The file changed on disk', 'NotReadableError')),
  }) } as unknown as File;
  beforeEach(() => {
    stored.clear(); opened.clear(); refused = null; puts = 0; originals = true; refuseStart.clear();
    pauseCloudUpload(false);
    useCollabStore.setState({ features: ['cloud', 'cloud-media'] });
  });

  it('keeps going past an original the cloud refuses, one it cannot read, and one this device has no access to', async () => {
    const seal = await CloudSeal.create(record.key);
    refuseStart.set(await seal.originalName('v-x-big'), 'credits_short');
    useMediaStore.setState({ files: [
      { id: 'x-big', name: 'Big.mov', type: 'video', file: bytes(5000, 1), fileSize: 5000 },
      { id: 'x-gone', name: 'Gone.mov', type: 'video', file: unreadable, fileSize: 4000 },
      { id: 'x-away', name: 'Away.mov', type: 'video', fileSize: 9000 },
      { id: 'x-small', name: 'Small.wav', type: 'audio', file: bytes(3000, 2), fileSize: 3000 },
    ] as never });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await uploadCloudMediaNow();
    expect(stored.get(await seal.originalName('v-x-small'))?.kind).toBe('original');
    const rows = Object.fromEntries(readCloudUploadFiles().files.map(file => [file.id, file]));
    expect(rows['x-small']).toMatchObject({ stage: 'done', original: true });
    expect(rows['x-big']).toMatchObject({ stage: 'skipped', problem: 'The credits of the paying person would not carry a month at the new size.' });
    expect(rows['x-gone']).toMatchObject({ stage: 'skipped', access: true });
    expect(rows['x-away']).toMatchObject({ stage: 'skipped', access: true });
    const summary = readCloudUploadSummary();
    expect(summary).toMatchObject({ state: 'done', originalsLine: '1 of 4 originals in the cloud', problems: 3 });
    vi.restoreAllMocks();
  });

  it('says why a file from another device does not go up from here', async () => {
    const { markStandIn } = await import('../../src/services/mediaRuntime/remoteFile');
    const copy = markStandIn(new File(['preview only'], 'There.mov'));
    useMediaStore.setState({ files: [{ id: 'x-there', name: 'There.mov', type: 'video', file: copy, fileSize: 100 }] as never });
    await uploadCloudMediaNow();
    expect(readCloudUploadFiles().files[0]).toMatchObject({ stage: 'skipped', note: 'The original is on another device; it goes up from there.' });
  });

  it('stops the pass only for what holds for every file', async () => {
    const seal = await CloudSeal.create(record.key);
    refuseStart.set(await seal.originalName('v-x-one'), 'originals_off');
    useMediaStore.setState({ files: [
      { id: 'x-one', name: 'One.mov', type: 'video', file: bytes(2000, 3), fileSize: 2000 },
      { id: 'x-two', name: 'Two.mov', type: 'video', file: bytes(2000, 4), fileSize: 2000 },
    ] as never });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await uploadCloudMediaNow();
    expect(useCloudUpload.getState().status).toMatchObject({ state: 'refused', message: 'Originals are not kept in the cloud for this project.' });
    expect(stored.has(await seal.originalName('v-x-two'))).toBe(false);
    vi.restoreAllMocks();
  });
  it('opens media of a linked folder that were not opened yet, instead of calling them unreadable (project switched, 160 of 221)', async () => {
    const { deferLinkedMedia } = await import('../../src/services/project/linkedMediaDemand');
    useMediaStore.setState({ files: [
      { id: 'x-here', name: 'Here.mov', type: 'video', file: bytes(2000, 5), fileSize: 2000 },
      { id: 'x-later', name: 'Later.mov', type: 'video', fileSize: 2000 },
      { id: 'x-locked', name: 'Locked.mov', type: 'video', fileSize: 2000 },
    ] as never });
    // Media of a linked folder open on demand; the folder of x-locked still waits for access.
    const asked: string[] = [];
    deferLinkedMedia(['x-later', 'x-locked'], async id => {
      asked.push(id);
      if (id !== 'x-later') return false;
      useMediaStore.setState(state => ({ files: (state.files as Array<{ id: string }>).map(file => file.id === id ? { ...file, file: bytes(2000, 6) } : file) }));
      return true;
    });
    await uploadCloudMediaNow();
    expect(asked.toSorted()).toEqual(['x-later', 'x-locked']);
    const rows = Object.fromEntries(readCloudUploadFiles().files.map(file => [file.id, file]));
    expect(rows['x-later']).toMatchObject({ stage: 'done', original: true });
    expect(rows['x-locked']).toMatchObject({ stage: 'skipped', access: true });
    deferLinkedMedia([], async () => false);
  });

  it('looks again on its own when a file becomes readable here, without a click on Allow folder access', async () => {
    useMediaStore.setState({ files: [{ id: 'x-wait', name: 'Wait.mov', type: 'video', fileSize: 2000 }] as never });
    lists = 0;
    const stop = startCloudUpload();
    try {
      await vi.waitFor(() => expect(lists).toBe(1), { timeout: 5000 });
      await vi.waitFor(() => expect(readCloudUploadFiles().files[0]).toMatchObject({ stage: 'skipped', access: true }), { timeout: 5000 });
      // Folder access was allowed elsewhere (toolbar, Relink): the file opens and the window follows.
      useMediaStore.setState({ files: [{ id: 'x-wait', name: 'Wait.mov', type: 'video', fileSize: 2000, file: bytes(2000, 7) }] as never });
      await vi.waitFor(() => expect(lists).toBe(2), { timeout: 5000 });
      await vi.waitFor(() => expect(readCloudUploadFiles().files[0]).toMatchObject({ stage: 'done' }), { timeout: 5000 });
    } finally {
      stop();
    }
  }, 20_000);
});
