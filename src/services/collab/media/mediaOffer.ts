import type { StreamInfo } from '../../../collab/media/streamFile';
import { useMediaStore, type MediaFile } from '../../../stores/mediaStore';
import { Logger } from '../../logger';
import { isStandIn } from '../../mediaRuntime/remoteFile';
import { isLinkedMediaDeferred, requestLinkedMedia } from '../../project/linkedMediaDemand';
import type { JsonValue } from '../../project/repository/contracts';
import type { RepositorySession } from '../../project/repository/RepositorySession';
import { getEditorRepositorySession } from '../../project/repository/transaction/editorMutationRuntime';
import { isExportAsk, type MediaAnswerer } from './mediaExchange';
import { RELAY_FILE } from './joinLoad';
import { readPiece } from './pieceCache';
import { frameFiles, framesOf, type FrameOffer } from './sequenceFrames';
import { StreamMaker } from './streamMaker';

const log = Logger.create('MediaOffer');
const MAX_RESULT = 64 * 1024 * 1024,
  MAX_MAKERS = 4,
  MAX_RANGE = 1024 * 1024,
  STILL_WIDTH = 1920;
export interface MediaOffer {
  /** Pieces with the same version fit together. */ version: string;
  stream:
    | (Omit<StreamInfo, 'video'> & {
        video: (Omit<NonNullable<StreamInfo['video']>, 'description'> & { description: number[] | null }) | null;
      })
    | null;
  /** Null where this line may not carry it. */ original: { name: string; type: string; size: number } | null;
  /** Of a numbered 3D sequence; `original.size` is the sum. */ frames?: FrameOffer[];
  /** Size of the original, also when it cannot be sent. */ size?: number;
}
const makers = new Map<string, { file: File; maker: Promise<StreamMaker> }>();
export const mediaVersion = (media: MediaFile): string => media.fileHash ?? `${media.id}-${media.fileSize ?? 0}`;

export async function ownFile(media: MediaFile): Promise<File | null> {
  if (!media.file && isLinkedMediaDeferred(media.id)) await requestLinkedMedia(media.id);
  const file = useMediaStore.getState().files.find(item => item.id === media.id)?.file;
  return file && !isStandIn(file) && file.size ? file : null;
}
/** Videos and sounds of which no preview can be made. */
const withoutPreview = new WeakSet<File>();
/** Originals avoid the relay, except small files that have no preview version, such as 3D models. */
export const mayUseRelay = (type: MediaFile['type'], file: File): boolean =>
  file.size <= RELAY_FILE && type !== 'image' && ((type !== 'video' && type !== 'audio') || withoutPreview.has(file));
function makerFor(media: MediaFile, file: File): Promise<StreamMaker> {
  const known = makers.get(media.id);
  if (known?.file === file) {
    makers.delete(media.id);
    makers.set(media.id, known);
    return known.maker;
  }
  const entry = { file, maker: StreamMaker.open(media.id, file) };
  const close = (old: typeof entry | undefined): void => {
    void old?.maker.then(
      maker => maker.close(),
      () => {},
    );
  };
  close(known);
  makers.delete(media.id);
  makers.set(media.id, entry);
  if (makers.size > MAX_MAKERS) {
    const [id, oldest] = makers.entries().next().value!;
    makers.delete(id);
    close(oldest);
  }
  return entry.maker;
}
async function still(file: File): Promise<Uint8Array<ArrayBuffer>> {
  const picture = await createImageBitmap(file),
    scale = Math.min(1, STILL_WIDTH / Math.max(picture.width, picture.height)),
    canvas = new OffscreenCanvas(
      Math.max(1, Math.round(picture.width * scale)),
      Math.max(1, Math.round(picture.height * scale)),
    );
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: 0.85 })).arrayBuffer());
}

