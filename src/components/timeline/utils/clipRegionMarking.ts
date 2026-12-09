import type { TimelineToolId } from '../../../stores/timeline/storeTypes/toolTypes';
import type { TimelineAudioRegionSelection, TimelineSpectralRegionSelection } from '../../../stores/timeline/types';
import type { TimelineStore } from '../../../stores/timeline/types';
import type { TimelineClip, TimelineTrack } from '../../../types/timeline';
import { isAudioClip } from '../../../stores/timeline/audioEdit/audioEditHelpers';
import { resolveTimelineAudioRegionSelection } from './audioEditSelection';
import {
  frequencyHzFromSpectralY,
  getSpectralMaxFrequencyHz,
  resolveTimelineSpectralBrushSelection,
  resolveTimelineSpectralRegionSelection,
} from './spectralSelection';

/** What Ctrl+drag, double-click and the Mark Region command mark inside a clip. */
export type ClipRegionKind = 'audio' | 'spectral' | 'video-bake';

export interface ClipRegionRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ClipRegionPoint {
  clientX: number;
  clientY: number;
}

type RegionViewState = Pick<TimelineStore, 'audioDisplayMode' | 'trackFocusMode'> & {
  activeTimelineToolId: TimelineToolId;
};

type RegionStore = Pick<
  TimelineStore,
  | 'setAudioRegionSelection'
  | 'setAudioSpectralRegionSelection'
  | 'setVideoBakeRegionSelection'
  | 'addClipVideoBakeRegion'
>;

const CLIPS_WITH_OWN_EDITOR = new Set(['midi', 'score', 'storyboard']);
const SAME_RANGE_SECONDS = 0.001;
const MAX_FREQUENCY_HZ = getSpectralMaxFrequencyHz(undefined);

export function resolveClipRegionKind(
  clip: TimelineClip,
  track: Pick<TimelineTrack, 'type' | 'locked'>,
  view: RegionViewState,
): ClipRegionKind | null {
  if (track.locked || view.activeTimelineToolId !== 'select') return null;
  const isSound = isAudioClip(clip) || (track.type === 'audio' && !CLIPS_WITH_OWN_EDITOR.has(clip.source?.type ?? ''));
  if (isSound) {
    if (view.trackFocusMode !== 'audio') return null;
    if (view.audioDisplayMode === 'detailed') return 'audio';
    return view.audioDisplayMode === 'spectral' ? 'spectral' : null;
  }
  return track.type === 'video' && view.trackFocusMode === 'video' ? 'video-bake' : null;
}

/** Double-click opens these clips (composition, captions, piano roll …), so it must not mark them. */
export function opensOnDoubleClick(clip: TimelineClip): boolean {
  return Boolean(clip.isComposition || clip.captionProperties || CLIPS_WITH_OWN_EDITOR.has(clip.source?.type ?? ''));
}

function timeAt(clip: TimelineClip, clientX: number, rect: ClipRegionRect): number {
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  return clip.startTime + ratio * Math.max(0.001, clip.duration);
}

export function resolveAudioDragSelection(
  clip: TimelineClip,
  rect: ClipRegionRect,
  start: ClipRegionPoint,
  end: ClipRegionPoint,
): TimelineAudioRegionSelection {
  const pixelsPerSecond = rect.width / Math.max(0.001, clip.duration);
  return resolveTimelineAudioRegionSelection({
    clip,
    anchorTimelineTime: timeAt(clip, start.clientX, rect),
    focusTimelineTime: timeAt(clip, end.clientX, rect),
    snapThresholdSeconds: Math.min(0.035, Math.max(0.002, 7 / Math.max(1, pixelsPerSecond))),
  });
}

