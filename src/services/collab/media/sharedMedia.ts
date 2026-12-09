import {
  SLOT_BYTES,
  segmentCount,
  streamBytes,
  streamHeader,
  streamSlot,
  unpackSegment,
  type StreamInfo,
} from '../../../collab/media/streamFile';
import { TAP_TO_LOAD, useCollabStore, type MediaNote } from '../../../stores/collabStore';
import { useMediaStore, type MediaFile } from '../../../stores/mediaStore';
import { updateTimelineClips } from '../../../stores/mediaStore/slices/fileManageSlice';
import { useTimelineStore } from '../../../stores/timeline';
import type { ArtifactManifest } from '../../../artifacts/types';
import { fileSystemService } from '../../fileSystemService';
import { Logger } from '../../logger';
import { projectDB } from '../../projectDB';
import { runEditorOwnRevision } from '../../project/repository/transaction/editorMutationRuntime';
import {
  RemoteFile,
  isStandIn,
  markStandIn,
  prepareRemoteFiles,
  type RemoteBytes,
} from '../../mediaRuntime/remoteFile';
import { isBrowserStorageFallbackActive } from '../../project/core/browserStorageRoot';
import { isLinkedMediaDeferred, requestLinkedMedia } from '../../project/linkedMediaDemand';
import { getProjectMediaSourceRootStates } from '../../project/mediaSourceRoots';
import { createRenderablePrimaryMediaObjectUrl } from '../../project/mediaObjectUrlManager';
import { getMediaSourceMismatch, readMediaSourceFingerprint } from '../../project/mediaSourceValidation';
import { mediaNeedsRelink } from '../../project/relinkMedia';
import { connectMissingArtifacts } from '../../project/repository/artifacts/missingArtifacts';
import type { RepositorySession } from '../../project/repository/RepositorySession';
import { isPhoneSizedTouchDevice, readPhoneEntryEnvironment } from '../../../routing/phoneEntry';
import { getActiveProject } from '../editorCollab';
import type { MediaAsk, MediaReply } from './mediaExchange';
import { NEEDS_LINE, RELAY_USED_UP, waitingFor, whyNotHere } from './mediaNotes';
import { answerMedia, mediaVersion, ownFile, type MediaOffer } from './mediaOffer';
import { DIRECT_FILE, MOBILE_FILE } from './joinLoad';
import { hasAllPieces, keepOffer, keepPicture, keepPiece, readOffer, readPiece, type KeptOffer } from './pieceCache';
import { TabFiles } from './tabFiles';

const log = Logger.create('SharedMedia');
const LOOK_MS = 1000,
  AGAIN_MS = 10_000,
  PARALLEL = 4,
  WAIT_MS = 100_000,
  SLOTS = 12,
  LOOK_AHEAD = 2,
  RANGE = 1024 * 1024,
  MB = 1024 * 1024;
const files = (): MediaFile[] => useMediaStore.getState().files;
const collab = () => useCollabStore.getState();
const timeline = () => useTimelineStore.getState();
const ORIGINAL_AGAIN_MS = 60_000;
/** Looked for once while the project is open: in this device's folders, and whether an unused file was ever linked here. */
const searched = new Set<string>(),
  checked = new Set<string>(),
  originalTried = new Map<string, number>(),
  loading = new Map<string, Promise<boolean>>();
let bringing = 0;
const SPARE = 500 * MB,
  BIG_FILE = 50 * MB;
const told = new Set<string>(),
  tried = new Map<string, number>(),
  makers = new Map<string, string>();
let tabFiles: { session: RepositorySession; files: TabFiles } | null = null,
  busy = 0,
  artifactsAsked = new Map<string, number>();

/** Asks the devices of the room until one can answer, the last helpful one first. */
async function askAll(ask: MediaAsk, usable: (reply: MediaReply) => boolean = () => true): Promise<MediaReply | null> {
  const active = getActiveProject();
  if (!active) return null;
  // Another tab of this browser speaks for this device.
  if (active.session.follower)
    return active.session.follower.call('collab', ['media', ask]) as Promise<MediaReply | null>;
  if (!active.media) return null;
  const key = 'media' in ask ? ask.media : '',
    { room } = collab(),
    self = active.record!.deviceId;
  const devices = (room?.peers ?? [])
    .map(peer => peer.deviceId)
    .filter(id => id !== self)
    .toSorted((a, b) => Number(b === makers.get(key)) - Number(a === makers.get(key)));
  for (const device of devices) {
    const reply = await active.media.ask(device, ask);
    if (reply && usable(reply)) {
      makers.set(key, device);
      return reply;
    }
  }
  return null;
}
/** For another tab of this browser: what this tab has, then what other devices have. */
export const askForTab = async (ask: MediaAsk): Promise<MediaReply | null> =>
  (await answerMedia(ask, true).catch(() => null)) ?? askAll(ask);

