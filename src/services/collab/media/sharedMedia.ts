import { SLOT_BYTES, streamBytes, streamHeader, streamSlot, unpackSegment, type StreamInfo } from '../../../collab/media/streamFile';
import { useCollabStore, type MediaNote } from '../../../stores/collabStore';
import { useMediaStore, type MediaFile } from '../../../stores/mediaStore';
import { updateTimelineClips } from '../../../stores/mediaStore/slices/fileManageSlice';
import { useTimelineStore } from '../../../stores/timeline';
import type { ArtifactManifest } from '../../../artifacts/types';
import { fileSystemService } from '../../fileSystemService';
import { Logger } from '../../logger';
import { projectDB } from '../../projectDB';
import { runEditorOwnRevision } from '../../project/repository/transaction/editorMutationRuntime';
import { RemoteFile, isStandIn, markStandIn, prepareRemoteFiles, type RemoteBytes } from '../../mediaRuntime/remoteFile';
import { isBrowserStorageFallbackActive } from '../../project/core/browserStorageRoot';
import { createRenderablePrimaryMediaObjectUrl } from '../../project/mediaObjectUrlManager';
import { readMediaSourceFingerprint } from '../../project/mediaSourceValidation';
import { applyRelinkMatch, mediaNeedsRelink } from '../../project/relinkMedia';
import { connectMissingArtifacts } from '../../project/repository/artifacts/missingArtifacts';
import type { RepositorySession } from '../../project/repository/RepositorySession';
import { getActiveProject } from '../editorCollab';
import type { MediaAsk, MediaReply } from './mediaExchange';
import { answerMedia, ownFile, type MediaOffer } from './mediaOffer';
import { RELAY_FILE, SMALL_FILE } from './joinLoad';
import { keepPiece, readPiece } from './pieceCache';
import { TabFiles } from './tabFiles';

const log = Logger.create('SharedMedia');
const LOOK_MS = 1000, AGAIN_MS = 10_000, PARALLEL = 4, WAIT_MS = 100_000, SLOTS = 12, LOOK_AHEAD = 2, RANGE = 1024 * 1024, MB = 1024 * 1024;
const files = (): MediaFile[] => useMediaStore.getState().files;
const told = new Set<string>(), tried = new Map<string, number>(), makers = new Map<string, string>();
let tabFiles: { session: RepositorySession; files: TabFiles } | null = null, busy = 0, artifactsAsked = new Map<string, number>();

/** Asks the devices of the room until one can answer, the last helpful one first. */
async function askAll(ask: MediaAsk, usable: (reply: MediaReply) => boolean = () => true): Promise<MediaReply | null> {
  const active = getActiveProject();
  if (!active) return null;
  // Another tab of this browser speaks for this device.
  if (active.session.follower) return active.session.follower.call('collab', ['media', ask]) as Promise<MediaReply | null>;
  if (!active.media) return null;
  const key = 'media' in ask ? ask.media : '', { room } = useCollabStore.getState(), self = active.record!.deviceId;
  const devices = (room?.peers ?? []).map(peer => peer.deviceId).filter(id => id !== self).toSorted((a, b) => Number(b === makers.get(key)) - Number(a === makers.get(key)));
  for (const device of devices) { const reply = await active.media.ask(device, ask); if (reply && usable(reply)) { makers.set(key, device); return reply; } }
  return null;
}
/** For another tab of this browser: what this tab has, then what other devices have. */
export const askForTab = async (ask: MediaAsk): Promise<MediaReply | null> => await answerMedia(ask, true).catch(() => null) ?? askAll(ask);

