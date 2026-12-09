import { create } from 'zustand';
import { SEGMENT_SECONDS, segmentCount, type StreamInfo } from '../../../collab/media/streamFile';
import { MAX_OBJECT_BYTES, type CloudMediaList } from '../../../collab/media/cloudFormat';
import { CloudSeal, sealPiece, type CloudInfo } from '../../../collab/media/cloudSeal';
import { hasCollabFeature } from '../../../stores/collabStore';
import { useMediaStore, type MediaFile } from '../../../stores/mediaStore';
import { useTimelineStore } from '../../../stores/timeline';
import { isPhoneSizedTouchDevice, readPhoneEntryEnvironment } from '../../../routing/phoneEntry';
import { Logger } from '../../logger';
import { isStandIn } from '../../mediaRuntime/remoteFile';
import { readMediaRuntimeState, readTimelineRuntimeState } from '../../timeline/timelineRuntimeCoordinator';
import type { JsonValue } from '../../project/repository/contracts';
import { getActiveProject } from '../editorCollab';
import {
  CLOUD_MEDIA_REFUSALS,
  CloudMediaError,
  forgetCloudMediaUnavailable,
  listCloudMedia,
  putCloudObject,
  readCloudObject,
  type CloudRoom,
} from './cloudMediaClient';
import { answerMedia, type MediaOffer } from './mediaOffer';
import { uploadOriginals } from './cloudOriginals';
import { beginUploadFiles, clearUploadFiles, finishUploadFiles, showCloudTransfersOnce, updateUploadFile } from './cloudUploadFiles';

const log = Logger.create('CloudUpload');
/** A failure on this device that is not the cloud's answer; the details are in the log. */
export const FAILED_HERE = 'Uploading stopped because of an error on this device. It is tried again in a minute.';
/** No upload work while someone edited within this time, plays or exports. */
const IDLE_MS = 4000,
  AGAIN_MS = 5 * 60_000,
  FAILED_AGAIN_MS = 60_000;

/** What the dialog says about media going into the cloud. */
export type CloudUploadStatus =
  | { state: 'off' }
  | { state: 'waiting'; why: string }
  | {
      state: 'uploading';
      what: string;
      file: string;
      done: number;
      total: number;
      files: number;
      filesDone: number;
      /** `done` and `total` count megabytes, not pieces. */
      unit?: 'MB';
      /** Time left at the speed so far. */
      left?: string;
    }
  | { state: 'done'; files: number; skipped: string[] }
  | { state: 'refused' | 'failed'; message: string };
interface CloudUploadStore {
  status: CloudUploadStatus;
  /** The person stopped uploading from this device; kept per project. */
  paused: boolean;
}
export const useCloudUpload = create<CloudUploadStore>(() => ({ status: { state: 'off' }, paused: false }));
/** The store as it is now, for readers outside React. */
let uploadNow: CloudUploadStore = { status: { state: 'off' }, paused: false };
useCloudUpload.subscribe(next => {
  uploadNow = next;
});
export const readCloudUpload = (): CloudUploadStore => uploadNow;
const say = (status: CloudUploadStatus): void => {
  useCloudUpload.setState({ status });
  if (status.state === 'uploading' || status.state === 'refused' || status.state === 'failed') showCloudTransfersOnce();
};

/** The same as the store's `paused`, kept here so the idle check reads no store. */
let pausedHere = false;
const pauseKey = (roomId: string): string => `ms.collab.cloud-upload-paused.${roomId}`;
export function pauseCloudUpload(paused: boolean): void {
  const roomId = getActiveProject()?.record?.roomId;
  try {
    if (roomId && paused) localStorage.setItem(pauseKey(roomId), '1');
    else if (roomId) localStorage.removeItem(pauseKey(roomId));
  } catch {
    /* Paused for this window only. */
  }
  pausedHere = paused;
  useCloudUpload.setState({ paused });
  if (!paused) wake?.();
}

let lastInput = 0,
  wake: (() => void) | null = null;
const noteInput = (): void => {
  lastInput = Date.now();
};

