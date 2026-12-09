// Camera clip actions slice - shared 3D scene cameras on the timeline

import type { TimelineClip } from '../../types';
import type { CameraClipActions, SliceCreator } from './types';
import { DEFAULT_TRANSFORM } from './constants';
import { generateCameraClipId } from './helpers/idGenerator';
import { useMediaStore } from '../mediaStore';
import { DEFAULT_SCENE_CAMERA_SETTINGS } from '../mediaStore/types';
import { Logger } from '../../services/logger';
import { addNewClips } from './helpers/newClipPlacement';

const log = Logger.create('CameraClipSlice');

export const createCameraClipSlice: SliceCreator<CameraClipActions> = (set, get) => ({
  addCameraClip: (trackId, startTime, duration = 10, skipMediaItem = true, mediaItem) => {
    const { tracks, updateDuration, invalidateCache } = get();
    const track = tracks.find(t => t.id === trackId);

    if (!track || track.type !== 'video') {
      log.warn('Camera clips can only be added to video tracks');
      return null;
    }

    const clipId = generateCameraClipId();

    const cameraClip: TimelineClip = {
      id: clipId,
      trackId,
      name: mediaItem?.name ?? 'Camera',
      file: new File([], 'camera-clip.dat', { type: 'application/octet-stream' }),
      startTime,
      duration,
      inPoint: 0,
      outPoint: duration,
      ...(mediaItem ? { mediaFileId: mediaItem.id } : {}),
      source: {
        type: 'camera',
        naturalDuration: Number.MAX_SAFE_INTEGER,
        cameraSettings: { ...DEFAULT_SCENE_CAMERA_SETTINGS, ...mediaItem?.cameraSettings },
        ...(mediaItem ? { mediaFileId: mediaItem.id } : {}),
      },
      transform: { ...DEFAULT_TRANSFORM, position: { ...DEFAULT_TRANSFORM.position, z: 1 } },
      effects: [],
      isLoading: false,
    };

    if (!skipMediaItem && !mediaItem) {
      const mediaStore = useMediaStore.getState();
      const cameraFolderId = mediaStore.getOrCreateCameraFolder();
      const mediaItemId = mediaStore.createCameraItem(undefined, cameraFolderId);
      cameraClip.mediaFileId = mediaItemId;
      cameraClip.source = { ...cameraClip.source!, mediaFileId: mediaItemId };
    }

    set(addNewClips(get(), [cameraClip]));
    updateDuration();
    invalidateCache();

    log.debug('Created camera clip', { clipId });
    return clipId;
  },
});
