// Solid clip actions slice - extracted from clipSlice

import type { TimelineClip } from '../../types';
import type { SolidClipActions, SliceCreator } from './types';
import { DEFAULT_TRANSFORM } from './constants';
import { layerBuilder } from '../../services/layerBuilder';
import { renderHostPort } from '../../services/render/renderHostPort';
import { generateSolidClipId } from './helpers/idGenerator';
import { useMediaStore } from '../mediaStore';
import { Logger } from '../../services/logger';
import {
  createTimelineSolidCanvasRuntime,
  getTimelineGeneratedCanvasRuntime,
  getTimelineGeneratedCanvasRuntimeDimensions,
  renderTimelineSolidCanvasRuntime,
} from '../../services/timeline/timelineGeneratedCanvasRuntime';
import { normalizeSolidClipSize, solidClipSizesEqual } from '../../services/timeline/solidClipSize';

const log = Logger.create('SolidClipSlice');

export const createSolidClipSlice: SliceCreator<SolidClipActions> = (set, get) => ({
  addSolidClip: (trackId, startTime, color = '#ffffff', duration = 5, skipMediaItem = true, size) => {
    const { clips, tracks, updateDuration, invalidateCache } = get();
    const track = tracks.find(t => t.id === trackId);

    if (!track || track.type !== 'video') {
      log.warn('Solid clips can only be added to video tracks');
      return null;
    }

    const clipId = generateSolidClipId();

    const activeComp = useMediaStore.getState().getActiveComposition();
    const compWidth = activeComp?.width || 1920;
    const compHeight = activeComp?.height || 1080;

    const solidSize = normalizeSolidClipSize(size);
    const canvas = createTimelineSolidCanvasRuntime({
      color,
      dimensions: { width: compWidth, height: compHeight },
      size: solidSize,
    });

    const solidClip: TimelineClip = {
      id: clipId,
      trackId,
      name: `Solid ${color}`,
      file: new File([], 'solid-clip.dat', { type: 'application/octet-stream' }),
      startTime,
      duration,
      inPoint: 0,
      outPoint: duration,
      source: { type: 'solid', textCanvas: canvas, naturalDuration: duration },
      transform: { ...DEFAULT_TRANSFORM },
      effects: [],
      solidColor: color,
      ...(solidSize ? { solidSize } : {}),
      isLoading: false,
    };

    if (!skipMediaItem) {
      const mediaStore = useMediaStore.getState();
      const solidFolderId = mediaStore.getOrCreateSolidFolder();
      const mediaItemId = mediaStore.createSolidItem(`Solid ${color}`, color, solidFolderId);
      solidClip.mediaFileId = mediaItemId;
      solidClip.source = { ...solidClip.source!, mediaFileId: mediaItemId };
    }

    set({ clips: [...clips, solidClip] });
    updateDuration();
    invalidateCache();

    log.debug('Created solid clip', { clipId, color });
    return clipId;
  },

  updateSolidColor: (clipId, color) => {
    const { clips, invalidateCache } = get();
    const clip = clips.find(c => c.id === clipId);
    if (!clip || clip.source?.type !== 'solid') return;

    // Keep the solid's pixel size: its own size, else the size its canvas already has.
    const canvas = renderTimelineSolidCanvasRuntime({
      color,
      currentCanvas: getTimelineGeneratedCanvasRuntime(clip),
      dimensions: getTimelineGeneratedCanvasRuntimeDimensions(clip, activeCompositionDimensions()),
      size: normalizeSolidClipSize(clip.solidSize),
    });

    renderHostPort.updateCanvasTexture(canvas);

    set({
      clips: clips.map(c => c.id !== clipId ? c : {
        ...c,
        solidColor: color,
        name: `Solid ${color}`,
        source: { ...c.source!, textCanvas: canvas },
      }),
    });
    invalidateCache();
    renderSolidChange('color');
  },

  updateSolidSize: (clipId, size) => {
    const { clips, invalidateCache } = get();
    const clip = clips.find(c => c.id === clipId);
    if (!clip || clip.source?.type !== 'solid') return;
    const solidSize = size ? normalizeSolidClipSize(size) : undefined;
    if (size && !solidSize) {
      log.warn('Ignoring an invalid solid size', { clipId, size });
      return;
    }
    if (solidClipSizesEqual(solidSize, clip.solidSize)) return;

    // A new size is a new canvas (and texture); back to composition size draws at the comp size.
    const canvas = renderTimelineSolidCanvasRuntime({
      color: clip.solidColor ?? '#ffffff',
      currentCanvas: getTimelineGeneratedCanvasRuntime(clip),
      dimensions: activeCompositionDimensions(),
      size: solidSize,
    });
    renderHostPort.updateCanvasTexture(canvas);

    set({
      clips: get().clips.map(c => c.id !== clipId ? c : {
        ...c,
        solidSize,
        source: { ...c.source!, textCanvas: canvas },
      }),
    });
    invalidateCache();
    renderSolidChange('size');
  },
});

function activeCompositionDimensions(): { width: number; height: number } {
  const activeComp = useMediaStore.getState().getActiveComposition();
  return { width: activeComp?.width || 1920, height: activeComp?.height || 1080 };
}

function renderSolidChange(kind: 'color' | 'size'): void {
  try {
    layerBuilder.invalidateCache();
    const layers = layerBuilder.buildLayersFromStore();
    renderHostPort.render(layers);
  } catch (e) {
    log.debug(`Direct render after solid ${kind} update failed`, e);
  }
}
