// Text clip actions slice - extracted from clipSlice

import type { MaskVertex, TextBoundsPath, TimelineClip, TextClipProperties } from '../../types';
import type { TextClipActions, SliceCreator } from './types';
import { DEFAULT_TRANSFORM, DEFAULT_TEXT_PROPERTIES, DEFAULT_TEXT_DURATION } from './constants';
import {
  cloneTextBoundsPath,
  createTextBoundsFromRect,
  resolveTextBoundsPath,
  resolveTextBoxRect,
} from '../../services/textLayout';
import { googleFontsService } from '../../services/googleFontsService';
import { renderCaptionTextClipFrame } from '../../services/captions/captionTextRuntime';
import { layerBuilder } from '../../services/layerBuilder';
import { renderHostPort } from '../../services/render/renderHostPort';
import { generateTextClipId } from './helpers/idGenerator';
import { useMediaStore } from '../mediaStore';
import { Logger } from '../../services/logger';
import {
  createTimelineTextCanvasRuntime,
  getTimelineGeneratedCanvasRuntime,
  getTimelineGeneratedCanvasRuntimeDimensions,
  renderTimelineTextCanvasRuntime,
} from '../../services/timeline/timelineGeneratedCanvasRuntime';
import { subscribeTextFontRefresh } from '../../services/text/textFontRefresh';
import { captureEditorTransactionBinding } from '../../services/project/repository/transaction/editorTransactionBinding';
import { addNewClips } from './helpers/newClipPlacement';
import { msg } from '../../i18n';

const log = Logger.create('TextClipSlice');

// Text rasters redrawn after their web font loaded need fresh layers and a frame;
// an idle preview would otherwise keep showing the fallback raster.
const unsubscribeTextFontRefresh = subscribeTextFontRefresh(() => {
  invalidateTextGpuBindings();
  layerBuilder.invalidateCache();
  renderHostPort.requestRender();
});
if (import.meta.hot) import.meta.hot.dispose(unsubscribeTextFontRefresh);

function getActiveCompositionResolution(): { width: number; height: number } {
  const mediaState = useMediaStore.getState();
  const activeComposition = mediaState.compositions.find(composition => composition.id === mediaState.activeCompositionId);
  if (activeComposition?.width && activeComposition.height) {
    return {
      width: Math.max(1, Math.round(activeComposition.width)),
      height: Math.max(1, Math.round(activeComposition.height)),
    };
  }

  const engineResolution = renderHostPort.getOutputDimensions();
  if (engineResolution.width > 0 && engineResolution.height > 0) {
    return {
      width: Math.max(1, Math.round(engineResolution.width)),
      height: Math.max(1, Math.round(engineResolution.height)),
    };
  }

  return {
    width: 1920,
    height: 1080,
  };
}

function getInitialTextProperties(width: number, height: number): TextClipProperties {
  const base = { ...DEFAULT_TEXT_PROPERTIES };
  // A newly created text field spans the whole composition frame (#204) so the
  // editable text area matches the comp size; the user can resize it afterwards.
  const box = { x: 0, y: 0, width, height };
  return {
    ...base,
    boxX: 0,
    boxY: 0,
    boxWidth: Math.round(width),
    boxHeight: Math.round(height),
    textBounds: createTextBoundsFromRect(box, width, height),
  };
}

function cloneTextBoundsWithUpdates(
  bounds: TextBoundsPath,
  updates: Partial<TextBoundsPath>,
): TextBoundsPath {
  return {
    ...bounds,
    ...updates,
    position: updates.position ? { ...updates.position } : { ...bounds.position },
    vertices: updates.vertices
      ? updates.vertices.map(vertex => ({
          ...vertex,
          handleIn: { ...vertex.handleIn },
          handleOut: { ...vertex.handleOut },
        }))
      : bounds.vertices.map(vertex => ({
          ...vertex,
          handleIn: { ...vertex.handleIn },
          handleOut: { ...vertex.handleOut },
        })),
  };
}

