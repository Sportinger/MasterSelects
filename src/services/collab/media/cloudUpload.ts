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
import { isLinkedMediaDeferred, requestLinkedMedia } from '../../project/linkedMediaDemand';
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
import { fileOnlyProblem, UNREADABLE_HERE, uploadOriginals } from './cloudOriginals';
import { beginUploadFiles, clearUploadFiles, finishUploadFiles, showCloudTransfersOnce, updateUploadFile } from './cloudUploadFiles';
import { t, formatNumber } from '../../../i18n';

const log = Logger.create('CloudUpload');
/** A failure on this device that is not the cloud's answer; the details are in the log. */
export const FAILED_HERE = t('Uploading stopped because of an error on this device. It is tried again in a minute.');
/** A pass starts this long after the project opened or its files changed, so a burst of imports is one pass. */
const SETTLE_MS = 4000,
  /** Between two pieces while the editor plays or exports: slower, never stopped (Roman, 2026-12-10). */
  BREATHE_MS = 1500,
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
      /** Why it goes slower now (playing, a tab in the background); it never stops for that. */
      slower?: string;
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
  const slower = status.state === 'uploading' ? slowerBecause() : null;
  useCloudUpload.setState({ status: slower && status.state === 'uploading' ? { ...status, slower } : status });
  if (status.state === 'uploading' || status.state === 'refused' || status.state === 'failed') showCloudTransfersOnce();
};

/** The same as the store's `paused`, kept here so the check before each piece reads no store. */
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

let wake: (() => void) | null = null;

/** The device says it is on mobile data, or asks to save data. */
export function knownMobileData(): boolean {
  const line = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection;
  return line?.type === 'cellular' || !!line?.saveData;
}
/** Mobile data is not used for uploads; a phone that does not say its connection could be on it. */
export function onMobileData(): boolean {
  if (knownMobileData()) return true;
  const line = (navigator as Navigator & { connection?: { type?: string } }).connection;
  return !line?.type && isPhoneSizedTouchDevice(readPhoneEntryEnvironment());
}

/**
 * Why upload work waits. Only the person's pause and mobile data stop it (Roman, 2026-12-10: "Es soll nur gepaust
 * werden, wenn der User auf Pause drückt"); editing never does, playing and exporting only make it slower.
 */
export const UPLOAD_WAITS = {
  paused: t('Stopped on this device.'),
  mobile: t('Waits for a connection without mobile data.'),
};
/** Why uploading goes slower now; said in the window, never a stop. */
export const UPLOAD_SLOWER = {
  playing: t('Slower while playing or exporting.'),
  hidden: t('Slower while this tab is in the background: the browser holds it back.'),
};
function slowerBecause(): string | null {
  const { isPlaying, isExporting } = readTimelineRuntimeState(useTimelineStore);
  if (isPlaying || isExporting) return UPLOAD_SLOWER.playing;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return UPLOAD_SLOWER.hidden;
  return null;
}
/** Why upload work has to wait now, or null when it may go on. */
function waitsBecause(): string | null {
  if (pausedHere) return UPLOAD_WAITS.paused;
  if (onMobileData()) return UPLOAD_WAITS.mobile;
  return null;
}
/**
 * Resolves when the next piece may go: at once while editing, after a short breath while playing or exporting, and
 * only after the pause ends or Wi-Fi comes back. False when the project closed meanwhile.
 */