/** Mobile data is not used for uploads; a phone that does not say its connection could be on it. */
export function onMobileData(): boolean {
  const line = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection;
  if (line?.type === 'cellular' || line?.saveData) return true;
  return !line?.type && isPhoneSizedTouchDevice(readPhoneEntryEnvironment());
}

/** Why upload work waits. `working`: the person edits or plays; the transfers window keeps out of the way then. */
export const UPLOAD_WAITS = {
  paused: 'Stopped on this device.',
  mobile: 'Waits for a connection without mobile data.',
  playing: 'Waits until playback or the export ends.',
  editing: 'Waits while you edit.',
};
export const uploadWaitsForWork = (why: string | null): boolean => why === UPLOAD_WAITS.playing || why === UPLOAD_WAITS.editing;
/** Why upload work has to wait now, or null when the editor is idle. */
function busyBecause(): string | null {
  if (pausedHere) return UPLOAD_WAITS.paused;
  if (onMobileData()) return UPLOAD_WAITS.mobile;
  const { isPlaying, isExporting } = readTimelineRuntimeState(useTimelineStore);
  if (isPlaying || isExporting) return UPLOAD_WAITS.playing;
  if (Date.now() - lastInput < IDLE_MS) return UPLOAD_WAITS.editing;
  return null;
}
/** Resolves once the editor is idle; false when the project closed meanwhile. */
async function idle(roomId: string, progress: () => void): Promise<boolean> {
  for (;;) {
    if (getActiveProject()?.record?.roomId !== roomId) return false;
    const why = busyBecause();
    if (!why) {
      progress();
      return true;
    }
    say({ state: 'waiting', why });
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}

/** Files of this project this device has itself, so it can make their previews. */
const ownMedia = (): MediaFile[] =>
  readMediaRuntimeState(useMediaStore).files.filter(media => !media.liveInput && media.file && !isStandIn(media.file) && media.file.size > 0);

export interface UploadContext {
  room: CloudRoom;
  seal: CloudSeal;
  list: CloudMediaList;
  have: Set<string>;
  /** False once the project closed or another round began. */
  current(): boolean;
  idle(progress: () => void): Promise<boolean>;
  say(status: CloudUploadStatus): void;
}

/** A preview piece of one file could not be made. The info is in the cloud, so the original can still go up. */
class PreviewFailed extends Error {
  readonly info: CloudInfo;
  readonly index: number;
  readonly reason: unknown;
  constructor(info: CloudInfo, index: number, reason: unknown) {
    super(`Preview piece ${index + 1} could not be made`);
    this.info = info;
    this.index = index;
    this.reason = reason;
  }
}
/** Tries per preview piece in this tab: one each pass, then the file keeps its "could not be made" until a reload. */
const PIECE_TRIES = 3;
const pieceTries = new Map<string, number>();
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
/** What the person reads when a preview of one file could not be made. */
export const previewProblem = (name: string, index: number): string =>
  `A preview of ${name} could not be made at ${clock(index * SEGMENT_SECONDS)}. The other files continue.`;

/** Info and preview pieces of one file. Returns the info, or null when the file has none to give. */
async function uploadPreview(context: UploadContext, media: MediaFile, step: (done: number, total: number) => void): Promise<CloudInfo | null> {
  const { room, seal, have } = context;
  const offer = (await answerMedia({ kind: 'info', media: media.id }, true))?.data as unknown as MediaOffer | undefined;
  if (!offer || offer.frames) return null;
  const pieces = offer.stream ? segmentCount(offer.stream as unknown as StreamInfo) : media.type === 'image' ? 1 : 0;
  const infoName = await seal.infoName(media.id);
  const info: CloudInfo = { offer: offer as unknown as JsonValue, fileKey: await seal.fileKey(offer.version), pieces };
  const known = have.has(infoName) ? await readCloudObject(room, infoName) : null;
  const before = known ? seal.openInfo(infoName, known) : null;
  // An original already in the cloud stays named, as long as it is the same version of the file.
  if (before?.original && before.fileKey === info.fileKey) info.original = before.original;
  if (JSON.stringify(before) !== JSON.stringify(info)) {
    await putCloudObject(room, infoName, 'info', seal.sealInfo(infoName, info));
    have.add(infoName);
  }
  for (let index = 0; index < pieces; index++) {
    const name = await seal.pieceName(offer.version, index);
    if (have.has(name)) continue;
    if (!(await context.idle(() => step(index, pieces)))) return null;
    // Making a piece can fail for this file alone (a frame that does not decode); sending it is the cloud's answer.
    const tries = `${media.id}:${offer.version}:${index}`, tried = pieceTries.get(tries) ?? 0;
    if (tried >= PIECE_TRIES) throw new PreviewFailed(info, index, new Error('Given up after earlier tries'));
    let bytes: Uint8Array | undefined;
    try {
      bytes = (await answerMedia({ kind: 'piece', media: media.id, version: offer.version, index }, true))?.bytes;
      if (!bytes) throw new Error('No bytes');
    } catch (error) {
      pieceTries.set(tries, tried + 1);
      throw new PreviewFailed(info, index, error);
    }
    await putCloudObject(room, name, 'preview', sealPiece(info.fileKey, name, bytes));
    have.add(name);
  }
  step(pieces, pieces);
  return info;
}

/** Analyses, transcripts, waveforms and other results this device keeps, so others need not compute them again. */
async function uploadArtifacts(context: UploadContext, skipped: string[]): Promise<void> {
  const session = getActiveProject()?.session;
  if (!session) return;
  const ids = [...session.coordinator.getEntities().keys()]
    .filter(key => key.startsWith('artifact-manifest:'))
    .map(key => key.slice('artifact-manifest:'.length));
  for (const [index, id] of ids.entries()) {
    const name = await context.seal.artifactName(id);
    if (context.have.has(name)) continue;
    if (!(await context.idle(() => context.say({ state: 'uploading', what: 'Analyses', file: id, done: index, total: ids.length, files: 0, filesDone: 0 }))))
      return;
    const reply = await answerMedia({ kind: 'artifact', id }, true);
    if (!reply?.bytes || !reply.data) continue;
    const sealed = context.seal.sealArtifact(name, reply.data, reply.bytes);
    if (sealed.length > MAX_OBJECT_BYTES) {
      skipped.push(`An analysis of ${Math.ceil(sealed.length / 1024 / 1024)} MB is too large for the cloud`);
      continue;
    }
    await putCloudObject(context.room, name, 'artifact', sealed);
    context.have.add(name);
  }
}

/** What may go up changed (the cloud or the originals were switched on here): look now, not at the next round. */
export function wakeCloudUpload(): void {
  const roomId = getActiveProject()?.record?.roomId;
  if (roomId) forgetCloudMediaUnavailable(roomId);
  wake?.();
}

let round = 0;
/** One pass over the project: previews of every own file, analyses, then originals if they are switched on. */
export async function uploadCloudMediaNow(): Promise<number> {
  const active = getActiveProject(), record = active?.record;
  const mine = ++round, current = (): boolean => mine === round && getActiveProject()?.record?.roomId === record?.roomId;
  if (!record?.key || active?.session.follower || !hasCollabFeature('cloud-media')) {
    say({ state: 'off' });
    return AGAIN_MS;
  }
  const room: CloudRoom = { roomId: record.roomId, ...(record.guest ? { guest: record.guest } : {}) };
  try {
    const list = await listCloudMedia(room);
    const refused = list?.upload.refused;
    if (!list || refused === 'not_in_cloud' || refused === 'role' || refused === 'account_required') {
      clearUploadFiles();
      say({ state: 'off' });
      return AGAIN_MS;
    }
    if (refused) {
      say({ state: 'refused', message: CLOUD_MEDIA_REFUSALS[refused] });
      return AGAIN_MS;
    }
    const files = ownMedia(), skipped: string[] = [];
    beginUploadFiles(files.map(({ id, name }) => ({ id, name })));
    const context: UploadContext = {
      room,
      seal: await CloudSeal.create(record.key),
      list,
      have: new Set(list.objects.filter(object => !object.parts).map(object => object.name)),
      current,
      idle: progress => (current() ? idle(record.roomId, progress) : Promise.resolve(false)),
      say: status => {
        if (current()) say(status);
      },
    };
    const infos = new Map<string, CloudInfo>();
    for (const [filesDone, media] of files.entries()) {
      let info: CloudInfo | null;
      try {
        info = await uploadPreview(context, media, (done, total) => {
          updateUploadFile(media.id, total ? { stage: 'previews', done, total } : { stage: 'previews', done: 0, total: 0, note: 'No preview needed' });
          // The last call only closes the count: a file already in the cloud does not open the window.
          if (done < total) context.say({ state: 'uploading', what: 'Previews', file: media.name, done, total, files: files.length, filesDone });
        });
      } catch (error) {
        if (!(error instanceof PreviewFailed)) throw error;
        // This file only: its line says so, the raw reason goes to the log, the others and its original go on.
        log.warn(`A preview piece of ${media.name} could not be made (piece ${error.index + 1})`, error.reason);
        updateUploadFile(media.id, { stage: 'waiting', problem: previewProblem(media.name, error.index) });
        info = error.info;
      }
      if (!current()) return AGAIN_MS;
      if (info) infos.set(media.id, info);
      else if (media.modelSequence || media.gaussianSplatSequence) {
        skipped.push(`${media.name}: sequences stay on the devices`);
        updateUploadFile(media.id, { stage: 'skipped', note: 'Sequences stay on the devices.' });
      } else updateUploadFile(media.id, { stage: 'skipped', note: 'This file has no preview for the cloud.' });
    }
    await uploadArtifacts(context, skipped);
    if (current() && list.upload.kinds.includes('original')) await uploadOriginals(context, files, infos);
    if (!current()) return AGAIN_MS;
    finishUploadFiles(list.upload.kinds.includes('original'));
    say({ state: 'done', files: files.length, skipped });
    return AGAIN_MS;
  } catch (error) {
    log.warn('Uploading media to the cloud stopped', error);
    // Only the cloud refuses (an answer with a reason); everything else is a failure here, said without internals.
    const refused = error instanceof CloudMediaError && error.status > 0;
    const message = error instanceof CloudMediaError ? error.message : FAILED_HERE;
    if (current()) say({ state: refused ? 'refused' : 'failed', message });
    return FAILED_AGAIN_MS;
  }
}

/**
 * Keeps the media of a shared project in the cloud, from this device: in the background, only while the editor is
 * idle, never over mobile data, stoppable in the dialog. Runs while a project is edited together.
 */
export function startCloudUpload(): () => void {
  let stopped = false,
    timer: ReturnType<typeof setTimeout> | null = null,
    running = false;
  const roomId = getActiveProject()?.record?.roomId;
  pausedHere = false;
  try {
    pausedHere = !!roomId && localStorage.getItem(pauseKey(roomId)) === '1';
    useCloudUpload.setState({ paused: pausedHere });
  } catch {
    /* Not paused. */
  }
  // Asked again while a pass runs (originals switched on meanwhile): one more pass right after it, not in 5 minutes.
  let asked = false;
  const run = (): void => {
    if (stopped) return;
    if (running) {
      asked = true;
      return;
    }
    if (timer) clearTimeout(timer);
    running = true;
    asked = false;
    void uploadCloudMediaNow()
      .then(again => {
        running = false;
        if (!stopped) timer = setTimeout(run, asked ? 0 : again);
      });
  };
  wake = run;
  for (const kind of ['pointerdown', 'keydown', 'wheel'] as const) window.addEventListener(kind, noteInput, { capture: true, passive: true });
  const unsubscribe = useMediaStore.subscribe(state => state.files.length, () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, IDLE_MS);
  });
  timer = setTimeout(run, IDLE_MS);
  return () => {
    stopped = true;
    round++;
    wake = null;
    if (timer) clearTimeout(timer);
    unsubscribe();
    for (const kind of ['pointerdown', 'keydown', 'wheel'] as const) window.removeEventListener(kind, noteInput, { capture: true });
    clearUploadFiles();
    say({ state: 'off' });
  };
}