export function resolveSpectralDragSelection(
  clip: TimelineClip,
  rect: ClipRegionRect,
  start: ClipRegionPoint,
  end: ClipRegionPoint,
  brush: boolean,
): TimelineSpectralRegionSelection {
  const frequencyAt = (point: ClipRegionPoint) =>
    frequencyHzFromSpectralY(point.clientY - rect.top, rect.height, MAX_FREQUENCY_HZ);
  if (brush) {
    const pixelsPerSecond = rect.width / Math.max(0.001, clip.duration);
    return resolveTimelineSpectralBrushSelection({
      clip,
      centerTimelineTime: timeAt(clip, end.clientX, rect),
      centerFrequencyHz: frequencyAt(end),
      timeRadiusSeconds: Math.max(0.025, Math.min(0.5, 18 / Math.max(1, pixelsPerSecond))),
      frequencyRadiusHz: Math.max(80, MAX_FREQUENCY_HZ * 0.045),
      maxFrequencyHz: MAX_FREQUENCY_HZ,
    });
  }
  return resolveTimelineSpectralRegionSelection({
    clip,
    anchorTimelineTime: timeAt(clip, start.clientX, rect),
    focusTimelineTime: timeAt(clip, end.clientX, rect),
    anchorFrequencyHz: frequencyAt(start),
    focusFrequencyHz: frequencyAt(end),
    maxFrequencyHz: MAX_FREQUENCY_HZ,
  });
}

/** The area an image covers when it is dropped on the spectrogram: centered on the pointer. */
export function resolveSpectralDropSelection(
  clip: TimelineClip,
  rect: ClipRegionRect,
  point: ClipRegionPoint,
): TimelineSpectralRegionSelection {
  const duration = Math.max(0.001, clip.duration);
  const pixelsPerSecond = rect.width / duration;
  const layerDuration = Math.max(0.15, Math.min(duration, Math.max(0.65, 160 / Math.max(1, pixelsPerSecond))));
  const centerTime = timeAt(clip, point.clientX, rect);
  const centerFrequency = frequencyHzFromSpectralY(point.clientY - rect.top, rect.height, MAX_FREQUENCY_HZ);
  const frequencySpan = Math.max(120, MAX_FREQUENCY_HZ * 0.16);
  return resolveTimelineSpectralRegionSelection({
    clip,
    anchorTimelineTime: centerTime - layerDuration / 2,
    focusTimelineTime: centerTime + layerDuration / 2,
    anchorFrequencyHz: centerFrequency - frequencySpan / 2,
    focusFrequencyHz: centerFrequency + frequencySpan / 2,
    maxFrequencyHz: MAX_FREQUENCY_HZ,
  });
}

/** Marks a part of the clip, the whole clip when no range is given. */
export function markClipRegion(
  store: RegionStore,
  kind: ClipRegionKind,
  clip: TimelineClip,
  range?: { start: number; end: number },
): void {
  const times = {
    clip,
    anchorTimelineTime: range?.start ?? clip.startTime,
    focusTimelineTime: range?.end ?? clip.startTime + Math.max(0.001, clip.duration),
  };
  if (kind === 'spectral') {
    store.setAudioSpectralRegionSelection(
      resolveTimelineSpectralRegionSelection({
        ...times,
        anchorFrequencyHz: 0,
        focusFrequencyHz: MAX_FREQUENCY_HZ,
        maxFrequencyHz: MAX_FREQUENCY_HZ,
      }),
    );
    return;
  }
  const selection = resolveTimelineAudioRegionSelection({ ...times, snapThresholdSeconds: 0 });
  if (kind === 'audio') {
    store.setAudioRegionSelection(selection);
    return;
  }
  const alreadyMarked = clip.videoState?.bakeRegions?.some(
    region =>
      Math.abs((region.sourceInPoint ?? NaN) - selection.sourceInPoint) < SAME_RANGE_SECONDS &&
      Math.abs((region.sourceOutPoint ?? NaN) - selection.sourceOutPoint) < SAME_RANGE_SECONDS,
  );
  if (!alreadyMarked) store.addClipVideoBakeRegion(clip.id, selection);
}