async function piece(media: string, version: string, index: number): Promise<Uint8Array<ArrayBuffer>> {
  const kept = await readPiece(version, index);
  if (kept) return kept;
  // The other device may only be reloading: a player that gets an error gives up for good.
  for (const until = Date.now() + WAIT_MS; ;) {
    const bytes = (await askAll({ kind: 'piece', media, version, index }, reply => !!reply.bytes))?.bytes;
    if (bytes) { void keepPiece(version, index, bytes); return bytes; }
    if (Date.now() > until || !getActiveProject()) throw new Error('No device of the room can send this media');
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}
function previewOf(media: MediaFile, version: string, info: StreamInfo): RemoteBytes {
  const header = streamHeader(info), size = streamBytes(header, info), slots = new Map<number, Promise<Uint8Array<ArrayBuffer>>>(), last = (size - header.length) / SLOT_BYTES;
  const slot = (index: number): Promise<Uint8Array<ArrayBuffer>> => {
    const known = slots.get(index);
    if (known) return known;
    const made = piece(media.id, version, index).then(bytes => { const filled = streamSlot(info, index, unpackSegment(bytes)); if (!filled) throw new Error('A media piece is too large'); return filled; });
    slots.set(index, made); made.catch(() => slots.delete(index));
    if (slots.size > SLOTS) slots.delete(slots.keys().next().value!);
    return made;
  };
  return { id: `${media.id}-preview`, name: media.name, type: info.video ? 'video/mp4' : 'audio/mp4', size, async read(start, end) {
    if (start < header.length) return header.slice(start, Math.min(end, header.length));
    const index = Math.floor((start - header.length) / SLOT_BYTES), from = header.length + index * SLOT_BYTES, bytes = await slot(index);
    for (let next = index + 1; next <= index + LOOK_AHEAD && next < last; next++) void slot(next).catch(() => {});
    return bytes.slice(start - from, Math.min(end - from, SLOT_BYTES));
  } };
}

const note = (id: string, value: MediaNote | null): void => useCollabStore.setState(state => {
  const { [id]: before, ...others } = state.mediaNotes;
  return before?.label === value?.label ? state : { mediaNotes: value ? { ...others, [id]: value } : others };
});
/** Tells once per file; the item in the Media panel keeps saying it. */
function explain(media: MediaFile, value: MediaNote): void {
  if (!told.has(media.id)) { told.add(media.id); useCollabStore.setState(state => ({ messages: [...state.messages, { id: crypto.randomUUID(), text: `${media.name} is not here yet`, detail: value.detail }] })); }
  note(media.id, value);
}
/** 3D models and other files without a preview version only travel as originals. Null: the file can be loaded now. */
export function whyNotHere(media: Pick<MediaFile, 'modelSequence' | 'gaussianSplatSequence'>, offer: Pick<MediaOffer, 'original' | 'size'>): MediaNote | null {
  if (media.modelSequence || media.gaussianSplatSequence) return { label: 'Not sent', detail: 'Numbered 3D sequences are not sent to other devices. Relink the files here.' };
  const size = offer.original?.size ?? offer.size ?? 0;
  if (size > SMALL_FILE) return { label: 'Too large', detail: `It has ${Math.round(size / MB)} MB; files above ${SMALL_FILE / MB} MB are not sent by themselves. Relink the file here.` };
  if (!offer.original) return size > RELAY_FILE ? { label: 'Needs direct line', detail: `It has ${Math.round(size / MB)} MB. Your networks allow no direct connection right now, and without one only files up to ${RELAY_FILE / MB} MB travel. Put both devices into the same Wi-Fi, or relink the file here.` } : { label: 'Needs direct line', detail: 'This file only travels over a direct connection, and your networks allow none right now. Put both devices into the same Wi-Fi, or relink the file here.' };
  return null;
}

const RELAY_USED_UP: MediaNote = { label: 'Relay limit', detail: 'This project has used up its relay traffic for this month. Put both devices into the same Wi-Fi, or relink the file here.' };
/** Somebody is here who could only be reached through the relay. */
function relayUsedUp(): boolean {
  const { room, deviceId } = useCollabStore.getState(), media = getActiveProject()?.media;
  return room?.relay === 'limit' && !!media && room.peers.some(peer => peer.deviceId !== deviceId && !media.reaches(peer.deviceId));
}
async function attach(media: MediaFile): Promise<boolean> {
  const here = media.modelSequence || media.gaussianSplatSequence ? null : await tabFiles?.files.ask(media.id);
  if (here) { show(media.id, here, await createRenderablePrimaryMediaObjectUrl(media.id, here, { revokeExisting: false })); return true; }
  if (!media.modelSequence && !media.gaussianSplatSequence && await findInProjectFolder(media).catch(error => { log.warn(`Shared media could not be searched for ${media.name}`, error); return false; })) return true;
  // Only tabs of this browser work on the project: nobody else can have the file.
  if (!useCollabStore.getState().roomId) return false;
  // A device that has the file but may not send it over this line still explains why it is missing.
  let held: MediaOffer | undefined;
  const reply = await askAll({ kind: 'info', media: media.id }, ({ data }) => { const offer = data as unknown as MediaOffer; held ??= offer ?? undefined; return !!offer && (!!offer.stream || !!offer.original || media.type === 'image'); }), offer = (reply?.data as unknown as MediaOffer | undefined) ?? held;
  if (!offer) { note(media.id, relayUsedUp() ? RELAY_USED_UP : null); return false; }
  if (offer.stream) {
    if (!await prepareRemoteFiles()) return false;
    const { video } = offer.stream;
    show(media.id, new RemoteFile(previewOf(media, offer.version, { ...offer.stream, video: video && { ...video, description: video.description && Uint8Array.from(video.description) } })));
    return true;
  }
  if (media.type === 'image') { const bytes = await piece(media.id, offer.version, 0); show(media.id, markStandIn(new File([bytes], media.name, { type: 'image/webp' }))); return true; }
  const why = whyNotHere(media, offer);
  if (why) { explain(media, why); return false; }
  note(media.id, { label: 'Loading', detail: 'The file is on its way from another device.' });
  try { return await loadOriginal(media.id); } finally { note(media.id, null); }
}
function show(id: string, file: File, url?: string): void {
  if (!mediaNeedsRelinkNow(id)) return;
  url ??= URL.createObjectURL(file);
  // Only this device changes: no Undo step and no entry in anybody's history.
  runEditorOwnRevision('Show shared media', 'background', () => {
    useMediaStore.setState(state => ({ files: state.files.map(item => item.id === id ? { ...item, file, url } : item) }));
    useTimelineStore.setState(state => ({ clips: state.clips.map(clip => clip.source?.mediaFileId === id && !clip.file?.size ? { ...clip, needsReload: true } : clip) }));
  });
  void updateTimelineClips(id, file, { generateThumbnails: false, invalidateCaches: false, source: 'background' }).catch(error => log.warn('A clip could not use the shared media', error));
}
const mediaNeedsRelinkNow = (id: string): boolean => { const media = useMediaStore.getState().files.find(item => item.id === id); return !!media && mediaNeedsRelink(media); };

/** A project in a folder keeps received originals beside it, where cleared browser data does not reach them. */
async function keepInProjectFolder(source: FileSystemFileHandle, file: File): Promise<{ file: File; handle: FileSystemFileHandle } | null> {
  const location = getActiveProject()?.session.location;
  if (location?.kind !== 'fsa') return null;
  const media = await location.handle.getDirectoryHandle('Shared media', { create: true }), dot = source.name.lastIndexOf('.'), stem = dot > 0 ? source.name.slice(0, dot) : source.name, end = dot > 0 ? source.name.slice(dot) : '';
  for (let number = 1; ; number++) {
    const name = number === 1 ? source.name : `${stem} ${number}${end}`;
    // Never over a file that is there: two originals can have the same name.
    if (await media.getFileHandle(name).then(() => true, error => { if ((error as DOMException).name === 'NotFoundError') return false; throw error; })) continue;
    const handle = await media.getFileHandle(name, { create: true });
    try { await file.stream().pipeTo(await handle.createWritable()); const copy = await handle.getFile(); if (copy.size === file.size) return { file: copy, handle }; throw new Error('The copy is incomplete'); }
    catch (error) { await media.removeEntry(name).catch(() => {}); throw error; }
  }
}
/** After cleared browser data the link to a received original is gone, but the file still lies beside the project. */
async function findInProjectFolder({ id, fileSize, fileHash }: MediaFile): Promise<boolean> {
  const session = getActiveProject()?.session, location = session?.location;
  if (location?.kind !== 'fsa' || session!.follower || !fileSize || !fileHash) return false;
  const folder = await location.handle.getDirectoryHandle('Shared media').catch(() => null);
  if (!folder) return false;
  for await (const handle of (folder as FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> }).values()) {
    if (handle.kind !== 'file') continue;
    const file = await (handle as FileSystemFileHandle).getFile();
    if (file.size !== fileSize || await readMediaSourceFingerprint(file) !== fileHash.toLowerCase()) continue;
    return getActiveProject()?.session === session && applyRelinkMatch(id, { kind: 'single', candidate: { name: handle.name, file, handle: handle as FileSystemFileHandle } });
  }
  return false;
}
/**
 * After a project moved into a folder: originals it received before still lie in browser storage. The browser's
 * file stays, because another project here can use the same one.
 */
