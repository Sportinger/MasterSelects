import { useCallback, useEffect, useRef } from 'react';
import type { DragEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { isTextEntryTarget } from '../../../services/shortcutFocusPolicy';
import { useTimelineStore } from '../../../stores/timeline';
import type { TimelineStore } from '../../../stores/timeline/types';
import type { TimelineClipBodyGeometry } from '../../../timeline';
import type { TimelineTrackProps } from '../types';
import { isAudioRegionModifierPressed } from '../utils/audioRegionDisplay';
import {
  markClipRegion,
  opensOnDoubleClick,
  resolveAudioDragSelection,
  resolveClipRegionKind,
  resolveSpectralDragSelection,
  resolveSpectralDropSelection,
  type ClipRegionKind,
  type ClipRegionPoint,
  type ClipRegionRect,
} from '../utils/clipRegionMarking';
import { getExternalDragPayload } from '../utils/externalDragSession';

const selectRegionStore = (state: TimelineStore) => ({
  activeTimelineToolId: state.activeTimelineToolId,
  audioDisplayMode: state.audioDisplayMode,
  trackFocusMode: state.trackFocusMode,
  setAudioRegionSelection: state.setAudioRegionSelection,
  clearAudioRegionSelection: state.clearAudioRegionSelection,
  setAudioSpectralRegionSelection: state.setAudioSpectralRegionSelection,
  clearAudioSpectralRegionSelection: state.clearAudioSpectralRegionSelection,
  setVideoBakeRegionSelection: state.setVideoBakeRegionSelection,
  clearVideoBakeRegionSelection: state.clearVideoBakeRegionSelection,
  addClipVideoBakeRegion: state.addClipVideoBakeRegion,
  addClipSpectralImageLayer: state.addClipSpectralImageLayer,
});
type RegionStore = ReturnType<typeof selectRegionStore>;
type RegionClip = TimelineTrackProps['clips'][number];

interface RegionTarget {
  kind: ClipRegionKind;
  clip: RegionClip;
  rect: ClipRegionRect;
}

interface Options extends Pick<TimelineTrackProps, 'track' | 'onClipDoubleClick'> {
  allTrackClips: readonly RegionClip[];
  timelineClipGeometryById: ReadonlyMap<string, TimelineClipBodyGeometry>;
  hitTestClipAtClientX: (clientX: number, row: HTMLElement) => string | null;
}

const DRAG_THRESHOLD_PX = 3;
const OWN_POINTER_CONTROLS = [
  '[data-shell-trim-edge]',
  '[data-shell-fade-edge]',
  '[data-clip-interaction-slot="parenting"]',
  '.keyframe-tick',
  '.clip-audio-region-edge',
  '.clip-audio-region-gain-control',
  'button',
  'input',
].join(',');
const KEEPS_REGION = [
  '.clip-audio-region-selection',
  '.clip-audio-edit-operation-overlay',
  '.clip-audio-edit-stack',
  '.clip-spectral-region-toolbar',
].join(',');

/**
 * Marks sound, spectral and video bake regions. It lives on the track row, which finds clips by
 * geometry, so it needs no element on top of the clip and works the same for mouse, pen and touch.
 */
export function useTimelineTrackRegionMarking({
  track,
  allTrackClips,
  timelineClipGeometryById,
  hitTestClipAtClientX,
  onClipDoubleClick,
}: Options) {
  const store = useTimelineStore(useShallow(selectRegionStore));
  const stopGestureRef = useRef<(() => void) | null>(null);
  const swallowMouseDownRef = useRef(false);

  useEffect(() => () => stopGestureRef.current?.(), []);

  const targetAt = useCallback(
    (clientX: number, row: HTMLElement): RegionTarget | null => {
      const clipId = hitTestClipAtClientX(clientX, row);
      const clip = allTrackClips.find(candidate => candidate.id === clipId);
      const body = clip && timelineClipGeometryById.get(clip.id)?.bodyRect;
      const kind = clip && resolveClipRegionKind(clip, track, store);
      if (!clip || !body || !kind) return null;
      const rowRect = row.getBoundingClientRect();
      const rect = { left: rowRect.left + body.x, top: rowRect.top + body.y, width: body.width, height: body.height };
      return { kind, clip, rect };
    },
    [allTrackClips, hitTestClipAtClientX, store, timelineClipGeometryById, track],
  );

  const onPointerDownCapture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      swallowMouseDownRef.current = false;
      if (event.button !== 0 || !isAudioRegionModifierPressed(event)) return;
      if ((event.target as Element).closest(OWN_POINTER_CONTROLS)) return;
      const target = targetAt(event.clientX, event.currentTarget);
      if (!target) return;
      event.stopPropagation();
      // A mouse still sends mousedown; touch and pen must not.
      if (event.pointerType === 'mouse') swallowMouseDownRef.current = true;
      else event.preventDefault();
      stopGestureRef.current?.();
      stopGestureRef.current = startRegionDrag(store, target, event.nativeEvent);
    },
    [store, targetAt],
  );

  const onMouseDownCapture = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    if (!swallowMouseDownRef.current) return;
    swallowMouseDownRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const handleClipDoubleClick = useCallback<TimelineTrackProps['onClipDoubleClick']>(
    (event, clipId) => {
      const clip = allTrackClips.find(candidate => candidate.id === clipId);
      const kind = clip && !opensOnDoubleClick(clip) ? resolveClipRegionKind(clip, track, store) : null;
      if (!clip || !kind || kind === 'spectral') {
        onClipDoubleClick(event, clipId);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      markClipRegion(store, kind, clip);
    },
    [allTrackClips, onClipDoubleClick, store, track],
  );

  // A press elsewhere on the tracks or Escape drops the marked region.
  const hasRegion = useTimelineStore(
    state =>
      state.audioRegionSelection?.trackId === track.id || state.audioSpectralRegionSelection?.trackId === track.id,
  );
  useEffect(() => {
    if (!hasRegion) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (event.button !== 0 || !(target instanceof Element)) return;
      if (target.closest('.track-lane') && !target.closest(KEEPS_REGION)) clearRegions(store);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || isTextEntryTarget(event.target)) return;
      if (!document.querySelector('.clip-audio-region-context-menu')) clearRegions(store);
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [hasRegion, store]);

  const imageDropTarget = (event: DragEvent<HTMLDivElement>) => {
    const payload = getExternalDragPayload();
    if (payload?.kind !== 'media-file' || payload.mediaType !== 'image') return null;
    const target = targetAt(event.clientX, event.currentTarget);
    return target?.kind === 'spectral' ? { ...target, imageId: payload.id } : null;
  };

  const onDragOverCapture = (event: DragEvent<HTMLDivElement>) => {
    if (!imageDropTarget(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onDropCapture = (event: DragEvent<HTMLDivElement>) => {
    const target = imageDropTarget(event);
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    const selection = resolveSpectralDropSelection(target.clip, target.rect, event);
    store.addClipSpectralImageLayer(target.clip.id, {
      imageMediaFileId: target.imageId,
      timeStart: selection.sourceInPoint,
      duration: Math.max(0.001, selection.sourceOutPoint - selection.sourceInPoint),
      frequencyMin: selection.frequencyMinHz,
      frequencyMax: selection.frequencyMaxHz,
      opacity: 0.85,
      blendMode: 'attenuate',
      gainDb: -18,
      featherTime: 0.02,
      featherFrequency: 80,
    });
    store.setAudioSpectralRegionSelection(selection);
  };

  return {
    handleClipDoubleClick,
    rowCapture: { onPointerDownCapture, onMouseDownCapture, onDragOverCapture, onDropCapture },
  };
}

function clearRegions(store: RegionStore): void {
  store.clearAudioRegionSelection();
  store.clearAudioSpectralRegionSelection();
}

function startRegionDrag(store: RegionStore, { kind, clip, rect }: RegionTarget, start: PointerEvent): () => void {
  const brush = kind === 'spectral' && (start.shiftKey || start.altKey);
  let dragged = brush;

  const show = (point: ClipRegionPoint) => {
    if (kind === 'spectral') {
      store.setAudioSpectralRegionSelection(resolveSpectralDragSelection(clip, rect, start, point, brush));
      return;
    }
    const selection = resolveAudioDragSelection(clip, rect, start, point);
    if (kind === 'audio') store.setAudioRegionSelection(selection);
    else store.setVideoBakeRegionSelection({ scope: 'clip', ...selection });
  };
  const stop = () => {
    window.removeEventListener('pointermove', handleMove, true);
    window.removeEventListener('pointerup', handleUp, true);
    window.removeEventListener('pointercancel', cancel, true);
    window.removeEventListener('keydown', handleKeyDown, true);
    if (kind === 'video-bake') store.clearVideoBakeRegionSelection();
  };
  const cancel = () => {
    stop();
    clearRegions(store);
  };
  function handleMove(event: PointerEvent) {
    if (event.pointerId !== start.pointerId) return;
    const distance = Math.hypot(event.clientX - start.clientX, kind === 'spectral' ? event.clientY - start.clientY : 0);
    if (!dragged && distance < DRAG_THRESHOLD_PX) return;
    dragged = true;
    event.preventDefault();
    show(event);
  }
  function handleUp(event: PointerEvent) {
    if (event.pointerId !== start.pointerId) return;
    handleMove(event);
    stop();
    if (kind === 'video-bake' && dragged) {
      store.addClipVideoBakeRegion(clip.id, resolveAudioDragSelection(clip, rect, start, event));
    }
  }
  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }

  window.addEventListener('pointermove', handleMove, true);
  window.addEventListener('pointerup', handleUp, true);
  window.addEventListener('pointercancel', cancel, true);
  window.addEventListener('keydown', handleKeyDown, true);
  if (brush) show(start);
  return stop;
}