async function piece(media: string, version: string, index: number): Promise<Uint8Array<ArrayBuffer>> {
  const kept = await readPiece(version, index);
  if (kept) return kept;
  // The other device may only be reloading: a player that gets an error gives up for good.
  for (const until = Date.now() + WAIT_MS; ;) {
    const bytes = (await askAll({ kind: 'piece', media, version, index }, reply => !!reply.bytes))?.bytes;
    if (bytes) {
      void keepPiece(version, index, bytes);
      return bytes;
    }
    if (Date.now() > until || !getActiveProject()) throw new Error('No device of the room can send this media');
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}
function previewOf(media: MediaFile, version: string, info: StreamInfo): RemoteBytes {
  const header = streamHeader(info),
    size = streamBytes(header, info),
    slots = new Map<number, Promise<Uint8Array<ArrayBuffer>>>(),
    last = (size - header.length) / SLOT_BYTES;
  const slot = (index: number): Promise<Uint8Array<ArrayBuffer>> => {
    const known = slots.get(index);
    if (known) return known;
    const made = piece(media.id, version, index).then(bytes => {
      const filled = streamSlot(info, index, unpackSegment(bytes));
      if (!filled) throw new Error('A media piece is too large');
      return filled;
    });
    slots.set(index, made);
    made.catch(() => slots.delete(index));
    if (slots.size > SLOTS) slots.delete(slots.keys().next().value!);
    return made;
  };
  return {
    id: `${media.id}-preview`,
    name: media.name,
    type: info.video ? 'video/mp4' : 'audio/mp4',
    size,
    async read(start, end) {
      if (start < header.length) return header.slice(start, Math.min(end, header.length));
      const index = Math.floor((start - header.length) / SLOT_BYTES),
        from = header.length + index * SLOT_BYTES,
        bytes = await slot(index);
      for (let next = index + 1; next <= index + LOOK_AHEAD && next < last; next++) void slot(next).catch(() => {});
      return bytes.slice(start - from, Math.min(end - from, SLOT_BYTES));
    },
  };
}

const note = (id: string, value: MediaNote | null): void =>
  useCollabStore.setState(state => {
    const { [id]: before, ...others } = state.mediaNotes;
    return before?.label === value?.label && before?.detail === value?.detail
      ? state
      : { mediaNotes: value ? { ...others, [id]: value } : others };
  });
/** Tells once per file; the item in the Media panel keeps saying it. */
function explain(media: MediaFile, value: MediaNote): void {
  if (!told.has(media.id)) {
    told.add(media.id);
    useCollabStore.setState(state => ({
      messages: [
        ...state.messages,
        { id: crypto.randomUUID(), text: `${media.name} is not here yet`, detail: value.detail },
      ],
    }));
  }
  note(media.id, value);
}
/** Somebody is here who could only be reached through the relay. */
function relayUsedUp(): boolean {
  const { room, deviceId } = collab(),
    media = getActiveProject()?.media;
  return (
    room?.relay === 'limit' &&
    !!media &&
    room.peers.some(peer => peer.deviceId !== deviceId && !media.reaches(peer.deviceId))
  );
}
/** Whose device answered last for this file. */
function makerName(id: string): string | null {
  const { room } = collab(),
    member = room?.peers.find(peer => peer.deviceId === makers.get(id))?.memberId;
  return room?.members.find(item => item.memberId === member)?.name ?? null;
}
/** The file was linked on this device, not received from another one. */
async function linkedHere({ id, sourceRootId }: MediaFile): Promise<boolean> {
  if (await readOffer(id)) return false;
  return (
    !!(fileSystemService.getFileHandle(id) ?? (await projectDB.getStoredHandle(`media_${id}`).catch(() => null))) ||
    (!!sourceRootId &&
      (await getProjectMediaSourceRootStates().catch(() => [])).some(root => root.id === sourceRootId && root.handle))
  );
}
/** Nobody can send the file now: shows what this device received before, or says where the file is. */
async function showKept(media: MediaFile): Promise<boolean> {
  const found = await readOffer(media.id),
    kept: KeptOffer | null =
      found && (!media.fileHash || found.offer.version === media.fileHash || found.offer.version.startsWith(media.id))
        ? found
        : null,
    stream = kept?.offer.stream;
  const awaited = (): void => {
    const { label, detail } = waitingFor(found?.from ?? null, false);
    explainPreview(media.id, label, `You see a preview. ${detail}`);
  };
  const picture = media.type === 'image' ? await readPiece(kept?.offer.version ?? mediaVersion(media), 0) : null;
  if (picture) {
    showPicture(media, picture);
    awaited();
    return true;
  }
  if (
    stream &&
    (await hasAllPieces(kept!.offer.version, segmentCount(streamInfo(stream)))) &&
    (await showStream(media, kept!.offer))
  ) {
    awaited();
    return true;
  }
  if (relayUsedUp()) {
    note(media.id, RELAY_USED_UP);
    return false;
  }
  const own = !found && (await linkedHere(media)),
    { room, deviceId } = collab();
  useCollabStore.setState(state =>
    state.ownMissing.includes(media.id) === own
      ? state
      : { ownMissing: own ? [...state.ownMissing, media.id] : state.ownMissing.filter(id => id !== media.id) },
  );
  note(
    media.id,
    own
      ? null
      : waitingFor(
          found?.from ?? null,
          !!room?.peers.some(
            peer =>
              peer.deviceId !== deviceId &&
              room.members.find(member => member.memberId === peer.memberId)?.name === found?.from,
          ),
        ),
  );
  return false;
}
const streamInfo = (stream: NonNullable<MediaOffer['stream']>): StreamInfo => ({
  ...stream,
  video: stream.video && {
    ...stream.video,
    description: stream.video.description && Uint8Array.from(stream.video.description),
  },
});
async function showStream(media: MediaFile, offer: MediaOffer): Promise<boolean> {
  if (!(await prepareRemoteFiles())) return false;
  show(media.id, new RemoteFile(previewOf(media, offer.version, streamInfo(offer.stream!))));
  return true;
}
const showPicture = (media: MediaFile, bytes: Uint8Array<ArrayBuffer>): void =>
  show(media.id, markStandIn(new File([bytes], media.name, { type: 'image/webp' })));
async function attach(media: MediaFile): Promise<boolean> {
  const here = media.modelSequence || media.gaussianSplatSequence ? null : await tabFiles?.files.ask(media.id);
  if (here) {
    show(media.id, here, await createRenderablePrimaryMediaObjectUrl(media.id, here, { revokeExisting: false }));
    return true;
  }
  if (
    !media.modelSequence &&
    !media.gaussianSplatSequence &&
    (await findInProjectFolder(media).catch(error => {
      log.warn(`Shared media could not be searched for ${media.name}`, error);
      return false;
    }))
  )
    return true;
  // Only tabs of this browser work on the project: nobody else can have the file.
  if (!collab().roomId) return false;
  if (!searched.has(media.id)) {
    searched.add(media.id);
    if (await findOriginalHere(media).catch(() => false)) return true;
  }
  // A device that has the file but may not send it over this line still explains why it is missing.
  let held: MediaOffer | undefined;
  const reply = await askAll({ kind: 'info', media: media.id }, ({ data }) => {
      const offer = data as unknown as MediaOffer;
      held ??= offer ?? undefined;
      return !!offer && (!!offer.stream || !!offer.original || media.type === 'image');
    }),
    offer = (reply?.data as unknown as MediaOffer | undefined) ?? held;
  if (!offer) return showKept(media);
  void keepOffer(media.id, { offer, from: makerName(media.id) });
  if (offer.stream) {
    if (!(await showStream(media, offer))) return false;
    note(media.id, null);
    return true;
  }
  if (media.type === 'image') {
    const bytes = await piece(media.id, offer.version, 0);
    void keepPicture(offer.version, bytes);
    showPicture(media, bytes);
    note(media.id, null);
    return true;
  }
  const why = whyNotHere(media, offer);
  if (why) {
    explain(media, why);
    return false;
  }
  const size = offer.original!.size;
  if (mustAsk(size)) {
    note(media.id, {
      label: TAP_TO_LOAD,
      detail: `This file has ${Math.ceil(size / MB)} MB. Tap to load the originals of this project, also over mobile data.`,
    });
    return false;
  }
  note(media.id, { label: 'Loading', detail: 'The file is on its way from another device.' });
  try {
    return await loadOriginal(media.id);
  } finally {
    if (collab().mediaNotes[media.id]?.label === 'Loading') note(media.id, null);
  }
}
/** `original`: takes the place of a preview. */
function show(id: string, file: File, url?: string, original = false): void {
  if (!original && !mediaNeedsRelinkNow(id)) return;
  url ??= URL.createObjectURL(file);
  // Only this device changes: no Undo step and no entry in anybody's history.
  runEditorOwnRevision('Show shared media', 'background', () => {
    useMediaStore.setState(state => ({
      files: state.files.map(item => (item.id === id ? { ...item, file, url } : item)),
    }));
    useTimelineStore.setState(state => ({
      clips: state.clips.map(clip =>
        clip.source?.mediaFileId === id && (original || !clip.file?.size) ? { ...clip, needsReload: true } : clip,
      ),
    }));
  });
  void updateTimelineClips(id, file, {
    generateThumbnails: false,
    invalidateCaches: false,
    source: 'background',
  }).catch(error => log.warn('A clip could not use the shared media', error));
}
const mediaNeedsRelinkNow = (id: string): boolean => {
  const media = files().find(item => item.id === id);
  return !!media && mediaNeedsRelink(media);
};

/**
 * Links a received original on this device only. A normal relink would reset what everybody shares about the file,
 * such as its scene cuts and waveform.
 */
async function link(id: string, file: File, handle?: FileSystemFileHandle): Promise<boolean> {
  const media = files().find(item => item.id === id),
    session = getActiveProject()?.session;
  if (!media) return false;
  const url = await createRenderablePrimaryMediaObjectUrl(id, file, { revokeExisting: false });
  if (getActiveProject()?.session !== session) return false;
  if (handle) {
    fileSystemService.storeFileHandle(id, handle);
    await projectDB
      .storeHandle(`media_${id}`, handle)
      .catch(error => log.info(`The place of ${media.name} is looked up again next time`, error));
  }
  show(id, file, url, true);
  note(id, null);
  return true;
}
/** Says why a preview still stands in for the file. A missing file has its own notes. */
function explainPreview(id: string, label: string, detail: string): void {
  if (isStandIn(files().find(item => item.id === id)?.file)) note(id, { label, detail, preview: true });
}
const consentKey = (): string => `ms.collab.originals.${collab().roomId}`;
/** Mobile data is never used up unasked. Where a phone does not tell its kind of connection, it could be mobile data. */
function mustAsk(size: number): boolean {
  if (size <= MOBILE_FILE) return false;
  try {
    if (localStorage.getItem(consentKey())) return false;
  } catch {
    /* Asked each time. */
  }
  const line = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection;
  if (line?.type === 'cellular' || line?.saveData) return true;
  return !line?.type && isPhoneSizedTouchDevice(readPhoneEntryEnvironment());
}
/** The person asked for it: from now on, originals of this project come to this device by themselves. */
export function fetchOriginal(id: string): void {
  try {
    localStorage.setItem(consentKey(), '1');
  } catch {
    /* Asked again next time. */
  }
  originalTried.clear();
  tried.delete(id);
  look();
}
/** A project in a folder keeps received originals beside it, where cleared browser data does not reach them. */
async function keepInProjectFolder(
  source: FileSystemFileHandle,
  file: File,
): Promise<{ file: File; handle: FileSystemFileHandle } | null> {
  const location = getActiveProject()?.session.location;
  if (location?.kind !== 'fsa') return null;
  const media = await location.handle.getDirectoryHandle('Shared media', { create: true }),
    dot = source.name.lastIndexOf('.'),
    stem = dot > 0 ? source.name.slice(0, dot) : source.name,
    end = dot > 0 ? source.name.slice(dot) : '';
  for (let number = 1; ; number++) {
    const name = number === 1 ? source.name : `${stem} ${number}${end}`;
    // Never over a file that is there: two originals can have the same name.
    if (
      await media.getFileHandle(name).then(
        () => true,
        error => {
          if ((error as DOMException).name === 'NotFoundError') return false;
          throw error;
        },
      )
    )
      continue;
    const handle = await media.getFileHandle(name, { create: true });
    try {
      await file.stream().pipeTo(await handle.createWritable());
      const copy = await handle.getFile();
      if (copy.size === file.size) return { file: copy, handle };
      throw new Error('The copy is incomplete');
    } catch (error) {
      await media.removeEntry(name).catch(() => {});
      throw error;
    }
  }
}
/** After cleared browser data the link to a received original is gone, but the file still lies beside the project. */
async function findInProjectFolder({ id, fileSize, fileHash }: MediaFile): Promise<boolean> {
  const session = getActiveProject()?.session,
    location = session?.location;
  if (location?.kind !== 'fsa' || session!.follower || !fileSize || !fileHash) return false;
  const folder = await location.handle.getDirectoryHandle('Shared media').catch(() => null);
  if (!folder) return false;
  for await (const handle of (
    folder as FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> }
  ).values()) {
    if (handle.kind !== 'file') continue;
    const file = await (handle as FileSystemFileHandle).getFile();
    if (file.size !== fileSize || (await readMediaSourceFingerprint(file)) !== fileHash.toLowerCase()) continue;
    return getActiveProject()?.session === session && link(id, file, handle as FileSystemFileHandle);
  }
  return false;
}
const storedName = (name: string): string => name.replace(/[/\\:]/gu, '_'),
  originalFolder = (version: string): string => version.replace(/[^\w-]/gu, '_');