async function bringOriginalsAlong(): Promise<void> {
  const session = getActiveProject()?.session, location = session?.location;
  if (location?.kind !== 'fsa' || session!.follower) return;
  const originals = await navigator.storage?.getDirectory().then(root => root.getDirectoryHandle('collab-originals')).catch(() => null);
  if (!originals) return;
  for (const { id, name } of files()) {
    const handle = fileSystemService.getFileHandle(id) ?? await projectDB.getStoredHandle(`media_${id}`).catch(() => null);
    if (handle?.kind !== 'file' || !await originals.resolve(handle).catch(() => null)) continue;
    if (getActiveProject()?.session !== session) return;
    try {
      const kept = await keepInProjectFolder(handle as FileSystemFileHandle, await (handle as FileSystemFileHandle).getFile());
      if (kept && getActiveProject()?.session === session) await applyRelinkMatch(id, { kind: 'single', candidate: { name: handle.name, ...kept } });
    } catch (error) { log.warn(`The original of ${name} stays in browser storage`, error); }
  }
}
/** Copies the original here and links it like a file the person chose. Goes on where an interrupted copy stopped. */
async function loadOriginal(id: string): Promise<boolean> {
  const media = files().find(item => item.id === id);
  if (media && await findInProjectFolder(media).catch(() => false)) return true;
  const offer = (await askAll({ kind: 'info', media: id }, ({ data }) => !!(data as unknown as MediaOffer)?.original))?.data as unknown as MediaOffer | undefined;
  if (!offer?.original) return false;
  // Without private storage the file lives in memory, as long as this window.
  if (isBrowserStorageFallbackActive()) {
    const { name, size, type } = offer.original, parts: Uint8Array<ArrayBuffer>[] = [];
    for (let at = 0; at < size;) {
      const bytes = (await askAll({ kind: 'original', media: id, start: at, end: Math.min(size, at + RANGE), size }, reply => !!reply.bytes?.length))?.bytes;
      if (!bytes) return false;
      parts.push(bytes); at += bytes.length;
    }
    return applyRelinkMatch(id, { kind: 'single', candidate: { name, file: new File(parts, name, { type }) } });
  }
  const { name, size } = offer.original, folder = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('collab-originals', { create: true })).getDirectoryHandle(offer.version.replace(/[^\w-]/gu, '_'), { create: true });
  const handle = await folder.getFileHandle(name.replace(/[/\\:]/gu, '_'), { create: true }), worker = new Worker(new URL('../../../workers/originalDownload.worker.ts', import.meta.url), { type: 'module' });
  const tell = (message: object): Promise<number> => new Promise((resolve, reject) => { worker.onmessage = ({ data }: MessageEvent<{ size?: number; error?: string }>) => { if (data.error) reject(new Error(data.error)); else resolve(data.size!); }; worker.onerror = event => reject(new Error(event.message)); worker.postMessage(message); });
  try {
    let at = await tell({ open: handle });
    const ranges = new Map<number, Promise<MediaReply | null>>();
    while (at < size) {
      for (let ahead = 0; ahead < PARALLEL; ahead++) { const start = at + ahead * RANGE; if (start < size && !ranges.has(start)) ranges.set(start, askAll({ kind: 'original', media: id, start, end: Math.min(size, start + RANGE), size }, reply => !!reply.bytes?.length)); }
      const bytes = (await ranges.get(at)!)?.bytes; ranges.delete(at);
      if (!bytes) return false;
      at = await tell({ bytes });
    }
    await tell({ close: true });
  } finally { worker.terminate(); }
  const file = await handle.getFile();
  if (file.size !== size) { await folder.removeEntry(handle.name); return false; }
  const kept = await keepInProjectFolder(handle, file).catch(error => { log.warn(`${name} stays in browser storage`, error); return null; });
  if (kept) await folder.removeEntry(handle.name).catch(() => {});
  return applyRelinkMatch(id, { kind: 'single', candidate: kept ? { name, ...kept } : { name, file, handle } });
}
/** An export needs the real files. Says which ones cannot be had. */
export async function loadOriginalsForExport(ids: Iterable<string>): Promise<void> {
  const missing: string[] = [];
  for (const id of ids) {
    const media = useMediaStore.getState().files.find(item => item.id === id);
    if (!media || !isStandIn(media.file)) continue;
    if (!await loadOriginal(id)) missing.push(media.name);
  }
  if (missing.length) throw new Error(`The export needs the original of ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ` and ${missing.length - 3} more` : ''}. Originals only travel over a direct connection to a device that has them. Try again when one is online, or link the file here.`);
}