/** Files in the project's media folders are originals: they have their own way, which avoids the relay. */
function isOriginal(session: RepositorySession, id: string): boolean {
  for (const [key, entity] of session.coordinator.getEntities())
    if (/^artifact-file[:/]RAW/u.test(key) && JSON.stringify(entity.value).includes(id)) return true;
  return false;
}
/** Answers other devices of the room. Only files of the open project can be asked for. */
export const answerMedia: MediaAnswerer = async (ask, direct, device) => {
  if (isExportAsk(ask))
    return device ? (await import('../stage/sharedExport')).answerExport(ask, direct, device) : null;
  if (ask.kind === 'artifact') {
    const session = getEditorRepositorySession();
    if (!session) return null;
    if (isOriginal(session, ask.id)) return null;
    const { getRepositoryArtifact } = await import('../../project/repository/artifacts/WorkerRepositoryArtifactStore'),
      found = await getRepositoryArtifact(session, ask.id);
    return found &&
      found.manifest.size <= MAX_RESULT &&
      !/^(video|audio|image|model)\//u.test(found.manifest.mimeType ?? '')
      ? { data: found.manifest as unknown as JsonValue, bytes: new Uint8Array(await found.blob.arrayBuffer()) }
      : null;
  }
  const media = useMediaStore.getState().files.find(item => item.id === ask.media);
  if (!media || media.liveInput) return null;
  if (ask.kind === 'piece') {
    const kept = await readPiece(ask.version, ask.index);
    if (kept) return { bytes: kept };
    const file = ask.version === mediaVersion(media) ? await ownFile(media) : null;
    if (!file) return null;
    return { bytes: media.type === 'image' ? await still(file) : await (await makerFor(media, file)).make(ask.index) };
  }
  let file = await ownFile(media);
  if (!file) return null;
  if (framesOf(media)) {
    const frames = frameFiles(media);
    const size = frames?.reduce((sum, frame) => sum + frame.size, 0) ?? 0;
    const allowed = direct || size <= RELAY_FILE;
    if (!frames) return null;
    if (ask.kind === 'info') {
      const original = allowed ? { name: media.name, type: '', size } : null;
      const offer: MediaOffer = {
        version: mediaVersion(media),
        stream: null,
        size,
        original,
        frames: frames.map(frame => ({ name: frame.name, size: frame.size })),
      };
      return { data: offer as unknown as JsonValue };
    }
    // Editors up to 3.6.0 do not ask for frames.
    file = allowed ? (frames[ask.frame ?? -1] ?? null) : null;
    if (!file || ask.start < 0 || ask.start >= file.size) return null;
    return {
      bytes: new Uint8Array(await file.slice(ask.start, Math.min(ask.end, ask.start + MAX_RANGE)).arrayBuffer()),
    };
  }
  if (ask.kind === 'original')
    return (direct || mayUseRelay(media.type, file)) && ask.start >= 0 && ask.start < file.size
      ? { bytes: new Uint8Array(await file.slice(ask.start, Math.min(ask.end, ask.start + MAX_RANGE)).arrayBuffer()) }
      : null;
  let stream: MediaOffer['stream'] = null;
  if (media.type === 'video' || media.type === 'audio') {
    try {
      const { info } = await makerFor(media, file);
      stream = {
        ...info,
        video: info.video && { ...info.video, description: info.video.description && [...info.video.description] },
      };
    } catch (error) {
      makers.delete(media.id);
      withoutPreview.add(file);
      log.info(`No preview pieces for ${media.name}; others can only load the original`, error);
    }
  }
  return {
    data: {
      version: mediaVersion(media),
      stream,
      size: file.size,
      original: direct || mayUseRelay(media.type, file) ? { name: file.name, type: file.type, size: file.size } : null,
    } satisfies MediaOffer as unknown as JsonValue,
  };
};
export function closeMediaOffers(): void {
  for (const { maker } of makers.values())
    void maker.then(
      value => value.close(),
      () => {},
    );
  makers.clear();
}