/** A received original that is already on this device. Some browsers cannot remember the link to it. */
async function findOriginalHere(media: MediaFile): Promise<boolean> {
  if (await findInProjectFolder(media)) return true;
  const offer = (await readOffer(media.id))?.offer;
  if (!offer?.original || isBrowserStorageFallbackActive()) return false;
  const handle = await navigator.storage
      ?.getDirectory()
      .then(root => root.getDirectoryHandle('collab-originals'))
      .then(all => all.getDirectoryHandle(originalFolder(offer.version)))
      .then(folder => folder.getFileHandle(storedName(offer.original!.name)))
      .catch(() => null),
    file = await handle?.getFile();
  return (
    !!file &&
    file.size === offer.original.size &&
    !(await getMediaSourceMismatch(media, file)) &&
    link(media.id, file, handle!)
  );
}
/**
 * After a project moved into a folder: originals it received before still lie in browser storage. The browser's
 * file stays, because another project here can use the same one.
 */
async function bringOriginalsAlong(): Promise<void> {
  const session = getActiveProject()?.session,
    location = session?.location;
  if (location?.kind !== 'fsa' || session!.follower) return;
  const originals = await navigator.storage
    ?.getDirectory()
    .then(root => root.getDirectoryHandle('collab-originals'))
    .catch(() => null);
  if (!originals) return;
  for (const { id, name } of files()) {
    const handle =
      fileSystemService.getFileHandle(id) ?? (await projectDB.getStoredHandle(`media_${id}`).catch(() => null));
    if (handle?.kind !== 'file' || !(await originals.resolve(handle).catch(() => null))) continue;
    if (getActiveProject()?.session !== session) return;
    try {
      const kept = await keepInProjectFolder(
        handle as FileSystemFileHandle,
        await (handle as FileSystemFileHandle).getFile(),
      );
      if (kept && getActiveProject()?.session === session) await link(id, kept.file, kept.handle);
    } catch (error) {
      log.warn(`The original of ${name} stays in browser storage`, error);
    }
  }
}
/** Copies the original here and links it like a file the person chose. Goes on where an interrupted copy stopped. */
function loadOriginal(id: string, background = false): Promise<boolean> {
  const running = loading.get(id);
  if (running) return running;
  const run = copyOriginal(id, background).finally(() => loading.delete(id));
  loading.set(id, run);
  return run;
}
async function copyOriginal(id: string, background: boolean): Promise<boolean> {
  const media = files().find(item => item.id === id);
  if (media && (await findOriginalHere(media).catch(() => false))) return true;
  const offer = (await askAll({ kind: 'info', media: id }, ({ data }) => !!(data as unknown as MediaOffer)?.original))
    ?.data as unknown as MediaOffer | undefined;
  if (!offer?.original || (background && offer.original.size > DIRECT_FILE)) {
    const kept = await readOffer(id),
      online = (collab().room?.peers.length ?? 0) > 1,
      waiting = waitingFor(kept?.from ?? null, online);
    explainPreview(
      id,
      online ? 'Needs direct line' : waiting.label,
      online ? NEEDS_LINE : `You see a preview. ${waiting.detail}`,
    );
    return false;
  }
  if (background && mustAsk(offer.original.size)) {
    explainPreview(
      id,
      TAP_TO_LOAD,
      `You see a preview. The original has ${Math.ceil(offer.original.size / MB)} MB. Tap to load the originals of this project, also over mobile data.`,
    );
    return false;
  }
  await keepOffer(id, { offer, from: makerName(id) });
  // Without private storage the file lives in memory, as long as this window.
  if (isBrowserStorageFallbackActive()) {
    const { name, size, type } = offer.original,
      parts: Uint8Array<ArrayBuffer>[] = [];
    for (let at = 0; at < size;) {
      const bytes = (
        await askAll(
          { kind: 'original', media: id, start: at, end: Math.min(size, at + RANGE), size },
          reply => !!reply.bytes?.length,
        )
      )?.bytes;
      if (!bytes) return false;
      parts.push(bytes);
      at += bytes.length;
    }
    return link(id, new File(parts, name, { type }));
  }
  const { name, size } = offer.original,
    folder = await (
      await (await navigator.storage.getDirectory()).getDirectoryHandle('collab-originals', { create: true })
    ).getDirectoryHandle(originalFolder(offer.version), { create: true });
  const handle = await folder.getFileHandle(storedName(name), { create: true }),
    worker = new Worker(new URL('../../../workers/originalDownload.worker.ts', import.meta.url), { type: 'module' });
  const tell = (message: object): Promise<number> =>
    new Promise((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<{ size?: number; error?: string }>) => {
        if (data.error) reject(new Error(data.error));
        else resolve(data.size!);
      };
      worker.onerror = event => reject(new Error(event.message));
      worker.postMessage(message);
    });
  try {
    let at = await tell({ open: handle });
    const space = await navigator.storage.estimate?.().catch(() => null);
    if (space?.quota && space.quota - (space.usage ?? 0) < size - at + SPARE) {
      const detail = `${name} needs ${Math.ceil((size - at) / MB)} MB, and the browser has only ${Math.max(0, Math.floor((space.quota - (space.usage ?? 0)) / MB))} MB left. Free some space on this device, or relink the file here.`;
      if (isStandIn(media?.file)) explainPreview(id, 'No space', `You see a preview. ${detail}`);
      else note(id, { label: 'No space', detail });
      return false;
    }
    if (background) explainPreview(id, 'Preview', 'You see a preview while the original is loading.');
    const ranges = new Map<number, Promise<MediaReply | null>>();
    while (at < size) {
      for (let ahead = 0; ahead < PARALLEL; ahead++) {
        const start = at + ahead * RANGE;
        if (start < size && !ranges.has(start))
          ranges.set(
            start,
            askAll(
              { kind: 'original', media: id, start, end: Math.min(size, start + RANGE), size },
              reply => !!reply.bytes?.length,
            ),
          );
      }
      const bytes = (await ranges.get(at)!)?.bytes;
      ranges.delete(at);
      if (!bytes) return false;
      at = await tell({ bytes });
    }
    await tell({ close: true });
  } finally {
    worker.terminate();
  }
  const file = await handle.getFile();
  if (file.size !== size) {
    await folder.removeEntry(handle.name);
    return false;
  }
  const now = files().find(item => item.id === id),
    mismatch = now && (await getMediaSourceMismatch(now, file));
  if (mismatch) throw new Error(mismatch);
  const kept = await keepInProjectFolder(handle, file).catch(error => {
    log.warn(`${name} stays in browser storage`, error);
    return null;
  });
  if (kept) await folder.removeEntry(handle.name).catch(() => {});
  // A clip changes its source for a moment: not in the middle of playing or exporting.
  while (background && (timeline().isPlaying || timeline().isExporting))
    await new Promise(resolve => setTimeout(resolve, 1000));
  return kept ? link(id, kept.file, kept.handle) : link(id, file, handle);
}
/** An export needs the real files. Says which ones cannot be had. */
export async function loadOriginalsForExport(ids: Iterable<string>): Promise<void> {
  const missing: string[] = [];
  for (const id of ids) {
    const media = files().find(item => item.id === id);
    if (!media || !isStandIn(media.file)) continue;
    if (!(await loadOriginal(id))) missing.push(media.name);
  }
  if (missing.length)
    throw new Error(
      `The export needs the original of ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ` and ${missing.length - 3} more` : ''}. Originals only travel over a direct connection to a device that has them. Try again when one is online, or link the file here.`,
    );
}