/** The open project can change while this runs. */
function connectTabFiles(): void {
  const session = getActiveProject()?.session;
  if (!session || tabFiles?.session === session) return;
  tabFiles?.files.close();
  tabFiles = { session, files: new TabFiles(session.coordinator.repositoryId, async id => {
    const media = getActiveProject()?.session === session ? useMediaStore.getState().files.find(item => item.id === id) : undefined;
    return media && !media.liveInput ? ownFile(media) : null;
  }) };
}
function look(): void {
  if (!getActiveProject()) return;
  connectTabFiles();
  const now = Date.now(), clips = new Set(useTimelineStore.getState().clips.map(clip => clip.source?.mediaFileId));
  const wanted = files().filter(media => mediaNeedsRelink(media) && !media.isImporting && now - (tried.get(media.id) ?? 0) > AGAIN_MS).toSorted((a, b) => Number(clips.has(b.id)) - Number(clips.has(a.id)));
  for (const media of wanted.slice(0, Math.max(0, PARALLEL - busy))) {
    tried.set(media.id, Infinity); busy++;
    void attach(media).catch(error => { log.info(`No media for ${media.name} yet`, error); return false; }).then(() => { busy--; tried.set(media.id, Date.now()); });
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
    const reply = await askAll({ kind: 'artifact', id }, ({ bytes }) => !!bytes), manifest = reply?.data as unknown as ArtifactManifest | undefined;
    return manifest && reply?.bytes ? { manifest, blob: new Blob([reply.bytes], { type: manifest.mimeType }) } : null;
  });
  return () => { clearInterval(timer); tabFiles?.files.close(); tabFiles = null; connectMissingArtifacts(null); told.clear(); tried.clear(); makers.clear(); artifactsAsked = new Map(); };
}