function rescaleTextBoundsPath(
  bounds: TextBoundsPath,
  fromWidth: number,
  fromHeight: number,
  toWidth: number,
  toHeight: number,
): TextBoundsPath {
  if (fromWidth === toWidth && fromHeight === toHeight) {
    return cloneTextBoundsPath(bounds);
  }

  const scaleX = fromWidth / Math.max(1, toWidth);
  const scaleY = fromHeight / Math.max(1, toHeight);

  return {
    ...bounds,
    position: {
      x: bounds.position.x * scaleX,
      y: bounds.position.y * scaleY,
    },
    vertices: bounds.vertices.map(vertex => ({
      ...vertex,
      x: vertex.x * scaleX,
      y: vertex.y * scaleY,
      handleIn: {
        x: vertex.handleIn.x * scaleX,
        y: vertex.handleIn.y * scaleY,
      },
      handleOut: {
        x: vertex.handleOut.x * scaleX,
        y: vertex.handleOut.y * scaleY,
      },
    })),
  };
}

function rescaleTextBoxFields(
  props: TextClipProperties,
  fromWidth: number,
  fromHeight: number,
  toWidth: number,
  toHeight: number,
): Partial<TextClipProperties> {
  if (fromWidth === toWidth && fromHeight === toHeight) return {};
  const scaleX = toWidth / Math.max(1, fromWidth);
  const scaleY = toHeight / Math.max(1, fromHeight);
  return {
    boxX: typeof props.boxX === 'number' ? props.boxX * scaleX : props.boxX,
    boxY: typeof props.boxY === 'number' ? props.boxY * scaleY : props.boxY,
    boxWidth: typeof props.boxWidth === 'number' ? props.boxWidth * scaleX : props.boxWidth,
    boxHeight: typeof props.boxHeight === 'number' ? props.boxHeight * scaleY : props.boxHeight,
  };
}

function invalidateTextGpuBindings(): void {
  renderHostPort.invalidateCompositorBindings();
}