/** The open project can change while this runs. */
function connectTabFiles(): void {
  const session = getActiveProject()?.session;
  if (!session || tabFiles?.session === session) return;
  tabFiles?.files.close();
  tabFiles = {
    session,
    files: new TabFiles(session.coordinator.repositoryId, async id => {
      const media = getActiveProject()?.session === session ? files().find(item => item.id === id) : undefined;
      return media && !media.liveInput ? ownFile(media) : null;
    }),
  };
}
/** A preview only bridges the time until the original is here. Small files first; a long copy never holds them up. */
function bringOriginals(): void {
  const active = getActiveProject(),
    now = Date.now(),
    { room, remotePicture } = collab();
  // With the picture of another computer, the media stay there.
  if (
    bringing > 1 ||
    !active?.media ||
    active.session.follower ||
    isBrowserStorageFallbackActive() ||
    remotePicture ||
    (room?.peers.length ?? 0) < 2
  )
    return;
  const media = files()
    .filter(item => isStandIn(item.file) && !loading.has(item.id) && now > (originalTried.get(item.id) ?? 0))
    .toSorted((a, b) => (a.fileSize ?? 0) - (b.fileSize ?? 0))[0];
  if (!media || (bringing && (media.fileSize ?? 0) > BIG_FILE)) return;
  bringing++;
  originalTried.set(media.id, now + ORIGINAL_AGAIN_MS);
  void loadOriginal(media.id, true)
    .catch(error => {
      log.warn(`The original of ${media.name} could not be kept here`, error);
      originalTried.set(media.id, Date.now() + ORIGINAL_AGAIN_MS * 10);
      explainPreview(
        media.id,
        'Preview',
        `You see a preview. The original could not be kept on this device: ${error instanceof Error ? error.message : String(error)}`,
      );
    })
    .then(() => {
      bringing--;
    });
}
/** Unused files count as present until something needs them. Those that were never linked here are asked for right away. */
async function askForUnused(): Promise<void> {
  if (!collab().roomId) return;
  const unused = files()
    .filter(media => !media.file && !media.liveInput && !checked.has(media.id) && isLinkedMediaDeferred(media.id))
    .slice(0, PARALLEL);
  for (const { id } of unused) checked.add(id);
  for (const media of unused) if (!(await linkedHere(media))) void requestLinkedMedia(media.id);
}
function look(): void {
  if (!getActiveProject()) return;
  connectTabFiles();
  bringOriginals();
  void askForUnused();
  const now = Date.now(),
    clips = new Set(timeline().clips.map(clip => clip.source?.mediaFileId));
  const wanted = files()
    .filter(media => mediaNeedsRelink(media) && !media.isImporting && now - (tried.get(media.id) ?? 0) > AGAIN_MS)
    .toSorted((a, b) => Number(clips.has(b.id)) - Number(clips.has(a.id)));
  for (const media of wanted.slice(0, Math.max(0, PARALLEL - busy))) {
    tried.set(media.id, Infinity);
    busy++;
    void attach(media)
      .catch(error => {
        log.info(`No media for ${media.name} yet`, error);
        return false;
      })
      .then(() => {
        busy--;
        tried.set(media.id, Date.now());
      });
  }
}
/** Gives media that only other devices have a picture and sound here. Runs while a project is edited together. */
export function startSharedMedia(): () => void {
  const timer = setInterval(look, LOOK_MS);
  connectTabFiles();
  void bringOriginalsAlong();
  connectMissingArtifacts(async id => {
    if (Date.now() - (artifactsAsked.get(id) ?? 0) < AGAIN_MS * 3) return null;
    artifactsAsked.set(id, Date.now());
    const reply = await askAll({ kind: 'artifact', id }, ({ bytes }) => !!bytes),
      manifest = reply?.data as unknown as ArtifactManifest | undefined;
    return manifest && reply?.bytes ? { manifest, blob: new Blob([reply.bytes], { type: manifest.mimeType }) } : null;
  });
  return () => {
    clearInterval(timer);
    tabFiles?.files.close();
    tabFiles = null;
    connectMissingArtifacts(null);
    told.clear();
    tried.clear();
    searched.clear();
    checked.clear();
    originalTried.clear();
    makers.clear();
    artifactsAsked = new Map();
  };
}
