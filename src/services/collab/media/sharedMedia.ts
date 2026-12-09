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
import { CLOUD_WAITS_FOR_WIFI, NEEDS_LINE, RELAY_USED_UP, waitingFor, whyNotHere } from './mediaNotes';
import { answerMedia, mediaVersion, ownFile, type MediaOffer } from './mediaOffer';
import { DIRECT_FILE, MOBILE_FILE } from './joinLoad';
import { hasAllPieces, keepOffer, keepPicture, keepPiece, readOffer, readPiece, type KeptOffer } from './pieceCache';
import {
  download,
  downloadedBytes,
  newSubfolder,
  originalFolder,
  placeFile,
  storedName,
  type Downloaded,
} from './originalDownload';
import { frameName, framesIn, framesOf, sequenceVersion, withFrameFiles } from './sequenceFrames';
import { TabFiles } from './tabFiles';
import { countOriginalFetched } from '../collabAnalytics';
import { askCloud, cloudOriginalWaits } from './cloudSource';
import { startCloudUpload } from './cloudUpload';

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
  makers = new Map<string, string>(),
  /** Originals whose copy has begun, with their size, for the usage count. */
  fetching = new Map<string, number>();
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
  if (!active.media) return askCloudFor(ask, usable);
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
  return askCloudFor(ask, usable);
}
/** No device could answer: the cloud copy of the project's media, where its server keeps one. */
async function askCloudFor(ask: MediaAsk, usable: (reply: MediaReply) => boolean): Promise<MediaReply | null> {
  const reply = await askCloud(ask);
  return reply && usable(reply) ? reply : null;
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
  if (!own && (await cloudOriginalWaits(media.id))) {
    note(media.id, CLOUD_WAITS_FOR_WIFI);
    return false;
  }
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
  await keepOffer(media.id, { offer, from: makerName(media.id) });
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
  if (framesOf(media) && getActiveProject()?.session.follower) {
    note(media.id, {
      label: 'In another tab',
      detail: 'Another tab of this browser loads this 3D sequence. Reload this tab when it is there.',
    });
    return false;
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
function show(id: string, file: File, url?: string, original = false, frames?: Partial<MediaFile>): void {
  if (!original && !mediaNeedsRelinkNow(id)) return;
  url ??= URL.createObjectURL(file);
  // Only this device changes: no Undo step and no entry in anybody's history.
  runEditorOwnRevision('Show shared media', 'background', () => {
    useMediaStore.setState(state => ({
      files: state.files.map(item => (item.id === id ? { ...item, ...frames, file, url } : item)),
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
    sameSource: true,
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
async function link(
  id: string,
  file: File,
  handle?: FileSystemFileHandle,
  frames?: Partial<MediaFile>,
): Promise<boolean> {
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
  show(id, file, url, true, frames);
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
async function sharedFolder(create = true): Promise<FileSystemDirectoryHandle | null> {
  const location = getActiveProject()?.session.location;
  return location?.kind === 'fsa' ? location.handle.getDirectoryHandle('Shared media', { create }) : null;
}
/** Links received frames of a 3D sequence on this device only. */
async function linkFrames(
  id: string,
  frames: readonly { file: File; handle?: FileSystemFileHandle }[],
): Promise<boolean> {
  const media = files().find(item => item.id === id);
  if (!media || framesOf(media)?.length !== frames.length) return false;
  for (const [index, { handle }] of frames.entries()) {
    if (!handle) continue;
    fileSystemService.storeFileHandle(`${id}_frame_${index}`, handle);
    await projectDB.storeHandle(`media_${id}_frame_${index}`, handle).catch(() => {});
  }
  const patch = withFrameFiles(
    media,
    frames.map(({ file }) => file),
  );
  return link(id, frames[0]!.file, frames[0]!.handle, patch);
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
type Iterated = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
/** A received 3D sequence that is already here as a whole. */
async function findSequenceHere(media: MediaFile): Promise<boolean> {
  const offered = (await readOffer(media.id))?.offer;
  if (!offered?.frames || getActiveProject()?.session.follower || isBrowserStorageFallbackActive()) return false;
  const shared = await sharedFolder(false).catch(() => null);
  for await (const folder of (shared as Partial<Iterated> | null)?.values?.() ?? []) {
    if (folder.kind !== 'directory' || !folder.name.startsWith(storedName(media.name))) continue;
    const frames = await framesIn(folder as FileSystemDirectoryHandle, offered.frames, ({ name }) => storedName(name));
    const same = frames && (!media.fileHash || (await readMediaSourceFingerprint(frames[0]!.file)) === media.fileHash);
    if (same) return linkFrames(media.id, frames);
  }
  const store = await originalFolder(sequenceVersion(media, offered)).catch(() => null);
  const frames = store && (await framesIn(store, offered.frames, ({ name }, index) => frameName(index, name)));
  return !!frames && linkFrames(media.id, frames);
}
/** A received original that is already on this device. Some browsers cannot remember the link to it. */
async function findOriginalHere(media: MediaFile): Promise<boolean> {
  if (framesOf(media)) return findSequenceHere(media);
  if (await findInProjectFolder(media)) return true;
  const offer = (await readOffer(media.id))?.offer;
  if (!offer?.original || isBrowserStorageFallbackActive()) return false;
  const handle = await originalFolder(offer.version)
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
  for (const media of files()) {
    const { id, name } = media;
    const sequence = framesOf(media);
    const keys = sequence ? sequence.map((_, index) => `${id}_frame_${index}`) : [id];
    const parts: FileSystemFileHandle[] = [];
    for (const key of keys) {
      const handle =
        fileSystemService.getFileHandle(key) ?? (await projectDB.getStoredHandle(`media_${key}`).catch(() => null));
      if (handle?.kind !== 'file' || !(await originals.resolve(handle).catch(() => null))) break;
      parts.push(handle as FileSystemFileHandle);
    }
    if (parts.length !== keys.length) continue;
    if (getActiveProject()?.session !== session) return;
    try {
      const shared = await sharedFolder();
      if (!shared) return;
      const target = sequence ? await newSubfolder(shared, storedName(name)) : shared;
      const kept: { file: File; handle: FileSystemFileHandle }[] = [];
      for (const [index, part] of parts.entries()) {
        const wanted = sequence ? storedName(sequence[index]!.name) : part.name;
        kept.push(await placeFile(target, wanted, { file: await part.getFile(), parts: [part] }));
      }
      if (getActiveProject()?.session !== session) return;
      await (sequence ? linkFrames(id, kept) : link(id, kept[0]!.file, kept[0]!.handle));
    } catch (error) {
      log.warn(`The original of ${name} stays in browser storage`, error);
    }
  }
}
/** Copies the original here and links it like a file the person chose. Goes on where an interrupted copy stopped. */
function loadOriginal(id: string, background = false): Promise<boolean> {
  const running = loading.get(id);
  if (running) return running;
  const counted = (outcome: 'done' | 'failed' | 'cancelled'): void => {
    const bytes = fetching.get(id);
    if (bytes === undefined) return;
    fetching.delete(id);
    const device = makers.get(id), media = getActiveProject()?.media;
    countOriginalFetched(bytes, outcome, device && media ? (media.relayed(device) ? 'relay' : 'direct') : undefined);
  };
  const run = copyOriginal(id, background)
    .then(
      done => {
        counted(done ? 'done' : 'failed');
        return done;
      },
      (error: unknown) => {
        counted((error as Error | null)?.name === 'AbortError' ? 'cancelled' : 'failed');
        throw error;
      },
    )
    .finally(() => loading.delete(id));
  loading.set(id, run);
  return run;
}
async function copyOriginal(id: string, background: boolean): Promise<boolean> {
  const media = files().find(item => item.id === id);
  if (media && (await findOriginalHere(media).catch(() => false))) return true;
  const offer = (await askAll({ kind: 'info', media: id }, ({ data }) => !!(data as unknown as MediaOffer)?.original))
    ?.data as unknown as MediaOffer | undefined;
  if (!offer?.original || (background && offer.original.size > DIRECT_FILE)) {
    if (!offer?.original && (await cloudOriginalWaits(id))) {
      explainPreview(id, CLOUD_WAITS_FOR_WIFI.label, `You see a preview. ${CLOUD_WAITS_FOR_WIFI.detail}`);
      return false;
    }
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
  const before = await readOffer(id);
  const keep = { offer, from: makerName(id) };
  await keepOffer(id, keep);
  if (!media) return false;
  const total = offer.original.size;
  fetching.set(id, total);
  // A sequence comes frame by frame, every other file as a whole.
  const wanted = (offer.frames ?? [offer.original]).map(({ name, size }, index, list) => ({
    name,
    size,
    read: async (start: number, end: number) => {
      const part = offer.frames
        ? { frame: index, before: list.slice(0, index).reduce((sum, frame) => sum + frame.size, 0) }
        : {};
      const reply = await askAll(
        { kind: 'original', media: id, start, end, size: total, ...part },
        ({ bytes }) => !!bytes?.length,
      );
      return reply?.bytes;
    },
  }));
  // Without private storage the files live in memory, as long as this window.
  if (isBrowserStorageFallbackActive()) {
    const received: { file: File }[] = [];
    for (const { name, size, read } of wanted) {
      const parts: Uint8Array<ArrayBuffer>[] = [];
      for (let at = 0; at < size; at += parts.at(-1)!.length) {
        const bytes = await read(at, Math.min(size, at + RANGE));
        if (!bytes?.length) return false;
        parts.push(bytes);
      }
      received.push({ file: new File(parts, name, { type: offer.original.type }) });
    }
    return offer.frames ? linkFrames(id, received) : link(id, received[0]!.file);
  }
  const target = before?.browserOnly ? null : await sharedFolder().catch(() => null);
  const folder = await originalFolder(offer.frames ? sequenceVersion(media, offer) : offer.version, true);
  const plans = wanted.map(({ name, size, read }, index) => ({
    name,
    read,
    plan: { folder, name: offer.frames ? frameName(index, name) : name, size, inParts: !!target },
  }));
  let left = total;
  for (const { plan } of plans) left -= await downloadedBytes(plan);
  const space = await navigator.storage.estimate?.().catch(() => null);
  if (left > 0 && space?.quota && space.quota - (space.usage ?? 0) < left + SPARE) {
    const free = Math.max(0, Math.floor((space.quota - (space.usage ?? 0)) / MB));
    const detail = `${media.name} needs ${Math.ceil(left / MB)} MB, and the browser has only ${free} MB left. Free some space on this device, or relink the file here.`;
    if (isStandIn(media.file)) explainPreview(id, 'No space', `You see a preview. ${detail}`);
    else note(id, { label: 'No space', detail });
    return false;
  }
  if (background) explainPreview(id, 'Preview', 'You see a preview while the original is loading.');
  const received: Downloaded[] = [];
  for (const { plan, read } of plans) {
    const done = await download(plan, read);
    if (!done) return false;
    received.push(done);
  }
  const now = files().find(item => item.id === id),
    mismatch = now && !offer.frames && (await getMediaSourceMismatch(now, received[0]!.file));
  if (mismatch) throw new Error(mismatch);
  let kept = received.map(({ file, parts }) => ({ file, handle: parts[0]! }));
  if (target) {
    let own: FileSystemDirectoryHandle | null = null;
    try {
      const place = offer.frames ? (own = await newSubfolder(target, storedName(media.name))) : target;
      const placed: typeof kept = [];
      for (const [index, done] of received.entries())
        placed.push(await placeFile(place, storedName(wanted[index]!.name), done, folder));
      kept = placed;
    } catch (error) {
      if (own) await target.removeEntry(own.name, { recursive: true }).catch(() => {});
      // The next copy stays in browser storage, instead of failing in the folder again.
      await keepOffer(id, { ...keep, browserOnly: true });
      if (offer.frames || received[0]!.parts.length > 1) throw error;
      log.warn(`${media.name} stays in browser storage`, error);
    }
  }
  // A clip changes its source for a moment: not in the middle of playing or exporting.
  while (background && (timeline().isPlaying || timeline().isExporting))
    await new Promise(resolve => setTimeout(resolve, 1000));
  return offer.frames ? linkFrames(id, kept) : link(id, kept[0]!.file, kept[0]!.handle);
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
  const timer = setInterval(look, LOOK_MS),
    stopCloudUpload = startCloudUpload();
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
    stopCloudUpload();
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