export const createTextClipSlice: SliceCreator<TextClipActions> = (set, get) => ({
  addTextClip: async (trackId, startTime, duration = DEFAULT_TEXT_DURATION, skipMediaItem = true, mediaItem) => {
    const { tracks, updateDuration, invalidateCache } = get();
    const track = tracks.find(t => t.id === trackId);

    if (!track || track.type !== 'video') {
      log.warn('Text clips can only be added to video tracks');
      return null;
    }

    const clipId = generateTextClipId();
    const resolution = getActiveCompositionResolution();
    // Prepare (render the text canvas), then commit: the clip is added after the await, in the caller's
    // transaction (an assistant tool, a phone title session), carried explicitly; without one as one revision.
    const transaction = captureEditorTransactionBinding(msg('Add text clip'), { fallbackSource: 'timeline' });
    const { canvas, textProperties } = await createTimelineTextCanvasRuntime({
      textProperties: {
        ...getInitialTextProperties(resolution.width, resolution.height),
        ...(mediaItem ? {
          text: mediaItem.text, fontFamily: mediaItem.fontFamily,
          fontSize: mediaItem.fontSize, color: mediaItem.color,
        } : {}),
      },
      dimensions: resolution,
    });

    const textClip: TimelineClip = {
      id: clipId,
      trackId,
      name: mediaItem?.name ?? 'Text',
      file: new File([], 'text-clip.txt', { type: 'text/plain' }),
      startTime,
      duration,
      inPoint: 0,
      outPoint: duration,
      ...(mediaItem ? { mediaFileId: mediaItem.id } : {}),
      source: {
        type: 'text', textCanvas: canvas, naturalDuration: duration,
        ...(mediaItem ? { mediaFileId: mediaItem.id } : {}),
      },
      transform: { ...DEFAULT_TRANSFORM },
      effects: [],
      textProperties,
      isLoading: false,
    };

    transaction.run(() => {
      if (!skipMediaItem && !mediaItem) {
        const mediaStore = useMediaStore.getState();
        const textFolderId = mediaStore.getOrCreateTextFolder();
        const mediaItemId = mediaStore.createTextItem('Text', textFolderId);
        textClip.mediaFileId = mediaItemId;
        textClip.source = { ...textClip.source!, mediaFileId: mediaItemId };
      }

      set(state => addNewClips(state, [textClip]));
      updateDuration();
      invalidateCache();
    });

    log.debug('Created text clip', { clipId });
    return clipId;
  },

  updateTextProperties: (clipId, props) => {
    const { clips, invalidateCache } = get();
    const clip = clips.find(c => c.id === clipId);
    if (!clip?.textProperties) return;

    let newProps: TextClipProperties = { ...clip.textProperties, ...props };

    const fallbackResolution = getActiveCompositionResolution();
    const currentCanvas = getTimelineGeneratedCanvasRuntime(clip);
    const sourceWidth = currentCanvas?.width || fallbackResolution.width;
    const sourceHeight = currentCanvas?.height || fallbackResolution.height;
    const renderWidth = fallbackResolution.width;
    const renderHeight = fallbackResolution.height;
    const shouldResizeCanvas = sourceWidth !== renderWidth || sourceHeight !== renderHeight;
    const propsBeforeCanvasResize = newProps;
    if (shouldResizeCanvas) {
      newProps = {
        ...newProps,
        ...rescaleTextBoxFields(newProps, sourceWidth, sourceHeight, renderWidth, renderHeight),
        textBounds: newProps.textBounds?.vertices?.length
          ? rescaleTextBoundsPath(newProps.textBounds, sourceWidth, sourceHeight, renderWidth, renderHeight)
          : newProps.textBounds,
      };
    }

    if (newProps.boxEnabled && !newProps.textBounds?.vertices?.length) {
      const legacyBox = resolveTextBoxRect(propsBeforeCanvasResize, sourceWidth, sourceHeight);
      const scaleX = renderWidth / Math.max(1, sourceWidth);
      const scaleY = renderHeight / Math.max(1, sourceHeight);
      const box = {
        x: legacyBox.x * scaleX,
        y: legacyBox.y * scaleY,
        width: legacyBox.width * scaleX,
        height: legacyBox.height * scaleY,
      };
      newProps = {
        ...newProps,
        textBounds: createTextBoundsFromRect(box, renderWidth, renderHeight),
      };
    }
    const canvas = renderTimelineTextCanvasRuntime({
      textProperties: newProps,
      currentCanvas,
      dimensions: { width: renderWidth, height: renderHeight },
    });

    const updatedClip: TimelineClip = {
      ...clip,
      textProperties: newProps,
      source: { ...clip.source!, textCanvas: canvas },
      name: clip.captionProperties ? clip.name : newProps.text.substring(0, 20) || 'Text',
    };
    const nextClips = clips.map(candidate => candidate.id === clipId ? updatedClip : candidate);
    if (updatedClip.captionProperties) {
      renderCaptionTextClipFrame({
        captionClip: updatedClip,
        clips: nextClips,
        tracks: get().tracks,
        timelineTime: get().playheadPosition,
      });
    }

    if (!renderHostPort.updateCanvasTexture(canvas)) {
      log.debug('Canvas texture not cached yet, will create on render');
    }
    invalidateTextGpuBindings();

    set({ clips: nextClips });
    invalidateCache();

    try {
      layerBuilder.invalidateCache();
      const layers = layerBuilder.buildLayersFromStore();
      renderHostPort.render(layers);
    } catch (e) {
      log.debug('Direct render after text update failed', e);
    }

    if (props.fontFamily || props.fontWeight) {
      const fontFamily = props.fontFamily || newProps.fontFamily;
      const fontWeight = props.fontWeight || newProps.fontWeight;
      googleFontsService.loadFont(fontFamily, fontWeight).then(() => {
        const currentState = get();
        const currentClips = currentState.clips;
        const currentClip = currentClips.find(cl => cl.id === clipId);
        if (!currentClip?.textProperties) return;

        const currentCanvas = getTimelineGeneratedCanvasRuntime(currentClip);
        if (currentCanvas) {
          if (currentClip.captionProperties) {
            renderCaptionTextClipFrame({
              captionClip: currentClip,
              clips: currentClips,
              tracks: currentState.tracks,
              timelineTime: currentState.playheadPosition,
            });
          } else {
            renderTimelineTextCanvasRuntime({
              textProperties: currentClip.textProperties,
              currentCanvas,
              dimensions: { width: currentCanvas.width, height: currentCanvas.height },
            });
          }
          renderHostPort.updateCanvasTexture(currentCanvas);
          invalidateTextGpuBindings();
        }
        currentState.invalidateCache();

        try {
          layerBuilder.invalidateCache();
          const layers = layerBuilder.buildLayersFromStore();
          renderHostPort.render(layers);
        } catch (e) {
          log.debug('Direct render after font load failed', e);
        }
      });
    }
  },

  updateTextBounds: (clipId, updates) => {
    const clip = get().clips.find(candidate => candidate.id === clipId);
    if (!clip?.textProperties) return;
    const { width, height } = getTimelineGeneratedCanvasRuntimeDimensions(
      clip,
      getActiveCompositionResolution(),
    );
    const interpolatedBounds = get().getInterpolatedTextBounds(clip.id, get().playheadPosition - clip.startTime);
    const currentBounds = interpolatedBounds
      ? cloneTextBoundsPath(interpolatedBounds)
      : clip.textProperties.textBounds
      ? cloneTextBoundsPath(clip.textProperties.textBounds)
      : resolveTextBoundsPath(clip.textProperties, width, height);
    get().updateTextProperties(clipId, {
      boxEnabled: true,
      textBounds: cloneTextBoundsWithUpdates(currentBounds, updates),
    });
  },

  updateTextBoundsVertex: (clipId, vertexId, updates, recordKeyframe = true) => {
    const clip = get().clips.find(candidate => candidate.id === clipId);
    if (!clip?.textProperties) return;
    const { width, height } = getTimelineGeneratedCanvasRuntimeDimensions(
      clip,
      getActiveCompositionResolution(),
    );
    const interpolatedBounds = get().getInterpolatedTextBounds(clip.id, get().playheadPosition - clip.startTime);
    const currentBounds = interpolatedBounds
      ? cloneTextBoundsPath(interpolatedBounds)
      : clip.textProperties.textBounds
      ? cloneTextBoundsPath(clip.textProperties.textBounds)
      : resolveTextBoundsPath(clip.textProperties, width, height);
    const nextBounds = cloneTextBoundsWithUpdates(currentBounds, {
      vertices: currentBounds.vertices.map(vertex => (
        vertex.id === vertexId
          ? {
              ...vertex,
              ...updates,
              handleIn: updates.handleIn ? { ...updates.handleIn } : { ...vertex.handleIn },
              handleOut: updates.handleOut ? { ...updates.handleOut } : { ...vertex.handleOut },
            }
          : vertex
      )),
    });
    get().updateTextProperties(clipId, {
      boxEnabled: true,
      textBounds: nextBounds,
    });
    if (recordKeyframe) {
      get().recordTextBoundsPathKeyframe(clipId);
    }
  },

  updateTextBoundsVertices: (clipId, vertexUpdates, recordKeyframe = true) => {
    const clip = get().clips.find(candidate => candidate.id === clipId);
    if (!clip?.textProperties) return;
    const { width, height } = getTimelineGeneratedCanvasRuntimeDimensions(
      clip,
      getActiveCompositionResolution(),
    );
    const interpolatedBounds = get().getInterpolatedTextBounds(clip.id, get().playheadPosition - clip.startTime);
    const currentBounds = interpolatedBounds
      ? cloneTextBoundsPath(interpolatedBounds)
      : clip.textProperties.textBounds
      ? cloneTextBoundsPath(clip.textProperties.textBounds)
      : resolveTextBoundsPath(clip.textProperties, width, height);
    const updatesById = new Map(vertexUpdates.map(entry => [entry.vertexId, entry.updates]));
    const nextBounds = cloneTextBoundsWithUpdates(currentBounds, {
      vertices: currentBounds.vertices.map(vertex => {
        const updates = updatesById.get(vertex.id);
        if (!updates) return vertex;
        return {
          ...vertex,
          ...updates,
          handleIn: updates.handleIn ? { ...updates.handleIn } : { ...vertex.handleIn },
          handleOut: updates.handleOut ? { ...updates.handleOut } : { ...vertex.handleOut },
        } as MaskVertex;
      }),
    });
    get().updateTextProperties(clipId, {
      boxEnabled: true,
      textBounds: nextBounds,
    });
    if (recordKeyframe) {
      get().recordTextBoundsPathKeyframe(clipId);
    }
  },
});