async function nextPiece(roomId: string, progress: () => void): Promise<boolean> {
  for (;;) {
    if (getActiveProject()?.record?.roomId !== roomId) return false;
    const why = waitsBecause();
    if (!why) {
      progress();
      if (slowerBecause() === UPLOAD_SLOWER.playing) await new Promise(resolve => setTimeout(resolve, BREATHE_MS));
      return getActiveProject()?.record?.roomId === roomId;
    }
    say({ state: 'waiting', why });
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}

const readableHere = (media: MediaFile): boolean => !!media.file && !isStandIn(media.file) && media.file.size > 0;
/**
 * Media of linked folders open on demand (when a clip or the selection uses them). The upload is such a demand:
 * it opens them first, so a file that is only not opened yet is never reported as unreadable here.
 */
async function openDeferredMedia(current: () => boolean): Promise<void> {
  const waiting = readMediaRuntimeState(useMediaStore).files.filter(media => !media.file && !media.liveInput && isLinkedMediaDeferred(media.id));
  // The opener runs a few at a time; a file whose folder waits for access stays waiting, the window says so.
  if (waiting.length && current()) await Promise.all(waiting.map(media => requestLinkedMedia(media.id).catch(() => false)));
}
/** Changes when a file is added or removed, or becomes readable here (e.g. after folder access was allowed). */
const readableCount = (files: readonly MediaFile[]): string => `${files.length}:${files.filter(readableHere).length}`;
/**
 * The files of this project: those this device has itself (it makes their previews and uploads their originals), and
 * the others with the reason they do not go up from here, so the window never leaves a file out silently.
 */
function projectMedia(): { own: MediaFile[]; others: Parameters<typeof beginUploadFiles>[0] } {
  const all = readMediaRuntimeState(useMediaStore).files.filter(media => !media.liveInput && !(media as { isImporting?: boolean }).isImporting);
  const others = all
    .filter(media => !readableHere(media))
    .map(({ id, name, file }) =>
      file && isStandIn(file)
        ? { id, name, stage: 'skipped' as const, note: t('The original is on another device; it goes up from there.') }
        : { id, name, stage: 'skipped' as const, problem: UNREADABLE_HERE, access: true },
    );
  return { own: all.filter(readableHere), others };
}

export interface UploadContext {
  room: CloudRoom;
  seal: CloudSeal;
  list: CloudMediaList;
  have: Set<string>;
  /** False once the project closed or another round began. */
  current(): boolean;
  /** Waits until the next piece may go (pause, mobile data, a breath while playing); false once the project closed. */
  nextPiece(progress: () => void): Promise<boolean>;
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
  t('A preview of {name} could not be made at {time}. The other files continue.', { name, time: clock(index * SEGMENT_SECONDS) });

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
    if (!(await context.nextPiece(() => step(index, pieces)))) return null;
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
    if (!(await context.nextPiece(() => context.say({ state: 'uploading', what: 'Analyses', file: id, done: index, total: ids.length, files: 0, filesDone: 0 }))))
      return;
    const reply = await answerMedia({ kind: 'artifact', id }, true);
    if (!reply?.bytes || !reply.data) continue;
    const sealed = context.seal.sealArtifact(name, reply.data, reply.bytes);
    if (sealed.length > MAX_OBJECT_BYTES) {
      skipped.push(t('An analysis of {size} MB is too large for the cloud', { size: formatNumber(Math.ceil(sealed.length / 1024 / 1024)) }));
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
    await openDeferredMedia(current);
    if (!current()) return AGAIN_MS;
    const { own: files, others } = projectMedia(), skipped: string[] = [];
    const originalsKept = list.upload.kinds.includes('original');
    beginUploadFiles([...files.map(({ id, name }) => ({ id, name })), ...others], originalsKept);
    const context: UploadContext = {
      room,
      seal: await CloudSeal.create(record.key),
      list,
      have: new Set(list.objects.filter(object => !object.parts).map(object => object.name)),
      current,
      nextPiece: progress => (current() ? nextPiece(record.roomId, progress) : Promise.resolve(false)),
      say: status => {
        if (current()) say(status);
      },
    };
    const infos = new Map<string, CloudInfo>();
    for (const [filesDone, media] of files.entries()) {
      let info: CloudInfo | null;
      try {
        info = await uploadPreview(context, media, (done, total) => {
          updateUploadFile(media.id, total ? { stage: 'previews', done, total } : { stage: 'previews', done: 0, total: 0, note: t('No preview needed') });
          // The last call only closes the count: a file already in the cloud does not open the window.
          if (done < total) context.say({ state: 'uploading', what: 'Previews', file: media.name, done, total, files: files.length, filesDone });
        });
      } catch (error) {
        if (!(error instanceof PreviewFailed)) {
          // A refusal for the whole room or no connection stops the pass; anything of this file alone stays with it.
          const why = fileOnlyProblem(error);
          if (!why) throw error;
          log.warn(`${media.name} could not go into the cloud`, error);
          updateUploadFile(media.id, { stage: 'skipped', problem: why.sentence, ...(why.access ? { access: true } : {}) });
          continue;
        }
        // This file only: its line says so, the raw reason goes to the log, the others and its original go on.
        log.warn(`A preview piece of ${media.name} could not be made (piece ${error.index + 1})`, error.reason);
        updateUploadFile(media.id, { stage: 'waiting', problem: previewProblem(media.name, error.index) });
        info = error.info;
      }
      if (!current()) return AGAIN_MS;
      if (info) infos.set(media.id, info);
      else if (media.modelSequence || media.gaussianSplatSequence) {
        skipped.push(t('{name}: sequences stay on the devices', { name: media.name }));
        updateUploadFile(media.id, { stage: 'skipped', note: t('Sequences stay on the devices.') });
      } else {
        const why = originalsKept ? t('Nothing of this file could be read for the cloud on this device.') : t('This file has no preview for the cloud.');
        updateUploadFile(media.id, { stage: 'skipped', note: why });
      }
    }
    await uploadArtifacts(context, skipped);
    if (current() && list.upload.kinds.includes('original')) await uploadOriginals(context, files, infos);
    if (!current()) return AGAIN_MS;
    finishUploadFiles(list.upload.kinds.includes('original'));
    // The project keeps originals, but they cannot go up (the payer has no plan): said, not "In the cloud".
    if (list.upload.originals) say({ state: 'refused', message: CLOUD_MEDIA_REFUSALS[list.upload.originals] });
    else say({ state: 'done', files: files.length, skipped });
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
 * Keeps the media of a shared project in the cloud, from this device: in the background while the person works,
 * slower while playing or exporting, never over mobile data, stopped only by the pause in the window. Runs while a
 * project is edited together.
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
  // A file that becomes readable (folder access allowed, a file reconnected) is looked at now, without a click.
  const unsubscribe = useMediaStore.subscribe(state => readableCount(state.files), () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, SETTLE_MS);
  });
  timer = setTimeout(run, SETTLE_MS);
  return () => {
    stopped = true;
    round++;
    wake = null;
    if (timer) clearTimeout(timer);
    unsubscribe();
    clearUploadFiles();
    say({ state: 'off' });
  };
}
