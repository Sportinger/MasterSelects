import type { EntityDTO } from '../../project/repository/contracts';
import type { ProjectMediaFile } from '../../project/types/media.types';

/** Originals come by themselves over a direct line up to this size. */
export const DIRECT_FILE = Infinity;
/** Files without a preview version also travel through the relay up to this size; they count towards its limit per room. */
export const RELAY_FILE = 100 * 1024 * 1024;
/** On mobile data, larger originals come only after a tap. */
export const MOBILE_FILE = 10 * 1024 * 1024;
/** Upper limits of the previews that StreamMaker makes. */
export const VIDEO_BITS = 2_000_000,
  AUDIO_BITS = 96_000;
const STILL_BYTES = 512 * 1024;
/** What joining brings to this device, in bytes. `about`: part of `now` is an estimate. `playing`: at most, if everything is played once. */
export interface JoinLoad {
  files: number;
  now: number;
  about: boolean;
  playing: number;
  /** `now` counts the files themselves, not previews. */ originals: boolean;
}

export function joinLoad(entities: ReadonlyMap<string, EntityDTO>, relayed = false): JoinLoad {
  const load: JoinLoad = { files: 0, now: 0, about: false, playing: 0, originals: !relayed };
  for (const { type, value } of entities.values()) {
    if (type !== 'media-aggregate') continue;
    const media = value as unknown as Partial<ProjectMediaFile>,
      size = media.fileSize;
    if (media.liveInput || media.modelSequence || media.gaussianSplatSequence) continue;
    if (!relayed && size !== undefined && size <= DIRECT_FILE) load.now += size;
    else if (media.type === 'video' || media.type === 'audio')
      load.playing += ((media.duration ?? 0) * ((media.type === 'video' ? VIDEO_BITS : 0) + AUDIO_BITS)) / 8;
    else if (media.type === 'image') {
      load.now += STILL_BYTES;
      load.about = true;
    } else if (size === undefined) load.about = true;
    else if (size > (relayed ? RELAY_FILE : DIRECT_FILE)) continue;
    else load.now += size;
    load.files++;
  }
  return load;
}
