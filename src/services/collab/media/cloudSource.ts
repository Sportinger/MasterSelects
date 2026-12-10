import { CloudSeal, openPiece, type CloudInfo } from '../../../collab/media/cloudSeal';
import { hasCollabFeature } from '../../../stores/collabStore';
import { Logger } from '../../logger';
import type { JsonValue } from '../../project/repository/contracts';
import { getActiveProject } from '../editorCollab';
import { readCloudObject, type CloudRoom } from './cloudMediaClient';
import type { MediaAsk, MediaReply } from './mediaExchange';
import type { MediaOffer } from './mediaOffer';
import { readCloudOriginal } from './cloudOriginalRead';
import { knownMobileData } from './cloudUpload';

const log = Logger.create('CloudSource');
const INFO_MS = 60_000;
let sealFor: { key: string; seal: Promise<CloudSeal> } | null = null;
const infos = new Map<string, { at: number; info: Promise<CloudInfo | null> }>();

/** The room this project is shared in, while its server keeps media in the cloud. */
function cloudRoom(): { room: CloudRoom; key: string } | null {
  const record = getActiveProject()?.record;
  if (!record?.key || !hasCollabFeature('cloud-media')) return null;
  return { room: { roomId: record.roomId, ...(record.guest ? { guest: record.guest } : {}) }, key: record.key };
}
/** True while this project's server keeps media in the cloud: originals may come from there with nobody else online. */
export function cloudKeepsMedia(): boolean {
  return cloudRoom() !== null;
}
function seal(key: string): Promise<CloudSeal> {
  if (sealFor?.key !== key) sealFor = { key, seal: CloudSeal.create(key) };
  return sealFor.seal;
}

/** The sealed info of a file, kept a minute: a player asks for many pieces of one file. */
export function cloudInfo(room: CloudRoom, key: string, media: string): Promise<CloudInfo | null> {
  const cacheKey = `${room.roomId}:${media}`, known = infos.get(cacheKey);
  if (known && Date.now() - known.at < INFO_MS) return known.info;
  const info = (async () => {
    const cloud = await seal(key), name = await cloud.infoName(media), bytes = await readCloudObject(room, name);
    const opened = bytes ? cloud.openInfo(name, bytes) : null;
    if (bytes && !opened) log.warn('A file info in the cloud could not be opened: another room key, or changed on the way');
    return opened;
  })();
  infos.set(cacheKey, { at: Date.now(), info });
  info.catch(() => infos.delete(cacheKey));
  return info;
}

/**
 * Answers a media question from the cloud, like a device of the room would: the info of a file, a preview piece, an
 * analysis, or bytes of the original when it is there. Null when the cloud has nothing or this server keeps no media.
 * Asked after the devices of the room, so a device online is still the first source.
 */
export async function askCloud(ask: MediaAsk): Promise<MediaReply | null> {
  const where = cloudRoom();
  if (!where) return null;
  const { room, key } = where;
  try {
    if (ask.kind === 'artifact') {
      const cloud = await seal(key), name = await cloud.artifactName(ask.id), bytes = await readCloudObject(room, name);
      const opened = bytes ? cloud.openArtifact(name, bytes) : null;
      return opened && { data: opened.manifest, bytes: opened.bytes };
    }
    if (ask.kind !== 'info' && ask.kind !== 'piece' && ask.kind !== 'original') return null;
    const info = await cloudInfo(room, key, ask.media);
    if (!info) return null;
    const offer = info.offer as unknown as MediaOffer;
    if (ask.kind === 'info') {
      // The original comes from the cloud only once all of it is there, and never over known mobile data. Where the
      // device does not say its connection (Safari on iPhone and iPad), the person is asked first ("Tap to load").
      const original = info.original && offer.original && !knownMobileData() ? offer.original : null;
      return { data: { ...offer, original } satisfies MediaOffer as unknown as JsonValue };
    }
    if (ask.kind === 'piece') {
      if (ask.version !== offer.version || ask.index < 0 || ask.index >= info.pieces) return null;
      const name = await (await seal(key)).pieceName(ask.version, ask.index), bytes = await readCloudObject(room, name);
      const opened = bytes && openPiece(info.fileKey, name, bytes);
      return opened ? { bytes: opened } : null;
    }
    if (!info.original || ask.frame !== undefined || knownMobileData()) return null;
    const bytes = await readCloudOriginal(room, info, ask.start, ask.end);
    return bytes?.length ? { bytes } : null;
  } catch (error) {
    log.warn(`The cloud could not answer (${ask.kind})`, error);
    return null;
  }
}

/** True when the cloud holds the whole original of this file but this device says it is on mobile data, so it waits for Wi-Fi. */
export async function cloudOriginalWaits(media: string): Promise<boolean> {
  const where = cloudRoom();
  if (!where || !knownMobileData()) return false;
  const info = await cloudInfo(where.room, where.key, media).catch(() => null);
  return !!info?.original;
}
