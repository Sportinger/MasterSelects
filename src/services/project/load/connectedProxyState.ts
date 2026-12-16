import type { MediaFile } from '../../../stores/mediaStore/types';
import { getExpectedProxyFps, isProxyFrameIndexSetComplete } from '../../../stores/mediaStore/helpers/proxyCompleteness';
import { projectFileService } from '../ProjectFileService';

/** Read disposable artifacts outside the store update. A relink or a new job
 * while reading must win over the old result. */
export async function readConnectedProxyState(source: MediaFile) {
  const audioKey = source.audioProxyStorageKey;
  const audio = audioKey && source.audioProxyStatus === 'none' && (source.type === 'audio' || source.hasAudio !== false)
    ? await projectFileService.hasProxyAudio(audioKey).catch(() => false) : false;
  const fps = getExpectedProxyFps(source.fps);
  const frames = source.type === 'video' && source.proxyStatus === 'none' && source.duration
    ? await projectFileService.getProxyFrameIndices(source.fileHash || source.id).catch(() => undefined) : undefined;
  const count = isProxyFrameIndexSetComplete(frames, source.duration, fps) ? frames?.size : undefined;
  if (!audio && !count) return;
  return (entry: MediaFile): MediaFile => {
    if (entry.file !== source.file || entry.fileHash !== source.fileHash) return entry;
    const patch: Partial<MediaFile> = {};
    if (audio && entry.audioProxyStorageKey === audioKey && entry.audioProxyStatus === 'none') {
      patch.hasProxyAudio = true;
      patch.audioProxyStatus = 'ready';
      patch.audioProxyProgress = 100;
    }
    if (count && entry.proxyStatus === 'none') {
      patch.proxyStatus = 'ready';
      patch.proxyProgress = 100;
      patch.proxyFps = fps;
      patch.proxyFrameCount = count;
      patch.proxyFormat = 'jpeg-sequence';
    }
    return { ...entry, ...patch };
  };
}
